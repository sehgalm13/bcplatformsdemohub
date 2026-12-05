import assert from "node:assert/strict";
import { test } from "node:test";
import { buildUnifyModel, formatDate, rawResult, type UnifyInput } from "../src/lib/unify-model";

const oncology: UnifyInput = {
  indication: {
    id: "nsclc",
    name: "Non-small cell lung cancer",
    conceptId: 2000000101,
    biomarkers: [
      { id: "egfr", name: "EGFR mutation", conceptId: 2000000201, labels: { positive: "detected", negative: "not detected" } },
      { id: "alk", name: "ALK fusion", conceptId: 2000000203, labels: { positive: "detected", negative: "not detected" } },
    ],
    treatments: [{ id: "chemo", name: "Chemotherapy", conceptId: 2000000305 }],
    subtypeName: "Histology",
    hasStages: true,
  },
  diagnosis: { code: "C34", text: "Malignant neoplasm of bronchus and lung" },
  site: { name: "Synthetic site JP-2", country: "JP", countryName: "Japan", dateFormat: "YYYY/MM/DD" },
  person: { id: 246, sex: "F", yearOfBirth: 1981, ageAtDx: 38, dxDate: "2019-11-01", treatment: "chemo", died: true },
  events: [
    { table: "condition_occurrence", date: "2019-11-01", conceptId: 2000000101, concept: "Non-small cell lung cancer", valueId: null, value: "" },
    { table: "drug_exposure", date: "2019-11-01", conceptId: 2000000305, concept: "Chemotherapy", valueId: null, value: "" },
    { table: "measurement", date: "2019-11-01", conceptId: 2000000201, concept: "EGFR mutation", valueId: 2000000902, value: "Not detected" },
    { table: "measurement", date: "2019-11-01", conceptId: 2000000203, concept: "ALK fusion", valueId: 2000000901, value: "Detected" },
    { table: "measurement", date: "2019-11-01", conceptId: 2000000601, concept: "Histology", valueId: 2000000909, value: "Adenocarcinoma" },
    { table: "measurement", date: "2019-11-01", conceptId: 2000000600, concept: "Tumour stage", valueId: 2000000908, value: "Stage IV" },
    { table: "death", date: "2020-02-01", conceptId: null, concept: "Death", valueId: null, value: "" },
  ],
  gender: { id: 8532, name: "FEMALE" },
  stageConcept: "Tumour stage",
};

test("dates are written in each source system's format", () => {
  assert.equal(formatDate("2019-11-01", "DD.MM.YYYY"), "01.11.2019");
  assert.equal(formatDate("2019-11-01", "MM/DD/YYYY"), "11/01/2019");
  assert.equal(formatDate("2019-11-01", "YYYY/MM/DD"), "2019/11/01");
  assert.equal(formatDate("2019-11-01", "YYYYMMDD"), "20191101");
  assert.equal(rawResult("not detected", false, true), "NEG");
  assert.equal(rawResult("not detected", false, false), "NOT DETECTED");
});

test("every OMOP row traces back to exactly one source, and nothing is added", () => {
  const m = buildUnifyModel(oncology);
  // One lineage row per OMOP event, plus the person.
  assert.equal(m.lineage.length, oncology.events.length + 1);
  for (const e of oncology.events) assert.equal(m.lineage.filter((l) => l.table === e.table && l.row.startsWith(e.concept)).length, 1, e.concept);
  // Stage and histology come only from the note; results from the lab; death from the registry.
  assert.equal(m.lineage.find((l) => l.row.startsWith("Tumour stage"))!.system, "note");
  assert.equal(m.lineage.find((l) => l.row.startsWith("Histology"))!.system, "note");
  assert.equal(m.lineage.find((l) => l.row.startsWith("EGFR mutation"))!.system, "lab");
  assert.equal(m.lineage.find((l) => l.table === "death")!.system, "registry");
});

test("the note repeats a lab result: extracted as a duplicate, loaded once", () => {
  const m = buildUnifyModel(oncology);
  const dup = m.note.extracted.find((e) => e.status === "duplicate")!;
  assert.equal(dup.field, "EGFR mutation");
  assert.equal(m.note.text.slice(dup.start, dup.end), dup.span);
  assert.equal(m.mappings.filter((x) => x.system === "note").length, 2, "only stage and histology are mapped from the note");
  for (const e of m.note.extracted) assert.equal(m.note.text.slice(e.start, e.end), e.span);
});

test("review: only suggestions from free text and new local codes wait for a reviewer", () => {
  const m = buildUnifyModel(oncology);
  assert.deepEqual(m.mappings.filter((x) => x.review).map((x) => x.key).sort(), ["note-histology", "note-stage", "tx-code"]);
  const waiting = m.lineage.filter((l) => l.needs.length).map((l) => l.table);
  assert.deepEqual(waiting.sort(), ["drug_exposure", "measurement", "measurement"]);
});

test("each source system uses its own identifier; all link to one person", () => {
  const m = buildUnifyModel(oncology);
  const ehr = m.sources.find((s) => s.id === "ehr")!;
  const lab = m.sources.find((s) => s.id === "lab")!;
  assert.notEqual(ehr.idValue, lab.idValue);
  assert.equal(m.personId, "SYN-246");
  assert.equal(new Set(m.links.map((l) => l.system)).size, m.links.length);
  assert.equal(lab.rows.length, 2);
  assert.equal(ehr.rows[0][1], "2019/11/01");
});

test("without stage or subtype, the first result is only in the note (new) and not in the lab system", () => {
  const t2d: UnifyInput = {
    ...oncology,
    indication: {
      id: "t2d",
      name: "Type 2 diabetes",
      conceptId: 2000000103,
      biomarkers: [{ id: "hba1c-high", name: "HbA1c", conceptId: 2000000206, labels: { positive: "above target", negative: "at or below target" } }],
      treatments: [{ id: "metformin", name: "Metformin", conceptId: 2000000320 }],
      subtypeName: null,
      hasStages: false,
    },
    stageConcept: null,
    person: { ...oncology.person, died: null },
    events: [
      { table: "condition_occurrence", date: "2020-03-01", conceptId: 2000000103, concept: "Type 2 diabetes", valueId: null, value: "" },
      { table: "measurement", date: "2020-03-01", conceptId: 2000000206, concept: "HbA1c", valueId: 2000000914, value: "Above target" },
      { table: "drug_exposure", date: "2020-03-01", conceptId: 2000000320, concept: "Metformin", valueId: null, value: "" },
    ],
  };
  const m = buildUnifyModel(t2d);
  assert.equal(m.sources.find((s) => s.id === "lab")!.rows.length, 0);
  assert.deepEqual(m.note.extracted.map((e) => [e.field, e.status]), [["HbA1c", "new"]]);
  assert.equal(m.lineage.find((l) => l.row.startsWith("HbA1c"))!.system, "note");
  // No registry linkage: vital status is unknown, never assumed.
  assert.ok(m.issues.some((i) => /never assumed alive/.test(i.resolution)));
  assert.ok(!m.links.some((l) => l.system === "registry"));
});
