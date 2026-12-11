/**
 * EHDS Secondary use (roadmap): the request-to-result walkthrough on synthetic data. Pure functions,
 * unit-tested. From the study cohort at the example hospital it derives what the hospital prepares
 * (minimised variables, opt-outs left out under an ILLUSTRATIVE scenario rate, pseudonymised rows),
 * what the researcher analyses inside the secure processing environment, and what the output check
 * lets out. Counts 1 to 9 are shown as "<10"; a survival group needs 10+ patients with mortality data.
 */
import type { SecondaryUseContent } from "@demo-hub/content";
import { kaplanMeier } from "./km";
import { fmtCount } from "./secondary-use-model";

export { fmtCount };

export interface StudyRow {
  personId: number;
  sex: string;
  yearOfBirth: number;
  age: number;
  dxDate: string;
  stage: string | null;
  subtype: string | null;
  treatment: string;
  followup: number;
  /** null: no linked mortality data. */
  died: boolean | null;
  /** Biomarker id -> result (null: not tested). */
  biomarkers: Record<string, boolean | null>;
  /** Age at the person's first diagnosis at the hospital: the age group used for opt-out scenarios. */
  optAge?: number;
  /** Kinds of data held for the patient (for completeness before and after opt-outs). */
  data?: { labs: boolean; genomics: boolean; imaging: boolean };
}

export interface StudyMeta {
  treatments: { id: string; name: string }[];
  stages: string[];
  biomarkers: { id: string; name: string; labels: { positive: string; negative: string } }[];
}

/** Smallest group a survival curve is released for, as in the rest of the hub. */
export const MIN_GROUP = 10;

/** 32-bit integer hash (deterministic; not a cryptographic pseudonymisation). */
export function hash32(n: number, seed: number): number {
  let h = (Math.imul(n ^ seed, 0x9e3779b1) ^ (n >>> 16)) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
  return (h ^ (h >>> 16)) >>> 0;
}

/** ILLUSTRATIVE: whether this synthetic person is treated as having opted out, at the scenario rate. */
export const optedOut = (personId: number, rate: number) => hash32(personId, 0x0a71) % 10000 < Math.round(rate * 10000);
export const pseudonym = (personId: number) => `P-${hash32(personId, 0x5eed).toString(16).toUpperCase().padStart(8, "0").slice(0, 6)}`;
export const hospitalNumber = (personId: number) => `H${String(hash32(personId, 0x40b) % 10_000_000).padStart(7, "0")}`;
export const ageBand = (age: number) => (age >= 90 ? "90 and over" : `${Math.floor(age / 10) * 10} to ${Math.floor(age / 10) * 10 + 9}`);

export interface SurvivalGroup {
  id: string;
  name: string;
  patients: number;
  withMortality: number;
  deaths: number;
  released: boolean;
  medianMonths: number | null;
  s12: number | null;
  s24: number | null;
  points: { t: number; s: number }[];
}

export interface RequestWalkthrough {
  funnel: { atSite: number; optedOut: number; delivered: number; rate: number };
  before: { label: string; values: string[] }[];
  after: { label: string; values: string[] }[];
  survival: SurvivalGroup[];
  counts: { stages: string[]; treatments: { id: string; name: string }[]; cells: number[][]; rowTotals: number[]; colTotals: number[]; total: number };
  log: { day: number; who: string; action: string }[];
  /** Earliest and latest diagnosis in the delivered data (for the description of what was delivered). */
  period: { from: string; to: string };
}

const month = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { month: "short", year: "numeric", timeZone: "UTC" });

