/**
 * EHDS Secondary use (roadmap): opt-out impact. Pure functions, unit-tested.
 *
 * Every rate and pattern is a SCENARIO a presenter picks; how many people opt out, and who, is not
 * known. A person's opt-out is decided once, from their person id and the rate for their age group
 * at the hospital, so the hospital view, the study cohort and the request walkthrough always agree.
 * With the even pattern the rule is exactly the walkthrough's (`optedOut(personId, rate)`).
 */
import type { SecondaryUseContent } from "@demo-hub/content";
import { kaplanMeier } from "./km";
import { fmtCount, MIN_GROUP, optedOut, type StudyMeta, type StudyRow } from "./su-request-model";

/** Below this many patients with mortality data, the summary says a median moves by chance. */
const SMALL_GROUP = 50;

export const AGE_GROUPS = ["under-50", "50-64", "65-79", "80-plus"] as const;
export type AgeGroup = (typeof AGE_GROUPS)[number];
export const AGE_GROUP_NAME: Record<AgeGroup, string> = { "under-50": "Under 50", "50-64": "50 to 64", "65-79": "65 to 79", "80-plus": "80 and over" };
export const ageGroup = (age: number): AgeGroup => (age < 50 ? "under-50" : age < 65 ? "50-64" : age < 80 ? "65-79" : "80-plus");

export type Pattern = SecondaryUseContent["opt_out"]["patterns"][number];
export interface OptOutPerson {
  personId: number;
  /** Age at first diagnosis at the hospital. */
  age: number;
}

/**
 * The opt-out rate for each age group, scaled so that the hospital's overall expected rate is the
 * chosen rate whatever the pattern (only the mix changes). Capped at 100%.
 */
export function scenarioRates(population: OptOutPerson[], rate: number, pattern: Pattern): Record<AgeGroup, number> {
  const n = Math.max(1, population.length);
  const share = Object.fromEntries(AGE_GROUPS.map((g) => [g, population.filter((p) => ageGroup(p.age) === g).length / n])) as Record<AgeGroup, number>;
  const weighted = AGE_GROUPS.reduce((a, g) => a + share[g] * pattern.multipliers[g], 0) || 1;
  return Object.fromEntries(AGE_GROUPS.map((g) => [g, Math.min(1, (rate * pattern.multipliers[g]) / weighted)])) as Record<AgeGroup, number>;
}

/** Whether a person is treated as having opted out under the scenario. */
export const personOptedOut = (p: OptOutPerson, rates: Record<AgeGroup, number>) => optedOut(p.personId, rates[ageGroup(p.age)]);

export interface DatasetExclusion {
  id: string;
  name: string;
  persons: number;
  excluded: number;
  byGroup: { group: AgeGroup; persons: number; excluded: number }[];
}

export function datasetExclusions(datasets: { id: string; name: string; persons: OptOutPerson[] }[], rates: Record<AgeGroup, number>): DatasetExclusion[] {
  return datasets.map((d) => {
    const out = d.persons.filter((p) => personOptedOut(p, rates));
    return {
      id: d.id,
      name: d.name,
      persons: d.persons.length,
      excluded: out.length,
      byGroup: AGE_GROUPS.map((g) => ({
        group: g,
        persons: d.persons.filter((p) => ageGroup(p.age) === g).length,
        excluded: out.filter((p) => ageGroup(p.age) === g).length,
      })),
    };
  });
}

export interface SurvivalCompare {
  id: string;
  name: string;
  before: { withMortality: number; released: boolean; medianMonths: number | null; s24: number | null };
  after: { withMortality: number; released: boolean; medianMonths: number | null; s24: number | null };
}

export interface OptOutImpact {
  before: number;
  after: number;
  excluded: number;
  /** Share of this cohort left out (may differ from the hospital rate under an uneven pattern). */
  cohortRate: number;
  composition: { dim: string; rows: { label: string; before: number; after: number; pp: number }[] }[];
  survival: SurvivalCompare[];
  completeness: { label: string; before: number; after: number }[];
  /** Stage x first-line treatment cells shown as "<10" (1 to 9 patients), and the cells that change. */
  cellsBelowTen: { before: number; after: number; newlyBelowTen: number; emptied: number };
  released: { before: number; after: number };
  maxShift: { dim: string; label: string; before: number; after: number; pp: number } | null;
}

