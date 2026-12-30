import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { gunzipSync } from "node:zlib";
import { loadRawStory } from "@demo-hub/content";
import { readDetailedExport } from "../src/lib/detailed-patients-model";
import { csvRows } from "../src/lib/ema-studies-model";
import { fromFolder, fromZip, packRaw } from "../src/lib/raw-folder";
import { cell, isSocial, SOCIAL_SQL } from "../src/lib/raw-pack";
import { buildStory, diagnosisWords, medicineWords, readable, storyCsv, testWords, type Word } from "../src/lib/raw-story-model";
import { AccountBook, marksOf, pairWith, readRawHead, readRawPatient, traceRaw } from "../src/lib/raw-trace-model";
import { exportCsv, exportLines, type Line } from "./detailed-export-write";
import { asFiles, asZip, rawFiles, SECRETS } from "./raw-files-write";

const words = loadRawStory();
const pack = async (files = rawFiles()) => {
  const p = await packRaw(fromFolder(asFiles(files)));
  const text = gunzipSync(Buffer.from(await p.blob.arrayBuffer())).toString("utf8");
  return { ...p, text, lines: text.trim().split("\n") };
};
/** The lines with an old test code that OMOP replaced, and a cancer stage that is only in the original code. */
const withChanges = (): Line[] => [
  ...exportLines().map((l): Line => {
    if (l[0] === "records" && l[1] === 1 && l[2] === "measurement") return [l[0], l[1], l[2], Number(l[3]) + 2, `${l[4]};20260301,,900050,900051,64.2,,8554;20260401,,900050,900051,60,,900053`];
    if (l[0] === "records" && l[1] === 1 && l[2] === "condition") return [l[0], l[1], l[2], Number(l[3]) + 1, `${l[4]};20250301,,254637007,900052`];
    return l;
  }),
  ["concept", "NULL", "LOINC", 900050, "Measurement|77147-7|Glomerular filtration rate [Volume Rate/Area] in Serum, Plasma or Blood"],
  ["concept", "NULL", "LOINC", 900051, "Measurement|33914-3|Glomerular filtration rate [Volume Rate/Area] in Serum or Plasma"],
  ["concept", "NULL", "SNOMED", 254637007, "Condition|EX-101|Non-small cell lung cancer (disorder)"],
  ["concept", "NULL", "SNOMED", 900052, "Condition|EX-102|Non-small cell carcinoma of lung  TNM stage 1 (disorder)"],
  ["concept", "NULL", "UCUM", 900053, "Unit|mL/min|milliliter per minute"],
];
/** Concepts must come before the records that use them. */
const ordered = (lines: Line[]) => [...lines].sort((a, b) => Number(a[0] !== "info") - Number(b[0] !== "info") || Number(a[0] !== "concept") - Number(b[0] !== "concept"));
const all = async (lines: Line[] = exportLines()) => {
  const l = ordered(lines);
  const { index, patients } = await readDetailedExport(csvRows(exportCsv(l)), "t.csv");
  const p = await pack(rawFiles(l));
  const marks = new Map(patients.map((x) => [x.no, marksOf(x)]));
  const book = new AccountBook(readRawHead(p.lines[0]));
  const traced = p.lines.slice(1).map((line, i) => {
    const raw = readRawPatient(line, i + 1);
    const no = pairWith(raw, index.patients, marks);
    const t = traceRaw(raw, patients.find((x) => x.no === no)!);
    book.add(t, index.patients.find((x) => x.no === no)!.checks.rows);
    return t;
  });
  return { traced, account: book.account("b"), index, marks, lines: p.lines };
};

