import "server-only";
import { readFile } from "node:fs/promises";
import { loadSiteAliases } from "@demo-hub/content";
import { db } from "./db";
import { readJsonGz, writeJsonGz, RETRY_SMALL_MS } from "./snapshot-io";
import { rorCandidates, retryNoMatches, ROR_RULES } from "./ror";
import { aliasRorForHolder } from "./rwd-model";
import { acceptRorForPartner, ehdenByRor, ehdenCountries, ehdenRows, parseEhdenPartners, type EhdenPartner, type EhdenQuery, type EhdenRow } from "./ehden-model";
import type { RorMatch } from "./site-intel-model";
import { shared } from "./shared";

/**
 * EHDEN data partners (www.ehden.eu/datapartners/, EHDEN Foundation) in Site Intelligence's real-world
 * data mode: the institutions EHDEN lists as mapping their data to the OMOP CDM. The page is read once a
 * week (one request; the first search waits for it), parsed by `parseEhdenPartners` (names, countries,
 * regions, websites only) and stored in Postgres (`RegistrySnapshot`, source "ehden"). Partners are
 * matched to the team's alias list, then to ROR, in the background. EHDEN's legal notice limits reuse to
 * personal or non-commercial purposes and forbids reproduction and linking without consent; BC Platforms
 * decided to proceed (see CLAUDE.md). With CTGOV_FIXTURE set, the fixture's `ehden` part (a fictional
 * page) is used and nothing is read.
 */

const SOURCE = "ehden";
export const EHDEN_URL = "https://www.ehden.eu/datapartners/";
const REFRESH_MS = 7 * 24 * 60 * 60 * 1000;
const UA = "site-intelligence-tool/1.0 (internal research tool)";

interface EhdenState {
  /** The ROR matching rules its "no match" answers were made under (`ROR_RULES`). */
  rorRules?: number;
  partners: EhdenPartner[];
  ror: Record<string, RorMatch | null>;
  readAt: string;
}

export interface EhdenFetch {
  rows: EhdenRow[];
  countries: { v: string; n: number }[];
  read: number;
  readAt?: string;
  error?: string;
  fixture: boolean;
}

/** Kept once per server (see shared.ts). */
const mem = shared("ehden", () => ({
  state: null as EhdenState | null,
  refreshing: null as Promise<void> | null,
  lastError: null as string | null,
  failedAt: 0,
}));

async function fromDatabase(): Promise<EhdenState | null> {
  const row = await db.registrySnapshot.findUnique({ where: { source: SOURCE } });
  const s = row ? await readJsonGz<EhdenState>(row.data) : null;
  if (s && retryNoMatches(s, s.ror)) void matchPartners(s).catch((e) => console.error("EHDEN: ROR matching stopped:", e));
  return s;
}

async function save(s: EhdenState) {
  const data = await writeJsonGz(s);
  const at = new Date(s.readAt);
  await db.registrySnapshot.upsert({
    where: { source: SOURCE },
    create: { source: SOURCE, fetchedAt: at, records: s.partners.length, data },
    update: { fetchedAt: at, records: s.partners.length, data },
  });
}

/** ROR for partners: the alias list first, then ROR's matching within its rate guard. */
async function matchPartners(s: EhdenState) {
  const defs = loadSiteAliases(undefined, process.env.SITE_ALIASES_FILE || undefined).institutions;
  for (const p of s.partners) {
    if (s.ror[p.id] !== undefined) continue;
    const a = aliasRorForHolder(defs, p.name, [p.country]);
    if (a) s.ror[p.id] = a;
  }
  for (const p of s.partners.filter((x) => s.ror[x.id] === undefined)) {
    try {
      const items = await rorCandidates(`${p.name.replace(/\(.*?\)/g, " ")}, ${p.country}`);
      if (!items) break;
      s.ror[p.id] = acceptRorForPartner(p, items);
    } catch {
      // Left undefined: tried again after the next read.
    }
  }
  await save(s);
}

