import assert from "node:assert/strict";
import { test } from "node:test";
import { findRepoRoot, loadPatientSummary } from "@demo-hub/content";
import { buildPatientSummary, structuredView, supplementsFor, type PsInput } from "../src/lib/patient-summary-model";

const content = loadPatientSummary(findRepoRoot());

const base: PsInput = {
  content,
  setting: "hospital",
  person: { id: 4242, sex: "M", yearOfBirth: 1955, countryName: "Finland", site: "Synthetic site FI-1", dateFormat: "DD.MM.YYYY" },
  summaryDate: "2025-12-31",
  diagnoses: [
    { indication: "nsclc", name: "Non-small cell lung cancer", area: "Oncology", conceptId: 2000000101, icd: { code: "C34", text: "Malignant neoplasm of bronchus and lung" }, date: "2025-03-10", focus: true },
    { indication: "t2d", name: "Type 2 diabetes", area: "Cardiometabolic", conceptId: 2000000103, icd: { code: "E11", text: "Type 2 diabetes mellitus" }, date: "2019-06-02", focus: false },
  ],
  events: [
    { table: "measurement", date: "2025-03-12", conceptId: 2000000600, concept: "Tumour stage", value: "Stage III", indication: "nsclc" },
    { table: "measurement", date: "2025-03-20", conceptId: 2000000201, concept: "EGFR mutation", value: "Not detected", indication: "nsclc" },
    { table: "measurement", date: "2019-06-02", conceptId: 2000000206, concept: "HbA1c", value: "Above target", indication: "t2d" },
    { table: "drug_exposure", date: "2025-04-01", conceptId: 2000000304, concept: "Chemo-immunotherapy", value: "", indication: "nsclc" },
    { table: "drug_exposure", date: "2019-06-20", conceptId: 2000000320, concept: "Metformin", value: "", indication: "t2d" },
    { table: "drug_exposure", date: "2019-06-20", conceptId: 2000000324, concept: "Lifestyle only", value: "", indication: "t2d" },
    { table: "procedure_occurrence", date: "2025-03-30", conceptId: 2000000300, concept: "Surgery", value: "", indication: "nsclc" },
  ],
};

test("the same synthetic person always gets the same supplementary records", () => {
  assert.deepEqual(supplementsFor(base), supplementsFor(base));
  assert.notDeepEqual(supplementsFor(base), supplementsFor({ ...base, person: { ...base.person, id: 4243 } }));
});

test("supplements are coherent: dates inside life, pregnancy only for women, a port where chemotherapy was given", () => {
  const s = supplementsFor(base);
  for (const v of [...s.vaccinations, ...s.devices]) assert.ok(v.date >= s.birthDate && v.date <= base.summaryDate, v.name);
  assert.equal(s.pregnancies, null);
  const port = s.devices.find((v) => v.code === "DEV-PORT");
  assert.ok(port && port.date < "2025-04-01", "port placed before chemotherapy");
  const female = supplementsFor({ ...base, person: { ...base.person, sex: "F" } });
  assert.ok(female.pregnancies !== null && female.pregnancies >= 0);
  const noChemo = supplementsFor({ ...base, events: base.events.filter((e) => !/chemo/i.test(e.concept)) });
  assert.ok(!noChemo.devices.some((v) => v.code === "DEV-PORT"));
  // Seasonal influenza only from 60.
  const young = supplementsFor({ ...base, person: { ...base.person, yearOfBirth: 1990 } });
  assert.ok(!young.vaccinations.some((v) => v.code === "VAC-FLU"));
});

test("hospital: every item sits in one Annex I section; duplicates are loaded once; non-medicines are left out", () => {
  const m = buildPatientSummary(base);
  const sections = new Set(content.sections.map((s) => s.id));
  for (const i of m.items) assert.ok(sections.has(i.section), i.section);
  const meds = m.items.filter((i) => i.section === "medicines");
  assert.deepEqual(meds.map((i) => i.label).sort(), ["Chemo-immunotherapy", "Metformin"]);
  assert.ok(meds.every((i) => i.duplicates.length === 1 && i.duplicates[0].system === "pharmacy"));
  assert.equal(m.counts.duplicates, 2);
  // Chronic medicines stay current; oncology regimens within 12 months are current.
  assert.equal(meds.find((i) => i.label === "Metformin")!.status, "current");
  assert.equal(meds.find((i) => i.label === "Chemo-immunotherapy")!.status, "current");
  // Problems carry ICD-10.
  assert.deepEqual(m.items.filter((i) => i.section === "problems").map((i) => i.icd10?.code), ["E11", "C34"]);
});

test("section statuses: the hospital does not hold patient-provided data; pregnancy is not applicable for a man", () => {
  const m = buildPatientSummary(base);
  const st = Object.fromEntries(m.sections.map((s) => [s.id, s.status]));
  assert.equal(st["patient-provided"], "not-held");
  assert.equal(st.pregnancy, "not-applicable");
  assert.equal(st.rare, "not-applicable");
  assert.equal(st.problems, "filled");
  assert.equal(m.sections.length, 18);
  assert.equal(m.counts.filled + m.counts.gaps + m.counts.notApplicable + m.sections.filter((s) => s.status === "empty").length, 18);
});

test("treatment centre: vaccinations are not held, other problems come from the referral letter and wait for review", () => {
  const m = buildPatientSummary({ ...base, setting: "treatment-centre" });
  const st = Object.fromEntries(m.sections.map((s) => [s.id, s.status]));
  assert.equal(st.vaccinations, "not-held");
  assert.equal(st["patient-provided"], "filled");
  const t2d = m.items.find((i) => i.section === "problems" && i.label === "Type 2 diabetes")!;
  assert.equal(t2d.system, "referral");
  assert.equal(t2d.review, true);
  const nsclc = m.items.find((i) => i.section === "problems" && i.label === "Non-small cell lung cancer")!;
  assert.equal(nsclc.system, "specialist");
  assert.equal(nsclc.review, false);
  assert.ok(m.sources.find((s) => s.id === "referral")!.text!.includes("Type 2 diabetes".toLowerCase()));
  assert.ok(m.counts.review > 0);
});

test("checks pass on consistent data, and the structured view holds only confirmed items", () => {
  const m = buildPatientSummary({ ...base, setting: "treatment-centre" });
  assert.ok(m.checks.filter((c) => c.group !== "Review" && c.group !== "Completeness").every((c) => c.status === "pass"));
  const before = structuredView(m, new Set());
  const after = structuredView(m, new Set(m.items.filter((i) => i.review).map((i) => i.key)));
  const count = (v: ReturnType<typeof structuredView>) => v.sections.reduce((n, s) => n + s.entries.length, 0);
  assert.equal(count(after) - count(before), m.counts.review);
  assert.match(before.illustrative, /not the European electronic health record exchange format/);
});

test("source systems show their own identifiers and date format", () => {
  const m = buildPatientSummary(base);
  // One identifier per system, shared only where a system is part of another (the note in the EHR).
  assert.equal(m.sources.find((s) => s.id === "note")!.idValue, m.sources.find((s) => s.id === "ehr")!.idValue);
  assert.equal(new Set(m.sources.map((s) => s.idValue)).size, m.sources.length - 1);
  const lis = m.sources.find((s) => s.id === "lis")!;
  assert.ok(lis.rows.some((r) => r[0].includes("20.03.2025")));
});
