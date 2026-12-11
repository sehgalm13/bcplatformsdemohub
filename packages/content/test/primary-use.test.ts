import assert from "node:assert/strict";
import { test } from "node:test";
import { checkPrimaryUse, findRepoRoot, gettingStarted, integrationMap, integrationRoadmap, loadEhds, loadPrimaryUse, roadmapSummary, sampleSystems, supplierView, templateSystems, type RoadmapSystem } from "../src/index";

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

test("capabilities answered no or partly become packages due on their date; not assessed only counts", () => {
  const r = integrationRoadmap(c, [], [], { "cap:restrictions": "in-progress" }, { restrictions: "no", "access-log": "partly", "author-time": "yes", download: null, bogus: "no" });
  const caps = r.packages.filter((p) => p.step === "capability");
  assert.deepEqual(caps.map((p) => p.key).sort(), ["cap:access-log", "cap:restrictions"]);
  const restr = caps.find((p) => p.key === "cap:restrictions")!;
  assert.equal(restr.status, "in-progress");
  assert.equal(restr.due, c.capabilities.find((x) => x.id === "restrictions")!.due);
  assert.ok(restr.refs.includes("ehds-a8"));
  assert.equal(r.counts.capabilities.yes, 1);
  assert.equal(r.counts.capabilities.no, 1);
  assert.equal(r.counts.capabilities.partly, 1);
  assert.equal(r.counts.capabilities.notAssessed, c.capabilities.length - 3);
  // Capability packages come after the category work within their lane.
  const lane = r.lanes.find((l) => l.due === restr.due)!;
  assert.equal(lane.packages.at(-1)!.step, "capability");
});

test("the sample roadmap: capability packages follow the YAML", () => {
  const r = integrationRoadmap(c, sampleSystems(c), [], c.sample.progress, c.sample.capabilities);
  const expected = Object.entries(c.sample.capabilities).filter(([, v]) => v === "no" || v === "partly").length;
  assert.equal(r.packages.filter((p) => p.step === "capability").length, expected);
  assert.equal(r.packages.find((p) => p.key === "cap:access-log")!.status, "in-progress");
});

test("the integration map: a system is a gap until every category it holds is connected", () => {
  const systems: RoadmapSystem[] = [
    { key: "rx", name: "Rx", kind: "prescribing", supplierStatus: "confirmed", levels: { "e-prescriptions": 3 } },
    { key: "ehr", name: "EHR", kind: "ehr", supplierStatus: "unknown", levels: { "patient-summaries": 3, "discharge-reports": null } },
    { key: "lab", name: "Lab", kind: "lab", supplierStatus: "unknown", levels: { "test-results": 1 } },
    { key: "misc", name: "Other", kind: "other", supplierStatus: "unknown", levels: {} },
  ];
  const m = integrationMap(c, systems, [], { "national-connection": "yes", "patient-access": "partly" });
  assert.deepEqual(m.systems.map((s) => [s.key, s.level, s.gap]), [["rx", 3, false], ["ehr", 3, true], ["lab", 1, true]]);
  assert.deepEqual(m.services.map((s) => [s.id, s.gap]), [["ncp", false], ["patient-access", true], ["professional-access", true]]);
  assert.deepEqual(m.unheld.sort(), ["e-dispensations", "imaging"]);
});

test("suppliers: grouped, least settled first, with the categories still open", () => {
  const rows = supplierView(c, sampleSystems(c));
  assert.equal(rows[0].status, "unknown");
  const ehr = rows.find((r) => r.supplier === "EHR supplier (fictional)")!;
  // The EHR supplier also makes the prescribing module (connected): only the EHR's categories are open.
  assert.deepEqual(ehr.systems.map((s) => s.key).sort(), ["ehr", "prescribing"]);
  assert.deepEqual(ehr.open, ["patient-summaries", "discharge-reports"]);
  assert.equal(ehr.status, "unknown");
  assert.equal(ehr.due, "2029-03-26");
  assert.ok(rows.every((r) => r.supplier.length > 0));
});

test("the roadmap summary reads the sample in plain sentences, from the numbers only", () => {
  const sys = sampleSystems(c);
  const r = integrationRoadmap(c, sys, [], c.sample.progress, c.sample.capabilities);
  const s = roadmapSummary(c, r, sys);
  assert.equal(s.headline, "1 of 6 priority categories is connected for exchange. Next date: 26 March 2029.");
  const by = s.points[0];
  assert.match(by, /^By 26 March 2029: Patient summary: electronic, local format in the Electronic health record \(1 system not assessed\); e-Dispensations: structured and coded in the Hospital pharmacy system\.$/);
  assert.ok(s.points.some((p) => p.startsWith("Biggest gap: imaging, not electronic in the Scanned imaging report archive, due 26 March 2031.")));
  assert.ok(s.points.some((p) => p.startsWith("2 of 14 capabilities in place, 6 partly, 1 not assessed. Not in place yet:")));
  assert.ok(s.points.some((p) => /suppliers have not confirmed EHDS plans/.test(p) && p.includes("EHR supplier (fictional) for Patient summary and Discharge reports;")));
  assert.match(s.points.at(-1)!, /^27 work packages to the Article 105 dates, 16 led by BC Platforms as integrator, 4 in progress\.$/);
});

test("the roadmap summary: nothing assessed, and everything connected", () => {
  const t = templateSystems(c).map((s, i) => ({ key: `s${i}`, name: s.name, kind: s.kind, supplierStatus: "unknown" as const, levels: s.levels }));
  const empty = roadmapSummary(c, integrationRoadmap(c, t, [], {}), t);
  assert.equal(empty.headline, "Nothing is assessed yet.");
  // The printed report gives no instructions meant for the presenter.
  const client = roadmapSummary(c, integrationRoadmap(c, t, [], {}), t, [], "client");
  assert.ok(client.points.every((p) => !/tab/i.test(p)));
  const done = t.map((s) => ({ ...s, supplierStatus: "confirmed" as const, levels: Object.fromEntries(Object.keys(s.levels).map((k) => [k, 3])) }));
  const all = Object.fromEntries(c.capabilities.map((x) => [x.id, "yes"]));
  const s = roadmapSummary(c, integrationRoadmap(c, done, [], {}, all), done);
  assert.equal(s.headline, "All 6 applicable priority categories are connected for exchange.");
  assert.deepEqual(s.points, ["14 of 14 capabilities in place.", "0 work packages to the Article 105 dates, 0 led by BC Platforms as integrator."]);
});

test("getting started ticks itself off; the report step is never ticked", () => {
  const t = templateSystems(c).map((s, i) => ({ key: `s${i}`, name: s.name, kind: s.kind, supplierStatus: "unknown" as const, levels: s.levels }));
  const g0 = gettingStarted(t, integrationRoadmap(c, t, [], {}));
  assert.deepEqual(g0.steps.map((s) => s.done), [false, false, false, false, false]);
  assert.equal(g0.complete, false);
  const rated = t.map((s) => ({ ...s, supplier: "Supplier (fictional)", levels: Object.fromEntries(Object.keys(s.levels).map((k) => [k, 1])) }));
  const all = Object.fromEntries(c.capabilities.map((x) => [x.id, "partly"]));
  const r = integrationRoadmap(c, rated, [], { "code:s0": "in-progress" }, all);
  const g = gettingStarted(rated, r);
  assert.deepEqual(g.steps.map((s) => s.done), [true, true, true, true, false]);
  assert.equal(g.complete, true);
});
