import "server-only";
import { loadDetailedDiseases, type DetailedDiseasesFile } from "@demo-hub/content";
import { db } from "./db";
import { diseaseGroups, plain, unlistedDiagnoses, patientKey, pickPatient, readDetailedExport, whoIs, type DiseaseGroup, type DpEntry, type DpIndex, type DpPatient } from "./detailed-patients-model";
import { csvRows } from "./ema-studies-model";
import { breather, readOnce, shared } from "./shared";
import { readJsonGz, writeJsonGz } from "./snapshot-io";

/**
 * The uploaded detailed synthetic patients, kept in `RegistrySnapshot`: one small index ("synthea-index") and one copy per
 * patient ("synthea:<batch>:<number>"), so that a page loads one patient and never all of them. An upload is checked first,
 * written beside the previous one, and only then takes its place.
 */
export const DETAILED_INDEX = "synthea-index";
const PREFIX = "synthea:";
const KEPT = 6;

const state = () => shared("detailed-patients", () => ({ at: 0, index: null as DpIndex | null, patients: new Map<string, DpPatient>() }));

export const detailedDiseases = (): DetailedDiseasesFile => readOnce("detailed-diseases", () => loadDetailedDiseases());

export async function importDetailedPatients(name: string, text: string): Promise<{ patients: number; diseases: number; records: number; unlisted: string[] }> {
  const { index, patients } = await readDetailedExport(csvRows(text), name, breather());
  const batch = Date.now().toString(36);
  const at = new Date();
  try {
    for (const p of patients) await db.registrySnapshot.create({ data: { source: `${PREFIX}${batch}:${p.no}`, fetchedAt: at, records: 1, data: await writeJsonGz(p) } });
    const data = await writeJsonGz({ ...index, batch });
    await db.registrySnapshot.upsert({ where: { source: DETAILED_INDEX }, create: { source: DETAILED_INDEX, fetchedAt: at, records: patients.length, data }, update: { fetchedAt: at, records: patients.length, data } });
  } catch (e) {
    await db.registrySnapshot.deleteMany({ where: { source: { startsWith: `${PREFIX}${batch}:` } } });
    throw e;
  }
  await db.registrySnapshot.deleteMany({ where: { source: { startsWith: PREFIX }, NOT: { source: { startsWith: `${PREFIX}${batch}:` } } } });
  Object.assign(state(), { at: at.getTime(), index: { ...index, batch } });
  state().patients.clear();
  const unlisted = unlistedDiagnoses(detailedDiseases(), index).map((u) => plain(patients.find((p) => p.concepts[u.concept])?.concepts[u.concept].name ?? u.concept));
  return { unlisted, patients: patients.length, diseases: diseaseGroups(detailedDiseases(), index).filter((g) => g.patients.length).length, records: index.patients.reduce((n, p) => n + p.checks.rows, 0) };
}

/** The index of the last upload, or null. Asked again when another upload has taken its place. */
export async function detailedIndex(): Promise<DpIndex | null> {
  const s = state();
  const row = await db.registrySnapshot.findUnique({ where: { source: DETAILED_INDEX }, select: { fetchedAt: true } });
  if (!row) return null;
  if (s.index && s.at === row.fetchedAt.getTime()) return s.index;
  const full = await db.registrySnapshot.findUniqueOrThrow({ where: { source: DETAILED_INDEX } });
  Object.assign(s, { at: full.fetchedAt.getTime(), index: await readJsonGz<DpIndex>(full.data) });
  s.patients.clear();
  return s.index;
}

async function loadPatient(batch: string, no: number): Promise<DpPatient | null> {
  const s = state();
  const source = `${PREFIX}${batch}:${no}`;
  let p = s.patients.get(source) ?? null;
  if (!p) {
    const row = await db.registrySnapshot.findUnique({ where: { source } });
    if (!row) return null;
    p = await readJsonGz<DpPatient>(row.data);
  }
  s.patients.delete(source);
  s.patients.set(source, p);
  while (s.patients.size > KEPT) s.patients.delete(s.patients.keys().next().value!);
  return p;
}

/** One patient of an upload, for work on all of them: not kept in memory. */
export async function onePatient(index: DpIndex, no: number): Promise<DpPatient> {
  const row = await db.registrySnapshot.findUniqueOrThrow({ where: { source: `${PREFIX}${index.batch}:${no}` } });
  return readJsonGz<DpPatient>(row.data);
}
export async function eachPatient(index: DpIndex, use: (p: DpPatient) => Promise<void>): Promise<void> {
  const rest = breather();
  for (const e of index.patients) {
    await use(await onePatient(index, e.no));
    await rest();
  }
}

export interface PatientOption {
  id: string;
  name: string;
}
/** The second group of every demo's disease picker: diseases somebody in the upload has, by area. */
export interface DetailedChoices {
  areas: { area: string; options: PatientOption[] }[];
}

export interface DetailedPatient {
  index: DpIndex;
  file: DetailedDiseasesFile;
  group: DiseaseGroup;
  /** 1 for the patient shown first for this disease. */
  n: number;
  key: string;
  entry: DpEntry;
  patient: DpPatient;
}

export async function detailedGroups(): Promise<{ index: DpIndex | null; groups: DiseaseGroup[] }> {
  const index = await detailedIndex();
  return { index, groups: diseaseGroups(detailedDiseases(), index) };
}

export async function detailedChoices(): Promise<DetailedChoices> {
  const { groups } = await detailedGroups();
  return { areas: detailedDiseases().areas.map((area) => ({ area, options: groups.filter((g) => g.disease.area === area && g.patients.length).map((g) => ({ id: g.disease.id, name: g.disease.name })) })).filter((a) => a.options.length) };
}

/** The patient of `?patient=`, or null when nothing was uploaded or the address names nobody. */
export async function detailedPatient(key: string | null | undefined): Promise<DetailedPatient | null> {
  if (!key) return null;
  const { index, groups } = await detailedGroups();
  const pick = index && pickPatient(groups, key);
  if (!pick) return null;
  const patient = await loadPatient(index.batch, pick.entry.no);
  return patient ? { index, file: detailedDiseases(), group: pick.group, n: pick.n, key: patientKey(pick.group.disease.id, pick.n), entry: pick.entry, patient } : null;
}

/** Everybody with this patient's disease, for the second picker. */
export const samePicker = (d: DetailedPatient): PatientOption[] => d.group.patients.map((p, i) => ({ id: patientKey(d.group.disease.id, i + 1), name: `${i + 1}. ${whoIs(p)}` }));
