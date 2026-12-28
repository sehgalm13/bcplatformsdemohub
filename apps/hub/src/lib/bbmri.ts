import "server-only";
import { readFile } from "node:fs/promises";
import { loadSiteAliases } from "@demo-hub/content";
import { withAllNames } from "./epi-fetch";
import { db } from "./db";
import { readJsonGz, writeJsonGz, RETRY_AFTER_FAILURE_MS } from "./snapshot-io";
import { rorCandidates, retryNoMatches, ROR_RULES } from "./ror";
import { aliasRorForHolder } from "./rwd-model";
import { acceptRorForBiobank, bbmriBiobanks, bbmriByRor, bbmriChoices, bbmriRows, compactBbmri, type BbmriCollection, type BbmriQuery, type BbmriRaw, type BbmriRow } from "./bbmri-model";
import type { RorMatch } from "./site-intel-model";
import { shared } from "./shared";

/**
 * The BBMRI-ERIC Directory (directory.bbmri-eric.eu) in Site Intelligence's real-world data mode: sample
 * collections of European biobanks. Its public GraphQL API (`/ERIC/directory/graphql`, no key;
 * robots.txt allows everything) is read once a week, on the first search after the copy is a week old,
 * in the background: about 12 requests of 500 collections (about 20 MB, under half a minute). Only the
 * fields in `QUERY` are asked for (never `head` or `contact`, the people); `compactBbmri` keeps the
 * tool's fields and the copy is stored in Postgres (`RegistrySnapshot`, source "bbmri"). Biobanks are
 * matched to the alias list, then ROR. No reuse terms are stated for the Directory's content; ICD-10
 * terms are © WHO (non-commercial research licence), so the page shows codes only (see CLAUDE.md). With
 * CTGOV_FIXTURE set, the fixture's `bbmri` part (fictional collections) is used and nothing is read.
 */

const SOURCE = "bbmri";
const GRAPHQL = "https://directory.bbmri-eric.eu/ERIC/directory/graphql";
const PAGE = 500;
const REFRESH_MS = 7 * 24 * 60 * 60 * 1000;
const UA = "site-intelligence-tool/1.0 (internal research tool)";
/** The fields read: never `head` or `contact` (people). */
const QUERY = `query($limit: Int, $offset: Int) { Collections(limit: $limit, offset: $offset) {
  id name acronym description withdrawn parent_collection { id name } country { label } size number_of_donors
  type { label } data_categories { label } materials { label } diagnosis_available { code label }
  age_low age_high age_unit { label } collaboration_commercial combined_quality { label } keywords timestamp modified
  biobank { id name acronym location url juridical_person collaboration_commercial withdrawn } } }`;

interface BbmriState {
  /** The ROR matching rules its "no match" answers were made under (`ROR_RULES`). */
  rorRules?: number;
  collections: BbmriCollection[];
  ror: Record<string, RorMatch | null>;
  readAt: string;
}

export interface BbmriFetch {
  rows: BbmriRow[];
  choices: ReturnType<typeof bbmriChoices>;
  read: number;
  biobanks: number;
  readAt?: string;
  loading?: string;
  fixture: boolean;
}

/** Kept once per server (see shared.ts). */
const mem = shared("bbmri", () => ({
  state: null as BbmriState | null,
  refreshing: null as Promise<void> | null,
  lastError: null as string | null,
  failedAt: 0,
}));

async function fromDatabase(): Promise<BbmriState | null> {
  const row = await db.registrySnapshot.findUnique({ where: { source: SOURCE } });
  const s = row ? await readJsonGz<BbmriState>(row.data) : null;
  if (s && retryNoMatches(s, s.ror)) void matchBiobanks(s).catch((e) => console.error("BBMRI-ERIC: ROR matching stopped:", e));
  return s;
}

async function save(s: BbmriState) {
  const data = await writeJsonGz(s);
  const at = new Date(s.readAt);
  await db.registrySnapshot.upsert({
    where: { source: SOURCE },
    create: { source: SOURCE, fetchedAt: at, records: s.collections.length, data },
    update: { fetchedAt: at, records: s.collections.length, data },
  });
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function page(offset: number): Promise<BbmriRaw[]> {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(GRAPHQL, {
      method: "POST",
      headers: { "user-agent": UA, accept: "application/json", "content-type": "application/json" },
      body: JSON.stringify({ query: QUERY, variables: { limit: PAGE, offset } }),
      signal: AbortSignal.timeout(120_000),
    });
    if (res.ok) {
      const j = (await res.json()) as { data?: { Collections?: BbmriRaw[] | null }; errors?: { message?: string }[] };
      if (j.errors?.length) throw new Error(`the Directory answered: ${j.errors[0].message ?? "error"}`);
      return j.data?.Collections ?? [];
    }
    if (attempt >= 2 || (res.status !== 429 && res.status < 500)) throw new Error(`the Directory answered ${res.status}`);
    await sleep(5000 * (attempt + 1));
  }
}

