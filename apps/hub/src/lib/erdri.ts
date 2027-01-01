import "server-only";
import { readFile } from "node:fs/promises";
import { loadSiteAliases } from "@demo-hub/content";
import { withAllNames } from "./epi-fetch";
import { db } from "./db";
import { readJsonGz, writeJsonGz, RETRY_AFTER_FAILURE_MS } from "./snapshot-io";
import { ernNetworkCodes } from "./ern";
import { rorCandidates, retryNoMatches, ROR_RULES } from "./ror";
import { aliasRorForHolder } from "./rwd-model";
import { acceptRorForErdri, compactErdri, erdriByRor, erdriChoices, erdriHolders, erdriRows, type ErdriQuery, type ErdriRegistry, type ErdriRow } from "./erdri-model";
import type { RorMatch } from "./site-intel-model";
import { shared } from "./shared";

/**
 * ERDRI.dor (European Directory of Registries on rare diseases, European Commission, Joint Research
 * Centre) in Site Intelligence's real-world data mode. The public calls its search page makes, not a
 * documented API (so they can change): `POST registry/search` (all registries, one request) and
 * `GET registry/data?idOrAcronym=<id>` per registry for its holder, cases and ERN membership, one request
 * a second (about four minutes, in the background, once a week; the first search says ERDRI is being read).
 * `compactErdri` keeps the allowlisted fields only: the responsible person, owner, phone, emails and
 * street addresses are never kept. Stored in Postgres (`RegistrySnapshot`, source "erdri"); holders
 * matched to the alias list, then ROR. With CTGOV_FIXTURE set, the fixture's `erdri` part is used.
 */

const SOURCE = "erdri";
const API = "https://eu-rd-platform.jrc.ec.europa.eu/erdridor/api/";
const REFRESH_MS = 7 * 24 * 60 * 60 * 1000;
const UA = "site-intelligence-tool/1.0 (internal research tool)";

interface ErdriState {
  /** The ROR matching rules its "no match" answers were made under (`ROR_RULES`). */
  rorRules?: number;
  registries: ErdriRegistry[];
  ror: Record<string, RorMatch | null>;
  readAt: string;
}

export interface ErdriFetch {
  rows: ErdriRow[];
  countries: { v: string; n: number }[];
  types: { v: string; n: number }[];
  read: number;
  readAt?: string;
  loading?: string;
  fixture: boolean;
}

/** Kept once per server (see shared.ts). */
const mem = shared("erdri", () => ({
  state: null as ErdriState | null,
  refreshing: null as Promise<void> | null,
  lastError: null as string | null,
  failedAt: 0,
}));

async function fromDatabase(): Promise<ErdriState | null> {
  const row = await db.registrySnapshot.findUnique({ where: { source: SOURCE } });
  const s = row ? await readJsonGz<ErdriState>(row.data) : null;
  if (s && retryNoMatches(s, s.ror)) void matchHolders(s).catch((e) => console.error("ERDRI: ROR matching stopped:", e));
  return s;
}

async function save(s: ErdriState) {
  const data = await writeJsonGz(s);
  const at = new Date(s.readAt);
  await db.registrySnapshot.upsert({
    where: { source: SOURCE },
    create: { source: SOURCE, fetchedAt: at, records: s.registries.length, data },
    update: { fetchedAt: at, records: s.registries.length, data },
  });
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function api<T>(path: string, body?: unknown): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(API + path, {
      method: body === undefined ? "GET" : "POST",
      headers: { "user-agent": UA, accept: "application/json", ...(body === undefined ? {} : { "content-type": "application/json" }) },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(60_000),
    });
    if (res.ok) return (await res.json()) as T;
    if (attempt >= 2 || (res.status !== 429 && res.status < 500)) throw new Error(`ERDRI answered ${res.status} on ${path.split("?")[0]}`);
    await sleep(5000 * (attempt + 1));
  }
}

/** ROR for holders: the alias list first, then ROR with the registry's city. */
async function matchHolders(s: ErdriState) {
  const defs = loadSiteAliases(undefined, process.env.SITE_ALIASES_FILE || undefined).institutions;
  for (const h of erdriHolders(s.registries)) {
    if (s.ror[h.holderId] !== undefined) continue;
    const a = aliasRorForHolder(defs, h.institution || h.facility, [h.country]) ?? (h.facility ? aliasRorForHolder(defs, h.facility, [h.country]) : null);
    if (a) {
      s.ror[h.holderId] = a;
      continue;
    }
    if (!h.city) {
      s.ror[h.holderId] = null;
      continue;
    }
    try {
      const items = await rorCandidates(`${(h.institution || h.facility).replace(/\(.*?\)/g, " ")}, ${h.city}, ${h.country}`);
      if (!items) break;
      s.ror[h.holderId] = acceptRorForErdri(h, items);
    } catch {
      // Left undefined: tried again after the next read.
    }
  }
  await save(s);
}

