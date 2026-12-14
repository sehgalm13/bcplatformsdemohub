import "server-only";
import { readFile } from "node:fs/promises";
import { gunzipSync, gzipSync } from "node:zlib";
import { db } from "./db";
import { rorCandidates } from "./ror";
import { readXlsx } from "./xlsx-lite";
import { statSync } from "node:fs";
import path from "node:path";
import { findRepoRoot, loadSiteAliases } from "@demo-hub/content";
import {
  acceptRorForInstitution,
  aliasRorForHolder,
  emaToRead,
  fromEmaExport,
  holdersFromSources,
  parseEmaHeader,
  parseEmaInstitution,
  parseEmaSitemap,
  parseEmaSource,
  rwdRows,
  rwdTypes,
  sourcesByRor,
  type EmaInstitution,
  type EmaSource,
  type RwdQuery,
  type RwdRow,
} from "./rwd-model";

/**
 * Reader for the HMA-EMA Catalogue of real-world data sources (catalogues.ema.europa.eu, European
 * Medicines Agency). Its use in Site Intelligence was confirmed by BC Platforms. The catalogue has no
 * API and its search (with the CSV export) is closed to automated readers by robots.txt, so the tool
 * reads the pages robots.txt allows: the sitemap, each human data source's four tabs and its data
 * holder's institution page, one request at a time with READ_GAP_MS between requests (the server
 * answers faster requests with 429). Only the fields in `EMA_FIELDS` are kept: never contact details
 * or free-text descriptions. Progress is stored in Postgres (`RegistrySnapshot`, source "ema-rwd")
 * every few sources, so a restart resumes where it stopped; later runs read only pages whose sitemap
 * date changed. Data holders are matched to ROR by name, country and website. With CTGOV_FIXTURE set,
 * the fixture's `emaRwd` part is used and nothing is fetched.
 */

const BASE = "https://catalogues.ema.europa.eu";
const SOURCE = "ema-rwd";
const UA = "site-intelligence-tool/1.0 (internal research tool)";
/** Starting gap between requests; each 429 adds a second, up to MAX_GAP_MS (the server allows about 20 requests a minute). */
const READ_GAP_MS = 4000;
const MAX_GAP_MS = 10_000;
const SITEMAP_EVERY_MS = 24 * 60 * 60 * 1000;
const SAVE_EVERY = 10;
const TIMEOUT_MS = 40_000;

interface Skipped {
  id: string;
  skip: "veterinary" | "unreadable" | "not-in-export";
  lastmod: string;
}
interface EmaState {
  sitemapAt: string;
  listed: { id: string; lastmod: string }[];
  sources: Record<string, EmaSource | Skipped>;
  institutions: Record<string, EmaInstitution>;
  lastError?: string;
  /** When an admin last loaded the catalogue's own export, and how many sources it held. */
  importedAt?: string;
  imported?: number;
  /** When data holders were last checked against the alias list (they are again when the list changes). */
  aliasCheckedAt?: string;
}

export interface RwdFetch {
  /** When the catalogue's export was last loaded, and how many sources it held. */
  importedAt?: string;
  imported?: number;
  rows: RwdRow[];
  types: { type: string; n: number }[];
  /** Human data sources read so far, and data sources the sitemap lists (human and veterinary). */
  read: number;
  listed: number;
  /** Sources still to read in this pass; 0 when the copy is complete. */
  pending: number;
  reading: boolean;
  readAt: string;
  error?: string;
  fixture: boolean;
}

let state: EmaState | null = null;
let running: Promise<void> | null = null;
let lastRequest = 0;
let gap = READ_GAP_MS;

const isSource = (x: EmaSource | Skipped | undefined): x is EmaSource => !!x && !("skip" in x);

async function loadState(): Promise<EmaState> {
  if (state) return state;
  const row = await db.registrySnapshot.findUnique({ where: { source: SOURCE } });
  state = row ? (JSON.parse(gunzipSync(Buffer.from(row.data)).toString("utf8")) as EmaState) : { sitemapAt: "", listed: [], sources: {}, institutions: {} };
  return state;
}