export function requestWalkthrough(c: SecondaryUseContent, rows: StudyRow[], meta: StudyMeta): RequestWalkthrough {
  const rate = c.request.opt_out_scenario;
  const persons = [...rows].sort((a, b) => a.personId - b.personId);
  const delivered = persons.filter((r) => !optedOut(r.personId, rate));

  // Three example rows before and after preparation: by pseudonym, the first patient who died, the
  // first known to be alive and the first without linked mortality data (so all three values show).
  const byPseudonym = [...delivered].sort((a, b) => pseudonym(a.personId).localeCompare(pseudonym(b.personId)));
  const pick = [byPseudonym.find((r) => r.died === true), byPseudonym.find((r) => r.died === false), byPseudonym.find((r) => r.died === null)].filter(
    (r): r is StudyRow => !!r,
  );
  const sample = [...pick, ...byPseudonym.filter((r) => !pick.includes(r))].slice(0, 3);
  const tName = (id: string) => meta.treatments.find((t) => t.id === id)?.name ?? id;
  const bm = (r: StudyRow) =>
    meta.biomarkers
      .map((b) => {
        const v = r.biomarkers[b.id];
        return v === null || v === undefined ? `${b.name} not tested` : `${b.name} ${v ? b.labels.positive : b.labels.negative}`;
      })
      .join("; ");
  const vital = (r: StudyRow) => (r.died === null ? "Not known (no mortality link)" : r.died ? "Yes" : "No");
  const before = [
    { label: "Hospital number", values: sample.map((r) => hospitalNumber(r.personId)) },
    { label: "Year of birth", values: sample.map((r) => String(r.yearOfBirth)) },
    { label: "Sex", values: sample.map((r) => r.sex) },
    { label: "Date of diagnosis", values: sample.map((r) => r.dxDate) },
    { label: "Stage", values: sample.map((r) => r.stage ?? "Not recorded") },
    { label: "Histology", values: sample.map((r) => r.subtype ?? "Not recorded") },
    { label: "Biomarker results", values: sample.map(bm) },
    { label: "First-line treatment", values: sample.map((r) => tName(r.treatment)) },
    { label: "Months of follow-up", values: sample.map((r) => r.followup.toFixed(1)) },
    { label: "Died", values: sample.map(vital) },
  ];
  const after = [
    { label: "Pseudonym", values: sample.map((r) => pseudonym(r.personId)) },
    { label: "Age band at diagnosis", values: sample.map((r) => ageBand(r.age)) },
    { label: "Sex", values: sample.map((r) => r.sex) },
    { label: "Month of diagnosis", values: sample.map((r) => month(r.dxDate)) },
    { label: "Stage", values: sample.map((r) => r.stage ?? "Not recorded") },
    { label: "Histology", values: sample.map((r) => r.subtype ?? "Not recorded") },
    { label: "Biomarker results", values: sample.map(bm) },
    { label: "First-line treatment", values: sample.map((r) => tName(r.treatment)) },
    { label: "Months of follow-up", values: sample.map((r) => r.followup.toFixed(1)) },
    { label: "Died", values: sample.map(vital) },
  ];

  // Survival by first-line treatment, among delivered patients with mortality data.
  const survival: SurvivalGroup[] = meta.treatments.map((t) => {
    const g = delivered.filter((r) => r.treatment === t.id);
    const m = g.filter((r) => r.died !== null);
    const released = m.length >= MIN_GROUP;
    const km = released ? kaplanMeier(m.map((r) => ({ time: r.followup, event: !!r.died })), 60) : null;
    const at = (t: number) => (km ? Math.round((km.points[t]?.s ?? 0) * 1000) / 1000 : null);
    return {
      id: t.id,
      name: t.name,
      patients: g.length,
      withMortality: m.length,
      deaths: m.filter((r) => r.died).length,
      released,
      medianMonths: km?.medianMonths ?? null,
      s12: at(12),
      s24: at(24),
      points: km?.points ?? [],
    };
  });

  // Patients by stage and first-line treatment (the statistics-only answer, and an output to check).
  const stages = meta.stages.filter((s) => delivered.some((r) => r.stage === s));
  const treatments = meta.treatments.filter((t) => delivered.some((r) => r.treatment === t.id));
  const cells = stages.map((s) => treatments.map((t) => delivered.filter((r) => r.stage === s && r.treatment === t.id).length));
  const counts = {
    stages,
    treatments,
    cells,
    rowTotals: cells.map((row) => row.reduce((a, b) => a + b, 0)),
    colTotals: treatments.map((_, j) => cells.reduce((a, row) => a + row[j], 0)),
    total: cells.flat().reduce((a, b) => a + b, 0),
  };

  // The secure processing environment's log, by day after access opens (no real dates).
  const p = c.request.people;
  const acct = (k: number) => `${p[k % p.length].account} (${p[k % p.length].role.toLowerCase()})`;
  const outs = c.request.outputs;
  const log = [
    { day: 1, who: "Hospital", action: `Uploads the prepared dataset: ${fmtCount(delivered.length)} pseudonymised patients` },
    { day: 1, who: "Health data access body", action: `Opens access for ${p.map((x) => x.account).join(", ")}, the people the permit names` },
    { day: 2, who: acct(0), action: "Signs in; opens the dataset description" },
    { day: 3, who: acct(1), action: "Runs the survival analysis by first-line treatment" },
    { day: 4, who: acct(2), action: "Tabulates patients by stage and first-line treatment" },
    { day: 5, who: acct(1), action: `Asks to download ${outs.length} outputs` },
    {
      day: 6,
      who: "Health data access body",
      action: `Reviews the download request: ${outs.filter((o) => o.decision === "release").length} released, ${outs.filter((o) => o.decision === "refuse").length} refused`,
    },
  ];

  const dates = delivered.map((r) => r.dxDate).sort();
  return {
    funnel: { atSite: persons.length, optedOut: persons.length - delivered.length, delivered: delivered.length, rate },
    before,
    after,
    survival,
    counts,
    log,
    period: { from: dates[0] ?? "", to: dates[dates.length - 1] ?? "" },
  };
}
