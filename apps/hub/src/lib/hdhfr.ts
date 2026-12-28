import "server-only";
import { readFile } from "node:fs/promises";
import { loadSiteAliases } from "@demo-hub/content";
import { withAllNames } from "./epi-fetch";
import { db } from "./db";
import { readJsonGz, writeJsonGz, RETRY_AFTER_FAILURE_MS } from "./snapshot-io";
import { rorCandidates, retryNoMatches, ROR_RULES } from "./ror";
import { aliasRorForHolder } from "./rwd-model";
import { acceptRorForHdhHolder, compactHdh, hdhByRor, hdhHolders, hdhRows, type HdhDataset, type HdhQuery, type HdhRaw, type HdhRow } from "./hdhfr-model";
import type { RorMatch } from "./site-intel-model";
import { shared } from "./shared";

/**
 * The French national health data metadata catalogue (Catalogue national de métadonnées, Health Data
 * Hub, catalogue-metadonnees.health-data-hub.fr) in Site Intelligence's real-world data mode. Its web app
 * reads a public API (api.catalogue-metadonnees.health-data-hub.fr): a search (`/form/search/public/`,
 * POST, at most 100 a page) and each dataset's full public record (`/form/datasets/<id>/full/public`).
 * Once a week (on the first search after the copy is a week old, in the background) the server reads the
 * list and every record, one request at a time, keeps only `compactHdh` fields (never contacts or emails,
 * never a person's name) and stores the copy in Postgres (`RegistrySnapshot`, source "hdh-fr"). Holders
 * are matched to the alias list, then ROR. The catalogue's legal notice allows reuse, commercial
 * included, with the exact source and after informing the Health Data Hub (see CLAUDE.md). With
 * CTGOV_FIXTURE set, the fixture's `hdhfr` part (fictional full records) is used and nothing is read.
 */

const SOURCE = "hdh-fr";
const API = "https://api.catalogue-metadonnees.health-data-hub.fr";
const REFRESH_MS = 7 * 24 * 60 * 60 * 1000;
const UA = "site-intelligence-tool/1.0 (internal research tool)";

interface HdhState {
  /** The ROR matching rules its "no match" answers were made under (`ROR_RULES`). */
  rorRules?: number;
  datasets: HdhDataset[];
  ror: Record<string, RorMatch | null>;
  readAt: string;
}

export interface HdhFetch {
  rows: HdhRow[];
  read: number;
  readAt?: string;
  loading?: string;
  fixture: boolean;
}

/** Kept once per server (see shared.ts). */
const mem = shared("hdhfr", () => ({
  state: null as HdhState | null,
  refreshing: null as Promise<void> | null,
  lastError: null as string | null,
  failedAt: 0,
}));

async function fromDatabase(): Promise<HdhState | null> {
  const row = await db.registrySnapshot.findUnique({ where: { source: SOURCE } });
  const s = row ? await readJsonGz<HdhState>(row.data) : null;
  if (s && retryNoMatches(s, s.ror)) void matchHolders(s).catch((e) => console.error("French catalogue: ROR matching stopped:", e));
  return s;
}

async function save(s: HdhState) {
  const data = await writeJsonGz(s);
  const at = new Date(s.readAt);
  await db.registrySnapshot.upsert({
    where: { source: SOURCE },
    create: { source: SOURCE, fetchedAt: at, records: s.datasets.length, data },
    update: { fetchedAt: at, records: s.datasets.length, data },
  });
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function api<T>(path: string, body?: unknown): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(`${API}${path}`, {
      method: body === undefined ? "GET" : "POST",
      headers: { "user-agent": UA, accept: "application/json", ...(body === undefined ? {} : { "content-type": "application/json" }) },
      body: body === undefined ? undefined : JSON.stringify(body),
      redirect: "follow",
      signal: AbortSignal.timeout(90_000),
    });
    if (res.ok) return (await res.json()) as T;
    if (attempt >= 2 || (res.status !== 429 && res.status < 500)) throw new Error(`the catalogue answered ${res.status} on ${path.split("?")[0]}`);
    await sleep(5000 * (attempt + 1));
  }
}

