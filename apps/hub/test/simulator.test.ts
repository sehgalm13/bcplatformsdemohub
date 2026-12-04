import assert from "node:assert/strict";
import { test } from "node:test";
import { kaplanMeier } from "../src/lib/km";
import { count, fromSearchParams, toSearchParams } from "../src/lib/simulator-query";

test("Kaplan-Meier: textbook example", () => {
  // Deaths at 2 and 4, censored at 3 and 6, from five patients (one more death at 5).
  const km = kaplanMeier(
    [
      { time: 2, event: true },
      { time: 3, event: false },
      { time: 4, event: true },
      { time: 5, event: true },
      { time: 6, event: false },
    ],
    6,
  );
  assert.equal(km.n, 5);
  assert.equal(km.events, 3);
  assert.equal(km.points[1].s, 1);
  assert.equal(km.points[2].s, 0.8); // 1 - 1/5
  assert.ok(Math.abs(km.points[4].s - 0.8 * (1 - 1 / 3)) < 1e-9); // 3 at risk at t=4
  assert.ok(Math.abs(km.points[5].s - 0.8 * (2 / 3) * (1 - 1 / 2)) < 1e-9);
  assert.equal(km.medianMonths, 5);
});

test("Kaplan-Meier: median not reached", () => {
  const km = kaplanMeier([{ time: 10, event: true }, { time: 20, event: false }, { time: 30, event: false }], 24);
  assert.equal(km.medianMonths, null);
});

test("small cells are suppressed, zero is not", () => {
  assert.deepEqual(count(0), { value: 0, display: "0" });
  assert.deepEqual(count(7), { value: null, display: "<10" });
  assert.deepEqual(count(1234), { value: 1234, display: "1,234" });
});

test("simulator query survives a URL round trip", () => {
  const req = {
    indication: "nsclc",
    countries: ["FI", "JP"],
    minAge: 40,
    maxAge: 80,
    stages: ["III", "IV"],
    subtypes: ["Adenocarcinoma"],
    biomarkers: [{ id: "egfr", status: "positive" as const }],
    treatment: "egfr-tki",
    dataTypes: ["genomics"],
    minFollowUp: 6,
    survivalBy: "biomarker:egfr",
  };
  assert.deepEqual(fromSearchParams(toSearchParams(req)), req);
});

test("logistic regression on grouped data recovers known odds ratios", async () => {
  const { fitLogistic } = await import("../src/lib/logistic");
  const truth = [-1, 0.7, -0.4];
  // Expected (noise-free) counts for each combination of two binary inputs.
  const groups = [0, 1].flatMap((a) =>
    [0, 1].map((b) => {
      const p = 1 / (1 + Math.exp(-(truth[0] + truth[1] * a + truth[2] * b)));
      return { x: [a, b], n: 10000, y: 10000 * p };
    }),
  );
  const beta = fitLogistic(groups, 2)!;
  beta.forEach((v, i) => assert.ok(Math.abs(v - truth[i]) < 1e-6, `beta ${i}: ${v}`));
  // An input that never varies cannot be estimated.
  assert.equal(fitLogistic([{ x: [1], n: 100, y: 30 }], 1), null);
});

test("life tables from separate data holders add up to the life table of all patients", async () => {
  const { lifeTable, addLifeTables, curveFromLifeTable } = await import("../src/lib/km");
  const rows = Array.from({ length: 400 }, (_, i) => ({ time: (i * 7.3) % 70, event: i % 3 !== 0 }));
  const a = lifeTable(rows.slice(0, 150));
  const b = lifeTable(rows.slice(150));
  const whole = lifeTable(rows);
  assert.deepEqual(addLifeTables([a, b]), whole);
  const curve = curveFromLifeTable(whole);
  assert.equal(curve.points[0].s, 1);
  assert.ok(curve.points.every((p, i) => i === 0 || p.s <= curve.points[i - 1].s));
  assert.equal(curve.n, 400);
});
