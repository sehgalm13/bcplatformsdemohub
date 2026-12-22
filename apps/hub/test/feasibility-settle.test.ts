import assert from "node:assert/strict";
import { test } from "node:test";
import type { StudyItem } from "../src/lib/feasibility-model";
import { itemGaps, type CodeHelp } from "../src/lib/feasibility-guidance-model";
import { asQuestionsSent, codeKey, customerQuestions, questionKey, questionsState, detailGaps, firstStage, itemAsk, itemAttention, itemStatus, mainFields, parseView, stageLine, stageOpen, stagesFor, teamPoints } from "../src/lib/feasibility-settle-model";

const item = (over: Partial<StudyItem>): StudyItem => ({ id: "i1", order: 0, kind: "exclusion", arm: "", wording: "Recent cardiovascular event", domain: "condition", codes: [], values: {}, window: "", notes: "", quote: "had a recent cardiovascular event.", origin: "ai", decision: "", ...over });
const help: CodeHelp[] = [{ domain: "condition", system: "ICD-10", what: "", find_title: "WHO ICD-10 browser", find_url: "https://icd.who.int/browse10/2019/en", example: "ICD-10: C34" }];

test("attention: a decision and a code problem block; AI codes and placeholders do not", () => {
  const it = item({ decision: "Which events count?", codes: [{ system: "ICD-10", code: "I21", origin: "ai" }, { system: "ICD-10", code: "I6", origin: "user", problem: "not an ICD-10 code" }] });
  const a = itemAttention(it, itemGaps(it, help));
  assert.deepEqual(a.reasons, ["decision", "code-problem", "ai-codes"]);
  assert.equal(a.blocking, true);
  assert.deepEqual(a.labels, ["To decide", "Code to correct", "1 AI-suggested code to check"]);

  const gapOnly = item({ kind: "inclusion", wording: "Advanced disease", quote: "" });
  const g = itemAttention(gapOnly, itemGaps(gapOnly, help));
  assert.deepEqual(g.reasons, ["gap"]);
  assert.equal(g.blocking, false);
  assert.equal(g.labels[0], "To complete: ICD-10");

  const done = item({ codes: [{ system: "ICD-10", code: "I21", origin: "user" }], window: "within 6 months before the index date" });
  assert.deepEqual(itemAttention(done, itemGaps(done, help)).reasons, []);
});

test("stages: decisions (ours, the customer's, what is missing), codes to check or correct, details to fill", () => {
  const a = item({ decision: "Which?", codes: [{ system: "ICD-10", code: "I21", origin: "ai" }, { system: "ICD-10", code: "I63", origin: "ai" }] });
  const b = item({ id: "i2", kind: "inclusion", wording: "Advanced disease", quote: "" });
  const c = item({ id: "i3", codes: [{ system: "ICD-10", code: "I50", origin: "checked" }], window: "any time before" });
  const t = item({ id: "i4", decision: "Which look-back?", decisionFor: "team", codes: [{ system: "ICD-10", code: "I6", origin: "user", problem: "not an ICD-10 code" }], window: "x" });
  const points = [{ answer: "", askedOf: "customer" as const }, { answer: "Done.", askedOf: "customer" as const }, { answer: "", askedOf: "team" as const }];
  const st = stagesFor([a, b, c, t], points, help, 1);
  assert.deepEqual(st, { decisions: { customer: 2, team: 2, missing: 1 }, codes: { check: 2, correct: 1 }, details: 1 });
  assert.equal(stageOpen(st, "decisions"), 5);
  assert.equal(stageOpen(st, "codes"), 3);
  assert.equal(stageLine(st, "decisions"), "1 thing missing · 2 decisions for us · 2 waiting for the customer");
  assert.equal(stageLine(st, "codes"), "1 item with a wrong code · 2 codes to check");
  assert.equal(stageLine(st, "details"), "1 item to complete");
  // Open first where there is work for us; points only the customer answers come last.
  assert.equal(firstStage(st), "decisions");
  const onlyCustomer = { decisions: { customer: 2, team: 0, missing: 0 }, codes: { check: 3, correct: 0 }, details: 0 };
  assert.equal(firstStage(onlyCustomer), "codes");
  assert.equal(firstStage({ ...onlyCustomer, codes: { check: 0, correct: 0 } }), "decisions");
  assert.equal(firstStage({ decisions: { customer: 0, team: 0, missing: 0 }, codes: { check: 0, correct: 0 }, details: 0 }), "all");
  assert.equal(stageLine({ decisions: { customer: 0, team: 0, missing: 0 }, codes: { check: 0, correct: 0 }, details: 0 }, "codes"), "Done");
});

