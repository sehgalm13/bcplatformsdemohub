import assert from "node:assert/strict";
import { test } from "node:test";
import { findRepoRoot, loadPatientSummary, loadPrimaryUse } from "@demo-hub/content";
import { categoryExamples } from "../src/lib/category-model";
import type { PsInput } from "../src/lib/patient-summary-model";

const root = findRepoRoot();
const content = loadPatientSummary(root);
const ex = loadPrimaryUse(root).examples;

const base: PsInput = {
  content,
  person: { id: 4242, sex: "M", yearOfBirth: 1955, countryName: "Finland", site: "Synthetic site FI-1", dateFormat: "DD.MM.YYYY" },
  summaryDate: "2025-12-31",
  diagnoses: [
    { indication: "nsclc", name: "Non-small cell lung cancer", area: "Oncology", conceptId: 2000000101, icd: { code: "C34", text: "Malignant neoplasm of bronchus and lung" }, date: "2025-03-10", focus: true },
    { indication: "t2d", name: "Type 2 diabetes", area: "Cardiometabolic", conceptId: 2000000103, icd: { code: "E11", text: "Type 2 diabetes mellitus" }, date: "2019-06-02", focus: false },
  ],
  events: [
    { table: "measurement", date: "2025-03-12", conceptId: 2000000600, concept: "Tumour stage", value: "Stage III", indication: "nsclc" },
    { table: "measurement", date: "2025-03-14", conceptId: 2000000601, concept: "Histology", value: "Adenocarcinoma", indication: "nsclc" },
    { table: "measurement", date: "2025-03-20", conceptId: 2000000201, concept: "EGFR mutation", value: "Not detected", indication: "nsclc" },
    { table: "measurement", date: "2019-06-02", conceptId: 2000000206, concept: "HbA1c", value: "Above target", indication: "t2d" },
    { table: "drug_exposure", date: "2025-04-01", conceptId: 2000000304, concept: "Chemo-immunotherapy", value: "", indication: "nsclc" },
    { table: "drug_exposure", date: "2019-06-20", conceptId: 2000000320, concept: "Metformin", value: "", indication: "t2d" },
    { table: "drug_exposure", date: "2019-06-20", conceptId: 2000000324, concept: "Lifestyle only", value: "", indication: "t2d" },
    { table: "procedure_occurrence", date: "2025-03-30", conceptId: 2000000300, concept: "Surgery", value: "", indication: "nsclc" },
  ],
};

test("category examples are deterministic per synthetic person", () => {
  assert.deepEqual(categoryExamples(base, ex), categoryExamples(base, ex));
});

test("e-prescription and e-dispensation: a medicine taken at home, dispensed on or after it was prescribed, never a dose", () => {
  const x = categoryExamples(base, ex);
  const rx = x["e-prescription"];
  assert.ok(rx.available);
  assert.match(rx.groups[0].fields[0].value, /^Metformin \(synthetic product\)$/);
  assert.ok(rx.groups.flatMap((g) => g.fields).every((f) => !/\d+\s?mg/i.test(f.value)), "no dose");
  const disp = x["e-dispensation"];
  assert.ok(disp.available);
  assert.ok(disp.dates.dispensed >= disp.dates.prescribed);
  assert.ok(disp.groups[0].fields[0].value.startsWith(rx.groups[1].fields[1].value.split(",")[0]), "dispensation refers to the prescription");
  // Only medicines given in hospital (oncology): a supportive medicine is prescribed at discharge.
  const hospitalOnly = { ...base, events: base.events.filter((e) => e.indication === "nsclc") };
  const y = categoryExamples(hospitalOnly, ex);
  assert.match(y["e-prescription"].groups[0].fields[0].value, /^Antiemetic \(synthetic product\)$/);
  assert.equal(y["e-prescription"].dates.prescribed, "2025-04-01"); // when the treatment in hospital started
  // Never prescribed for a diagnosis before it was made (a second cancer diagnosed later).
  const later = { ...hospitalOnly, diagnoses: [{ ...base.diagnoses[0], indication: "colorectal-cancer", name: "Colorectal cancer", focus: true }, { ...base.diagnoses[0], focus: false, date: "2025-06-01" }], events: [{ ...base.events[7], indication: "colorectal-cancer", date: "2023-04-29" }, { ...base.events[4], date: "2025-07-01" }] };
  const z = categoryExamples(later, ex)["e-prescription"];
  assert.ok(z.dates.prescribed >= "2025-06-01");
  assert.ok(z.checks.every((c) => c.status === "pass"));
  // Nothing to prescribe: an honest empty state for both.
  const none = categoryExamples({ ...base, events: base.events.filter((e) => e.table !== "drug_exposure") }, ex);
  assert.equal(none["e-prescription"].available, false);
  assert.equal(none["e-dispensation"].available, false);
});

test("discharge report: around the procedure, discharge on or after admission, inside the record", () => {
  const x = categoryExamples(base, ex)["discharge-report"];
  assert.ok(x.available);
  assert.equal(x.dates.admission, "2025-03-29");
  assert.ok(x.dates.discharge >= x.dates.admission && x.dates.discharge <= base.summaryDate);
  const days = (Date.parse(x.dates.discharge) - Date.parse(x.dates.admission)) / 86400000 + 1;
  assert.ok(days >= ex.stay.min_days && days <= ex.stay.max_days);
  assert.equal(x.groups.find((g) => g.heading === "Treatment")!.fields[0].label, "Procedure");
  // Clamped to the summary date.
  const late = categoryExamples({ ...base, summaryDate: "2025-03-30" }, ex)["discharge-report"];
  assert.ok(late.dates.discharge <= "2025-03-30");
});

test("imaging: one study per diagnosis at its staging date, the report on or after it, images referenced not copied", () => {
  const x = categoryExamples(base, ex).imaging;
  assert.equal(x.groups.length, 2);
  assert.equal(x.dates.study1, "2025-03-12"); // nsclc (the chosen indication): the staging date
  assert.equal(x.dates.study2, "2019-06-16"); // t2d: diagnosis + 14 days (screening)
  assert.ok(x.dates.report1 >= x.dates.study1);
  assert.match(x.groups[0].fields[1].value, /Stage III/);
  assert.match(x.groups[1].heading, /Retinal photography/);
  assert.ok(x.groups.every((g) => g.fields.some((f) => /stay in the imaging system/.test(f.value))));
});

test("test results: laboratory results and the pathology report, never the clinical stage", () => {
  const x = categoryExamples(base, ex)["test-results"];
  const labels = x.groups.flatMap((g) => g.fields.map((f) => f.label));
  assert.deepEqual(labels.sort(), ["EGFR mutation", "HbA1c", "Histology"]);
  assert.ok(x.groups.find((g) => g.heading === "Pathology report")!.fields[0].fromText);
});

test("every example: each item has an author and a time, all checks pass, dates inside the record", () => {
  const all = Object.values(categoryExamples(base, ex));
  for (const x of all) {
    assert.ok(x.available, x.id);
    for (const f of x.groups.flatMap((g) => g.fields)) assert.ok(f.author && f.at, `${x.id}: ${f.label}`);
    for (const c of x.checks) assert.equal(c.status, "pass", `${x.id}: ${c.check}`);
    for (const v of Object.values(x.dates)) assert.ok(v <= base.summaryDate, `${x.id}: ${v}`);
  }
});
