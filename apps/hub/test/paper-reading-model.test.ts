import assert from "node:assert/strict";
import { test } from "node:test";
import { checkReading } from "../src/lib/paper-reading-model";
import { numbersIn } from "../src/lib/participants-model";
import { paperPeople, withRead, type Paper } from "../src/lib/publications-model";

const text = "Fictional study. Data regarding 38 W&Gs were analysed. Among 1 864 cases, forty-two pregnancies – and 1,691 samples – were tested.";
const group = (n: number, quote: string, unit: "people" | "pregnancies" | "samples" = "people", planned = false) => ({ n, quote, unit, planned });

test("Claude's number counts only when its words stand in the abstract and hold it", () => {
  assert.deepEqual(checkReading({ id: "1", groups: [group(38, "Data regarding 38 W&Gs were analysed.")] }, text), { counts: [38], said: "Data regarding 38 W&Gs were analysed." });
  // Typography, spaces and case are evened out; figures are not.
  assert.deepEqual(checkReading({ id: "1", groups: [group(42, "forty-two pregnancies - and", "pregnancies")] }, text), { counts: [42], said: "forty-two pregnancies - and", units: ["pregnancies"] });
  assert.deepEqual(checkReading({ id: "1", groups: [group(1864, "Among 1 864 cases")] }, text), { counts: [1864], said: "Among 1 864 cases" });
  assert.equal(checkReading({ id: "1", groups: [] }, text), null);
  assert.equal(checkReading({ id: "1", groups: [group(38, "38 patients were included")] }, text), "failed");
  assert.equal(checkReading({ id: "1", groups: [group(76, "Data regarding 38 W&Gs were analysed.")] }, text), "failed");
  // One of two groups failing drops both: the other would look like the whole.
  assert.equal(checkReading({ id: "1", groups: [group(38, "Data regarding 38 W&Gs"), group(12, "12 controls")] }, text), "failed");
});

test("numbers in figures and words", () => {
  assert.ok(numbersIn("One hundred and twenty-six patients").includes(126));
  assert.ok(numbersIn("24,259 women (n=583)").includes(24259));
  assert.ok(numbersIn("24,259 women (n=583)").includes(583));
  assert.ok(numbersIn("8 256 161 people").includes(8256161));
  assert.ok(!numbersIn("38 women").includes(3));
});

test("what is counted is named when it is not people, and a target is called planned", () => {
  assert.equal(paperPeople({ counts: [16, 57], said: "", units: ["pregnancies", "pregnancies"] }), "16 and 57 pregnancies");
  assert.equal(paperPeople({ counts: [122, 136], said: "", units: ["people", "pregnancies"] }), "122 people and 136 pregnancies");
  assert.equal(paperPeople({ counts: [55497], said: "", planned: true }), "55497 planned");
  assert.equal(paperPeople({ counts: [4, 5, 2], said: "" }), "4, 5 and 2");
});

test("Claude's reading replaces the fixed rules' number, also when the paper gives none", () => {
  const p = { id: "1", people: { counts: [7], said: "7 patients" } } as Paper;
  assert.equal(withRead(p, undefined), p);
  assert.deepEqual(withRead(p, { people: null }), { id: "1", read: true });
  assert.deepEqual(withRead(p, { people: { counts: [38], said: "x" } }), { id: "1", read: true, people: { counts: [38], said: "x" } });
});