test("item status: clear, needs you, or only waiting for the customer", () => {
  const status = (it: StudyItem) => itemStatus(it, itemAttention(it, itemGaps(it, help)));
  const coded = { codes: [{ system: "ICD-10" as const, code: "I21", origin: "user" as const }], window: "within 6 months before the index date" };
  assert.equal(status(item(coded)), "clear");
  assert.equal(status(item({ ...coded, decision: "Which events?" })), "customer");
  assert.equal(status(item({ ...coded, decision: "Which events?", decisionFor: "team" })), "you");
  // An open point for the customer and an AI code to check: something is ours to do
  assert.equal(status(item({ ...coded, decision: "Which?", codes: [{ system: "ICD-10", code: "I21", origin: "ai" }] })), "you");
});

test("details: the decision is a stage of its own; a field marked as not applying is not asked again", () => {
  const it = item({ kind: "inclusion", wording: "Advanced disease, history of", quote: "", decision: "Which stage?" });
  assert.deepEqual(detailGaps(itemGaps(it, help)).map((g) => g.field), ["codes", "window"]);
  const skipped = item({ ...it, values: { skip: ["window"] } });
  assert.deepEqual(itemGaps(skipped, help).map((g) => g.field), ["decision", "codes"]);
});

test("views: older names still work; an item opened for editing shows the full list", () => {
  assert.equal(parseView("settle"), "decisions");
  assert.equal(parseView("look"), "codes");
  assert.equal(parseView("clear"), "all");
  assert.equal(parseView("details"), "details");
  assert.equal(parseView(undefined, "i1"), "all");
  assert.equal(parseView(undefined), "");
  assert.equal(parseView("nonsense"), "");
});

test("form fields by kind: what each item shows first; a field with a value is never hidden", () => {
  assert.deepEqual([...mainFields(item({}))].sort(), ["codes", "domain", "window"]);
  assert.deepEqual([...mainFields(item({ kind: "inclusion", domain: "demographic" }))].sort(), ["ages", "domain", "window"]);
  assert.deepEqual([...mainFields(item({ kind: "period", domain: "other" }))].sort(), ["period"]);
  assert.deepEqual([...mainFields(item({ kind: "outcome", domain: "death" }))].sort(), ["domain", "duration", "window"]);
  assert.deepEqual([...mainFields(item({ kind: "arm", domain: "drug" }))].sort(), ["arm", "codes", "domain"]);
  assert.deepEqual([...mainFields(item({ kind: "index", domain: "condition" }))].sort(), ["codes", "domain"]);
  assert.ok(mainFields(item({ kind: "index", domain: "condition", window: "within 30 days" })).has("window"));
  // An "other" registration criterion with a value already set shows it
  assert.ok(mainFields(item({ kind: "inclusion", domain: "other", values: { years: 1 } })).has("duration"));
  assert.ok(!mainFields(item({ kind: "inclusion", domain: "other" })).has("codes"));
});