const optAge = (r: StudyRow) => r.optAge ?? r.age;
const survivalOf = (rows: StudyRow[]) => {
  const m = rows.filter((r) => r.died !== null);
  const released = m.length >= MIN_GROUP;
  const km = released ? kaplanMeier(m.map((r) => ({ time: r.followup, event: !!r.died })), 60) : null;
  return {
    withMortality: m.length,
    released,
    medianMonths: km?.medianMonths ?? null,
    s24: km ? Math.round((km.points[24]?.s ?? 0) * 1000) / 1000 : null,
  };
};
const cellCounts = (rows: StudyRow[], meta: StudyMeta) =>
  meta.stages.flatMap((s) => meta.treatments.map((t) => rows.filter((r) => r.stage === s && r.treatment === t.id).length));
const small = (n: number) => n > 0 && n < 10;

/** The study cohort before and after the opt-outs of a scenario. */
export function optOutImpact(cohort: StudyRow[], meta: StudyMeta, rates: Record<AgeGroup, number>): OptOutImpact {
  const after = cohort.filter((r) => !personOptedOut({ personId: r.personId, age: optAge(r) }, rates));
  const pctOf = (rows: StudyRow[], f: (r: StudyRow) => boolean) => (rows.length ? rows.filter(f).length / rows.length : 0);
  const dims: { dim: string; values: { label: string; f: (r: StudyRow) => boolean }[] }[] = [
    { dim: "Age at first diagnosis", values: AGE_GROUPS.map((g) => ({ label: AGE_GROUP_NAME[g], f: (r: StudyRow) => ageGroup(optAge(r)) === g })) },
    { dim: "Sex", values: [{ label: "Female", f: (r) => r.sex === "F" }, { label: "Male", f: (r) => r.sex === "M" }] },
    { dim: "Stage", values: meta.stages.map((s) => ({ label: `Stage ${s}`, f: (r: StudyRow) => r.stage === s })) },
  ];
  const composition = dims.map((d) => ({
    dim: d.dim,
    rows: d.values.map((v) => {
      const b = pctOf(cohort, v.f);
      const a = pctOf(after, v.f);
      return { label: v.label, before: b, after: a, pp: Math.round((a - b) * 1000) / 10 };
    }),
  }));
  let maxShift: OptOutImpact["maxShift"] = null;
  for (const d of composition) for (const r of d.rows) if (!maxShift || Math.abs(r.pp) > Math.abs(maxShift.pp)) maxShift = { dim: d.dim, ...r };
  const survival = meta.treatments.map((t) => ({
    id: t.id,
    name: t.name,
    before: survivalOf(cohort.filter((r) => r.treatment === t.id)),
    after: survivalOf(after.filter((r) => r.treatment === t.id)),
  }));
  const comp = (label: string, f: (r: StudyRow) => boolean) => ({ label, before: pctOf(cohort, f), after: pctOf(after, f) });
  return {
    before: cohort.length,
    after: after.length,
    excluded: cohort.length - after.length,
    cohortRate: cohort.length ? (cohort.length - after.length) / cohort.length : 0,
    composition,
    survival,
    completeness: [
      comp("Linked to the mortality registry", (r) => r.died !== null),
      comp("Laboratory results", (r) => !!r.data?.labs),
      comp("Genomics", (r) => !!r.data?.genomics),
      comp("Imaging", (r) => !!r.data?.imaging),
    ],
    cellsBelowTen: (() => {
      const b = cellCounts(cohort, meta);
      const a = cellCounts(after, meta);
      return {
        before: b.filter(small).length,
        after: a.filter(small).length,
        newlyBelowTen: b.filter((n, i) => n >= 10 && small(a[i])).length,
        emptied: b.filter((n, i) => n > 0 && a[i] === 0).length,
      };
    })(),
    released: { before: survival.filter((s) => s.before.released).length, after: survival.filter((s) => s.after.released).length },
    maxShift: maxShift && maxShift.pp !== 0 ? maxShift : null,
  };
}

/** The same cohort at every scenario rate, for one pattern. */
export function optOutSweep(cohort: StudyRow[], meta: StudyMeta, population: OptOutPerson[], rates: number[], pattern: Pattern) {
  return rates.map((rate) => {
    const x = optOutImpact(cohort, meta, scenarioRates(population, rate, pattern));
    return { rate, after: x.after, excluded: x.excluded, released: x.released.after, cellsBelowTen: x.cellsBelowTen.after, maxShiftPp: x.maxShift ? Math.abs(x.maxShift.pp) : 0 };
  });
}

const pct = (v: number, digits = 0) => `${(v * 100).toFixed(digits)}%`;
const rateText = (r: number) => `${Math.round(r * 1000) / 10}%`;

