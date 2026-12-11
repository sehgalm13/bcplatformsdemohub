import assert from "node:assert/strict";
import { test } from "node:test";
import { findRepoRoot, loadSecondaryUse } from "@demo-hub/content";
import { buildLabel, datasetDescription, categoryNamesFrom, fmtCount, type DatasetFacts } from "../src/lib/secondary-use-model";

const c = loadSecondaryUse(findRepoRoot());
const registry = c.catalogue.datasets.find((d) => d.id === "cancer-registry")!;
const outpatient = c.catalogue.datasets.find((d) => d.id === "chronic-outpatient")!;

const facts: DatasetFacts = {
  datasetId: "cancer-registry",
  patients: 1000,
  female: 520,
  male: 480,
  ageBands: [{ band: "under 50", n: 300 }, { band: "50 and over", n: 700 }],
  period: { from: "2016-01-01", to: "2025-11-30" },
  extractEnd: "2025-12-31",
  meanFollowUpMonths: 40.25,
  completeness: [
    { id: "diagnoses", label: "Diagnoses", share: 1 },
    { id: "labs", label: "Laboratory results", share: 0.49 },
    { id: "outcomes", label: "Outcomes", share: 0.5 },
  ],
  duplicates: 0,
  invalidAges: 0,
  outsideObservation: 3,
  afterDeath: 0,
  mortalityLinked: 0.3,
  tables: [{ table: "person", rows: 1000 }, { table: "condition_occurrence", rows: 1200 }],
  concepts: 42,
  byIndication: [{ id: "nsclc", name: "Non-small cell lung cancer", n: 1000 }],
};
const maturity = { level: 2, name: "Developing", source: "Sample" };

const item = (els: ReturnType<typeof buildLabel>, point: string, label: string) =>
  els.find((e) => e.point === point)!.items.find((i) => i.label === label)!;

test("label has the six Article 78(3) elements in order", () => {
  const els = buildLabel(c, registry, facts, maturity);
  assert.deepEqual(els.map((e) => e.point), ["a", "b", "c", "d", "e", "f"]);
});

test("completeness under the threshold is flagged, at the threshold it is not", () => {
  const els = buildLabel(c, registry, facts, maturity);
  assert.equal(item(els, "b", "Completeness: Laboratory results").status, "flag");
  assert.equal(item(els, "b", "Completeness: Outcomes").status, "ok");
  assert.equal(item(els, "f", "Linked to the mortality registry").status, "flag");
});

test("accuracy and representativity are never computed", () => {
  const els = buildLabel(c, registry, facts, maturity);
  assert.equal(item(els, "b", "Accuracy").status, "not-assessed");
  assert.equal(item(els, "d", "Representativity").status, "not-assessed");
});

test("small counts show as <10 and access and provision are declared", () => {
  const els = buildLabel(c, registry, facts, maturity);
  assert.equal(item(els, "b", "Validity").value, "<10 records out of range");
  assert.equal(item(els, "b", "Validity").status, "flag");
  assert.ok(els.find((e) => e.point === "e")!.items.every((i) => i.status === "declared"));
  assert.equal(fmtCount(0), "0");
  assert.equal(fmtCount(9), "<10");
  assert.equal(fmtCount(12345), "12,345");
});

test("timeliness reports the lag to the end of the extract", () => {
  assert.match(item(buildLabel(c, registry, facts, maturity), "b", "Timeliness").value, /1 month before the end/);
  const same = { ...facts, period: { ...facts.period, to: "2025-12-31" } };
  assert.match(item(buildLabel(c, registry, same, maturity), "b", "Timeliness").value, /the end of the extract$/);
});

test("a dataset without a mortality registry link says so, without a gap", () => {
  const els = buildLabel(c, outpatient, { ...facts, datasetId: "chronic-outpatient", mortalityLinked: null }, null);
  assert.equal(item(els, "f", "Linked to the mortality registry").value, "No link");
  assert.equal(item(els, "f", "Linked to the mortality registry").status, "ok");
  assert.equal(item(els, "f", "Merged sources").value, `${outpatient.sources.length} sources linked by patient`);
});

test("only the kinds of data a dataset holds are listed, and the scope reads as a sentence", () => {
  assert.deepEqual(outpatient.data_types, ["diagnoses", "medications", "labs"]);
  assert.equal(outpatient.mortality_link, false);
  const two = { ...facts, byIndication: [{ id: "t2d", name: "Type 2 diabetes", n: 600 }, { id: "ra", name: "Rheumatoid arthritis", n: 450 }] };
  const d = datasetDescription(c, outpatient, two, {});
  assert.match(d.fields.find((f) => f.id === "scope")!.value, /type 2 diabetes or rheumatoid arthritis, diagnosed/);
});

test("an unmapped dataset flags its data model and dictionary; no maturity means not assessed", () => {
  const els = buildLabel(c, outpatient, { ...facts, datasetId: "chronic-outpatient" }, null);
  assert.equal(item(els, "a", "Data model").status, "flag");
  assert.equal(item(els, "a", "Data dictionary").status, "flag");
  assert.equal(item(els, "c", "Quality management maturity").status, "not-assessed");
  assert.equal(item(buildLabel(c, registry, facts, maturity), "c", "Quality management maturity").status, "flag");
});

test("description has the Article 77(1) fields and names the categories", () => {
  const names = categoryNamesFrom("(a) electronic health data from EHRs;\n(k) data from registries;\n(l) data from medical registries and mortality registries; and");
  assert.equal(names.l, "data from medical registries and mortality registries");
  const d = datasetDescription(c, registry, facts, names);
  assert.deepEqual(d.fields.map((f) => f.id), ["source", "scope", "characteristics", "nature", "conditions"]);
  assert.match(d.fields.find((f) => f.id === "nature")!.value, /\(a\) electronic health data from EHRs/);
  assert.equal(d.machine.illustrative, true);
});
