import assert from "node:assert/strict";
import { test } from "node:test";
import { findRepoRoot, loadSecondaryUse } from "@demo-hub/content";
import { ageBand, hospitalNumber, optedOut, pseudonym, requestWalkthrough, type StudyMeta, type StudyRow } from "../src/lib/su-request-model";

const c = loadSecondaryUse(findRepoRoot());
const meta: StudyMeta = {
  treatments: [
    { id: "surgery", name: "Surgery" },
    { id: "chemo", name: "Chemotherapy" },
    { id: "rare", name: "Rare treatment" },
  ],
  stages: ["I", "II", "III", "IV"],
  biomarkers: [{ id: "egfr", name: "EGFR mutation", labels: { positive: "detected", negative: "not detected" } }],
};
// 400 synthetic rows: 200 surgery (stage I), 195 chemotherapy (stage IV), 5 rare (stage IV).
const rows: StudyRow[] = Array.from({ length: 400 }, (_, k) => {
  const t = k < 200 ? "surgery" : k < 395 ? "chemo" : "rare";
  return {
    personId: 1000 + k,
    sex: k % 2 ? "F" : "M",
    yearOfBirth: 1950 + (k % 20),
    age: 55 + (k % 20),
    dxDate: `2020-0${1 + (k % 9)}-15`,
    stage: t === "surgery" ? "I" : "IV",
    subtype: "Adenocarcinoma",
    treatment: t,
    followup: 6 + (k % 40),
    died: k % 3 === 0 ? null : k % 2 === 0,
    biomarkers: { egfr: k % 4 === 0 ? null : k % 5 === 0 },
  };
});

test("opt-out exclusion is deterministic and close to the scenario rate", () => {
  const a = requestWalkthrough(c, rows, meta);
  const b = requestWalkthrough(c, [...rows].reverse(), meta);
  assert.deepEqual(a.funnel, b.funnel);
  assert.equal(a.funnel.atSite, 400);
  assert.equal(a.funnel.atSite - a.funnel.optedOut, a.funnel.delivered);
  // Over many ids the share is the scenario rate.
  const many = Array.from({ length: 100000 }, (_, k) => optedOut(k, 0.02)).filter(Boolean).length / 100000;
  assert.ok(Math.abs(many - 0.02) < 0.003, `share ${many}`);
  assert.equal(optedOut(5, 0), false);
});

test("pseudonymised rows drop identifiers and coarsen dates and ages", () => {
  const w = requestWalkthrough(c, rows, meta);
  const after = w.after.map((r) => r.label);
  assert.ok(!after.includes("Hospital number") && !after.includes("Year of birth") && !after.includes("Date of diagnosis"));
  assert.ok(w.after[0].values.every((v) => /^P-[0-9A-F]{6}$/.test(v)));
  assert.ok(w.after.find((r) => r.label === "Month of diagnosis")!.values.every((v) => /^[A-Z][a-z]{2} \d{4}$/.test(v)));
  assert.equal(w.before[0].values.length, 3);
  // The three example rows show each vital status once: died, alive and not known.
  assert.deepEqual([...w.after.find((r) => r.label === "Died")!.values].sort(), ["No", "Not known (no mortality link)", "Yes"]);
  assert.match(hospitalNumber(1), /^H\d{7}$/);
  assert.notEqual(pseudonym(1), pseudonym(2));
  assert.equal(ageBand(64), "60 to 69");
  assert.equal(ageBand(93), "90 and over");
});

test("survival is released only for groups with 10 or more patients with mortality data", () => {
  const w = requestWalkthrough(c, rows, meta);
  const rare = w.survival.find((g) => g.id === "rare")!;
  assert.equal(rare.released, false);
  assert.equal(rare.medianMonths, null);
  assert.equal(rare.points.length, 0);
  for (const g of w.survival.filter((x) => x.released)) {
    assert.ok(g.withMortality >= 10);
    assert.ok(g.withMortality <= g.patients);
  }
});

test("counts add up to the delivered patients", () => {
  const w = requestWalkthrough(c, rows, meta);
  assert.equal(w.counts.total, w.funnel.delivered);
  assert.deepEqual(w.counts.stages, ["I", "IV"]);
  assert.equal(w.counts.rowTotals.reduce((a, b) => a + b, 0), w.counts.total);
});

test("the log names only the people in the permit and ends with the output review", () => {
  const w = requestWalkthrough(c, rows, meta);
  const accounts = new Set(c.request.people.map((p) => p.account));
  for (const l of w.log) {
    const m = l.who.match(/^(user-\d{2})/);
    if (m) assert.ok(accounts.has(m[1]));
  }
  assert.match(w.log[w.log.length - 1].action, /2 released, 1 refused/);
});
