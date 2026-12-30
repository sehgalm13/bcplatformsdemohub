import assert from "node:assert/strict";
import test from "node:test";
import { loadRawStory, RawStoryFileSchema } from "@demo-hub/content";
import { RAW_COLUMNS, RAW_FILES, type RawFile, type RawRow } from "../src/lib/raw-pack";
import { flagsOf, mineOf, QualityBook, qualityKey, qualityView } from "../src/lib/raw-quality-model";
import type { RawAccount, TracedPatient } from "../src/lib/raw-trace-model";

/** Data quality checks on invented patients: what is flagged, what is not, and what setting it aside changes. */
const c = loadRawStory();
const row = (f: RawFile, o: Record<string, string>): RawRow => RAW_COLUMNS[f].map((k) => o[k] ?? "");
const person = (no: number, sex: "F" | "M", born: number, rows: Partial<Record<RawFile, Record<string, string>[]>>, died: string | null = null) =>
  ({ no, sex, born, died, diedOmop: died, left: {}, unexplained: 0, concepts: {}, traces: {}, rows: Object.fromEntries(RAW_FILES.map((f) => [f, (rows[f] ?? []).map((o) => row(f, o))])) }) as unknown as TracedPatient;
const a1c = (day: string, v: string) => ({ DATE: `${day}T08:00:00Z`, CODE: "4548-4", DESCRIPTION: "Hemoglobin A1c/Hemoglobin.total in Blood", VALUE: v, UNITS: "%", TYPE: "numeric" });
const dx = (day: string, name: string) => ({ START: day, CODE: "EX-1", DESCRIPTION: `${name} (disorder)` });
const ids = (t: TracedPatient) => Object.fromEntries([...flagsOf(t, c.quality.checks)].map(([k, v]) => [k, v.length]));

test("values: only what lies beyond the limit, and only numbers of that test", () => {
  assert.deepEqual(ids(person(1, "F", 1960, { observations: [a1c("2020-01-01", "3.4"), a1c("2021-01-01", "3.5"), a1c("2022-01-01", "7.0"), { ...a1c("2022-01-01", "1.0"), DESCRIPTION: "Bilirubin.total [Mass/volume] in Serum" }] })), { "hba1c-low": 1 });
  assert.deepEqual(ids(person(1, "F", 1960, { observations: [{ ...a1c("2020-01-01", "-7.6"), DESCRIPTION: "Cholesterol in LDL [Mass/volume] in Serum" }, { ...a1c("2020-01-01", "20.0"), DESCRIPTION: "Creatinine [Mass/volume] in Blood" }, { ...a1c("2020-01-01", "66.9"), DESCRIPTION: "Creatinine [Mass/volume] in Blood" }] })), { "creatinine-high": 1, "ldl-negative": 1 });
});

test("facts that disagree, and ages", () => {
  const preg = { START: "2020-01-01T08:00:00Z", CODE: "EX", DESCRIPTION: "Standard pregnancy test (procedure)" };
  assert.deepEqual(ids(person(1, "M", 1960, { procedures: [preg] })), { "pregnancy-men": 1 });
  assert.deepEqual(ids(person(1, "F", 1960, { procedures: [preg] })), {});
  const kidney = dx("2020-01-01", "Disorder of kidney due to diabetes mellitus");
  assert.deepEqual(ids(person(1, "F", 1960, { conditions: [kidney] })), { "diabetes-missing": 1 });
  for (const known of ["Diabetes mellitus type 2", "Type 2 diabetes mellitus", "Diabetes mellitus due to cystic fibrosis"]) assert.deepEqual(ids(person(1, "F", 1960, { conditions: [kidney, dx("2010-01-01", known)] })), {}, known);
  assert.deepEqual(ids(person(1, "F", 2000, { conditions: [dx("2017-01-01", "Malignant neoplasm of breast"), dx("2018-01-01", "Osteoporosis")] })), { "breast-cancer-child": 1 });
});

test("the same line twice, and dates that cannot be", () => {
  const pill = { START: "2020-01-01T08:00:00Z", STOP: "2020-02-01T08:00:00Z", CODE: "1", DESCRIPTION: "examplum 5 MG Oral Tablet", VISIT: "0" };
  assert.deepEqual(ids(person(1, "F", 1960, { medications: [pill, pill, pill, { ...pill, START: "2020-01-02T08:00:00Z" }] })), { twice: 2 }, "the first line is no copy");
  assert.deepEqual(ids(person(1, "F", 1960, { conditions: [dx("1959-12-31", "Example")] })), { "before-birth": 1 });
  assert.deepEqual(ids(person(1, "F", 1960, { conditions: [dx("2020-01-02", "Example"), dx("2020-01-01", "Example")] }, "2020-01-01")), { "after-death": 1 }, "the day of the death itself is possible");
  assert.deepEqual(ids(person(1, "F", 1960, { encounters: [{ START: "2020-01-05T08:00:00Z", CODE: "EX", DESCRIPTION: "Death Certification" }] }, "2020-01-01")), {}, "a death certificate comes after the death");
  assert.deepEqual(ids(person(1, "F", 1960, { medications: [{ ...pill, STOP: "2019-01-01T08:00:00Z" }], conditions: [{ ...dx("2020-01-01", "Example"), STOP: "2020-01-01" }] })), { "end-first": 1 });
});