/** ROR for holders: the alias list first, then ROR (website, or every word of the name), in France. */
async function matchHolders(s: HdhState) {
  const defs = loadSiteAliases(undefined, process.env.SITE_ALIASES_FILE || undefined).institutions;
  for (const h of hdhHolders(s.datasets)) {
    if (s.ror[h.id] !== undefined) continue;
    const a = aliasRorForHolder(defs, h.name, ["France"]);
    if (a) {
      s.ror[h.id] = a;
      continue;
    }
    try {
      const items = await rorCandidates(`${h.name.replace(/\(.*?\)/g, " ")}, France`);
      if (!items) break;
      s.ror[h.id] = acceptRorForHdhHolder(h, items);
    } catch {
      // Left undefined: tried again after the next read.
    }
  }
  await save(s);
}

async function refresh() {
  const ids: string[] = [];
  let total = 0;
  for (let offset = 0; offset < 5000; offset += 100) {
    const page = await api<{ datasets?: { id?: string }[]; total_count?: number }>(`/form/search/public/?limit=100&offset=${offset}`, { filters: {} });
    total = page.total_count ?? 0;
    for (const d of page.datasets ?? []) if (d.id) ids.push(d.id);
    if (!page.datasets?.length || ids.length >= total) break;
    await sleep(1000);
  }
  const datasets: HdhDataset[] = [];
  for (const id of ids) {
    try {
      const d = compactHdh(await api<HdhRaw>(`/form/datasets/${encodeURIComponent(id)}/full/public/`));
      if (d) datasets.push(d);
    } catch (e) {
      console.warn("French catalogue: a record could not be read:", e instanceof Error ? e.message : e);
    }
    await sleep(1000);
  }
  if (!datasets.length || datasets.length < total * 0.8) throw new Error(`only ${datasets.length} of ${total} records were read; the previous copy is kept`);
  const prev = mem.state ?? (await fromDatabase());
  const ror: Record<string, RorMatch | null> = {};
  for (const h of hdhHolders(datasets)) if (prev?.ror[h.id] !== undefined) ror[h.id] = prev.ror[h.id];
  const next: HdhState = { rorRules: ROR_RULES, datasets, ror, readAt: new Date().toISOString() };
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
      console.error("French catalogue read failed:", mem.lastError);
    })
    .finally(() => {
      mem.refreshing = null;
    });
}

async function fixture(): Promise<HdhState | null> {
  if (!process.env.CTGOV_FIXTURE) return null;
  const data = JSON.parse(await readFile(process.env.CTGOV_FIXTURE, "utf8")) as { hdhfr?: { readAt?: string; records?: HdhRaw[]; ror?: Record<string, RorMatch | null> } };
  const datasets = (data.hdhfr?.records ?? []).map(compactHdh).filter((d): d is HdhDataset => !!d);
  return { datasets, ror: data.hdhfr?.ror ?? {}, readAt: data.hdhfr?.readAt ?? "2026-01-01T00:00:00.000Z" };
}

async function current(read: boolean): Promise<{ s: HdhState | null; fixture: boolean }> {
  const fx = await fixture();
  if (fx) return { s: fx, fixture: true };
  mem.state ??= await fromDatabase();
  if (read && (!mem.state || Date.now() - new Date(mem.state.readAt).getTime() > REFRESH_MS)) startRefresh();
  return { s: mem.state, fixture: false };
}

export async function searchHdh(q: HdhQuery): Promise<HdhFetch> {
  const { s, fixture } = await current(true);
  if (!s)
    return {
      rows: [],
      read: 0,
      fixture,
      loading: mem.lastError
        ? `The French national catalogue could not be read (${mem.lastError}). It is tried again on the next search.`
        : "The French national catalogue is being read for the first time (one request per dataset, a minute or two); search again shortly.",
    };
  return { rows: hdhRows(s.datasets, s.ror, withAllNames(q)), read: s.datasets.length, readAt: s.readAt, fixture };
}

/** Datasets per ROR organisation of their holder, for registry mode's cross-reference (never starts a read). */
export async function hdhHoldersByRor(): Promise<Map<string, { holderId: string; names: string[] }>> {
  const { s } = await current(false);
  return s ? hdhByRor(s.datasets, s.ror) : new Map();
}

/** The exact source the catalogue's legal notice asks for: author, title, publisher, update date, address. */
export const HDH_SOURCE_LINE = (readAt: string | undefined, fixture: boolean) =>
  `Health Data Hub, Catalogue national de métadonnées (Catalogue des données de santé), Health Data Hub (Plateforme des données de santé), read on ${
    readAt ? new Date(readAt).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }) : "(not yet read)"
  }, https://catalogue-metadonnees.health-data-hub.fr/; metadata declared by the data controllers${fixture ? " (test fixture, not live data)" : ""}.`;