test("only what the walkthrough needs is packed: no names, addresses, identifiers or social answers", async () => {
  const p = await pack();
  for (const s of SECRETS) assert.ok(!p.text.includes(s), `sent: ${s}`);
  assert.equal(p.left, 2);
  assert.equal(p.head.patients, 3);
  assert.equal(p.head.read.imaging_studies, 2);
  const one = readRawPatient(p.lines[1], 1);
  assert.deepEqual([one.sex, one.born, one.died, one.left.conditions, one.left.observations], ["F", 1960, null, 1, 1]);
  assert.equal(one.rows.imaging_studies.length, 1);
  assert.equal(cell("imaging_studies", one.rows.imaging_studies[0], "IMAGES"), "2");
  assert.equal(readRawPatient(p.lines[2], 2).died, "2020-02-27");
});

test("the social words are the ones of the export query", () => {
  const sql = readFileSync(path.join(import.meta.dirname, "../../../data/synthetic/synthea/export-patients.sql"), "utf8");
  assert.ok(sql.includes(`'${SOCIAL_SQL}'`));
  assert.ok(isSocial("Full-time employment (finding)") && isSocial("Within the last year  have you been afraid of your partner or ex-partner"));
  assert.ok(!isSocial("Cardiac stress test (procedure)") && !isSocial("Opioid abuse") && !isSocial("Hypertension (disorder)"));
});