const people = [
  person(1, "F", 1960, { observations: [a1c("2020-01-01", "7.0"), a1c("2024-01-01", "3.0")] }),
  person(2, "M", 1950, { observations: [a1c("2024-01-01", "6.0")] }),
  person(3, "M", 1950, { observations: [a1c("2024-01-01", "2.4"), a1c("2023-01-01", "2.9")] }),
  person(4, "F", 2010, { conditions: [dx("2011-01-01", "Malignant neoplasm of breast"), dx("2012-01-01", "Osteoporosis"), dx("2010-06-01", "Cerebral palsy")] }),
  person(5, "F", 1970, { conditions: [dx("2012-01-01", "Malignant neoplasm of breast"), dx("2015-01-01", "Malignant neoplasm of breast")] }),
];
const report = () => {
  const b = new QualityBook(c);
  for (const p of people) b.add(p);
  return b.report();
};

test("everybody together: counts, the most extreme value first, answers before and after", () => {
  const r = report();
  assert.equal(r.patients, 5);
  assert.equal(r.records, 10);
  const low = r.issues.find((i) => i.id === "hba1c-low")!;
  assert.deepEqual([low.n, low.people, low.examples.map((e) => e.value)], [3, [[3, 2], [1, 1]], ["2.4%", "3.0%"]]);
  assert.match(low.examples[0].line, /^2024-01-01T08:00:00Z,…?,.*4548-4,Hemoglobin A1c.*,2\.4,%,numeric$/);
  assert.equal(r.issues.find((i) => i.id === "osteoporosis-child")!.explained, 1);
  // Newest values 3.0, 6.0 and 2.4; without the flagged ones 7.0 and 6.0, and the third person has none left.
  assert.deepEqual(r.answers[0], { id: "hba1c-mean", before: 11.4 / 3, after: 6.5, peopleBefore: 3, peopleAfter: 2 });
  assert.deepEqual(r.answers[1], { id: "breast-youngest", before: 1, after: 42, peopleBefore: 2, peopleAfter: 1 });
});

test("the page: what was found, what was not, whose it is, and what waits", () => {
  const units = [{ code: "33914-3", name: "Example", units: [["mL/min", 5], ["mL/min/{1.73_m2}", 3]], people: [1, 2, 5], both: [2, 5] }];
  const a = { units } as unknown as RawAccount;
  const who = (no: number) => ({ key: no === 3 ? null : `x-${no}`, who: `Person ${no}` });
  assert.equal(qualityView(null, a, c, {}, 1, who).counted, null, "still being counted");
  const v = qualityView(report(), a, c, mineOf(people[0], c), 1, who).counted!;
  assert.deepEqual(v.issues.map((i) => i.id), ["hba1c-low", "breast-cancer-child", "osteoporosis-child", "kidney-units"]);
  assert.deepEqual([v.flagged, v.people], [5, 5], "two units are no flagged record, but concern people");
  assert.equal(v.issues[0].mine, 1);
  assert.deepEqual(v.issues[2].explained, { n: 1, by: "cerebral palsy" });
  assert.equal(v.issues[3].decision, "kidney-unit");
  assert.ok(v.clean.includes("Records from after the death") && !v.clean.includes("HbA1c far too low"));
  assert.deepEqual(v.questions.map((q) => [q.before, q.after]), [["3.8%", "6.5%"], ["1 year", "42 years"]]);
});

test("the checks are only counted again when their logic changes, and a check must be complete", () => {
  const reworded = { ...c, quality: { ...c.quality, checks: c.quality.checks.map((q) => ({ ...q, title: `${q.title}!`, why: "Another reason altogether." })) } };
  assert.equal(qualityKey(reworded), qualityKey(c));
  assert.notEqual(qualityKey({ ...c, quality: { ...c.quality, checks: c.quality.checks.map((q) => (q.id === "hba1c-low" ? { ...q, below: 4 } : q)) } }), qualityKey(c));
  const broken = (change: object) => RawStoryFileSchema.safeParse({ ...c, quality: { ...c.quality, checks: [{ ...c.quality.checks[0], ...change }, ...c.quality.checks.slice(1)] } }).success;
  assert.ok(broken({}));
  assert.ok(!broken({ below: undefined }));
  assert.ok(!broken({ suggest: undefined }));
  assert.ok(!broken({ id: "stage" }), "an id a decision has");
  assert.ok(!/BC Unify (flags|finds|checks|detects)/i.test(JSON.stringify(c.quality)), "the checks are the hub's");
});
