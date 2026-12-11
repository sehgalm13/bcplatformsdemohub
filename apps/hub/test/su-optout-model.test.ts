import assert from "node:assert/strict";
import { test } from "node:test";
import { findRepoRoot, loadSecondaryUse } from "@demo-hub/content";
import { ageGroup, datasetExclusions, optOutImpact, optOutSummary, optOutSweep, personOptedOut, scenarioRates, type OptOutPerson } from "../src/lib/su-optout-model";
import { optedOut, requestWalkthrough, type StudyMeta, type StudyRow } from "../src/lib/su-request-model";

const c = loadSecondaryUse(findRepoRoot());
const [even, younger, older] = c.opt_out.patterns;
const meta: StudyMeta = {
  treatments: [
    { id: "surgery", name: "Surgery" },
    { id: "chemo", name: "Chemotherapy" },
    { id: "rare", name: "Rare treatment" },
  ],
  stages: ["I", "II", "III", "IV"],
  biomarkers: [],
};
// 2,000 synthetic patients spread over age groups; 12 on a rare treatment (released only just).
const cohort: StudyRow[] = Array.from({ length: 2000 }, (_, k) => ({
  personId: 50_000 + k * 7,
  sex: k % 2 ? "F" : "M",
  yearOfBirth: 1950,
  age: 35 + (k % 55),
  dxDate: "2021-05-01",
  stage: ["I", "II", "III", "IV"][k % 4],
  subtype: null,
  treatment: k < 12 ? "rare" : k % 2 ? "surgery" : "chemo",
  followup: 3 + (k % 50),
  died: k < 12 ? k % 2 === 0 : k % 5 === 0 ? null : k % 3 === 0,
  biomarkers: {},
  data: { labs: k % 2 === 0, genomics: k % 3 === 0, imaging: k % 7 === 0 },
}));
const population: OptOutPerson[] = cohort.map((r) => ({ personId: r.personId, age: r.age }));

test("the even pattern is exactly the walkthrough's rule", () => {
  const rates = scenarioRates(population, 0.02, even);
  for (const g of Object.values(rates)) assert.equal(g, 0.02);
  for (const p of population) assert.equal(personOptedOut(p, rates), optedOut(p.personId, 0.02));
  const x = optOutImpact(cohort, meta, rates);
  assert.equal(x.excluded, requestWalkthrough(c, cohort, meta).funnel.optedOut);
});

test("uneven patterns keep the hospital's overall rate and shift the mix", () => {
  for (const pattern of [younger, older]) {
    const rates = scenarioRates(population, 0.1, pattern);
    const expected = population.reduce((a, p) => a + rates[ageGroup(p.age)], 0) / population.length;
    assert.ok(Math.abs(expected - 0.1) < 1e-9);
  }
  const ry = scenarioRates(population, 0.1, younger);
  assert.ok(ry["under-50"] > ry["65-79"] && ry["65-79"] > ry["80-plus"]);
  const x = optOutImpact(cohort, meta, ry);
  const under50 = x.composition[0].rows.find((r) => r.label === "Under 50")!;
  assert.ok(under50.after < under50.before, "younger people are fewer after opt-outs");
  const sum = optOutSummary(x, 0.1, younger, 0.5);
  assert.match(sum.points.join(" "), /The mix changes: the share of patients .* at first diagnosis goes from/);
});

test("a person's status does not depend on the dataset or view", () => {
  const rates = scenarioRates(population, 0.2, older);
  const [d] = datasetExclusions([{ id: "x", name: "X", persons: population }], rates);
  const x = optOutImpact(cohort, meta, rates);
  assert.equal(d.excluded, x.excluded);
  assert.equal(d.byGroup.reduce((a, g) => a + g.excluded, 0), d.excluded);
});

test("no opt-outs change nothing; more opt-outs never add patients", () => {
  const zero = optOutImpact(cohort, meta, scenarioRates(population, 0, even));
  assert.equal(zero.after, zero.before);
  assert.equal(zero.maxShift, null);
  assert.equal(optOutSummary(zero, 0, even, 1).headline, "With no opt-outs, the cohort is unchanged.");
  const sweep = optOutSweep(cohort, meta, population, c.opt_out.rates, even);
  for (let i = 1; i < sweep.length; i++) assert.ok(sweep[i].after <= sweep[i - 1].after);
});

test("a group that falls below 10 patients with mortality data is no longer released, and the summary says so", () => {
  const rare = cohort.filter((r) => r.treatment === "rare" && r.died !== null).length;
  assert.equal(rare, 12);
  // Find a rate at which the rare group drops below 10.
  const rate = c.opt_out.rates.find((r) => {
    const x = optOutImpact(cohort, meta, scenarioRates(population, r, even));
    return !x.survival.find((s) => s.id === "rare")!.after.released;
  });
  assert.ok(rate !== undefined, "at some scenario rate the rare group is suppressed");
  const x = optOutImpact(cohort, meta, scenarioRates(population, rate!, even));
  const s = optOutSummary(x, rate!, even, 1);
  assert.match(s.points.join(" "), /Rare treatment/);
  assert.match(s.headline, /^Evenly, /);
});

test("completeness is reported before and after for each kind of data", () => {
  const x = optOutImpact(cohort, meta, scenarioRates(population, 0.05, even));
  assert.deepEqual(
    x.completeness.map((k) => k.label),
    ["Linked to the mortality registry", "Laboratory results", "Genomics", "Imaging"],
  );
  for (const k of x.completeness) assert.ok(k.before >= 0 && k.before <= 1 && k.after >= 0 && k.after <= 1);
});

test("the hospital summary counts each person once across datasets", async () => {
  const { hospitalOptOutSummary } = await import("../src/lib/su-optout-model");
  const rates = scenarioRates(population, 0.05, even);
  const half = population.slice(0, 1000);
  const rows = datasetExclusions(
    [
      { id: "a", name: "A", persons: half },
      { id: "b", name: "B", persons: population },
    ],
    rates,
  );
  const s = hospitalOptOutSummary(population, rows, rates, 0.05, even);
  const total = population.filter((p) => personOptedOut(p, rates)).length;
  assert.match(s.headline, new RegExp(`${total.toLocaleString("en-GB")} of 2,000 patients`));
  assert.equal(s.points.length, 3);
});

test("cells are counted by what happens to each: one drops below 10, another empties", () => {
  const row = (personId: number, age: number, stage: string, treatment: string): StudyRow => ({
    personId, sex: "F", yearOfBirth: 1950, age, optAge: age, dxDate: "2021-01-01", stage, subtype: null, treatment, followup: 12, died: false, biomarkers: {},
  });
  // Stage I surgery: 10 patients, one under 50. Stage II chemotherapy: 1 patient, under 50.
  const rows = [...Array.from({ length: 9 }, (_, k) => row(10 + k, 70, "I", "surgery")), row(30, 40, "I", "surgery"), row(31, 40, "II", "chemo")];
  const everyoneUnder50 = { "under-50": 1, "50-64": 0, "65-79": 0, "80-plus": 0 };
  const x = optOutImpact(rows, meta, everyoneUnder50);
  assert.equal(x.cellsBelowTen.before, 1);
  assert.equal(x.cellsBelowTen.after, 1, "the net count alone would show no change");
  assert.equal(x.cellsBelowTen.newlyBelowTen, 1);
  assert.equal(x.cellsBelowTen.emptied, 1);
  const s = optOutSummary(x, 0.1, younger, 1).points.join(" ");
  assert.match(s, /1 cell of the stage by treatment table drops below 10/);
  assert.match(s, /1 cell of the stage by treatment table is now empty/);
});
