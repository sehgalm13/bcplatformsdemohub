import "server-only";
import { readFile } from "node:fs/promises";
import { loadSiteAliases } from "@demo-hub/content";
import { withAllNames } from "./epi-fetch";
import { db } from "./db";
import { readJsonGz, writeJsonGz, RETRY_SMALL_MS } from "./snapshot-io";
import { rorById, rorCandidates, retryNoMatches, ROR_RULES } from "./ror";
import { aliasRorForHolder } from "./rwd-model";
import { acceptRorForHriHolder, compactHri, hriAccessChoices, hriByRor, hriHolders, hriRows, type HriDataset, type HriQuery, type HriRaw, type HriRow } from "./hri-model";
import type { RorMatch } from "./site-intel-model";
import { shared } from "./shared";

/**
 * The Health-RI national health data catalogue of the Netherlands (catalogus.healthdata.nl) in Site
 * Intelligence's real-world data mode. Its web app calls a public discovery API at api.healthdata.nl
 * (`POST /discovery/api/v1/datasets/search`, no key; not a documented API, so it can change). Read once a
 * week in the background, 100 rows a page (about 8 requests, under 10 s); the first search waits for it.
 * `compactHri` keeps the allowlisted fields only (never contacts, emails or a person named as publisher)
 * and the copy is stored in Postgres (`RegistrySnapshot`, source "health-ri"). Holders with a ROR ID in
 * the catalogue take that organisation; others are matched to the alias list, then ROR, in the
 * background. With CTGOV_FIXTURE set, the fixture's `hri` part is used and nothing is read.
 */

const SOURCE = "health-ri";
const API = "https://api.healthdata.nl/discovery/api/v1/datasets/search";
const REFRESH_MS = 7 * 24 * 60 * 60 * 1000;
const PAGE = 100;
const UA = "site-intelligence-tool/1.0 (internal research tool)";

interface HriState {
  /** The ROR matching rules its "no match" answers were made under (`ROR_RULES`). */
  rorRules?: number;
  datasets: HriDataset[];
  ror: Record<string, RorMatch | null>;
  readAt: string;
}

export interface HriFetch {
  rows: HriRow[];
  access: { v: string; n: number }[];
  read: number;
  readAt?: string;
  error?: string;
  fixture: boolean;
}

/** Kept once per server (see shared.ts). */
const mem = shared("hri", () => ({
  state: null as HriState | null,
  refreshing: null as Promise<void> | null,
  lastError: null as string | null,
  failedAt: 0,
}));

async function fromDatabase(): Promise<HriState | null> {
  const row = await db.registrySnapshot.findUnique({ where: { source: SOURCE } });
  const s = row ? await readJsonGz<HriState>(row.data) : null;
  if (s && retryNoMatches(s, s.ror)) void matchHolders(s).catch((e) => console.error("Health-RI: ROR matching stopped:", e));
  return s;
}

async function save(s: HriState) {
  const data = await writeJsonGz(s);
  const at = new Date(s.readAt);
  await db.registrySnapshot.upsert({
    where: { source: SOURCE },
    create: { source: SOURCE, fetchedAt: at, records: s.datasets.length, data },
    update: { fetchedAt: at, records: s.datasets.length, data },
  });
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function page(start: number): Promise<{ count: number; results: HriRaw[] }> {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(API, {
      method: "POST",
      headers: { "user-agent": UA, accept: "application/json", "content-type": "application/json", "accept-language": "en" },
      body: JSON.stringify({ query: "", start, rows: PAGE, sort: "metadata_modified desc", facets: [] }),
      signal: AbortSignal.timeout(60_000),
    });
    if (res.ok) {
      const body = (await res.json()) as { count?: number; results?: HriRaw[] };
      return { count: body.count ?? 0, results: Array.isArray(body.results) ? body.results : [] };
    }
    if (attempt >= 2 || (res.status !== 429 && res.status < 500)) throw new Error(`the Health-RI catalogue answered ${res.status}`);
    await sleep(5000 * (attempt + 1));
  }
}

