import assert from "node:assert/strict";
import { test } from "node:test";
import {
  allQuestions,
  checkEhds,
  domainResults,
  findRepoRoot,
  gapRegister,
  groupScore,
  horizonFor,
  loadEhds,
  selfMedian,
  type ReadinessModel,
  type ScoredAnswer,
} from "../src/index";

const root = findRepoRoot();
const c = loadEhds(root);

test("EHDS content loads and every cross-reference resolves (only the DRAFT review warning remains)", () => {
  const issues = checkEhds(c);
  assert.deepEqual(issues.filter((i) => i.level === "error"), []);
  assert.deepEqual(issues.map((i) => i.rule), ["ehds-review"]);
  assert.equal(c.plan.weeks.length, 5);
  assert.ok(c.programme.offerings.some((o) => o.id === "readiness" && o.status === "available"));
  for (const id of ["primary-use", "secondary-use", "spe"]) assert.equal(c.programme.offerings.find((o) => o.id === id)?.status, "roadmap");
});

test("broken references are reported", () => {
  const broken = structuredClone(c);
  broken.model.domains[0].questions[0].refs = ["ehds-does-not-exist"];
  broken.programme.timeline[0] = { ...broken.programme.timeline[0], bc: "nope" };
  delete (broken.demo.answers as Record<string, unknown>)[allQuestions(c.model)[0].id];
  const errors = checkEhds(broken).filter((i) => i.level === "error").map((i) => i.message);
  assert.ok(errors.some((m) => m.includes("unknown excerpt ehds-does-not-exist")));
  assert.ok(errors.some((m) => m.includes("unknown BC statement nope")));
  assert.ok(errors.some((m) => m.startsWith("Missing answer for")));
});

// A small model for exact arithmetic.
const model: ReadinessModel = {
  ...c.model,
  default_target: 3,
  domains: [
    {
      id: "d1",
      group: "ehds",
      name: "Domain one",
      weight: 3,
      milestone: "2029-03-26",
      summary: "s",
      refs: [],
      questions: [
        { id: "q1", text: "t", plain: "p", evidence: "e", recommendation: "r1", refs: [], pre: true },
        { id: "q2", text: "t", plain: "p", evidence: "e", recommendation: "r2", refs: [], pre: true },
      ],
    },
    {
      id: "d2",
      group: "ai",
      name: "Domain two",
      weight: 1,
      summary: "s",
      refs: [],
      questions: [{ id: "q3", text: "t", plain: "p", evidence: "e", recommendation: "r3", refs: [], pre: false }],
    },
  ],
};

test("domain scores use expert-validated answers only; self-assessment stays separate", () => {
  const answers: ScoredAnswer[] = [
    { questionId: "q1", maturity: 1, validated: true },
    { questionId: "q2", maturity: 5, validated: false }, // not validated: ignored
    { questionId: "q3", maturity: 4, validated: true },
  ];
  const responses = [
    { role: "dpo", answers: { q1: "in-place", q2: "dont-know" } },
    { role: "it", answers: { q1: "planned", q2: "planned" } },
    { role: "data", answers: { q1: "in-progress" } },
  ];
  const [d1, d2] = domainResults(model, answers, responses, { d1: 4 });
  assert.equal(d1.score, 1);
  assert.equal(d1.validated, 1);
  assert.equal(d1.target, 4);
  assert.equal(d1.gap, 3);
  assert.equal(d1.priority, 9);
  assert.equal(d1.horizon, "now");
  // q1 median of (4, 2, 3) = 3; q2 median of (2) = 2 ("don't know" excluded) -> mean 2.5
  assert.equal(d1.selfScore, 2.5);
  assert.equal(d1.selfRespondents, 3);
  assert.equal(d2.score, 4);
  assert.equal(d2.gap, 0);
  assert.equal(d2.horizon, null);
  assert.equal(groupScore([d1, d2], "ehds"), 1);
  assert.equal(groupScore([d1, d2], "ai"), 4);
});

