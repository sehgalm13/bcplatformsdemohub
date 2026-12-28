import "server-only";
import { readFile } from "node:fs/promises";
import { loadSiteAliases } from "@demo-hub/content";
import { withAllNames } from "./epi-fetch";
import { db } from "./db";
import { readJsonGz, writeJsonGz } from "./snapshot-io";
import { rorCandidates, retryNoMatches, ROR_RULES } from "./ror";
import { readXlsx } from "./xlsx-lite";
import { nameKey } from "./ema-studies-model";
import {
  acceptRorForInstitution,
  aliasRorForHolder,
  fromEmaExport,
  holdersFromSources,
  rwdRows,
  rwdTypes,
  sourcesByRor,
  type EmaInstitution,
  type EmaSource,
  type RwdQuery,
  type RwdRow,
} from "./rwd-model";
import { shared } from "./shared";

/**
 * The HMA-EMA Catalogue of real-world data sources (catalogues.ema.europa.eu, European Medicines
 * Agency) in Site Intelligence, from uploads only: an admin downloads the catalogue's own export
 * (.xlsx) and uploads it; the hub never contacts the catalogue. Each upload replaces the copy, which
 * is stored gzipped in Postgres (`RegistrySnapshot`, source "ema-rwd"), so every search answers from
 * the last uploaded file and the page names its date. Only the fields `fromEmaExport` reads are kept
 * (never the export's contact names and emails); the file itself is not kept. Data holders are
 * matched to the team's alias list, then to ROR, in the background after an upload. With
 * CTGOV_FIXTURE set, the fixture's `emaRwd` part is used and an upload is parsed but not stored.
 */

const SOURCE = "ema-rwd";

interface EmaState {
  sources: Record<string, EmaSource>;
  institutions: Record<string, EmaInstitution>;
  /** When the last export was uploaded, and how many human data sources it held. */
  importedAt?: string;
  imported?: number;
  /** The ROR matching rules its "no match" answers were made under (`ROR_RULES`). */
  rorRules?: number;
}

export interface RwdFetch {
  rows: RwdRow[];
  types: { type: string; n: number }[];
  /** Human data sources in the last uploaded export (0 when none has been uploaded). */
  read: number;
  /** When the export the results come from was uploaded; absent when none has been. */
  importedAt?: string;
  fixture: boolean;
}

/** Kept once per server (see shared.ts). */
const mem = shared("ema-rwd", () => ({
  state: null as EmaState | null,
  matching: null as Promise<void> | null,
}));

async function loadState(): Promise<EmaState> {
  if (mem.state) return mem.state;
  const row = await db.registrySnapshot.findUnique({ where: { source: SOURCE } });
  const raw = row ? (await readJsonGz<Partial<EmaState>>(row.data)) : {};
  // A copy from before uploads only (read page by page) does not count: results come from an uploaded export.
  // Entries without a name are leftovers of the page-by-page reading once tried; they are not sources.
  const sources = Object.fromEntries(Object.entries(raw.sources ?? {}).filter(([, v]) => typeof (v as Partial<EmaSource>).name === "string" && (v as EmaSource).name));
  const s: EmaState = raw.importedAt
    ? { sources, institutions: raw.institutions ?? {}, importedAt: raw.importedAt, imported: raw.imported, rorRules: raw.rorRules }
    : { sources: {}, institutions: raw.institutions ?? {}, rorRules: raw.rorRules };
  // Copies stored before December 2026 hold the export's "undefined" for an empty field.
  for (const x of Object.values(s.sources)) if (/^undefined$/i.test(x.diseaseOther ?? "")) x.diseaseOther = "";
  mem.state = s;
  if (retryNoMatches(s, Object.values(s.institutions)))
    mem.matching ??= matchHolders()
      .catch((e) => console.error("EMA catalogue: ROR matching stopped:", e))
      .finally(() => {
        mem.matching = null;
      });
  return s;
}

async function saveState(s: EmaState) {
  const data = await writeJsonGz(s);
  const at = new Date();
  const records = Object.keys(s.sources).length;
  await db.registrySnapshot.upsert({ where: { source: SOURCE }, create: { source: SOURCE, fetchedAt: at, records, data }, update: { fetchedAt: at, records, data } });
}