/** "patients under 50 at diagnosis", "female patients", "patients at stage IV". */
const whoOf = (dim: string, label: string) =>
  dim === "Sex" ? `${label.toLowerCase()} patients` : dim === "Stage" ? `patients at ${label.replace("Stage", "stage")}` : `patients ${label.toLowerCase()} at first diagnosis`;

/** What the scenario means, in plain words, by a fixed template. */
export function optOutSummary(x: OptOutImpact, rate: number, pattern: Pattern, shiftNote: number): { headline: string; points: string[] } {
  if (x.excluded === 0)
    return { headline: rate === 0 ? "With no opt-outs, the cohort is unchanged." : `With ${rateText(rate)} opting out, no one in this cohort is left out.`, points: [] };
  const headline = `${pattern.name}, ${rateText(rate)} across the hospital: ${fmtCount(x.excluded)} of ${fmtCount(x.before)} patients in this study are left out (${pct(x.cohortRate, 1)}), leaving ${fmtCount(x.after)}.`;
  const points: string[] = [];
  const lost = x.survival.filter((s) => s.before.released && !s.after.released);
  points.push(
    lost.length
      ? `${lost.length === 1 ? "One treatment group falls" : `${lost.length} treatment groups fall`} below ${MIN_GROUP} patients with mortality data, so survival can no longer be released for: ${lost.map((s) => s.name).join(", ")}.`
      : `Every treatment group whose survival could be released still can (${x.released.after} of ${x.survival.length}).`,
  );
  const k = x.cellsBelowTen;
  if (k.newlyBelowTen > 0)
    points.push(`${k.newlyBelowTen} ${k.newlyBelowTen === 1 ? "cell of the stage by treatment table drops" : "cells of the stage by treatment table drop"} below 10 and ${k.newlyBelowTen === 1 ? "shows" : "show"} "<10".`);
  if (k.emptied > 0) points.push(`${k.emptied} ${k.emptied === 1 ? "cell of the stage by treatment table is" : "cells of the stage by treatment table are"} now empty.`);
  if (x.maxShift && Math.abs(x.maxShift.pp) >= shiftNote)
    points.push(
      `The mix changes: the share of ${whoOf(x.maxShift.dim, x.maxShift.label)} goes from ${pct(x.maxShift.before, 1)} to ${pct(x.maxShift.after, 1)} (${x.maxShift.pp > 0 ? "+" : ""}${x.maxShift.pp.toFixed(1)} points).`,
    );
  else points.push(`The mix by age, sex and stage changes by less than ${shiftNote} percentage point.`);
  const both = x.survival.filter((s) => s.before.released && s.after.released && s.before.medianMonths !== null && s.after.medianMonths !== null);
  if (both.length) {
    const delta = (s: SurvivalCompare) => Math.abs((s.after.medianMonths ?? 0) - (s.before.medianMonths ?? 0));
    const top = both.reduce((a, s) => (delta(s) > delta(a) ? s : a));
    points.push(
      delta(top) === 0
        ? "Median survival by treatment does not change."
        : `Median survival changes most for ${top.name} (${fmtCount(top.before.withMortality)} → ${fmtCount(top.after.withMortality)} patients with mortality data): from ${top.before.medianMonths} to ${top.after.medianMonths} months.${top.after.withMortality < SMALL_GROUP ? " In a group this small, medians move by chance." : ""}`,
    );
  }
  return { headline, points };
}

/** The hospital's view in plain words: who is left out across its described datasets. */
export function hospitalOptOutSummary(
  population: OptOutPerson[],
  datasets: DatasetExclusion[],
  rates: Record<AgeGroup, number>,
  rate: number,
  pattern: Pattern,
): { headline: string; points: string[] } {
  const excluded = population.filter((p) => personOptedOut(p, rates)).length;
  if (excluded === 0) return { headline: rate === 0 ? "With no opt-outs, no one is left out." : "No one is left out in this scenario.", points: [] };
  return {
    headline: `${pattern.name}, ${rateText(rate)} across the hospital: ${fmtCount(excluded)} of ${fmtCount(population.length)} patients in its described datasets are left out of permits issued, and requests approved, after they opt out.`,
    points: [
      ...datasets.map((d) => `${d.name}: ${fmtCount(d.excluded)} of ${fmtCount(d.persons)} patients left out.`),
      "In this demo, each preparation leaves out the people who opted out before the permit was issued or the request approved.",
    ],
  };
}