async function saveState(s: EmaState) {
  const data = gzipSync(Buffer.from(JSON.stringify(s), "utf8"));
  const records = Object.values(s.sources).filter(isSource).length;
  const at = new Date();
  await db.registrySnapshot.upsert({ where: { source: SOURCE }, create: { source: SOURCE, fetchedAt: at, records, data }, update: { fetchedAt: at, records, data } });
}

class RateLimited extends Error {}

/** One polite request: waits READ_GAP_MS since the last one; a 429 (or EMA's "Sorry" page) waits a minute and tries again twice. */
async function get(path: string, redirect: RequestRedirect = "follow"): Promise<Response & { body_text: string }> {
  for (let attempt = 0; attempt < 3; attempt++) {
    const wait = lastRequest + gap - Date.now();
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    lastRequest = Date.now();
    const res = await fetch(`${BASE}${path}`, { headers: { "user-agent": UA }, redirect, signal: AbortSignal.timeout(TIMEOUT_MS), cache: "no-store" });
    const body = res.status >= 300 && res.status < 400 ? "" : await res.text();
    if (res.status === 429 || /<title>Sorry - \d+/.test(body)) {
      gap = Math.min(gap + 1000, MAX_GAP_MS);
      console.warn(`EMA catalogue: 429 on ${path}; waiting ${60 * (attempt + 1)} s, then one request every ${gap / 1000} s`);
      await new Promise((r) => setTimeout(r, 60_000 * (attempt + 1)));
      continue;
    }
    return Object.assign(res, { body_text: body });
  }
  throw new RateLimited("The EMA catalogue asked to slow down (429); reading continues later.");
}

async function readSitemap(): Promise<{ id: string; lastmod: string }[]> {
  const index = (await get("/sitemap.xml")).body_text;
  const pages = [...index.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1].replace(BASE, ""));
  const out: { id: string; lastmod: string }[] = [];
  for (const p of pages.length ? pages : ["/sitemap.xml"]) out.push(...parseEmaSitemap((await get(p)).body_text));
  return out;
}

