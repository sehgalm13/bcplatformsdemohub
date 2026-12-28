import "server-only";
import { readFile } from "node:fs/promises";
import { loadSiteAliases } from "@demo-hub/content";
import { withAllNames } from "./epi-fetch";
import { db } from "./db";
import { readJsonGz, writeJsonGz, RETRY_AFTER_FAILURE_MS } from "./snapshot-io";
import { rorCandidates, retryNoMatches, ROR_RULES } from "./ror";
import { aliasRorForHolder } from "./rwd-model";
import { acceptRorForCustodian, compactHdr, hdrByRor, hdrChoices, hdrHolders, hdrRows, type HdrDataset, type HdrInstitution, type HdrQuery, type HdrRaw, type HdrRow } from "./hdruk-model";
import { shared } from "./shared";

/**
 * The HDR UK Innovation Gateway (healthdatagateway.org, Health Data Research UK) in Site Intelligence's
 * real-world data mode. Its public API (api.healthdatagateway.org, no key; robots.txt allows it) lists
 * active datasets with their metadata. Once a week (on the first search after the copy is a week old, in
 * the background) the server reads the list page by page (about 70 requests of 20 datasets, one at a
 * time, so memory stays low), keeps only the fields `compactHdr` reads (never contact points, people or access text) and
 * stores the copy gzipped in Postgres (`RegistrySnapshot`, source "hdruk"), so restarts do not read it
 * again. Publishers are matched to the team's alias list, then to ROR, in the background. HDR UK's
 * website terms ask for a licence for commercial use of its content; BC Platforms decided to proceed
 * (see CLAUDE.md). With CTGOV_FIXTURE set, the fixture's `hdruk` part (raw datasets) is used and
 * nothing is read.
 */

const SOURCE = "hdruk";
const LIST_URL = "https://api.healthdatagateway.org/api/v2/datasets";
const PER_PAGE = 20;
const REFRESH_MS = 7 * 24 * 60 * 60 * 1000;
const UA = "site-intelligence-tool/1.0 (internal research tool)";

interface HdrState {
  /** The ROR matching rules its "no match" answers were made under (`ROR_RULES`). */
  rorRules?: number;
  datasets: HdrDataset[];
  institutions: Record<string, HdrInstitution>;
  readAt: string;
}

export interface HdrFetch {
  rows: HdrRow[];
  choices: ReturnType<typeof hdrChoices>;
  /** Active datasets in the copy. */
  read: number;
  /** When the copy was read from the Gateway; absent while the first read runs. */
  readAt?: string;
  /** Set while there is no copy yet (first read running or failed). */
  loading?: string;
  fixture: boolean;
}

/** Kept once per server (see shared.ts). */
const mem = shared("hdruk", () => ({
  state: null as HdrState | null,
  refreshing: null as Promise<void> | null,
  lastError: null as string | null,
  failedAt: 0,
}));

async function fromDatabase(): Promise<HdrState | null> {
  const row = await db.registrySnapshot.findUnique({ where: { source: SOURCE } });
  if (!row) return null;
  const s = await readJsonGz<HdrState>(row.data);
  if (retryNoMatches(s, Object.values(s.institutions))) void matchHolders(s).catch((e) => console.error("HDR UK: ROR matching stopped:", e));
  return s;
}

async function save(s: HdrState) {
  const data = await writeJsonGz(s);
  const at = new Date(s.readAt);
  await db.registrySnapshot.upsert({
    where: { source: SOURCE },
    create: { source: SOURCE, fetchedAt: at, records: s.datasets.length, data },
    update: { fetchedAt: at, records: s.datasets.length, data },
  });
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function page(n: number): Promise<{ data: HdrRaw[]; last: number; total: number }> {
  const url = `${LIST_URL}?status=ACTIVE&with_metadata=true&per_page=${PER_PAGE}&page=${n}`;
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(url, { headers: { "user-agent": UA, accept: "application/json" }, signal: AbortSignal.timeout(90_000) });
    if (res.ok) {
      const j = (await res.json()) as { data?: HdrRaw[]; last_page?: number; total?: number };
      return { data: j.data ?? [], last: j.last_page ?? n, total: j.total ?? 0 };
    }
    if (attempt >= 2 || (res.status !== 429 && res.status < 500)) throw new Error(`the Gateway answered ${res.status} on page ${n}`);
    await sleep(5000 * (attempt + 1));
  }
}

