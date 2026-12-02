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
