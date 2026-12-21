import assert from "node:assert/strict";
import { test } from "node:test";
import type { StudyItem } from "../src/lib/feasibility-model";
import { itemGaps, type CodeHelp } from "../src/lib/feasibility-guidance-model";
import { attentionSummary, attentionText, codeKey, inView, customerQuestions, itemAttention, mainFields, nextToSettle, teamPoints } from "../src/lib/feasibility-settle-model";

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

test("attention summary counts decisions, AI codes (not items) and items to complete", () => {
  const a = item({ decision: "Which?", codes: [{ system: "ICD-10", code: "I21", origin: "ai" }, { system: "ICD-10", code: "I63", origin: "ai" }] });
  const b = item({ id: "i2", kind: "inclusion", wording: "Advanced disease", quote: "" });
  const c = item({ id: "i3", codes: [{ system: "ICD-10", code: "I50", origin: "checked" }], window: "any time before" });
  const atts = [a, b, c].map((it) => ({ item: it, attention: itemAttention(it, itemGaps(it, help)) }));
  const s = attentionSummary(atts);
  // "To settle" counts only what blocks; "Worth a look" the rest, so the two add up to the items needing anything.
  assert.deepEqual(s, { items: 2, settle: 1, look: 1, decide: 1, correct: 0, aiCodes: 2, complete: 1, clear: 1, total: 3 });
  assert.equal(attentionText(s), "1 of 3 items clear · To settle (blocking): 1 decision · Worth a look (not blocking): 2 AI-suggested codes to check, 1 item to complete");
  assert.deepEqual(atts.map(({ attention }) => [inView(attention, "settle"), inView(attention, "look"), inView(attention, "clear"), inView(attention, "")]), [
    [true, false, false, true],
    [false, true, false, true],
    [false, false, true, true],
  ]);
  const allClear = attentionSummary([{ item: c, attention: itemAttention(c, itemGaps(c, help)) }]);
  assert.equal(allClear.clear, 1);
  assert.equal(attentionText({ ...s, clear: 3 }).startsWith("All 3 items clear · "), true);
});

test("form fields by kind: what each item shows first; a field with a value is never hidden", () => {
  assert.deepEqual([...mainFields(item({}))].sort(), ["codes", "domain", "window"]);
  assert.deepEqual([...mainFields(item({ kind: "inclusion", domain: "demographic" }))].sort(), ["ages", "domain", "window"]);
  assert.deepEqual([...mainFields(item({ kind: "period", domain: "other" }))].sort(), ["period"]);
  assert.deepEqual([...mainFields(item({ kind: "outcome", domain: "death" }))].sort(), ["domain", "duration", "window"]);
  assert.deepEqual([...mainFields(item({ kind: "arm", domain: "drug" }))].sort(), ["arm", "codes", "domain"]);
  // An "other" registration criterion with a value already set shows it
  assert.ok(mainFields(item({ kind: "inclusion", domain: "other", values: { years: 1 } })).has("duration"));
  assert.ok(!mainFields(item({ kind: "inclusion", domain: "other" })).has("codes"));
});

test("next to settle: the next item that needs something, wrapping around", () => {
  const order = [
    { id: "a", needs: true },
    { id: "b", needs: false },
    { id: "c", needs: true },
  ];
  assert.equal(nextToSettle(order, "a"), "c");
  assert.equal(nextToSettle(order, "c"), "a");
  assert.equal(nextToSettle([{ id: "a", needs: true }], "a"), "");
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
  assert.equal(attentionText({ items: 1, settle: 1, look: 0, decide: 1, correct: 0, aiCodes: 0, complete: 0, clear: 1, total: 2 }, 2), "1 of 2 items clear · To settle (blocking): 2 points about the study, 1 decision");
});

test("code keys are system and upper-case code", () => {
  assert.equal(codeKey("ICD-10", " c34.1 "), "ICD-10 C34.1");
});
