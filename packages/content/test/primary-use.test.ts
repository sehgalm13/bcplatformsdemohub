import assert from "node:assert/strict";
import { test } from "node:test";
import { checkPrimaryUse, findRepoRoot, integrationRoadmap, loadEhds, loadPrimaryUse, sampleSystems, templateSystems, type RoadmapSystem } from "../src/index";

const root = findRepoRoot();
const c = loadPrimaryUse(root);
const ehds = loadEhds(root);

test("primary-use content passes its cross-checks", () => {
  assert.deepEqual(checkPrimaryUse(c, ehds.regulation), []);
});

test("a category's status is its bottleneck, and unassessed holders are counted", () => {
  const r = integrationRoadmap(c, sampleSystems(c), [], {});
  const imaging = r.coverage.find((x) => x.id === "imaging")!;
  assert.equal(imaging.status, 0); // PACS at 1, scanned archive at 0
  const ps = r.coverage.find((x) => x.id === "patient-summaries")!;
  assert.equal(ps.status, 1);
  assert.equal(ps.notAssessed, 1); // the oncology system is not assessed yet
  assert.equal(r.coverage.find((x) => x.id === "e-prescriptions")!.status, 3);
});

test("packages follow the ladder: a level-0 system needs register, code and connect; level 2 only connect", () => {
  const systems: RoadmapSystem[] = [
    { key: "a", name: "A", kind: "ehr", supplierStatus: "confirmed", levels: { "patient-summaries": 0 } },
    { key: "b", name: "B", kind: "lab", supplierStatus: "confirmed", levels: { "test-results": 2 } },
  ];
  const r = integrationRoadmap(c, systems, [], {});
  const keys = r.packages.map((p) => p.key);
  for (const k of ["register:a", "code:a", "connect:a", "connect:b"]) assert.ok(keys.includes(k), k);
  assert.ok(!keys.includes("code:b") && !keys.includes("register:b"));
  // Categories nobody holds get a "decide where it is registered" package.
  for (const x of ["e-prescriptions", "e-dispensations", "imaging", "discharge-reports"]) assert.ok(keys.includes(`unheld:${x}`), x);
});

test("due dates come from the earliest category; lanes are ordered by date and step", () => {
  const systems: RoadmapSystem[] = [{ key: "a", name: "A", kind: "specialist", supplierStatus: "unknown", levels: { "patient-summaries": 1, "test-results": 1 } }];
  const r = integrationRoadmap(c, systems, ["e-dispensations"], {});
  const code = r.packages.find((p) => p.key === "code:a")!;
  assert.equal(code.due, "2029-03-26"); // patient summaries (2029) before test results (2031)
  assert.deepEqual(code.categories, ["patient-summaries", "test-results"]);
  assert.ok(r.packages.some((p) => p.key === "supplier:a"));
  assert.ok(!r.packages.some((p) => p.key === "unheld:e-dispensations")); // not applicable
  assert.deepEqual(r.lanes.map((l) => l.due), [...r.lanes.map((l) => l.due)].sort());
  const first = r.lanes[0].packages.map((p) => p.step);
  assert.ok(first.indexOf("supplier") < first.indexOf("code"));
});

test("confirmed suppliers and fully connected categories need no package; progress is kept by key", () => {
  const systems: RoadmapSystem[] = [{ key: "rx", name: "Rx", kind: "prescribing", supplierStatus: "unknown", levels: { "e-prescriptions": 3 } }];
  const r = integrationRoadmap(c, systems, [], { "unheld:imaging": "done", "bogus:x": "done" });
  assert.ok(!r.packages.some((p) => p.system?.key === "rx"));
  assert.equal(r.packages.find((p) => p.key === "unheld:imaging")!.status, "done");
  assert.equal(r.counts.connected, 1);
});

test("the hospital template holds every category, each not assessed yet", () => {
  const t = templateSystems(c);
  assert.ok(t.length >= 3);
  for (const s of t) for (const v of Object.values(s.levels)) assert.equal(v, null);
  const held = new Set(t.flatMap((s) => Object.keys(s.levels)));
  for (const x of c.categories) assert.ok(held.has(x.id), x.id);
  const r = integrationRoadmap(c, t.map((s, i) => ({ key: `s${i}`, name: s.name, kind: s.kind, supplierStatus: "unknown", levels: s.levels })), [], {});
  assert.ok(r.packages.every((p) => p.step === "assess"));
});

test("a category marked as not applicable gets no packages", () => {
  const t = templateSystems(c);
  const r = integrationRoadmap(c, t.map((s, i) => ({ key: `s${i}`, name: s.name, kind: s.kind, supplierStatus: "unknown", levels: s.levels })), ["e-dispensations"], {});
  assert.ok(!r.packages.some((p) => p.categories.includes("e-dispensations")));
});
