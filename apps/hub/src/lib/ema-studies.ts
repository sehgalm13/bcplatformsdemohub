import "server-only";
import { readFile } from "node:fs/promises";
import { loadSiteAliases } from "@demo-hub/content";
import { withAllNames } from "./epi-fetch";
import { db } from "./db";
import { readJsonGz, writeJsonGz } from "./snapshot-io";
import { rorCandidates } from "./ror";
import {
  acceptRorForStudyInstitution,
  csvRows,
  fromStudiesExport,
  nameKey,
  parseCsv,
  studiesByDataSource,
  studiesByRor,
  studyCountries,
  studyInstitutions,
  studyRowsOf,
  type EmaStudy,
  type StudyQuery,
  type StudyRow,
} from "./ema-studies-model";
import type { RorMatch } from "./site-intel-model";
import { uploadDate } from "./ema-rwd";
import { shared } from "./shared";

/**
 * Studies from the HMA-EMA Catalogue of real-world data studies, from uploads only (like the data
 * sources): an admin exports the catalogue's studies as CSV and uploads it; the hub never contacts the
 * catalogue. Each upload replaces the copy (`RegistrySnapshot`, source "ema-studies"); the file is not
 * kept, and only `STUDY_COLUMNS` are read (never the contacts). Institutions are matched to the alias list
 * by exact name, then ROR, in the background after an upload. With CTGOV_FIXTURE set, the fixture's
 * `emaStudies` part is used and an upload is parsed but not stored.
 */

const SOURCE = "ema-studies";

interface StudyState {
  studies: EmaStudy[];
  ror: Record<string, RorMatch | null>;
  importedAt?: string;
}

export interface StudyFetch {
  rows: StudyRow[];
  countries: { v: string; n: number }[];
  read: number;
  importedAt?: string;
  fixture: boolean;
}

/** Kept once per server (see shared.ts). */
const mem = shared("ema-studies", () => ({
  state: null as StudyState | null,
  matching: null as Promise<void> | null,
}));

async function loadState(): Promise<StudyState> {
  if (mem.state) return mem.state;
  const row = await db.registrySnapshot.findUnique({ where: { source: SOURCE } });
  mem.state = row ? (await readJsonGz<StudyState>(row.data)) : { studies: [], ror: {} };
  return mem.state;
}

async function save(s: StudyState) {
  const data = await writeJsonGz(s);
  const at = new Date();
  await db.registrySnapshot.upsert({ where: { source: SOURCE }, create: { source: SOURCE, fetchedAt: at, records: s.studies.length, data }, update: { fetchedAt: at, records: s.studies.length, data } });
}

/** ROR for institutions named on studies: the alias list (exact name or spelling), then ROR's matching within its rate guard. */
async function matchInstitutions(s: StudyState) {
  const defs = loadSiteAliases(undefined, process.env.SITE_ALIASES_FILE || undefined).institutions;
  const aliasByName = new Map<string, RorMatch>();
  for (const d of defs) if (d.ror) for (const n of [d.name, ...d.spellings.filter((x) => !x.trim().endsWith("*"))]) aliasByName.set(nameKey(n), { id: `https://ror.org/${d.ror}`, name: d.name, city: d.city, score: 1 });
  let n = 0;
  for (const inst of studyInstitutions(s.studies)) {
    if (s.ror[inst.key] !== undefined) continue;
    const a = aliasByName.get(inst.key);
    if (a) {
      s.ror[inst.key] = a;
      continue;
    }
    try {
      const items = await rorCandidates(inst.name.replace(/\(.*?\)/g, " "));
      if (!items) break;
      s.ror[inst.key] = acceptRorForStudyInstitution(inst.name, items);
    } catch {
      // Left undefined: tried again after the next upload.
    }
    if (++n % 100 === 0) await save(s);
  }
  await save(s);
}

/** Loads the catalogue's study export (CSV). Its studies replace the copy; institutions already matched to ROR keep their match. */
export async function importEmaStudies(text: string): Promise<{ loaded: number; added: number; problems: string[] }> {
  const { studies, problems } = fromStudiesExport(csvRows(text));
  if (!studies.length) return { loaded: 0, added: 0, problems };
  if (process.env.CTGOV_FIXTURE) return { loaded: studies.length, added: studies.length, problems };
  const prev = await loadState();
  const ror: Record<string, RorMatch | null> = {};
  for (const i of studyInstitutions(studies)) if (prev.ror[i.key] !== undefined) ror[i.key] = prev.ror[i.key];
  const before = new Set(prev.studies.map((x) => x.id));
  const next: StudyState = { studies, ror, importedAt: new Date().toISOString() };
  mem.state = next;
  await save(next);
  mem.matching ??= matchInstitutions(next)
    .catch((e) => console.error("EMA studies: ROR matching stopped:", e))
    .finally(() => {
      mem.matching = null;
    });
  return { loaded: studies.length, added: studies.filter((x) => !before.has(x.id)).length, problems };
}

async function fixture(): Promise<StudyState | null> {
  if (!process.env.CTGOV_FIXTURE) return null;
  const data = JSON.parse(await readFile(process.env.CTGOV_FIXTURE, "utf8")) as { emaStudies?: { importedAt?: string; csv?: string; ror?: Record<string, RorMatch | null> } };
  const studies = data.emaStudies?.csv ? fromStudiesExport(parseCsv(data.emaStudies.csv)).studies : [];
  return { studies, ror: data.emaStudies?.ror ?? {}, importedAt: data.emaStudies?.importedAt ?? "2026-01-01T00:00:00.000Z" };
}

async function current(): Promise<{ s: StudyState; fixture: boolean }> {
  const fx = await fixture();
  return fx ? { s: fx, fixture: true } : { s: await loadState(), fixture: false };
}

export async function searchEmaStudies(q: StudyQuery): Promise<StudyFetch> {
  const { s, fixture } = await current();
  return { rows: studyRowsOf(s.studies, withAllNames(q)), countries: studyCountries(s.studies), read: s.studies.length, ...(s.importedAt ? { importedAt: s.importedAt } : {}), fixture };
}

/** Registry-mode cross-reference: studies conducted per ROR organisation. */
export async function emaStudiesByRor(): Promise<Map<string, { key: string; n: number }>> {
  const { s } = await current();
  return studiesByRor(s.studies, s.ror);
}

/** ROR matches of the institutions conducting studies, by `nameKey` (for the overview). */
export async function emaStudiesRor(): Promise<Record<string, RorMatch | null>> {
  const { s } = await current();
  return s.ror;
}

/** Data-source rows: studies per data source name. */
export async function emaStudiesByDataSource(): Promise<Map<string, number>> {
  const { s } = await current();
  return studiesByDataSource(s.studies);
}

export const EMA_STUDIES_SOURCE_LINE = (importedAt: string | undefined, fixture: boolean) =>
  `HMA-EMA Catalogue of real-world data studies (catalogues.ema.europa.eu), European Medicines Agency and Heads of Medicines Agencies; metadata declared by the study registrants. From the catalogue's study export uploaded on ${
    importedAt ? uploadDate(importedAt) : "(none yet)"
  }${fixture ? " (test fixture, not live data)" : ""}.`;
