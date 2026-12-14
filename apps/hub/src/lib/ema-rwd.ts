import "server-only";
import { readFile } from "node:fs/promises";
import { gunzipSync, gzipSync } from "node:zlib";
import { db } from "./db";
import { rorCandidates } from "./ror";
import {
  acceptRorForInstitution,
  emaToRead,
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
  skip: "veterinary" | "unreadable";
  lastmod: string;
}
interface EmaState {
  sitemapAt: string;
  listed: { id: string; lastmod: string }[];
  sources: Record<string, EmaSource | Skipped>;
  institutions: Record<string, EmaInstitution>;
  lastError?: string;
}

export interface RwdFetch {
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
