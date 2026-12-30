import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";
import { loadDetailedDiseases, loadPatientSummary, loadPrimaryUse } from "@demo-hub/content";
import { detailedCategories, detailedChecks, detailedSummary, detailedUnify } from "../src/lib/detailed-demos-model";
import { joinSpans, lanes, RECORD_KINDS, recordCount, recordTable, valuePoints } from "../src/lib/detailed-page-model";
import { alerts, diagnoses, diseaseGroups, diseaseOf, icd10Of, inSentence, medicineName, medicines, oddities, personalText, pickPatient, plain, readDetailedExport, tests, unlistedDiagnoses, whoIs } from "../src/lib/detailed-patients-model";
import { csvRows } from "../src/lib/ema-studies-model";
import { exportCsv, exportLines, type Line } from "./detailed-export-write";

const ROOT = path.join(import.meta.dirname, "../../..");
const file = loadDetailedDiseases();
const read = (lines?: Line[]) => readDetailedExport(csvRows(exportCsv(lines)), "test.csv");
const site = { name: "Synthetic site DE-1", country: "DE", countryName: "Germany", dateFormat: "DD.MM.YYYY" as const };
const demo = async (key = "type-2-diabetes") => {
  const { index, patients } = await read();
  const pick = pickPatient(diseaseGroups(file, index), key)!;
  return { x: { patient: patients.find((p) => p.no === pick.entry.no)!, disease: pick.group.disease, file, icd: index.icd, site }, group: pick.group, index };
};
const swap = (f: (l: Line) => Line | null) => exportLines().flatMap((l) => { const r = f(l); return r ? [r] : []; });
const refused = async (lines: Line[], re: RegExp) => assert.rejects(read(lines), (e: Error) => e.name === "Error" && re.test(e.message));

test("the export is read whole: patients, records, codes", async () => {
  const { index, patients } = await read();
  assert.equal(patients.length, 3);
  assert.equal(index.patients.reduce((n, p) => n + p.checks.rows, 0), 5 + 14 + 13 + 2 + 1 + 1 + 12 + 2 + 1 + 1);
  assert.equal(index.exported, "2026-12-30");
  assert.equal(patients[0].records.drug[0].end, "2026-02-01");
  assert.equal(patients[0].concepts["900020"].code, "860975");
  assert.equal(patients[1].died, "2020-03-01");
  assert.deepEqual(index.leftOut, { observation: 4 });
});