test("no validated answers means no score, gap or horizon", () => {
  const [d1] = domainResults(model, [], [], {});
  assert.equal(d1.score, null);
  assert.equal(d1.gap, null);
  assert.equal(d1.horizon, null);
  assert.equal(selfMedian(model, [{ role: "x", answers: { q1: "dont-know" } }], "q1").median, null);
});

test("gap register: validated items below target, most urgent first, with overrides", () => {
  const answers: ScoredAnswer[] = [
    { questionId: "q1", maturity: 1, validated: true }, // gap 2 x weight 3 = 6 -> now
    { questionId: "q2", maturity: 3, validated: true }, // at target -> not listed
    { questionId: "q3", maturity: 2, validated: true }, // gap 1 x weight 1 = 1 -> later
  ];
  const items = gapRegister(model, answers, {});
  assert.deepEqual(items.map((i) => [i.questionId, i.horizon, i.priority]), [["q1", "now", 6], ["q3", "later", 1]]);
  assert.equal(items[0].milestone, "2029-03-26");
  assert.equal(items[0].recommendation, "r1");
  const overridden = gapRegister(model, answers, {}, { q1: "later" });
  // Both now "later": within a horizon, higher priority first.
  assert.deepEqual(overridden.map((i) => [i.questionId, i.horizon]), [["q1", "later"], ["q3", "later"]]);
});

test("horizon thresholds follow the model", () => {
  assert.equal(horizonFor(c.model, 6), "now");
  assert.equal(horizonFor(c.model, 3), "next");
  assert.equal(horizonFor(c.model, 2), "later");
  assert.equal(horizonFor(c.model, 0.5), "later");
  assert.equal(horizonFor(c.model, 0), null);
});

test("the fictional demo engagement produces a full profile and a non-empty roadmap", () => {
  const answers = Object.entries(c.demo.answers).map(([questionId, a]) => ({ questionId, maturity: a.maturity, validated: true }));
  const results = domainResults(c.model, answers, c.demo.pre_responses, c.demo.targets);
  assert.ok(results.every((r) => r.score !== null && r.validated === r.questions));
  const items = gapRegister(c.model, answers, c.demo.targets);
  assert.ok(items.some((i) => i.horizon === "now"));
  // Self-assessment is more optimistic than the expert view in this sample, as is typical.
  const gov = results.find((r) => r.id === "governance")!;
  assert.ok(gov.selfScore! > gov.score!);
});

test("pre-assessment submissions: only known roles, pre-assessment questions and scale answers", async () => {
  const { validatePreSubmission, PRE_COMMENT_MAX } = await import("../src/index");
  const preQ = allQuestions(c.model).find((q) => q.pre)!.id;
  const expertOnly = allQuestions(c.model).find((q) => !q.pre)!.id;
  const ok = validatePreSubmission(c.model, { role: "dpo", answers: { [preQ]: "in-progress" }, comment: "  Fine.  " });
  assert.deepEqual(ok, { ok: true, data: { role: "dpo", answers: { [preQ]: "in-progress" }, comment: "Fine." } });
  assert.equal(validatePreSubmission(c.model, { role: "ceo", answers: { [preQ]: "in-place" }, comment: "" }).ok, false);
  assert.equal(validatePreSubmission(c.model, { role: "dpo", answers: { [expertOnly]: "in-place" }, comment: "" }).ok, false);
  assert.equal(validatePreSubmission(c.model, { role: "dpo", answers: { [preQ]: "5" }, comment: "" }).ok, false);
  assert.equal(validatePreSubmission(c.model, { role: "dpo", answers: {}, comment: "" }).ok, false);
  assert.equal(validatePreSubmission(c.model, { role: "dpo", answers: { [preQ]: "in-place" }, comment: "x".repeat(PRE_COMMENT_MAX + 1) }).ok, false);
  assert.equal(validatePreSubmission(c.model, { role: "dpo", answers: { [preQ]: "in-place" }, comment: "bad\u0000" }).ok, false);
});
