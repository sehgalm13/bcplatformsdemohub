import assert from "node:assert/strict";
import { test } from "node:test";
import { parse } from "yaml";
import {
  StorylineRequestSchema,
  StorylineSchema,
  checkRequestChoices,
  checkStoryline,
  findRepoRoot,
  loadSyntheticConfig,
  requestBrief,
  requestToStoryline,
  storylineYaml,
  type StorylineRequestInput,
} from "../src/index";

const root = findRepoRoot();
const cfg = loadSyntheticConfig(root);

const base: StorylineRequestInput = {
  meeting: { title: "Practice demo for an oncology team", prospect: "Example Pharma", fictional: true, kind: "offering", duration_minutes: 45 },
  situation: "Example Pharma wants a fast feasibility answer for advanced lung cancer, by country, without moving data.",
  priorities: ["Feasibility by country", "Data stays with partners", "EGFR subgroup"],
  buying_group: ["heor-rwe", "governance-dpo", "translational", "data-science", "medical-affairs"],
  question: { indication: "nsclc", countries: ["FI", "ES"], stages: ["IV"], biomarkers: [{ id: "egfr", status: "positive" }] },
  next_step: { description: "Scoped feasibility study.", owners: ["Solutions lead"], date: "TBD" },
  open_questions: ["Which countries come first?"],
};

test("a request becomes a skeleton that meets the demo principles", () => {
  for (const group of [base.buying_group, ["medical-affairs"], ["it-procurement", "heor-rwe"]] as const) {
    const req = StorylineRequestSchema.parse({ ...base, buying_group: group });
    assert.deepEqual(checkRequestChoices(req, cfg), []);
    const s = requestToStoryline(req, cfg);
    const errors = checkStoryline(s, { root }).filter((i) => i.level === "error");
    assert.deepEqual(errors, [], JSON.stringify(errors));
    // The YAML round-trips through the storyline schema.
    StorylineSchema.parse(parse(storylineYaml(s)));
  }
});

test("supply-side requests use partner personas and pass the checks", () => {
  const req = StorylineRequestSchema.parse({
    ...base,
    meeting: { ...base.meeting, kind: "supply-side" },
    buying_group: ["partner-dpo", "partner-research", "partner-it"],
    question: { indication: "t2d", countries: ["FI", "DE"] },
  });
  assert.deepEqual(checkRequestChoices(req, cfg), []);
  const s = requestToStoryline(req, cfg);
  assert.deepEqual(checkStoryline(s, { root }).filter((i) => i.level === "error"), []);
  // Main flow ends with the next step; the appendix holds the data access patterns and evidence slides.
  assert.equal(s.agenda.filter((i) => i.kind !== "appendix").at(-1)?.kind, "next-step");
  assert.deepEqual(s.agenda.filter((i) => i.kind === "appendix").map((i) => i.id), ["data-access-patterns", "evidence-returned"]);
});

test("choices the synthetic data cannot show are rejected", () => {
  const req = StorylineRequestSchema.parse({
    ...base,
    question: { indication: "nsclc", countries: ["FI", "XX"], stages: ["IX"], biomarkers: [{ id: "her2", status: "positive" }] },
    buying_group: ["partner-it"],
  });
  const problems = checkRequestChoices(req, cfg).join(" | ");
  for (const p of ["XX", "IX", "her2", "Partner-side"]) assert.ok(problems.includes(p), p);
});

test("the brief carries the skeleton and the simulator link", () => {
  const req = StorylineRequestSchema.parse(base);
  const brief = requestBrief(req, cfg, { id: "req1", createdBy: "presenter", status: "submitted" });
  assert.match(brief, /```yaml\nid: example-pharma-nsclc/);
  assert.match(brief, /\/simulator\?indication=nsclc&countries=FI%2CES/);
  assert.match(brief, /Example Pharma \(fictional\)/);
});