/** ROR for data holders: the team's alias list first (curated, no requests), then ROR's matching, within its rate guard. */
async function matchHolders() {
  const s = await loadState();
  const defs = loadSiteAliases(undefined, process.env.SITE_ALIASES_FILE || undefined).institutions;
  for (const inst of Object.values(s.institutions)) {
    if (inst.ror) continue;
    const m = aliasRorForHolder(defs, inst.name, inst.countries);
    if (m) inst.ror = m;
  }
  let n = 0;
  for (const inst of Object.values(s.institutions).filter((i) => i.ror === undefined)) {
    try {
      const items = await rorCandidates(`${inst.name.replace(/\(.*?\)/g, " ")}, ${inst.countries[0] ?? ""}`);
      if (!items) break;
      inst.ror = acceptRorForInstitution(inst, items);
    } catch {
      // Left undefined: tried again after the next upload.
    }
    if (++n % 25 === 0) await saveState(s);
  }
  await saveState(s);
}

/**
 * Loads an export of the catalogue (.xlsx, downloaded by a person from its search page). Its human
 * data sources replace the copy entirely, so results always match one file. Holders already matched
 * to ROR keep their match.
 */
export async function importEmaExport(buf: Buffer): Promise<{ loaded: number; added: number; problems: string[] }> {
  const { sources, problems } = fromEmaExport(readXlsx(buf));
  if (!sources.length) return { loaded: 0, added: 0, problems };
  // The offline test server (CTGOV_FIXTURE) reads its catalogue from the fixture: nothing is stored.
  if (process.env.CTGOV_FIXTURE) return { loaded: sources.length, added: sources.length, problems };
  const prev = await loadState();
  const holders = holdersFromSources(sources);
  for (const [id, inst] of Object.entries(holders)) if (prev.institutions[id]?.ror !== undefined) inst.ror = prev.institutions[id].ror;
  const next: EmaState = {
    sources: Object.fromEntries(sources.map((x) => [x.id, x])),
    institutions: holders,
    importedAt: new Date().toISOString(),
    imported: sources.length,
    rorRules: ROR_RULES,
  };
  const added = sources.filter((x) => !prev.sources[x.id]).length;
  mem.state = next;
  await saveState(next);
  mem.matching ??= matchHolders()
    .catch((e) => console.error("EMA catalogue: ROR matching stopped:", e))
    .finally(() => {
      mem.matching = null;
    });
  return { loaded: sources.length, added, problems };
}

async function fixture(): Promise<{ sources: EmaSource[]; institutions: Record<string, EmaInstitution>; importedAt: string } | null> {
  if (!process.env.CTGOV_FIXTURE) return null;
  const data = JSON.parse(await readFile(process.env.CTGOV_FIXTURE, "utf8")) as { emaRwd?: { sources: EmaSource[]; institutions: Record<string, EmaInstitution>; importedAt?: string } };
  return { sources: data.emaRwd?.sources ?? [], institutions: data.emaRwd?.institutions ?? {}, importedAt: data.emaRwd?.importedAt ?? "2026-01-01T00:00:00.000Z" };
}

export async function searchRwd(q: RwdQuery): Promise<RwdFetch> {
  const fx = await fixture();
  if (fx) return { rows: rwdRows(fx.sources, fx.institutions, withAllNames(q)), types: rwdTypes(fx.sources), read: fx.sources.length, importedAt: fx.importedAt, fixture: true };
  const s = await loadState();
  const sources = Object.values(s.sources);
  return { rows: rwdRows(sources, s.institutions, withAllNames(q)), types: rwdTypes(sources), read: sources.length, ...(s.importedAt ? { importedAt: s.importedAt } : {}), fixture: false };
}

/** Data sources per ROR organisation of their holder, for registry mode's cross-reference. */
export async function rwdHoldersByRor(): Promise<Map<string, { holderId: string; names: string[] }>> {
  const fx = await fixture();
  if (fx) return sourcesByRor(fx.sources, fx.institutions);
  const s = await loadState();
  return sourcesByRor(Object.values(s.sources), s.institutions);
}

/** Catalogue IDs of the uploaded data sources by name (`nameKey`), so a study's data source links to its row. */
export async function emaSourceIdsByName(): Promise<Map<string, string>> {
  const fx = await fixture();
  const sources = fx ? fx.sources : Object.values((await loadState()).sources);
  return new Map(sources.map((s) => [nameKey(s.name), s.id]));
}

/** "14 December 2026" (UTC). */
export const uploadDate = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

export const EMA_SOURCE_LINE = (importedAt: string | undefined, fixture: boolean) =>
  `HMA-EMA Catalogue of real-world data sources (catalogues.ema.europa.eu), European Medicines Agency and Heads of Medicines Agencies; metadata declared by the data holders. From the catalogue's export uploaded on ${importedAt ? uploadDate(importedAt) : "(none yet)"}${fixture ? " (test fixture, not live data)" : ""}.`;