test("customer questions: open decisions in page order, with the protocol's words and where they are", () => {
  const items = [
    item({ id: "o", kind: "outcome", order: 5, wording: "MACE", quote: "major adverse cardiovascular events", decision: "How is cardiovascular death identified?" }),
    item({ id: "x", order: 2, decision: "Which events count, and within what period?" }),
    item({ id: "n", order: 1, decision: "" }),
  ];
  const qs = customerQuestions(items, { x: "Which events count, and within what period?", o: "Are cause-of-death records available?" }, (q) => (q.startsWith("had") ? "p. 3 · 5.2 Exclusion criteria" : ""));
  assert.deepEqual(qs.map((q) => q.itemId), ["x", "o"]);
  assert.equal(qs[0].also, ""); // the same question is not repeated
  assert.equal(qs[1].also, "Are cause-of-death records available?");
});

test("customer questions: study points first, then item decisions; points the team settles never go to the customer", () => {
  const items = [
    item({ id: "x", order: 2, decision: "Which events count?" }),
    item({ id: "t", order: 3, decision: "Which look-back do we apply?", decisionFor: "team" }),
  ];
  const sq = (over: object) => ({ id: "q1", order: 1, question: "Should trial patients be left out?", askedOf: "customer" as const, answer: "", settledBy: "", settledOn: "", ...over });
  const questions = [sq({ id: "q2", order: 2, question: "Which data cut?" }), sq({}), sq({ id: "q3", order: 3, askedOf: "team", question: "Internal: which partners first?" }), sq({ id: "q4", order: 4, answer: "Settled." })];
  const qs = customerQuestions(items, {}, () => "", questions);
  assert.deepEqual(qs.map((q) => q.questionId ?? q.itemId), ["q1", "q2", "x"]);
  assert.equal(qs[0].kind, "study");
  assert.equal(qs[0].wording, "");
  assert.equal(teamPoints(items, questions), 2);
});

test("code keys are system and upper-case code", () => {
  assert.equal(codeKey("ICD-10", " c34.1 "), "ICD-10 C34.1");
});

test("each item's form says what it wants, from the fields it takes", () => {
  assert.match(itemAsk(item({ kind: "index", domain: "condition" })), /No date goes here/);
  assert.match(itemAsk(item({ kind: "period", domain: "other" })), /first and last year/);
  assert.equal(itemAsk(item({ kind: "inclusion", domain: "condition" })), "Give the codes that find it in the data and a window only if the protocol limits when it counts. Leave the other fields empty.");
  // A follow-up criterion asks for the time it states, not only for codes
  assert.match(itemAsk(item({ kind: "inclusion", domain: "other", values: { months: 6 } })), /the time it states/);
  assert.doesNotMatch(itemAsk(item({ kind: "inclusion", domain: "other", values: { months: 6 } })), /codes/);
  assert.match(itemAsk(item({ kind: "outcome", domain: "death" })), /how long patients are followed for it/);
  assert.match(itemAsk(item({ kind: "arm", domain: "drug" })), /^Give a short name for the group and the codes that put a patient in it/);
  assert.match(itemAsk(item({ kind: "inclusion", domain: "demographic" })), /the age limits/);
});

test("questions email: keys, what was sent and what is new since", () => {
  const a = { itemId: "i1", questionId: "", question: " Which look-back? " };
  const b = { itemId: "", questionId: "q9", question: "Which countries?" };
  assert.equal(questionKey(a), "i:i1:Which look-back?");
  assert.equal(questionKey(b), "p:q9");
  assert.deepEqual(questionsState([a, b], null), { open: 2, unsent: 2, sentOn: "" });
  const sent = asQuestionsSent({ at: "2026-12-20T10:00:00Z", by: "ana", keys: [questionKey(a)] });
  assert.deepEqual(questionsState([a, b], sent), { open: 2, unsent: 1, sentOn: "2026-12-20" });
  // The same item asked a different question counts as new
  assert.equal(questionsState([{ ...a, question: "Which wash-out?" }], sent).unsent, 1);
  assert.equal(asQuestionsSent(null), null);
  assert.equal(asQuestionsSent({ by: "x" }), null);
});