async function refresh() {
  const list = await api<Record<string, unknown>[]>("registry/search", {});
  if (!Array.isArray(list) || list.length < 100) throw new Error(`only ${Array.isArray(list) ? list.length : 0} registries were listed; the previous copy is kept`);
  const codes = await ernNetworkCodes();
  const registries: ErdriRegistry[] = [];
  let missing = 0;
  for (const row of list) {
    let detail: Record<string, unknown> | null = null;
    try {
      detail = await api<Record<string, unknown>>(`registry/data?idOrAcronym=${encodeURIComponent(String(row.oid ?? ""))}`);
    } catch {
      missing++;
    }
    const r = compactErdri(row, detail, codes);
    if (r) registries.push(r);
    await sleep(1000);
  }
  if (missing > list.length * 0.2) throw new Error(`${missing} of ${list.length} registry records could not be read; the previous copy is kept`);
  const prev = mem.state ?? (await fromDatabase());
  const ror: Record<string, RorMatch | null> = {};
  for (const h of erdriHolders(registries)) if (prev?.ror[h.holderId] !== undefined) ror[h.holderId] = prev.ror[h.holderId];
  const next: ErdriState = { rorRules: ROR_RULES, registries, ror, readAt: new Date().toISOString() };
  mem.state = next;
  mem.lastError = null;
  await save(next);
  await matchHolders(next);
}

/** In the background, never twice at once; after a failure, not again for a while (said on the page). */
function startRefresh() {
  if (mem.failedAt && Date.now() - mem.failedAt < RETRY_AFTER_FAILURE_MS) return;
  mem.refreshing ??= refresh()
    .catch((e) => {
      mem.failedAt = Date.now();
      mem.lastError = e instanceof Error ? e.message : String(e);
      console.error("ERDRI read failed:", mem.lastError);
    })
    .finally(() => {
      mem.refreshing = null;
    });
}

async function fixture(): Promise<ErdriState | null> {
  if (!process.env.CTGOV_FIXTURE) return null;
  const data = JSON.parse(await readFile(process.env.CTGOV_FIXTURE, "utf8")) as {
    erdri?: { readAt?: string; search?: Record<string, unknown>[]; details?: Record<string, Record<string, unknown>>; ror?: Record<string, RorMatch | null> };
  };
  const codes = ((data as { ern?: { networks?: { networkCode?: string }[] } }).ern?.networks ?? []).map((n) => n.networkCode ?? "").filter(Boolean);
  const registries = (data.erdri?.search ?? []).map((s) => compactErdri(s, data.erdri?.details?.[String(s.oid)], codes)).filter((r): r is ErdriRegistry => !!r);
  return { registries, ror: data.erdri?.ror ?? {}, readAt: data.erdri?.readAt ?? "2026-01-01T00:00:00.000Z" };
}

async function current(read: boolean): Promise<{ s: ErdriState | null; fixture: boolean }> {
  const fx = await fixture();
  if (fx) return { s: fx, fixture: true };
  mem.state ??= await fromDatabase();
  if (read && (!mem.state || Date.now() - new Date(mem.state.readAt).getTime() > REFRESH_MS)) startRefresh();
  return { s: mem.state, fixture: false };
}

/** The Orphanet name of an Orphacode in the hub's copy ("ORPHA:586"): only ERDRI is searched by code, so every page takes the name. */
export async function orphaName(condition: string): Promise<string> {
  const code = /^orpha(?:code)?[:\s]*(\d{2,7})$/i.exec(condition.trim())?.[1];
  if (!code) return "";
  const { s } = await current(false);
  for (const r of s?.registries ?? []) for (const o of r.orpha) if (o.code === code) return o.name;
  return "";
}

export async function searchErdri(q: ErdriQuery): Promise<ErdriFetch> {
  const { s, fixture } = await current(true);
  if (!s)
    return {
      rows: [],
      countries: [],
      types: [],
      read: 0,
      fixture,
      loading: mem.lastError
        ? `ERDRI could not be read (${mem.lastError}). It is tried again on the next search.`
        : "ERDRI is being read for the first time (one request per registry, about four minutes); search again shortly.",
    };
  return { rows: erdriRows(s.registries, s.ror, withAllNames(q)), ...erdriChoices(s.registries), read: s.registries.length, readAt: s.readAt, fixture };
}

/** Registries per ROR organisation of their holder, for registry mode's cross-reference (never starts a read). */
export async function erdriHoldersByRor(): Promise<Map<string, { holderId: string; names: string[] }>> {
  const { s } = await current(false);
  return s ? erdriByRor(s.registries, s.ror) : new Map();
}

export const ERDRI_SOURCE_LINE = (readAt: string | undefined, fixture: boolean) =>
  `ERDRI.dor, European Directory of Registries on rare diseases (eu-rd-platform.jrc.ec.europa.eu/erdridor), European Commission, Joint Research Centre, © European Union, CC BY 4.0; registry metadata as entered by the registries, selected fields only (changes made). Rare disease names: Orphanet nomenclature, as given in ERDRI. Read on ${
    readAt ? new Date(readAt).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }) : "(not yet read)"
  }${fixture ? " (test fixture, not live data)" : ""}.`;