/** ROR for biobanks: the alias list first (by legal entity or name), then ROR. */
async function matchBiobanks(s: BbmriState) {
  const defs = loadSiteAliases(undefined, process.env.SITE_ALIASES_FILE || undefined).institutions;
  for (const b of bbmriBiobanks(s.collections)) {
    if (s.ror[b.id] !== undefined) continue;
    const a = aliasRorForHolder(defs, b.juridical || b.name, [b.country]) ?? aliasRorForHolder(defs, b.name, [b.country]);
    if (a) {
      s.ror[b.id] = a;
      continue;
    }
    try {
      const items = await rorCandidates(`${(b.juridical || b.name).replace(/\(.*?\)/g, " ")}, ${b.city ? `${b.city}, ` : ""}${b.country}`);
      if (!items) break;
      s.ror[b.id] = acceptRorForBiobank(b, items);
    } catch {
      // Left undefined: tried again after the next read.
    }
  }
  await save(s);
}

async function refresh() {
  const collections: BbmriCollection[] = [];
  let read = 0;
  for (let offset = 0; offset < 50_000; offset += PAGE) {
    const rows = await page(offset);
    read += rows.length;
    for (const r of rows) {
      const c = compactBbmri(r);
      if (c) collections.push(c);
    }
    if (rows.length < PAGE) break;
    await sleep(1000);
  }
  if (collections.length < 1000) throw new Error(`only ${collections.length} active collections of ${read} were read; the previous copy is kept`);
  const prev = mem.state ?? (await fromDatabase());
  const ror: Record<string, RorMatch | null> = {};
  for (const b of bbmriBiobanks(collections)) if (prev?.ror[b.id] !== undefined) ror[b.id] = prev.ror[b.id];
  const next: BbmriState = { rorRules: ROR_RULES, collections, ror, readAt: new Date().toISOString() };
  mem.state = next;
  mem.lastError = null;
  await save(next);
  await matchBiobanks(next);
}

/** In the background, never twice at once; after a failure, not again for a while (said on the page). */
function startRefresh() {
  if (mem.failedAt && Date.now() - mem.failedAt < RETRY_AFTER_FAILURE_MS) return;
  mem.refreshing ??= refresh()
    .catch((e) => {
      mem.failedAt = Date.now();
      mem.lastError = e instanceof Error ? e.message : String(e);
      console.error("BBMRI-ERIC Directory read failed:", mem.lastError);
    })
    .finally(() => {
      mem.refreshing = null;
    });
}

async function fixture(): Promise<BbmriState | null> {
  if (!process.env.CTGOV_FIXTURE) return null;
  const data = JSON.parse(await readFile(process.env.CTGOV_FIXTURE, "utf8")) as { bbmri?: { readAt?: string; collections?: BbmriRaw[]; ror?: Record<string, RorMatch | null> } };
  const collections = (data.bbmri?.collections ?? []).map(compactBbmri).filter((c): c is BbmriCollection => !!c);
  return { collections, ror: data.bbmri?.ror ?? {}, readAt: data.bbmri?.readAt ?? "2026-01-01T00:00:00.000Z" };
}

async function current(read: boolean): Promise<{ s: BbmriState | null; fixture: boolean }> {
  const fx = await fixture();
  if (fx) return { s: fx, fixture: true };
  mem.state ??= await fromDatabase();
  if (read && (!mem.state || Date.now() - new Date(mem.state.readAt).getTime() > REFRESH_MS)) startRefresh();
  return { s: mem.state, fixture: false };
}

export async function searchBbmri(q: BbmriQuery): Promise<BbmriFetch> {
  const { s, fixture } = await current(true);
  if (!s)
    return {
      rows: [],
      choices: bbmriChoices([]),
      read: 0,
      biobanks: 0,
      fixture,
      loading: mem.lastError
        ? `The BBMRI-ERIC Directory could not be read (${mem.lastError}). It is tried again on the next search.`
        : "The BBMRI-ERIC Directory is being read for the first time (about 6,000 collections, under a minute); search again shortly.",
    };
  return { rows: bbmriRows(s.collections, s.ror, withAllNames(q)), choices: bbmriChoices(s.collections), read: s.collections.length, biobanks: bbmriBiobanks(s.collections).length, readAt: s.readAt, fixture };
}

/** Collections per ROR organisation of their biobank, for registry mode's cross-reference (never starts a read). */
export async function bbmriBiobanksByRor(): Promise<Map<string, { biobankId: string; names: string[] }>> {
  const { s } = await current(false);
  return s ? bbmriByRor(s.collections, s.ror) : new Map();
}

export const BBMRI_SOURCE_LINE = (readAt: string | undefined, fixture: boolean) =>
  `BBMRI-ERIC Directory (directory.bbmri-eric.eu), BBMRI-ERIC; metadata declared by the biobanks through their national nodes. Read from the Directory's public API on ${
    readAt ? new Date(readAt).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }) : "(not yet read)"
  }${fixture ? " (test fixture, not live data)" : ""}. ICD-10 codes © World Health Organization.`;
