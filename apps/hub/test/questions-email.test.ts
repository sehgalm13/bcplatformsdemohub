import assert from "node:assert/strict";
import { test } from "node:test";
import { emlDraft } from "../src/lib/leave-behind-email";
import { questionsEmail, questionsText } from "../src/lib/questions-email";
import type { CustomerQuestion } from "../src/lib/feasibility-settle-model";

// Fictional content only.
const questions: CustomerQuestion[] = [
  {
    itemId: "x",
    kind: "exclusion",
    wording: "Recent cardiovascular event",
    quote: "had a recent cardiovascular event.",
    where: "p. 3 · 5.2 Exclusion criteria",
    question: "Which events count, and within what period?",
    also: "",
  },
  { itemId: "o", kind: "outcome", wording: "MACE <composite>", quote: "major adverse cardiovascular events", where: "", question: "How is cardiovascular death identified?", also: "Are cause-of-death records available?" },
  { itemId: "p", kind: "period", wording: "Study period", quote: "", where: "", question: "Which years?", also: "" },
];
const input = { title: "Study B <draft>", protocolRef: "EX-001 v2", questions };

test("the questions email: formatted text only, with the study, intro, every question with the protocol's words, and a line to answer", () => {
  const e = questionsEmail(input);
  assert.equal(e.subject, "Questions on your protocol: Study B <draft>");
  assert.match(e.html, /Questions on your protocol: Study B &lt;draft&gt; \(EX-001 v2\)/);
  assert.match(e.html, /your answer on 3 points the protocol leaves open/);
  assert.match(e.html, /<strong>1\. Exclusion criterion: Recent cardiovascular event<\/strong>/);
  assert.match(e.html, /MACE &lt;composite&gt;/); // escaped
  assert.match(e.html, /In the protocol \(p\. 3 · 5\.2 Exclusion criteria\):<br><em>“had a recent cardiovascular event\.”<\/em>/);
  assert.equal(e.html.match(/<strong>Your answer:<\/strong>/g)?.length, 3);
  assert.equal(e.html.match(/<strong>Also:<\/strong>/g)?.length, 1);
  // No band, logo, boxes or tables; never the settle form's words; no scripts.
  assert.doesNotMatch(e.html, /<img|<table|BC Platforms|border|background:#0|Decision|<script/);
});

test("the plain-text version holds the same questions, each with an answer line", () => {
  const t = questionsText(input);
  assert.match(t, /^Questions on your protocol: Study B <draft> \(EX-001 v2\)\n\nThank you for sharing the protocol\./);
  assert.match(t, /1\. Exclusion criterion: Recent cardiovascular event\n {3}In the protocol \(p\. 3 · 5\.2 Exclusion criteria\):\n {3}"had a recent cardiovascular event\."\n {3}Question: Which events count, and within what period\?\n {3}Your answer:\n/);
  assert.match(t, /2\. Outcome: MACE <composite>\n {3}In the protocol:\n {3}"major adverse cardiovascular events"\n {3}Question: How is cardiovascular death identified\?\n {3}Also: Are cause-of-death records available\?\n {3}Your answer:/);
  assert.match(t, /3\. Study period: Study period\n {3}Question: Which years\?\n {3}Your answer:/);
  assert.equal(questionsEmail(input).text, t);
  assert.match(questionsText({ ...input, protocolRef: "", questions: questions.slice(0, 1) }), /^Questions on your protocol: Study B <draft>\n[\s\S]*your answer on one point/);
});

test("the Outlook draft carries both versions", () => {
  const eml = emlDraft(questionsEmail(input));
  assert.match(eml, /^Subject: =\?UTF-8\?B\?/);
  assert.match(eml, /X-Unsent: 1/);
  assert.match(eml, /Content-Type: text\/plain; charset=utf-8/);
  assert.match(eml, /Content-Type: text\/html; charset=utf-8/);
});

test("a point about the study as a whole is headed as such, without a wording or protocol quote", () => {
  const study: CustomerQuestion = { itemId: "", questionId: "q1", kind: "study", wording: "", quote: "", where: "", question: "Should patients treated in a trial be left out?", also: "" };
  const e = questionsEmail({ ...input, questions: [study, ...questions] });
  assert.match(e.html, /<strong>1\. About the study as a whole<\/strong>/);
  assert.match(e.text, /1\. About the study as a whole\n {3}Question: Should patients treated in a trial be left out\?/);
  assert.match(e.html, /<strong>2\. Exclusion criterion: Recent cardiovascular event<\/strong>/);
});