async function readSource(id: string, lastmod: string, knownNode: string): Promise<EmaSource | Skipped> {
  // A source read before keeps its page number, which saves the redirect request.
  const first = knownNode ? null : await get(`/data-source/${id}`, "manual");
  let node = knownNode || ((first?.headers.get("location") ?? "").match(/\/node\/(\d+)\//)?.[1] ?? "");
  let admin = "";
  if (!node && first) {
    // Served directly (veterinary entries are single pages): decide from its badges.
    const page = first.body_text;
    if (parseEmaHeader(page).domain === "Veterinary") return { id, skip: "veterinary", lastmod };
    node = page.match(/\/node\/(\d+)\/administrative-details/)?.[1] ?? "";
    admin = page;
    if (!node) return { id, skip: "unreadable", lastmod };
  }
  if (!admin) admin = (await get(`/node/${node}/administrative-details`)).body_text;
  if (parseEmaHeader(admin).domain === "Veterinary") return { id, skip: "veterinary", lastmod };
  const elements = (await get(`/node/${node}/data-elements-collected`)).body_text;
  const quantitative = (await get(`/node/${node}/quantitative-descriptors`)).body_text;
  const flows = (await get(`/node/${node}/data-flows-and-management`)).body_text;
  return parseEmaSource({ admin, elements, quantitative, flows }, { id, node, lastmod }) ?? { id, skip: "unreadable", lastmod };
}

async function readInstitution(id: string): Promise<EmaInstitution | null> {
  const inst = parseEmaInstitution((await get(`/institution/${id}`)).body_text, id);
  if (!inst) return null;
  try {
    const items = await rorCandidates(`${inst.name.replace(/\(.*?\)/g, " ")}, ${inst.countries[0] ?? ""}`);
    inst.ror = items ? acceptRorForInstitution(inst, items) : undefined;
  } catch {
    inst.ror = undefined;
  }
  return inst;
}

/** One pass: the sitemap when it is a day old, then every new or changed data source and its holder. */
async function crawl() {
  const s = await loadState();
  try {
    if (!s.sitemapAt || Date.now() - Date.parse(s.sitemapAt) > SITEMAP_EVERY_MS) {
      s.listed = await readSitemap();
      s.sitemapAt = new Date().toISOString();
      const ids = new Set(s.listed.map((l) => l.id));
      for (const id of Object.keys(s.sources)) if (!ids.has(id)) delete s.sources[id];
      await saveState(s);
    }
    // After an import, entries the export did not hold and that have not changed since are not human
    // data sources (veterinary or unpublished): no need to read their pages.
    if (s.importedAt) {
      const day = s.importedAt.slice(0, 10);
      for (const l of s.listed) if (!s.sources[l.id] && l.lastmod.slice(0, 10) <= day) s.sources[l.id] = { id: l.id, skip: "not-in-export", lastmod: l.lastmod };
    }
    let n = 0;
    for (const id of emaToRead(s.listed, s.sources)) {
      const lastmod = s.listed.find((l) => l.id === id)?.lastmod ?? "";
      const prev = s.sources[id];
      const rec = await readSource(id, lastmod, isSource(prev) ? prev.node : "");
      s.sources[id] = rec;
      if (isSource(rec) && rec.holderId && !s.institutions[rec.holderId]) {
        const inst = await readInstitution(rec.holderId);
        if (inst) s.institutions[rec.holderId] = inst;
      }
      if (++n % SAVE_EVERY === 0) await saveState(s);
    }
    delete s.lastError;
    await saveState(s);
  } catch (e) {
    s.lastError = e instanceof Error ? e.message : String(e);
    console.error("EMA catalogue reading stopped:", s.lastError);
    await saveState(s).catch(() => {});
  }
}

let matching: Promise<void> | null = null;
/** Changes when the alias list file changes (its modification time), so holders are checked against a new list. */
function aliasListStamp(): string {
  try {
    const file = process.env.SITE_ALIASES_FILE || path.join(findRepoRoot(), "content", "sites", "aliases.yaml");
    return statSync(file).mtime.toISOString();
  } catch {
    return "";
  }
}
/** ROR for data holders not yet looked up (name-keyed holders from the export), a few at a time within ROR's guard. */
async function matchHolders() {
  const s = await loadState();
  // The team's alias list first (curated, no requests), for every holder without a ROR organisation yet.
  const defs = loadSiteAliases(undefined, process.env.SITE_ALIASES_FILE || undefined).institutions;
  for (const inst of Object.values(s.institutions)) {
    if (inst.ror) continue;
    const m = aliasRorForHolder(defs, inst.name, inst.countries);
    if (m) inst.ror = m;
  }
  const todo = Object.values(s.institutions).filter((i) => i.ror === undefined);
  let n = 0;
  for (const inst of todo) {
    try {
      const items = await rorCandidates(`${inst.name.replace(/\(.*?\)/g, " ")}, ${inst.countries[0] ?? ""}`);
      if (!items) break;
      inst.ror = acceptRorForInstitution(inst, items);
    } catch {
      // Left undefined: tried again on the next pass.
    }
    if (++n % 25 === 0) await saveState(s);
  }
  await saveState(s);
}
function startMatching() {
  matching ??= matchHolders()
    .catch((e) => console.error("EMA catalogue: ROR matching stopped:", e))
    .finally(() => {
      matching = null;
    });
}

/**
 * Loads the catalogue's own export (.xlsx, downloaded by a person from its search page): every human
 * data source in it replaces the copy we hold; sources not in it stay. Returns what was loaded. The
 * file itself is not kept, and its contact columns are never read.
 */
export async function importEmaExport(buf: Buffer): Promise<{ loaded: number; added: number; problems: string[] }> {
  const { sources, problems } = fromEmaExport(readXlsx(buf));
  if (!sources.length) return { loaded: 0, added: 0, problems };
  // The offline test server (CTGOV_FIXTURE) reads its catalogue from the fixture: nothing is stored.
  if (process.env.CTGOV_FIXTURE) return { loaded: sources.length, added: sources.length, problems };
  const s = await loadState();
  let added = 0;
  for (const src of sources) {
    if (!isSource(s.sources[src.id])) added++;
    s.sources[src.id] = src;
  }
  for (const [id, inst] of Object.entries(holdersFromSources(sources))) if (!s.institutions[id]) s.institutions[id] = inst;
  s.importedAt = new Date().toISOString();
  s.imported = sources.length;
  await saveState(s);
  startMatching();
  startCrawl();
  return { loaded: sources.length, added, problems };
}

function startCrawl() {
  running ??= crawl().finally(() => {
    running = null;
  });
}

async function fixture(): Promise<{ sources: EmaSource[]; institutions: Record<string, EmaInstitution> } | null> {
  if (!process.env.CTGOV_FIXTURE) return null;
  const data = JSON.parse(await readFile(process.env.CTGOV_FIXTURE, "utf8")) as { emaRwd?: { sources: EmaSource[]; institutions: Record<string, EmaInstitution> } };
  return data.emaRwd ?? { sources: [], institutions: {} };
}

/** The catalogue as stored now (and a background pass started when anything is new or changed). */
async function current(): Promise<{ sources: EmaSource[]; institutions: Record<string, EmaInstitution>; s: EmaState | null; fixture: boolean }> {
  const fx = await fixture();
  if (fx) return { ...fx, s: null, fixture: true };
  const s = await loadState();
  if (!running && (!s.sitemapAt || Date.now() - Date.parse(s.sitemapAt) > SITEMAP_EVERY_MS || emaToRead(s.listed, s.sources).length > 0)) startCrawl();
  const stamp = aliasListStamp();
  const aliasListChanged = (s.aliasCheckedAt ?? "") !== stamp;
  if (!matching && (aliasListChanged || Object.values(s.institutions).some((i) => i.ror === undefined))) {
    s.aliasCheckedAt = stamp;
    startMatching();
  }
  return { sources: Object.values(s.sources).filter(isSource), institutions: s.institutions, s, fixture: false };
}

export async function searchRwd(q: RwdQuery): Promise<RwdFetch> {
  const { sources, institutions, s, fixture: fx } = await current();
  return {
    rows: rwdRows(sources, institutions, q),
    types: rwdTypes(sources),
    read: sources.length,
    listed: fx ? sources.length : (s?.listed.length ?? 0),
    pending: fx || !s ? 0 : emaToRead(s.listed, s.sources).length,
    reading: !!running,
    readAt: fx ? "2026-01-01T00:00:00.000Z" : (s?.sitemapAt ?? ""),
    ...(s?.lastError ? { error: s.lastError } : {}),
    ...(s?.importedAt ? { importedAt: s.importedAt, imported: s.imported } : {}),
    fixture: fx,
  };
}

/** Data sources per ROR organisation of their holder, for registry mode's cross-reference (no reading started). */
export async function rwdHoldersByRor(): Promise<Map<string, { holderId: string; names: string[] }>> {
  const fx = await fixture();
  if (fx) return sourcesByRor(fx.sources, fx.institutions);
  const s = await loadState();
  return sourcesByRor(Object.values(s.sources).filter(isSource), s.institutions);
}

export const EMA_SOURCE_LINE = (readAt: string, fixture: boolean) =>
  `HMA-EMA Catalogue of real-world data sources (catalogues.ema.europa.eu), European Medicines Agency and Heads of Medicines Agencies; metadata declared by the data holders. Read: ${readAt ? readAt.replace("T", " ").slice(0, 16) + " UTC" : "not yet"}${fixture ? " (test fixture, not live data)" : ""}.`;
