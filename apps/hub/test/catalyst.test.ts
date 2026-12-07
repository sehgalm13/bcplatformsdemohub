import assert from "node:assert/strict";
import { test } from "node:test";
import { readPrompt, type PromptVocabulary } from "../src/lib/catalyst-prompt";
import { cohortSummary } from "../src/lib/catalyst-summary";
import { count } from "../src/lib/simulator-query";

const vocab: PromptVocabulary = {
  indications: [
    {
      id: "nsclc",
      name: "Non-small cell lung cancer",
      aliases: ["NSCLC", "lung cancer"],
      stages: ["I", "II", "III", "IV"],
      subtypes: ["Adenocarcinoma", "Squamous", "Other"],
      biomarkers: [
        { id: "egfr", name: "EGFR mutation", labels: { positive: "detected", negative: "not detected" } },
        { id: "pdl1", name: "PD-L1 expression", labels: { positive: "high", negative: "not high" } },
      ],
      treatments: [
        { id: "egfr-tki", name: "EGFR TKI" },
        { id: "chemo", name: "Chemotherapy" },
      ],
    },
    {
      id: "breast-cancer",
      name: "Breast cancer",
      aliases: ["breast"],
      stages: ["I", "II", "III", "IV"],
      subtypes: [],
      biomarkers: [{ id: "her2", name: "HER2", labels: { positive: "positive", negative: "negative" } }],
      treatments: [{ id: "anti-her2", name: "Anti-HER2 therapy" }],
    },
    {
      id: "t2d",
      name: "Type 2 diabetes",
      aliases: ["T2D", "diabetes"],
      stages: [],
      subtypes: [],
      biomarkers: [{ id: "hba1c-high", name: "HbA1c", labels: { positive: "above target", negative: "at or below target" } }],
      treatments: [{ id: "metformin", name: "Metformin" }],
    },
  ],
  countries: [
    { code: "JP", name: "Japan" },
    { code: "DE", name: "Germany" },
    { code: "FI", name: "Finland" },
    { code: "GB", name: "United Kingdom" },
  ],
};

test("a lung cancer prompt becomes stage, biomarker and country criteria", () => {
  const r = readPrompt("Stage IV non-small cell lung cancer with EGFR mutation detected in Japan and Germany", vocab);
  assert.equal(r.indication, "nsclc");
  assert.deepEqual(r.stages, ["IV"]);
  assert.deepEqual(r.biomarkers, [{ id: "egfr", status: "positive" }]);
  assert.deepEqual(r.countries, ["JP", "DE"]);
  assert.equal(r.problem, null);
  // Every match points at the words it came from.
  for (const m of r.matches) assert.ok(m.text.length > 0 && "Stage IV non-small cell lung cancer with EGFR mutation detected in Japan and Germany".slice(m.start).startsWith(m.text));
});

test("stage lists and ranges, ages, negative results and treatments", () => {
  const a = readPrompt("HER2 positive breast cancer, stage II or III, aged 40 to 70", vocab);
  assert.deepEqual(a.stages, ["II", "III"]);
  assert.deepEqual([a.minAge, a.maxAge], [40, 70]);
  assert.deepEqual(a.biomarkers, [{ id: "her2", status: "positive" }]);
  const b = readPrompt("NSCLC stage II-IV, PD-L1 expression not high, first line chemotherapy, over 65", vocab);
  assert.deepEqual(b.stages, ["II", "III", "IV"]);
  assert.deepEqual(b.biomarkers, [{ id: "pdl1", status: "negative" }]);
  assert.equal(b.treatment, "chemo");
  assert.equal(b.minAge, 65);
  const c = readPrompt("metastatic lung cancer, EGFR mutation not detected, UK", vocab);
  assert.deepEqual(c.stages, ["IV"]);
  assert.deepEqual(c.biomarkers, [{ id: "egfr", status: "negative" }]);
  assert.deepEqual(c.countries, ["GB"]);
});

test("result labels from the config are understood", () => {
  const r = readPrompt("Type 2 diabetes with HbA1c above target in Finland", vocab);
  assert.equal(r.indication, "t2d");
  assert.deepEqual(r.biomarkers, [{ id: "hba1c-high", status: "positive" }]);
  assert.deepEqual(r.stages, []);
  const n = readPrompt("diabetes, HbA1c at or below target", vocab);
  assert.deepEqual(n.biomarkers, [{ id: "hba1c-high", status: "negative" }]);
});

test("without an indication the prompt is not answered", () => {
  const r = readPrompt("patients in Japan with stage IV disease", vocab);
  assert.equal(r.indication, null);
  assert.match(r.problem!, /Name an indication/);
});

test("the summary is written from the numbers, keeps <10 hidden and carries the synthetic label", () => {
  const lines = cohortSummary({
    indication: "Non-small cell lung cancer",
    criteria: ["Non-small cell lung cancer, Japan, Germany", "Stage IV"],
    total: count(1200),
    segments: { dimLabel: "Sex", rows: [{ label: "Male", n: count(700) }, { label: "Female", n: count(500) }] },
    countries: [{ name: "Japan", n: count(900) }, { name: "Germany", n: count(300) }, { name: "Estonia", n: count(4) }],
  });
  assert.match(lines[0], /^1,200 synthetic patients match/);
  assert.match(lines[1], /Japan holds the most \(900, 75%\)/);
  assert.match(lines.join(" "), /1 country reports fewer than 10/);
  assert.match(lines.join(" "), /Male 58%, Female 42%/);
  assert.match(lines.at(-1)!, /Illustrative \(synthetic data\)/);
  assert.ok(!lines.join(" ").includes(" 4 "), "a suppressed count is never printed");
});