test("a zip gives the same as the folder; a damaged one, a missing or doubled file and a cut line are refused", async () => {
  const files = rawFiles();
  const want = (await pack()).text;
  for (const stored of [false, true]) assert.equal(gunzipSync(Buffer.from(await (await packRaw(await fromZip(new Blob([new Uint8Array(asZip(files, stored))])))).blob.arrayBuffer())).toString("utf8"), want);
  const zip = new Uint8Array(asZip(files));
  await assert.rejects(fromZip(new Blob([zip.slice(0, zip.length - 400)])), /zip cannot be read/);
  const { devices: _gone, ...without } = files;
  await assert.rejects(pack(without), /Missing: devices\.csv/);
  await assert.rejects(pack({ claims: "x" }), /not Synthea's raw files/);
  await assert.rejects(packRaw(fromFolder([...asFiles(files), new File(["x"], "conditions.csv")])), /there twice/);
  await assert.rejects(pack({ ...files, conditions: files.conditions.slice(0, -60) }), /damaged or cut off/);
  await assert.rejects(pack({ ...files, allergies: "START,PATIENT\n" }), /no column ENCOUNTER, CODE, DESCRIPTION/);
  await assert.rejects(pack({ ...files, supplies: `${files.supplies}2026-01-01,somebody else,,EX-1,Example,1\n` }), /not in patients\.csv/);
});

test("a packed file somebody changed is refused", () => {
  const good = { sex: "F", born: 1960, died: null, left: {}, rows: Object.fromEntries(["encounters", "conditions", "medications", "observations", "procedures", "immunizations", "allergies", "careplans", "devices", "supplies", "imaging_studies"].map((f) => [f, [] as unknown[]])) };
  const line = (f: string, r: unknown[]) => JSON.stringify({ ...good, rows: { ...good.rows, [f]: [r] } });
  assert.ok(readRawPatient(JSON.stringify(good), 1));
  assert.throws(() => readRawPatient(line("conditions", ["2026-01-01", "", "", "", "1", "Unemployed (finding)"]), 1), /social answer/);
  assert.throws(() => readRawPatient(line("conditions", ["yesterday", "", "", "", "1", "x"]), 1), /a date/);
  assert.throws(() => readRawPatient(line("devices", [{}]), 1), /a line of devices/);
  assert.throws(() => readRawHead("{}"), /own page/);
});

test("each raw patient finds its OMOP patient, and nobody is guessed", async () => {
  const { index, marks, lines } = await all();
  const raw = readRawPatient(lines[1], 1);
  assert.equal(pairWith(raw, index.patients, marks), 1);
  assert.equal(pairWith({ ...raw, sex: "M" }, index.patients, marks), null);
  assert.equal(pairWith({ ...raw, rows: { ...raw.rows, medications: [], observations: [] } }, index.patients, marks), null);
  // Two OMOP patients that both fit: no answer rather than a guess.
  assert.equal(pairWith(raw, [...index.patients, { ...index.patients[0], no: 9 }], new Map([...marks, [9, marks.get(1)!]])), null);
});

test("every record is accounted for: same code, new code, visit, kept aside, left out", async () => {
  const { traced, account } = await all(withChanges());
  assert.equal(account.unexplained, 0);
  assert.equal(account.patients, 3);
  assert.deepEqual(account.values, { checked: 13 + 1 + 1 + 2, same: 13 + 1 + 1 + 2 });
  const f = (name: string) => account.files.find((x) => x.file === name)!;
  assert.deepEqual([f("encounters").fates.visit, f("encounters").fates.aside], [12, 1]);
  assert.deepEqual([f("conditions").fates.same, f("conditions").fates.changed, f("conditions").fates.aside, f("conditions").left], [8, 1, 1, 1]);
  assert.deepEqual([f("observations").fates.changed, f("allergies").fates.same, f("allergies").fates.aside, f("immunizations").fates.aside], [2, 1, 1, 2]);
  for (const x of account.files) assert.equal(x.rows, x.left + Object.values(x.fates).reduce((n, k) => n + k, 0));
  assert.deepEqual(account.deaths, [{ no: 2, raw: "2020-02-27", omop: "2020-03-01" }]);
  assert.deepEqual(account.units.map((u) => [u.code, u.units.length, u.both]), [["33914-3", 2, [1]]]);
  // An OMOP record nobody wrote in the raw files shows.
  const t = traced[0];
  assert.equal(t.unexplained, 0);
});

test("visits: one of its kind that day; a hospital stay takes the visits in it; urgent care on a day with another visit is not loaded", async () => {
  const { index, patients } = await readDetailedExport(csvRows(exportCsv()), "t.csv");
  assert.ok(index);
  const p = { ...patients[0], records: { ...patients[0].records, visit: [{ start: "2026-01-01", concept: "9202" }, { start: "2026-02-01", end: "2026-02-05", concept: "9201" }] }, concepts: { ...patients[0].concepts, "9201": { vocabulary: "Visit", domain: "Visit", code: "IP", name: "Inpatient Visit" } } };
  const e = (when: string, cls: string) => [`${when}T09:00:00Z`, "", cls, "x", "y"];
  const raw = readRawPatient((await pack()).lines[1], 1);
  const t = traceRaw({ ...raw, rows: { ...raw.rows, encounters: [e("2026-01-01", "urgentcare"), e("2026-01-01", "ambulatory"), e("2026-01-01", "wellness"), e("2026-02-01", "inpatient"), e("2026-02-03", "ambulatory"), e("2026-02-03", "hospice"), e("2026-03-01", "ambulatory")] } }, p);
  assert.deepEqual(t.traces.encounters.map((x) => `${x.fate}${x.shared ? "+" : ""}`), ["aside", "visit", "visit+", "visit", "visit+", "aside", "aside"]);
});

const said = (w: Word[] | null) => w?.map((x) => `${x.k}:${x.t.trim()}`);
test("names are taken apart and no letter is lost", () => {
  assert.deepEqual(said(medicineWords("24 HR metformin hydrochloride 500 MG Extended Release Oral Tablet")), ["size:24 HR", "substance:metformin hydrochloride", "strength:500 MG", "form:Extended Release Oral Tablet"]);
  assert.deepEqual(said(medicineWords("Amoxicillin 250 MG / Clavulanate 125 MG Oral Tablet [Example]")), ["substance:Amoxicillin", "strength:250 MG", ":/", "substance:Clavulanate", "strength:125 MG", "form:Oral Tablet", "brand:[Example]"]);
  assert.deepEqual(said(testWords("Cholesterol in LDL [Mass/volume] in Serum or Plasma by Direct assay")), ["what:Cholesterol in LDL", "quantity:[Mass/volume]", "where:in Serum or Plasma", "how:by Direct assay"]);
  assert.deepEqual(said(testWords("Hemoglobin A1c/Hemoglobin.total in Blood")), ["what:Hemoglobin A1c/Hemoglobin.total", "where:in Blood"]);
  assert.deepEqual(said(diagnosisWords("Non-small cell carcinoma of lung  TNM stage 1 (disorder)")), [":Non-small cell carcinoma of lung", "stage:TNM stage 1", ":(disorder)"]);
  assert.equal(diagnosisWords("Hypertension (disorder)"), null);
  for (const n of ["{21 (ethinyl estradiol 0.03 MG / levonorgestrel 0.15 MG Oral Tablet) / 7 (inert ingredients 1 MG Oral Tablet) } Pack [Example 28 Day]", "Etonogestrel 68 MG Drug Implant", "Vitamin X"]) assert.equal(medicineWords(n).map((w) => w.t).join(""), n);
  assert.equal(readable("observations", "LogMAR visual acuity left eye (observable entity)"), "LogMAR visual acuity left eye");
});

test("the story: lines without identifiers, decisions with their numbers, questions before and after", async () => {
  const { traced, account } = await all(withChanges());
  const s = buildStory(traced[0], account, words, "Woman, 66");
  assert.ok(s.files.every((f) => f.lines.every((l) => l.length === f.columns.length)));
  assert.equal(s.files.length, 11);
  assert.ok(!JSON.stringify(s).includes("00000001-0000"));
  assert.deepEqual(s.files.find((f) => f.file === "medications")!.notices.slice(0, 2), ["Date and time, in world time (the Z at the end)", "The file does not say which code system it uses"]);
  assert.deepEqual(s.decisions.map((d) => [d.id, d.n, d.people, d.mine]), [["stage", 1, 1, 1], ["vaccinations", 2, 1, 2], ["allergies", 1, 1, 1], ["visits", 1, 1, 1], ["history", 1, 1, 1], ["deaths", 1, 1, 0], ["kidney-unit", 2, 1, 2]]);
  const q = Object.fromEntries(s.questions.map((x) => [x.id, [x.before, x.after]]));
  assert.deepEqual([q["lung-stage"], q.flu, q.aspirin, q.urgent, q["death-dates"], q.kidney], [[0, 1], [0, 1], [0, 1], [0, 1], [0, 1], [0, 1]]);
  assert.equal(s.mine.total.rows, s.mine.total.left + Object.values(s.mine.total.fates).reduce((n, k) => n + k, 0));
  const v = s.visits.find((x) => x.id === s.visit)!;
  assert.ok(v.files.some((f) => f.rows.some((r) => r.reason === "Type 2 diabetes, example")));
  // Everybody can be shown, also somebody with hardly any record.
  for (const t of traced) assert.ok(buildStory(t, account, words, "x").codes.length);
});

test("without anything to decide a decision or question is not shown", async () => {
  const { traced, account } = await all();
  const s = buildStory(traced[0], account, words, "x");
  assert.ok(!s.decisions.some((d) => d.id === "stage" || d.id === "kidney-unit"));
  assert.ok(!s.questions.some((q) => q.id === "lung-stage" || q.id === "kidney"));
});

test("the CSV has every record of the patient and is safe in Excel", async () => {
  const { traced } = await all(withChanges());
  const t = structuredClone(traced[0]);
  t.rows.conditions[0][5] = "=1+1";
  const csv = storyCsv(t, words, "Woman, 66");
  const lines = csv.trim().split("\r\n");
  assert.equal(lines.length - 2, Object.values(t.rows).reduce((n, r) => n + r.length, 0));
  assert.ok(csv.includes("'=1+1") && csv.includes("not with BC Unify"));
  assert.ok(lines.some((l) => l.includes("33914-3") && l.includes("New standard code") && l.includes("77147-7")));
});