test("a file that is not what it should be is refused, with the reason", async () => {
  await assert.rejects(readDetailedExport(csvRows("a,b\n1,2"), "x"), /columns should be/);
  await refused(swap((l) => (l[0] === "info" ? ["info", "NULL", "demo-hub-patients-1", 3, ""] : l)), /older version of the query/);
  await refused(swap((l) => (l[0] === "patient" && l[1] === 3 ? null : l)), /patient 3, who is not in the file/);
  await refused(swap((l) => (l[0] === "concept" && l[3] === 201826 ? null : l)), /code that is not in the file: 201826/);
  await refused(swap((l) => (l[0] === "records" && l[1] === 3 ? ["records", 3, "condition", 1, "20090101,,4112853"] : l)), /before birth/);
  await refused(swap((l) => (l[0] === "records" && l[1] === 2 && l[2] === "condition" ? ["records", 2, "condition", 1, "20210101,,201826"] : l)), /after death/);
  await refused(swap((l) => (l[0] === "records" && l[2] === "visit" ? ["records", 1, "visit", 99, l[4]] : l)), /99 visit records announced, 12 found/);
  await refused(swap((l) => (l[0] === "info" ? ["info", "NULL", "demo-hub-patients-2", 4, l[4]] : l)), /announces 4 patients but holds 3/);
  await refused([["info", "NULL", "demo-hub-patients-2", 0, ""]], /no patients/);
  await refused([...exportLines(), ["address", 1, "home", 1, "x"]], /kind the hub does not know: address/);
  await refused(swap((l) => (l[0] === "records" && l[1] === 1 && l[2] === "observation" ? ["records", 1, "observation", 1, "20261201,,43054909,,,,,Abc604 Defg12"] : l)), /looks like a person's name/);
});

test("text that looks like a person is recognised, medical text is not", () => {
  for (const t of ["Abe604 Smith12", "a.b@example.org", "999-12-3456", "555-123-4567", "12 Main Street", "0b1c2d3e-aaaa-bbbb-cccc-1234567890ab"]) assert.ok(personalText(t), t);
  for (const t of ["200 ACTUAT albuterol 0.09 MG/ACTUAT", "Greater than 100 000 colony forming units", "Stage 1", "COVID-19", "Td (adult)  5 Lf tetanus toxoid"]) assert.equal(personalText(t), null, t);
});

test("names: without the vocabulary's tags, products as people write them", () => {
  assert.equal(plain("Example cold (disorder)"), "Example cold");
  assert.equal(medicineName("24 HR metformin hydrochloride 500 MG Extended Release Oral Tablet"), "metformin hydrochloride 500 mg extended release oral tablet");
  assert.equal(medicineName("{28 (norethindrone 0.35 MG Oral Tablet) } Pack [Errin 28 Day]"), "norethindrone pack (Errin)");
  assert.equal(medicineName("NDA020983 200 ACTUAT albuterol 0.09 MG/ACTUAT Metered Dose Inhaler [Ventolin]"), "albuterol 0.09 mg/puff metered dose inhaler (Ventolin)");
  assert.equal(inSentence("COPD"), "COPD");
  assert.equal(inSentence("Type 2 diabetes"), "type 2 diabetes");
});

test("diseases: by concept, else by ICD-10; living and plausible patients first", async () => {
  const { index } = await read();
  const g = diseaseGroups(file, index);
  const of = (id: string) => g.find((x) => x.disease.id === id)!;
  assert.deepEqual(of("type-2-diabetes").patients.map((p) => p.no), [1, 2]);
  assert.deepEqual(of("stroke").patients.map((p) => p.no), [2], "only by its ICD-10 code");
  assert.equal(of("lupus").patients.length, 0);
  assert.equal(of("everyday-care").patients.length, 0);
  const cold = { ...index, patients: index.patients.map((p) => (p.no === 3 ? { ...p, conditions: [["260139", "2017-01-01"]] as [string, string][] } : p)) };
  assert.deepEqual(diseaseGroups(file, cold).find((x) => x.disease.rest)!.patients.map((p) => p.no), [3], "nobody is out of reach");
  // Synthea gives diabetic kidney disease without a diagnosis of diabetes: whoever has both comes first, however short the history.
  const poor = { drug: 0, measurement: 0, condition: 0, procedure: 0 };
  const kidney = { ...index, patients: index.patients.filter((p) => !p.died).map((p) => ({ ...p, conditions: [...p.conditions, ["192279", "2020-01-01"] as [string, string]], ...(p.no === 1 ? { distinct: { ...p.distinct, ...poor } } : {}) })) };
  assert.ok(kidney.patients.length > 1);
  assert.equal(diseaseGroups(file, kidney).find((x) => x.disease.id === "diabetic-kidney-disease")!.patients[0].no, 1);
  const free = { ...file, diseases: file.diseases.map((d) => ({ ...d, comes_with: undefined, typical: undefined })) };
  assert.notEqual(diseaseGroups(free, kidney).find((x) => x.disease.id === "diabetic-kidney-disease")!.patients[0].no, 1, "without the rule it would be somebody else");
  // What a clinician would stop at stands further down: an impossible HbA1c, failing kidneys without a diagnosis, endless histories; and a man with breast cancer.
  const one = index.patients.find((p) => p.no === 1)!;
  assert.equal(oddities(one, false), 0);
  assert.equal(oddities({ ...one, latest: { HbA1c: 2.9, eGFR: 9 }, checks: { ...one.checks, rows: 19000 } }, false), 3);
  assert.equal(oddities({ ...one, latest: { HbA1c: 6.1, eGFR: 9 } }, true), 0, "a diagnosis explains it");
  const ill = (sex: "F" | "M", no: number) => ({ ...one, no, sex, conditions: [["4112853", "2015-01-01"]] as [string, string][] });
  assert.deepEqual(diseaseGroups(file, { ...index, patients: [ill("M", 1), { ...ill("F", 2), distinct: { ...one.distinct, drug: 0 } }] }).find((x) => x.disease.id === "breast-cancer")!.patients.map((p) => p.no), [2, 1]);
  // Diagnoses the list does not know are said after an upload.
  assert.deepEqual(unlistedDiagnoses(file, index), []);
  assert.deepEqual(unlistedDiagnoses(file, { ...index, icd: {} }), [{ concept: "900001", patients: 1 }]);
  assert.equal(g.length, file.diseases.length, "diseases without patients are listed too");
  assert.equal(pickPatient(g, "type-2-diabetes-2")!.entry.no, 2);
  assert.equal(pickPatient(g, "type-2-diabetes-3"), null);
  assert.equal(pickPatient(g, "nothing"), null);
  assert.equal(whoIs(of("type-2-diabetes").patients[1]), "Man, 80, died");
  const checks = detailedChecks(of("breast-cancer"), diseaseOf(file, index.icd));
  assert.equal(checks.find((c) => /First diagnosis/.test(c.check))!.failing, 1, "a child with a disease of adults is flagged");
  assert.equal(icd10Of(file, index.icd)("260139")!.code, "J20");
  assert.equal(icd10Of(file, index.icd)("900001")!.code, "I64");
});

test("current or past: earlier stages, colds, medicines without an end", async () => {
  const { x } = await demo();
  const dx = new Map(diagnoses(x.patient).map((d) => [d.name, d]));
  assert.equal(dx.get("Example kidney disease stage 1")!.current, false);
  assert.equal(dx.get("Example kidney disease stage 1")!.then, "Example kidney disease stage 2");
  assert.equal(dx.get("Example kidney disease stage 2")!.current, true);
  assert.equal(dx.get("Example cold")!.current, false);
  const m = new Map(medicines(x.patient).map((d) => [d.name.split(" ")[0], d.status]));
  assert.deepEqual([m.get("Metformin"), m.get("Lisinopril"), m.get("Examplum")], ["current", "current", "no end"]);
  assert.match(alerts(x.patient)[0].text, /Severe allergic reaction: example nut \(rash\)/);
});

test("BC Unify: every traced row needs only mappings that wait, and the note's words are where it says", async () => {
  const { x } = await demo();
  const u = detailedUnify(x);
  const waiting = new Set(u.model.mappings.filter((m) => m.review).map((m) => m.key));
  for (const l of u.model.lineage) for (const k of l.needs) assert.ok(waiting.has(k), k);
  for (const e of u.model.note.extracted) assert.equal(u.model.note.text.slice(e.start, e.end), e.span);
  const facts = new Map(u.model.note.extracted.map((e) => [e.field, e.status]));
  assert.deepEqual(Object.fromEntries(facts), { "Smoking status": "new", "Allergy 1": "new", "Earlier event": "aside", HbA1c: "duplicate" });
  assert.equal(u.summary.omopRows, 5 + 14 + 13 + 2 + 1 + 1 + 12 + 1);
  assert.equal(u.summary.rawRecords, 48 + 1 + 1, "every record, the one without a code, and the note");
  assert.ok(u.model.mappings.some((m) => m.raw === "ICD-10 E11" && /concept 201826/.test(m.standard)));
  assert.ok(u.model.issues.some((i) => /code that has no standard concept/.test(i.issue)));
});

test("patient summary: only what the history holds", async () => {
  const c = loadPatientSummary(ROOT);
  const { x } = await demo();
  const s = detailedSummary(x, c);
  const sec = (id: string) => s.sections.find((k) => k.id === id)!;
  const items = (id: string) => s.items.filter((i) => i.section === id);
  assert.equal(items("allergies")[0].detail, "Food allergy; reaction: rash (severe)");
  assert.equal(items("vaccinations")[0].detail, "2 doses, latest 01.10.2025");
  assert.equal(items("results")[0].label, "HbA1c: 6.8%");
  assert.equal(items("medicines")[0].detail, "For type 2 diabetes, example, since 01.01.2026");
  assert.equal(items("medicines").find((i) => /^Examplum/.test(i.label))!.review, true, "no end recorded: a clinician is asked");
  assert.equal(items("problems").at(-1)!.label, "History of example operation");
  assert.equal(sec("patient-provided").status, "not-held");
  assert.equal(sec("rare").status, "not-applicable");
  assert.deepEqual(s.items.filter((i) => i.data === "supplement").map((i) => i.section), ["contact", "insurance"], "nothing else is made up");
  const other = await demo("type-2-diabetes-2");
  const t = detailedSummary(other.x, c);
  assert.equal(t.sections.find((k) => k.id === "allergies")!.note, "Nothing recorded.");
  assert.equal(t.summaryDate, "2020-03-01");
});

test("the other categories: from the history, gaps flagged", async () => {
  const ex = loadPrimaryUse(ROOT).examples;
  const { x } = await demo();
  const c = detailedCategories(x, ex);
  assert.ok(c["e-prescription"].groups[0].fields[0].value.startsWith("Metformin"));
  assert.equal(c["e-prescription"].checks.find((k) => /Quantity/.test(k.check))!.status, "flag");
  assert.deepEqual(c["discharge-report"].dates, { admission: "2026-03-01", discharge: "2026-03-04" });
  assert.match(c.imaging.groups[0].heading, /Computed tomography, chest/);
  assert.equal(c["test-results"].groups[0].fields[0].value, "6.8%, 01.12.2026");
  const none = detailedCategories((await demo("type-2-diabetes-2")).x, ex);
  assert.deepEqual(Object.values(none).map((v) => v.available), [false, false, false, true, false]);
  assert.match(none.imaging.empty!, /No imaging is recorded for this patient\. Choose another patient\./);
});

test("the page: lanes, values and every record", async () => {
  const { x } = await demo();
  const l = lanes(x);
  assert.deepEqual(l.map((k) => k.id), ["diagnoses", "medicines", "procedures", "care"]);
  assert.equal(l[0].rows[0].own, true);
  assert.deepEqual(l[1].rows[0].spans, [["2026-01-01", null]], "monthly renewals are one stretch");
  assert.deepEqual(l[0].rows.find((r) => /stage 1/.test(r.name))!.spans, [["2012-03-01", "2015-03-01"]]);
  assert.deepEqual(joinSpans([["2020-01-01", "2020-02-01"], ["2020-02-20", "2020-03-01"], ["2021-01-01", "2021-01-02"]]), [["2020-01-01", "2020-03-01"], ["2021-01-01", "2021-01-02"]]);
  const v = valuePoints(x.patient, tests(x.patient).find((t) => t.name === "HbA1c")!);
  assert.equal(v.points.length, 12);
  assert.equal(v.unit, "%");
  const n = Object.fromEntries(RECORD_KINDS.map((k) => [k.id, recordTable(x, k.id).length]));
  assert.deepEqual(Object.fromEntries(RECORD_KINDS.map((k) => [k.id, recordCount(x, k.id)])), n);
  assert.deepEqual(n, { diagnoses: 5, medicines: 14, results: 15, procedures: 1, visits: 12, stays: 1, vaccinations: 2, allergies: 1, devices: 1, imaging: 1, plans: 1, aside: 1 });
});