/** ROR for publishers: the team's alias list first, then ROR's matching within its rate guard. */
async function matchHolders(s: HdrState) {
  const defs = loadSiteAliases(undefined, process.env.SITE_ALIASES_FILE || undefined).institutions;
  for (const inst of Object.values(s.institutions)) {
    if (inst.ror) continue;
    const m = aliasRorForHolder(defs, inst.name, inst.countries.length ? inst.countries : ["United Kingdom"]);
    if (m) inst.ror = m;
  }
  for (const inst of Object.values(s.institutions).filter((i) => i.ror === undefined)) {
    // Publishers whose datasets name no country are on a UK catalogue: ROR is asked within the UK.
    const countries = inst.countries.length ? inst.countries : ["United Kingdom"];
    try {
      const items = await rorCandidates(`${inst.name.replace(/\(.*?\)/g, " ")}, ${countries[0]}`);
      if (!items) break;
      inst.ror = acceptRorForCustodian(inst, items);
    } catch {
      // Left undefined: tried again after the next read.
    }
  }
  await save(s);
}

async function refresh() {
  const datasets: HdrDataset[] = [];
  let total = 0;
  for (let n = 1, last = 1; n <= last; n++) {
    const p = await page(n);
    last = Math.min(p.last, 200);
    total = p.total;
    for (const r of p.data) {
      const d = compactHdr(r);
      if (d) datasets.push(d);
    }
    await sleep(1000);
  }
  if (datasets.length < 500 || datasets.length < total * 0.9) throw new Error(`only ${datasets.length} of ${total} datasets were read; the previous copy is kept`);
  const prev = mem.state ?? (await fromDatabase());
  const institutions = hdrHolders(datasets);
  for (const [id, inst] of Object.entries(institutions)) if (prev?.institutions[id]?.ror !== undefined) inst.ror = prev.institutions[id].ror;
  const next: HdrState = { rorRules: ROR_RULES, datasets, institutions, readAt: new Date().toISOString() };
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
      console.error("HDR UK Gateway read failed:", mem.lastError);
    })
    .finally(() => {
      mem.refreshing = null;
    });
}

async function fixture(): Promise<HdrState | null> {
  if (!process.env.CTGOV_FIXTURE) return null;
  const data = JSON.parse(await readFile(process.env.CTGOV_FIXTURE, "utf8")) as { hdruk?: { readAt?: string; datasets?: HdrRaw[]; institutions?: Record<string, HdrInstitution> } };
  const datasets = (data.hdruk?.datasets ?? []).map(compactHdr).filter((d): d is HdrDataset => !!d);
  const institutions = hdrHolders(datasets);
  for (const [id, inst] of Object.entries(data.hdruk?.institutions ?? {})) if (institutions[id]) institutions[id].ror = inst.ror;
  return { datasets, institutions, readAt: data.hdruk?.readAt ?? "2026-01-01T00:00:00.000Z" };
}

async function current(start: boolean): Promise<{ s: HdrState | null; fixture: boolean }> {
  const fx = await fixture();
  if (fx) return { s: fx, fixture: true };
  mem.state ??= await fromDatabase();
  if (start && (!mem.state || Date.now() - new Date(mem.state.readAt).getTime() > REFRESH_MS)) startRefresh();
  return { s: mem.state, fixture: false };
}

export async function searchHdr(q: HdrQuery): Promise<HdrFetch> {
  const { s, fixture } = await current(true);
  if (!s)
    return {
      rows: [],
      choices: hdrChoices([]),
      read: 0,
      fixture,
      loading: mem.lastError
        ? `The HDR UK Gateway could not be read (${mem.lastError}). It is tried again on the next search.`
        : "The HDR UK Gateway is being read for the first time (about 1,400 datasets, a minute or two); search again shortly.",
    };
  return { rows: hdrRows(s.datasets, s.institutions, withAllNames(q)), choices: hdrChoices(s.datasets), read: s.datasets.length, readAt: s.readAt, fixture };
}

/** Datasets per ROR organisation of their publisher, for registry mode's cross-reference (never starts a read). */
export async function hdrHoldersByRor(): Promise<Map<string, { holderId: string; names: string[] }>> {
  const { s } = await current(false);
  return s ? hdrByRor(s.datasets, s.institutions) : new Map();
}

export const HDR_SOURCE_LINE = (readAt: string | undefined, fixture: boolean) =>
  `HDR UK Innovation Gateway (healthdatagateway.org), Health Data Research UK; metadata declared by the data custodians. Read from the Gateway's public API on ${
    readAt ? new Date(readAt).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }) : "(not yet read)"
  }${fixture ? " (test fixture, not live data)" : ""}.`;