/** ROR for holders: the catalogue's own ROR ID, else the alias list, else ROR's matching (Netherlands). */
async function matchHolders(s: HriState) {
  const defs = loadSiteAliases(undefined, process.env.SITE_ALIASES_FILE || undefined).institutions;
  for (const h of hriHolders(s.datasets)) {
    if (s.ror[h.id] !== undefined) continue;
    try {
      if (h.ror) {
        const m = await rorById(h.ror);
        if (m) s.ror[h.id] = m;
        continue;
      }
      const a = aliasRorForHolder(defs, h.name, ["Netherlands"]);
      if (a) {
        s.ror[h.id] = a;
        continue;
      }
      const items = await rorCandidates(`${h.name.replace(/\(.*?\)/g, " ")}, Netherlands`);
      if (!items) break;
      s.ror[h.id] = acceptRorForHriHolder(h, items);
    } catch {
      // Left undefined: tried again after the next read.
    }
  }
  await save(s);
}

async function refresh() {
  const raw: HriRaw[] = [];
  let count = 0;
  for (let start = 0; start < 10_000; start += PAGE) {
    const p = await page(start);
    count = p.count;
    raw.push(...p.results);
    if (!p.results.length || raw.length >= count) break;
    await sleep(500);
  }
  const datasets = raw.map(compactHri).filter((d): d is HriDataset => !!d);
  if (datasets.length < 300 || datasets.length < count * 0.9) throw new Error(`only ${datasets.length} of ${count} datasets were read; the previous copy is kept`);
  const prev = mem.state ?? (await fromDatabase());
  const ror: Record<string, RorMatch | null> = {};
  for (const h of hriHolders(datasets)) if (prev?.ror[h.id] !== undefined) ror[h.id] = prev.ror[h.id];
  const next: HriState = { rorRules: ROR_RULES, datasets, ror, readAt: new Date().toISOString() };
  mem.state = next;
  mem.lastError = null;
  await save(next);
  void matchHolders(next).catch((e) => console.error("Health-RI: ROR matching stopped:", e));
}

/** In the background, never twice at once; after a failure, not again for a while (said on the page). */
function startRefresh(): Promise<void> {
  if (mem.failedAt && Date.now() - mem.failedAt < RETRY_SMALL_MS) return mem.refreshing ?? Promise.resolve();
  mem.refreshing ??= refresh()
    .catch((e) => {
      mem.failedAt = Date.now();
      mem.lastError = e instanceof Error ? e.message : String(e);
      console.error("Health-RI read failed:", mem.lastError);
    })
    .finally(() => {
      mem.refreshing = null;
    });
  return mem.refreshing;
}

async function fixture(): Promise<HriState | null> {
  if (!process.env.CTGOV_FIXTURE) return null;
  const data = JSON.parse(await readFile(process.env.CTGOV_FIXTURE, "utf8")) as { hri?: { readAt?: string; results?: HriRaw[]; ror?: Record<string, RorMatch | null> } };
  return {
    datasets: (data.hri?.results ?? []).map(compactHri).filter((d): d is HriDataset => !!d),
    ror: data.hri?.ror ?? {},
    readAt: data.hri?.readAt ?? "2026-01-01T00:00:00.000Z",
  };
}

async function current(read: boolean): Promise<{ s: HriState | null; fixture: boolean }> {
  const fx = await fixture();
  if (fx) return { s: fx, fixture: true };
  mem.state ??= await fromDatabase();
  if (read) {
    if (!mem.state) await startRefresh();
    else if (Date.now() - new Date(mem.state.readAt).getTime() > REFRESH_MS) void startRefresh();
  }
  return { s: mem.state, fixture: false };
}

export async function searchHri(q: HriQuery): Promise<HriFetch> {
  const { s, fixture } = await current(true);
  if (!s) return { rows: [], access: [], read: 0, fixture, error: `The Health-RI catalogue could not be read (${mem.lastError ?? "unknown error"}). It is tried again on the next search.` };
  return { rows: hriRows(s.datasets, s.ror, withAllNames(q)), access: hriAccessChoices(s.datasets), read: s.datasets.length, readAt: s.readAt, fixture };
}

/** Datasets per ROR organisation of their holder, for registry mode's cross-reference (never starts a read). */
export async function hriHoldersByRor(): Promise<Map<string, { holderId: string; names: string[] }>> {
  const { s } = await current(false);
  return s ? hriByRor(s.datasets, s.ror) : new Map();
}

export const HRI_SOURCE_LINE = (readAt: string | undefined, fixture: boolean) =>
  `Health-RI, national health data catalogue of the Netherlands (catalogus.healthdata.nl), metadata as declared by the data holders; people named as publishers are not shown. Read on ${
    readAt ? new Date(readAt).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }) : "(not yet read)"
  }${fixture ? " (test fixture, not live data)" : ""}.`;