async function refresh() {
  const res = await fetch(EHDEN_URL, { headers: { "user-agent": UA, accept: "text/html" }, signal: AbortSignal.timeout(30_000) });
  if (!res.ok) throw new Error(`EHDEN's page answered ${res.status}`);
  const { partners, problems } = parseEhdenPartners(await res.text());
  if (partners.length < 100) throw new Error(`only ${partners.length} partners were found on the page; the previous copy is kept`);
  if (problems.length) console.warn("EHDEN partner page:", problems.join("; "));
  const prev = mem.state ?? (await fromDatabase());
  const ror: Record<string, RorMatch | null> = {};
  for (const p of partners) if (prev?.ror[p.id] !== undefined) ror[p.id] = prev.ror[p.id];
  const next: EhdenState = { rorRules: ROR_RULES, partners, ror, readAt: new Date().toISOString() };
  mem.state = next;
  mem.lastError = null;
  await save(next);
  void matchPartners(next).catch((e) => console.error("EHDEN: ROR matching stopped:", e));
}

/** In the background, never twice at once; after a failure, not again for a while (said on the page). */
function startRefresh(): Promise<void> {
  if (mem.failedAt && Date.now() - mem.failedAt < RETRY_SMALL_MS) return mem.refreshing ?? Promise.resolve();
  mem.refreshing ??= refresh()
    .catch((e) => {
      mem.failedAt = Date.now();
      mem.lastError = e instanceof Error ? e.message : String(e);
      console.error("EHDEN read failed:", mem.lastError);
    })
    .finally(() => {
      mem.refreshing = null;
    });
  return mem.refreshing;
}

async function fixture(): Promise<EhdenState | null> {
  if (!process.env.CTGOV_FIXTURE) return null;
  const data = JSON.parse(await readFile(process.env.CTGOV_FIXTURE, "utf8")) as { ehden?: { readAt?: string; html?: string; ror?: Record<string, RorMatch | null> } };
  return { partners: parseEhdenPartners(data.ehden?.html ?? "").partners, ror: data.ehden?.ror ?? {}, readAt: data.ehden?.readAt ?? "2026-01-01T00:00:00.000Z" };
}

async function current(read: boolean): Promise<{ s: EhdenState | null; fixture: boolean }> {
  const fx = await fixture();
  if (fx) return { s: fx, fixture: true };
  mem.state ??= await fromDatabase();
  if (read) {
    // One request: the very first search waits for it; later ones refresh in the background.
    if (!mem.state) await startRefresh();
    else if (Date.now() - new Date(mem.state.readAt).getTime() > REFRESH_MS) void startRefresh();
  }
  return { s: mem.state, fixture: false };
}

export async function searchEhden(q: EhdenQuery): Promise<EhdenFetch> {
  const { s, fixture } = await current(true);
  if (!s) return { rows: [], countries: [], read: 0, fixture, error: `EHDEN's data partner page could not be read (${mem.lastError ?? "unknown error"}). It is tried again on the next search.` };
  return { rows: ehdenRows(s.partners, s.ror, q), countries: ehdenCountries(s.partners), read: s.partners.length, readAt: s.readAt, fixture };
}

/** Partner names per ROR organisation, for badges in the other views (never starts a read). */
export async function ehdenPartnersByRor(): Promise<Map<string, string[]>> {
  const { s } = await current(false);
  return s ? ehdenByRor(s.partners, s.ror) : new Map();
}

export const EHDEN_SOURCE_LINE = (readAt: string | undefined, fixture: boolean) =>
  `EHDEN Foundation, list of EHDEN data partners (www.ehden.eu/datapartners/), names, countries and regions as listed by EHDEN. Read on ${
    readAt ? new Date(readAt).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }) : "(not yet read)"
  }${fixture ? " (test fixture, not live data)" : ""}.`;
