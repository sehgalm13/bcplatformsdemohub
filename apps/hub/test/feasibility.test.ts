import assert from "node:assert/strict";
import { test } from "node:test";
import { READING_GROUP_IDS, loadFeasibilityTerms, loadReadingPrompts } from "@demo-hub/content";
import { checkCodes,
  checkValues,
  codeOrigin,
  codeProblem,
  datesIn,
  findQuote,
  foldWithMap,
  loincCheckDigit,
  uncoveredSentences,
  verifyItems,
  type ProposedItem, reflowPdfText } from "../src/lib/protocol-check";
import {
  attritionProblems,
  codeLabel,
  coverageCell,
  detectableHr,
  eventsNeeded,
  itemFacet,
  nextStep,
  normaliseCount,
  partsProblem,
  percentProblem,
  pool,
  proportionHalfWidth,
  rateCi,
  readyIssues,
  showCount,
  type RecordMeta,
  type StudyItem,
  type StudyProgress,
} from "../src/lib/feasibility-model";

// A fictional protocol excerpt (written for these tests).
const PROTOCOL = `Eligibility criteria
Inclusion criteria:
1. Adults aged ≥18 years at diagnosis of non-small cell lung can-
   cer (NSCLC), stage IIIB or IV.
2. EGFR mutation detected in tumour tissue.
3. At least six months of follow‑up after the index date.
Exclusion criteria:
1. Any other malignancy within 5 years before the index date.
Index date: the start of first-line systemic treatment.
Study period: 1 January 2015 to 31 December 2022.`;

const item = (over: Partial<ProposedItem>): ProposedItem => ({ kind: "inclusion", domain: "condition", arm: "", wording: "x", quote: "", values: {}, codes: [], decision: "", ...over });
const terms = loadFeasibilityTerms();

test("quotes are found despite line-break hyphenation, whitespace, case and typographic characters", () => {
  assert.ok(findQuote(PROTOCOL, "Adults aged ≥18 years at diagnosis of non-small cell lung cancer (NSCLC), stage IIIB or IV."));
  assert.ok(findQuote(PROTOCOL, "at least six months of follow-up after the index date"));
  assert.ok(findQuote(PROTOCOL, "EGFR   mutation detected in tumour tissue"));
  assert.equal(findQuote(PROTOCOL, "EGFR mutation detected in blood"), null);
  assert.equal(findQuote(PROTOCOL, "EGFR"), null, "too short to check");
  const span = findQuote(PROTOCOL, "Any other malignancy within 5 years")!;
  assert.equal(PROTOCOL.slice(span[0], span[1]), "Any other malignancy within 5 years");
  assert.equal(foldWithMap("A–B “x”").folded, 'a-b "x"');
});

test("found in the first real readings: a quoted line-break hyphen, PDF control characters, dates in words", () => {
  const text = "\u2022 Started first-line therapy with-\nin 90 days of the metastatic diagnosis.\nFrom PDF: therapy with\u0002in 30 days of surgery.";
  assert.ok(findQuote(text, "Started first-line therapy within 90 days of the metastatic diagnosis."), "joined");
  assert.ok(findQuote(text, "Started first-line therapy with-in 90 days of the metastatic diagnosis."), "hyphen kept");
  assert.ok(findQuote(text, "therapy within 30 days of surgery"), "control character from PDF extraction");
  assert.equal(findQuote(text, "therapy with-in 30 days of radiotherapy"), null);
  assert.deepEqual([...datesIn("from 1 January 2015 to 31 December 2024")].filter((d) => d.length === 10), ["2015-01-01", "2024-12-31"]);
  assert.ok(datesIn("data are extracted up to 30 June 2025").has("2025-06-30"));
  assert.ok(datesIn("between January 1, 2016 and 31.12.2023").has("2016-01-01"));
  assert.ok(datesIn("between January 1, 2016 and 31.12.2023").has("2023-12-31"));
  assert.ok(datesIn("diagnosed in March 2019").has("2019-03"));
  assert.equal(datesIn("31 February 2020").size, 1, "an impossible day is not a date (the month and year stay)");
  assert.equal(datesIn("on 03/04/2020").size, 0, "slashed dates are ambiguous");
  const v = checkValues({ from: "2015-01-01", to: "2024-12-31", minAge: 18 }, "The study period runs from 1 January 2015 to 31 December 2024.");
  assert.deepEqual(v.values, { from: "2015-01-01", to: "2024-12-31" });
  assert.deepEqual(v.removed, ["minimum age 18 (not in the quote)"]);
  assert.deepEqual(checkValues({ to: "2024-12-30" }, "to 31 December 2024").removed, ["to 2024-12-30 (not in the quote)"], "a different date is still removed");
});

test("an invented quote drops the item; numbers not in the quote are removed, the item stays", () => {
  const r = verifyItems(
    PROTOCOL,
    [
      item({ wording: "Age 18 or older", domain: "demographic", quote: "Adults aged ≥18 years at diagnosis", values: { minAge: 18, maxAge: 75 } }),
      item({ wording: "ECOG 0-1", domain: "observation", quote: "ECOG performance status 0 or 1" }),
      item({ kind: "outcome", domain: "observation", wording: "Follow-up 6 months", quote: "At least six months of follow-up after the index date", values: { months: 6 } }),
      item({ kind: "period", domain: "other", wording: "2015-2022", quote: "Study period: 1 January 2015 to 31 December 2022.", values: { from: "2015", to: "2022" } }),
    ],
  );
  assert.equal(r.items.length, 3);
  assert.deepEqual(r.dropped.map((d) => d.wording), ["ECOG 0-1"]);
  assert.equal(r.dropped[0].why, "quote not found in the protocol");
  assert.deepEqual(r.items[0].values, { minAge: 18 });
  assert.deepEqual(r.items[0].removed, ["maximum age 75 (not in the quote)"]);
  assert.deepEqual(r.items[1].values, { months: 6 }, "number words count");
  assert.deepEqual(r.items[2].values, { from: "2015", to: "2022" });
  assert.deepEqual(checkValues({ months: 12 }, "one year of follow-up").removed, ["months 12 (not in the quote)"], "no conversion");
});

test("codes: formats, LOINC check digit, duplicates; every code Claude gives is AI-suggested", () => {
  assert.equal(loincCheckDigit("2345"), 7);
  assert.equal(loincCheckDigit("718"), 7);
  assert.equal(loincCheckDigit("4548"), 4);
  assert.equal(codeProblem("LOINC", "4548-4"), "");
  assert.match(codeProblem("LOINC", "4548-5"), /check digit/);
  assert.equal(codeProblem("ICD-10", "C34.1"), "");
  assert.match(codeProblem("ICD-10", "C3"), /not an ICD-10/);
  assert.equal(codeProblem("ATC", "L01EB02"), "");
  assert.match(codeProblem("ATC", "L1EB"), /not an ATC/);
  const c = checkCodes(
    [
      { system: "ICD-10", code: "c34.1" },
      { system: "ICD-10", code: "C34.1" },
      { system: "ATC", code: "L01EB" },
      { system: "ICD-10", code: "XX" },
    ],
  );
  assert.deepEqual(c.map((x) => [x.code, x.origin, !!x.problem]), [["C34.1", "ai", false], ["L01EB", "ai", false], ["XX", "ai", true]]);
  assert.deepEqual(checkCodes([{ system: "ICD-10", code: "C34" }], "user").map((x) => x.origin), ["user"]);
  // Older stored origins: the team list and the protocol's own codes were Claude's, never confirmed
  assert.deepEqual(["team", "protocol", "ai", "checked", "user", undefined].map(codeOrigin), ["ai", "ai", "ai", "checked", "user", "ai"]);
  assert.equal(codeLabel({ system: "ICD-10", code: "C34", origin: "ai", meaning: "lung cancer" }), "ICD-10 C34 · AI-suggested · lung cancer");
  assert.equal(codeLabel({ system: "ATC", code: "L01EB", origin: "ai" }), "ATC L01EB · AI-suggested · meaning not given yet");
  assert.equal(codeLabel({ system: "LOINC", code: "21667-1", origin: "checked", meaning: "EGFR gene mutation test" }), "LOINC 21667-1 · AI-suggested, manually confirmed · EGFR gene mutation test");
  assert.equal(codeLabel({ system: "ICD-10", code: "M05", origin: "user" }), "ICD-10 M05 · Manually entered");
  assert.equal(codeLabel({ system: "ICD-10", code: "C50", origin: "team" }), "ICD-10 C50 · AI-suggested · meaning not given yet");
});

test("sentences no item quotes are listed; headings and short lines are not", () => {
  const spans = [findQuote(PROTOCOL, "EGFR mutation detected in tumour tissue")!, findQuote(PROTOCOL, "Any other malignancy within 5 years before the index date")!];
  const left = uncoveredSentences(PROTOCOL, spans);
  assert.ok(left.some((s) => s.startsWith("Adults aged")));
  assert.ok(!left.some((s) => s.startsWith("EGFR")));
  assert.ok(!left.some((s) => /^Inclusion criteria/.test(s)));
});

const st = (over: Partial<StudyItem>): StudyItem => ({ id: Math.random().toString(36).slice(2), order: 0, kind: "inclusion", arm: "", wording: "x", domain: "other", codes: [], values: {}, window: "", notes: "", quote: "", origin: "manual", decision: "", ...over });

test("ready check: what each study type needs, open decisions and code problems block; the rest are checks", () => {
  const types = terms.study_types as never;
  const items = [st({ domain: "condition", wording: "NSCLC", codes: [{ system: "ICD-10", code: "C34", origin: "checked" }] }), st({ kind: "index", wording: "Start of first-line treatment" })];
  const base = { types, biomarkerWords: terms.biomarker_words, pendingProposals: 0, uncovered: 0 };
  assert.deepEqual(readyIssues({ ...base, studyTypes: ["descriptive"], items }).filter((i) => i.level === "blocker"), []);
  const comp = readyIssues({ ...base, studyTypes: ["comparative"], items }).filter((i) => i.level === "blocker").map((i) => i.text);
  assert.ok(comp.some((t) => t.includes("two arms")));
  assert.ok(comp.some((t) => t.includes("an outcome")));
  const bio = readyIssues({ ...base, studyTypes: ["biomarker"], items: [...items, st({ domain: "measurement", wording: "EGFR mutation detected" })] }).filter((i) => i.level === "blocker");
  assert.deepEqual(bio, []);
  const open = readyIssues({ ...base, studyTypes: ["descriptive"], items: [...items, st({ wording: "Adequate organ function", decision: "No threshold given." })], pendingProposals: 2, uncovered: 1 });
  assert.ok(open.some((i) => i.level === "blocker" && i.text.includes("open decision")));
  assert.ok(open.some((i) => i.level === "blocker" && i.text.includes("2 items from the protocol reading")));
  assert.ok(open.some((i) => i.level === "check" && i.text.includes("1 sentence")));
  assert.ok(readyIssues({ ...base, studyTypes: [], items }).some((i) => i.text.includes("Choose the study type")));
});

test("ready check: an open point about the study as a whole blocks until it has an answer, whoever settles it", () => {
  const types = terms.study_types as never;
  const items = [st({ domain: "condition", wording: "NSCLC", codes: [{ system: "ICD-10", code: "C34", origin: "checked" }] })];
  const base = { types, biomarkerWords: terms.biomarker_words, pendingProposals: 0, uncovered: 0, studyTypes: ["descriptive"], items };
  const q = (over: object) => ({ id: "q1", order: 1, question: "Should trial patients be left out?", askedOf: "customer" as const, answer: "", settledBy: "", settledOn: "", ...over });
  const open = readyIssues({ ...base, questions: [q({}), q({ id: "q2", askedOf: "team", question: "Which data cut?" })] }).filter((i) => i.level === "blocker" && i.questionId);
  assert.deepEqual(open.map((i) => i.questionId), ["q1", "q2"]);
  assert.match(open[0].text, /study as a whole: Should trial patients be left out\?/);
  assert.deepEqual(readyIssues({ ...base, questions: [q({ answer: "Yes, left out." })] }).filter((i) => i.questionId), []);
});

test("each item maps to what public metadata can check, or to nothing", () => {
  const w = terms.biomarker_words;
  assert.equal(itemFacet(st({ domain: "condition" }), w), "condition");
  assert.equal(itemFacet(st({ domain: "demographic", values: { minAge: 18 } }), w), "age");
  assert.equal(itemFacet(st({ domain: "measurement", wording: "EGFR mutation detected" }), w), "genomic");
  assert.equal(itemFacet(st({ domain: "measurement", wording: "HbA1c above 7%" }), w), null);
  assert.equal(itemFacet(st({ kind: "period" }), w), "period");
  assert.equal(itemFacet(st({ kind: "outcome", wording: "Overall survival" }), w), "linkage");
  assert.equal(itemFacet(st({ domain: "drug", wording: "Osimertinib first line" }), w), null);
});

test("coverage cells never count a catalogue's silence as yes", () => {
  const meta: RecordMeta = { countries: ["Finland"], conditionMatch: "strong", dataModel: null, genomic: null, linkage: true, periodFrom: "2016", periodTo: null, ageMin: null, ageMax: null, size: "" };
  assert.equal(coverageCell("genomic", meta, { countries: [] }).state, "not-stated");
  assert.equal(coverageCell("dataModel", meta, { countries: [] }).state, "not-stated");
  assert.equal(coverageCell("linkage", meta, { countries: [] }).state, "declared");
  assert.deepEqual(coverageCell("period", meta, { countries: [], item: { values: { from: "2015" } } }), { state: "declared", text: "2016–ongoing (covers part of the period)" });
  assert.equal(coverageCell("period", { ...meta, periodTo: "2014" }, { countries: [], item: { values: { from: "2015" } } }).state, "declared-no");
  assert.equal(coverageCell("period", meta, { countries: [], item: { values: { to: "2015" } } }).state, "declared-no");
  // Data that ends before the study period ends covers only part of it.
  assert.deepEqual(coverageCell("period", { ...meta, periodFrom: "2010", periodTo: "2019" }, { countries: [], item: { values: { from: "2016", to: "2023" } } }), { state: "declared", text: "2010–2019 (covers part of the period)" });
  assert.deepEqual(coverageCell("period", { ...meta, periodFrom: "2010" }, { countries: [], item: { values: { from: "2016", to: "2023" } } }), { state: "declared", text: "2010–ongoing" });
  assert.equal(coverageCell("country", meta, { countries: ["Germany"] }).state, "declared-no");
  assert.equal(coverageCell("country", meta, { countries: ["Finland", "Germany"] }).text, "Finland");
  assert.equal(coverageCell(null, meta, { countries: [] }).state, "not-checkable");
  assert.equal(coverageCell("condition", { ...meta, conditionMatch: "weak" }, { countries: [] }).state, "not-stated");
});

const PROGRESS: StudyProgress = { hasProtocol: true, studyTypes: 1, pendingProposals: 0, items: 4, blockers: 0, hasSearch: true, asked: [], text: "none", assessed: false, issued: false };
const asked = (...s: string[]) => s.map((status) => ({ status }));
test("next step: protocol, criteria, ranking, questions, answers, report, and never back to a search", () => {
  const p = PROGRESS;
  assert.equal(nextStep({ ...p, hasProtocol: false, items: 0, studyTypes: 0 }).tab, "protocol");
  assert.equal(nextStep({ ...p, pendingProposals: 3 }).button, "Review the items");
  assert.equal(nextStep({ ...p, blockers: 2 }).tab, "criteria");
  assert.equal(nextStep({ ...p, hasSearch: false }).button, "Choose the search", "a study from before searches were fixed");
  const ranked = nextStep(p);
  assert.deepEqual([ranked.tab, ranked.button], ["ranking", "Open the ranking"]);
  assert.match(ranked.text, /ranked by your protocol/);
  const chosen = { ...p, asked: asked("not_sent", "not_sent") };
  assert.deepEqual([nextStep(chosen).tab, nextStep(chosen).button], ["questions", "Prepare them"]);
  assert.equal(nextStep({ ...chosen, text: "draft" }).button, "Check them");
  assert.match(nextStep({ ...chosen, text: "approved" }).text, /Send the 2 emails, then mark them as sent/);
  assert.match(nextStep({ ...chosen, text: "approved", asked: asked("sent", "not_sent") }).text, /Send 1 more email, then mark it as sent/);
  assert.equal(nextStep({ ...chosen, text: "approved", asked: asked("sent", "sent") }).status, "Waiting for answers");
  const some = { ...p, text: "approved" as const, asked: asked("answered", "sent", "declined") };
  assert.match(nextStep(some).text, /1 of 3 answered/);
  assert.equal(nextStep({ ...some, asked: asked("answered", "declined", "excluded") }).tab, "assessment");
  assert.equal(nextStep({ ...some, assessed: true }).tab, "report", "the report does not wait for those who never answer");
  // Everybody was sent something: a text changed since is not asked for again
  assert.equal(nextStep({ ...some, text: "draft" }).tab, "answers");
  assert.equal(nextStep({ ...some, assessed: true, issued: true, latestReport: { version: 2, published: true } }).tab, "answers");
  // On public data alone, without asking anybody
  assert.equal(nextStep({ ...p, assessed: true }).tab, "report");
  assert.equal(nextStep({ ...p, assessed: true, issued: true, latestReport: { version: 1, published: true } }).tab, "ranking");
});

test("next step tells our work, unsent questions and waiting for the customer apart", () => {
  const base = PROGRESS;
  // 3 blockers, 2 of them customer questions: one thing is ours
  const ours = nextStep({ ...base, blockers: 3, customer: { open: 2, unsent: 2, sentOn: "" } });
  assert.equal(ours.tab, "criteria");
  assert.match(ours.text, /^1 thing for us to settle in the criteria \(and 2 waiting for the customer\)/);
  // Only customer questions, not sent: send the email
  const send = nextStep({ ...base, blockers: 2, customer: { open: 2, unsent: 2, sentOn: "" } });
  assert.equal(send.view, "questions");
  assert.equal(send.button, "Open the email");
  assert.match(send.text, /the 2 questions/);
  assert.match(nextStep({ ...base, blockers: 2, customer: { open: 2, unsent: 1, sentOn: "2026-12-20" } }).text, /the 1 new question/);
  // Sent: hospitals can be chosen while waiting
  const wait = nextStep({ ...base, blockers: 2, customer: { open: 2, unsent: 0, sentOn: "2026-12-20" } });
  assert.equal(wait.tab, "ranking");
  assert.equal(wait.status, "Waiting for the customer");
  assert.match(wait.text, /^While the customer answers 2 questions \(sent on 2026-12-20\): the hospitals are ranked/);
  // The report waits for the answers
  const rep = nextStep({ ...base, blockers: 1, assessed: true, customer: { open: 1, unsent: 0, sentOn: "2026-12-20" } });
  assert.deepEqual([rep.tab, rep.view], ["criteria", "decisions"]);
  assert.match(rep.text, /waits for the customer's answers to 1 question/);
  // An issued report not on the account page
  const pub = nextStep({ ...base, assessed: true, issued: true, latestReport: { version: 1, published: false } });
  assert.equal(pub.tab, "report");
  assert.match(pub.text, /Put report v1 on the customer's account page/);
});

test("counts: small cells, attrition, parts, percentages and pooling", () => {
  assert.deepEqual(normaliseCount({ value: 7, small: false }), { value: null, small: true });
  assert.equal(showCount({ value: 0, small: false }), "0");
  assert.equal(showCount({ value: null, small: true }), "<10");
  assert.equal(showCount({ value: 1234, small: false }), "1,234");
  assert.deepEqual(
    attritionProblems([
      { label: "Condition", count: { value: 500, small: false } },
      { label: "Age", count: { value: 480, small: false } },
      { label: "EGFR", count: { value: null, small: true } },
      { label: "Follow-up", count: { value: 12, small: false } },
    ]).length,
    1,
  );
  assert.deepEqual(attritionProblems([{ label: "A", count: { value: 100, small: false } }, { label: "B", count: { value: 100, small: false } }]), []);
  assert.match(partsProblem("Sex", { value: 100, small: false }, [{ value: 60, small: false }, { value: 50, small: false }])!, /110/);
  assert.equal(partsProblem("Sex", { value: 100, small: false }, [{ value: 95, small: false }, { value: null, small: true }]), null);
  assert.match(percentProblem("ECOG completeness", { value: 120, small: false })!, /between 0 and 100/);
  const p = pool([{ value: 120, small: false }, { value: null, small: true }, undefined, { value: 30, small: false }]);
  assert.deepEqual([p.total, p.small, p.missing], [150, 1, 1]);
  assert.equal(p.text, "at least 150 (1 place reported <10)");
});

test("precision: Schoenfeld, detectable hazard ratio, proportions and rates against known values", () => {
  assert.equal(eventsNeeded(0.7), 247);
  assert.equal(eventsNeeded(0.7, 0.9), 331);
  const d = detectableHr(247);
  assert.ok(Math.abs(d.below - 0.7) < 0.005, String(d.below));
  assert.ok(Math.abs(d.above - 1 / d.below) < 1e-9);
  assert.ok(Math.abs(proportionHalfWidth(100) - 0.098) < 0.0005);
  const r = rateCi(10, 1000, 1000);
  assert.equal(r.rate, 10);
  assert.ok(Math.abs(r.low - 4.795) < 0.02, String(r.low));
  assert.ok(Math.abs(r.high - 18.39) < 0.02, String(r.high));
});

test("content: the terms file and the reading prompt load", () => {
  assert.equal(terms.study_types.length, 4);
  assert.equal("conditions" in terms, false, "no team code list");
  const prompts = loadReadingPrompts();
  assert.match(prompts.common.version, /^\d+$/);
  assert.match(prompts.common.text, /quote/);
  for (const id of READING_GROUP_IDS) assert.match(prompts.groups[id].text, /^Your task:/, id);
});

test("code lines as typed: one system per line, unknown lines explained", async () => {
  const { parseCodeLines, codeLines } = await import("../src/lib/feasibility-model");
  const r = parseCodeLines("ICD-10: C34, c34.1\natc L01EB\nsomething else");
  assert.deepEqual(r.codes, [{ system: "ICD-10", code: "C34" }, { system: "ICD-10", code: "C34.1" }, { system: "ATC", code: "L01EB" }]);
  assert.equal(r.errors.length, 1);
  assert.equal(codeLines(r.codes), "ICD-10: C34, C34.1\nATC: L01EB");
  assert.deepEqual(parseCodeLines("SNOMED CT: 254637007").codes, [{ system: "SNOMED CT", code: "254637007" }]);
});

test("public snapshot: landscape (sizes never summed), limits, coverage matrix and fit hints", async () => {
  const pm = await import("../src/lib/feasibility-public-model");
  const meta = (over: Partial<RecordMeta> = {}): RecordMeta => ({ countries: ["Finland"], conditionMatch: "strong", dataModel: null, genomic: null, linkage: null, periodFrom: null, periodTo: null, ageMin: null, ageMax: null, size: "", ...over });
  const rec = (id: string, over: Partial<RecordMeta> = {}, source = "ema", strong = true) => ({ key: `${source}:${id}`, source, sourceLabel: source === "emaStudies" ? "EMA studies" : "EMA data sources", id, title: `Source ${id}`, holder: "Example holder (fictional)", url: "", size: over.size ?? "", strong, matchLabel: strong ? "Names it" : "In description", meta: meta(over) });
  const inst = (key: string, studies: number, recruiting = 0) => ({ key, name: key, city: "Helsinki", country: "Finland", ror: null, studies, observational: 1, recruiting, recent: 0, latestStart: "", papers: null, registries: ["CT.gov"], sponsors: ["Other Pharma (fictional)"] });
  const snap = (records: ReturnType<typeof rec>[], institutions: ReturnType<typeof inst>[]): import("../src/lib/feasibility-public-model").PublicSnapshot => ({
    ranAt: "2026-12-17T10:00:00Z",
    params: { condition: "lung cancer", countries: ["Finland", "Germany"], since: 2016, sinceFrom: "" },
    registries: { studies: 3, institutions, shown: institutions.length, notes: [], sourceLines: [] },
    rwd: { cards: [{ source: "hdruk", label: "HDR UK", status: "out-of-scope", note: "", strong: 0, weak: 0, total: 0, asOf: "" }, { source: "bbmri", label: "BBMRI-ERIC", status: "error", note: "Not read yet.", strong: 0, weak: 0, total: 0, asOf: "" }], records, institutions: [], summary: { headline: "", points: [] }, sourceLines: [] },
    claims: [{ title: "Claims DB", country: "Finland", holder: "x", url: "" }],
  });
  const a = snap([rec("1", { size: "500,000 people", dataModel: "OMOP 5.4 (completed)" }), rec("2", { size: "40,000 people", genomic: true }), rec("3", {}, "emaStudies"), rec("4", { countries: [] }), rec("5", {}, "ema", false)], [inst("A", 3, 1), inst("B", 2)]);
  const cut = { ...a, registries: { ...a.registries, incomplete: ["120 of 348 CTIS trial records could not be read yet"] } };
  assert.match(pm.publicLimits(cut, []).join(" "), /may be too low/);
  const land = pm.landscape(a);
  const fi = land.find((c) => c.country === "Finland")!;
  assert.deepEqual([fi.dataSources, fi.omop, fi.genomic, fi.studies, fi.institutions, fi.recruitingInstitutions, fi.claims], [2, 1, 1, 1, 2, 1, 1]);
  assert.deepEqual(fi.sizes.map((s) => s.size), ["500,000 people", "40,000 people"], "each size shown, none added up");
  assert.equal(land.find((c) => c.country === "Germany")!.dataSources, 0);
  assert.equal(land.at(-1)!.country, "Country not stated");
  const limits = pm.publicLimits(a, ["Stage IIIB or IV"]).join(" ");
  assert.match(limits, /nothing here counts patients/);
  assert.match(limits, /cannot check: Stage IIIB or IV/);
  assert.match(limits, /No data source naming the condition was found for Germany/);
  assert.match(limits, /BBMRI-ERIC \(Not read yet\.\)/);
  assert.doesNotMatch(limits, /HDR UK/, "out of scope is not a failure");

  const items = [st({ domain: "condition", wording: "NSCLC" }), st({ domain: "drug", wording: "Osimertinib" }), st({ domain: "measurement", wording: "EGFR mutation" }), st({ kind: "covariate", domain: "observation", wording: "ECOG" })];
  const cands = [{ id: "c1", title: "Source 1", data: pm.candidateFromRecord(a.rwd.records[0], ["HMA-EMA Catalogue of real-world data sources line", "BBMRI-ERIC Directory line"]) }, { id: "c2", title: "Inst A", data: pm.candidateFromInstitution(a.registries.institutions[0], []) }];
  const mx = pm.coverageMatrix(items, cands, ["Finland"], terms.biomarker_words);
  assert.deepEqual(mx.columns.map((c) => c.label), ["Covers the countries", "NSCLC", "EGFR mutation", "Common data model", "Declared size"]);
  assert.deepEqual(mx.notCheckable, ["Osimertinib"]);
  assert.equal(mx.rows.length, 1, "institutions are not in the matrix");
  assert.deepEqual(mx.rows[0].cells.map((c) => c.state), ["declared", "declared", "not-stated", "declared", "declared"]);
  const h = pm.fitHints(cands[0].data, mx, ["Finland"]);
  assert.equal(h.condition.rating, "yes");
  assert.equal(h.variables.rating, "partly");
  assert.equal(h.dataModel.rating, "yes");
  assert.equal(h.size.rating, "unknown", "a declared size never rates itself");
  assert.equal(h.currency.rating, "unknown", "no study period in the criteria: nothing to compare");
  assert.equal(pm.fitHints(cands[1].data, mx, ["Finland"]).condition.rating, "unknown");
  assert.ok(!JSON.stringify(cands[1].data).includes("Other Pharma"), "sponsors never reach a candidate");
  assert.equal(cands[0].data.sourceLine, "HMA-EMA Catalogue of real-world data sources line", "only the candidate's own source line");
  assert.deepEqual(fi.sources, [{ label: "EMA data sources", n: 2 }], "studies counted apart");
});

test("report: issue blockers, the customer allowlist (no AI-unchecked codes, sponsors or notes), consultant limits", async () => {
  const rm = await import("../src/lib/feasibility-report-model");
  const pm = await import("../src/lib/feasibility-public-model");
  const items = [
    st({ domain: "condition", wording: "NSCLC", codes: [{ system: "ICD-10", code: "C34", origin: "checked" }] }),
    st({ kind: "arm", domain: "drug", wording: "Third-generation EGFR TKI", codes: [{ system: "ATC", code: "L01EB", origin: "ai" }] }),
  ];
  const meta: RecordMeta = { countries: ["Finland"], conditionMatch: "strong", dataModel: "OMOP 5.4", genomic: null, linkage: null, periodFrom: null, periodTo: null, ageMin: null, ageMax: null, size: "1,000 people" };
  const snapshot = {
    ranAt: "2026-12-17T10:00:00Z",
    params: { condition: "lung cancer", countries: ["Finland"], since: null, sinceFrom: "" },
    registries: { studies: 1, shown: 1, notes: [], sourceLines: ["ClinicalTrials.gov line"], institutions: [{ key: "A", name: "Inst A", city: "", country: "Finland", ror: null, studies: 1, observational: 1, recruiting: 0, recent: 0, latestStart: "", papers: null, registries: ["CT.gov"], sponsors: ["Rival Pharma (fictional)"] }] },
    rwd: { cards: [], records: [], institutions: [], summary: { headline: "", points: [] }, sourceLines: ["Catalogue of real-world data sources line"] },
    claims: [],
  };
  const rec = { key: "ema:1", source: "ema", sourceLabel: "EMA data sources", id: "1", title: "Registry X (fictional)", holder: "Holder (fictional)", url: "", size: "1,000 people", strong: true, matchLabel: "Names it", meta };
  const input = {
    customer: "Customer (fictional)",
    title: "Study",
    protocolRef: "",
    studyTypeLabels: ["Comparative / external comparator"],
    items,
    countries: ["Finland"],
    biomarkerWords: terms.biomarker_words,
    snapshot,
    candidates: [{ title: "Registry X (fictional)", data: pm.candidateFromRecord(rec, snapshot.rwd.sourceLines), fit: { condition: "yes" }, notes: "Internal: call them first" }],
    assessment: { verdict: "partners", rationale: "One source names it.", approach: "Registry X", limits: "Our own limit.", nextSteps: [{ action: "Ask", owner: "BC", date: "Jan" }] },
    aiRead: true,
  };
  const blockers = rm.issueBlockers({ criteriaIssues: [], items, snapshot, assessment: input.assessment, chosen: 1 });
  assert.deepEqual(blockers, [{ text: "1 item has AI-suggested codes not yet manually confirmed.", tab: "criteria", view: "codes" }]);
  assert.deepEqual(rm.issueBlockers({ criteriaIssues: [{ level: "blocker", text: "x" }], items: [], snapshot: null, assessment: null, chosen: 0 }).map((b) => b.tab), ["criteria", "ranking", "assessment"]);
  const c = rm.buildPublicReport(input, { version: 2, issuedAt: "2026-12-17T11:00:00Z" });
  const json = JSON.stringify(c);
  assert.ok(!json.includes("Rival Pharma"), "no trial sponsors");
  assert.ok(!json.includes("call them first"), "no internal notes");
  assert.ok(!json.includes("L01EB"), "no unchecked AI codes");
  assert.ok(json.includes("ICD-10: C34"));
  assert.equal(c.verdict, "Feasible to pursue: numbers from hospitals needed");
  assert.equal(c.public!.limits.at(-1), "Our own limit.");
  assert.deepEqual(c.public!.candidates[0].fit, [{ label: "Holds the condition", rating: "Yes" }]);
  assert.match(c.method[0], /AI tool/);
  const internal = rm.buildInternalReport(input, { reading: "r", notes: "", log: [] });
  assert.deepEqual(internal.sponsors, [{ institution: "Inst A", sponsors: ["Rival Pharma (fictional)"] }]);
  assert.ok(Object.keys(rm.customerStrings(c)).includes("Next step 1"));
  // The same content issued again is the same report; any change is not.
  assert.ok(rm.sameReport(rm.buildPublicReport(input, { version: 3, issuedAt: "2026-12-18T09:00:00Z" }), c));
  assert.ok(!rm.sameReport(rm.buildPublicReport({ ...input, assessment: { ...input.assessment!, rationale: "Changed." } }, { version: 3, issuedAt: "" }), c));
  assert.ok(!rm.sameReport(c, null));
  const reordered = JSON.parse(JSON.stringify(Object.fromEntries(Object.entries(c).reverse()))) as typeof c;
  assert.ok(rm.sameReport(c, reordered), "key order (as Postgres jsonb stores it) does not matter");

  // Once somebody answered: the verdict on the answers, everybody asked named with their own numbers, and no hospital told twice
  const inst = { title: "Inst A", data: pm.candidateFromInstitution(snapshot.registries.institutions[0], []), fit: {}, notes: "", asked: true };
  const verdict = { verdict: "conditions", rationale: "Three would take part.", approach: "", limits: "Few patients.", nextSteps: [] };
  const hospitals = { asked: 2, answered: 1, declined: 1, interested: 1, eligible: "25 to 30", eligibleFrom: 1, rows: [{ name: "Inst A", place: "Finland", experience: "1 study", status: "Answered", reason: "", interest: "Yes", eligible: "25 to 30", counted: "" }, { name: "Inst B", place: "", experience: "", status: "Declined", reason: "No time.", interest: "", eligible: "", counted: "" }] };
  const withAnswers = { ...input, candidates: [...input.candidates, inst], answers: { hospitals, counts: null, assessment: verdict, countSources: [] } };
  const a = rm.buildPublicReport(withAnswers, { version: 3, issuedAt: "" });
  assert.deepEqual([a.kind, a.verdict, a.rationale, a.partners], ["partners", "Feasible with conditions", "Three would take part.", null]);
  assert.deepEqual(a.public!.candidates.map((x) => x.title), ["Registry X (fictional)"]);
  assert.equal(a.public!.limits.at(-1), "Few patients.", "the limits of this verdict, not of the one before");
  assert.ok(!a.public!.limits.includes("Our own limit."));
  assert.match(a.method.join(" "), /their own estimates/);
  assert.doesNotMatch(a.method.join(" "), /queries/, "nobody ran them");
  assert.equal(rm.customerStrings(a)["Reason of Inst B"], "No time.");
  assert.equal(rm.buildPublicReport({ ...input, candidates: [inst] }, { version: 1, issuedAt: "" }).public!.candidates.length, 1, "asked but nobody answered: it stands with the public data");
});

test("queries: metrics, stale counts, entry, checks, pooling and precision", async () => {
  const pm = await import("../src/lib/feasibility-partner-model");
  const items = [
    st({ id: "c", kind: "inclusion", domain: "condition", wording: "NSCLC" }),
    st({ id: "b", kind: "inclusion", domain: "measurement", wording: "EGFR mutation detected" }),
    st({ id: "x", kind: "exclusion", domain: "condition", wording: "Other cancer" }),
    st({ id: "a1", kind: "arm", domain: "drug", wording: "Osimertinib", arm: "3G" }),
    st({ id: "a2", kind: "arm", domain: "drug", wording: "Gefitinib", arm: "1G" }),
    st({ id: "o", kind: "outcome", domain: "death", wording: "Overall survival", values: { months: 6 } }),
    st({ id: "v", kind: "covariate", domain: "observation", wording: "ECOG" }),
    st({ id: "p", kind: "period", wording: "2016-2018", values: { from: "2016", to: "2018" } }),
  ];
  const m = pm.packMetrics(items, ["comparative", "biomarker"], terms.biomarker_words);
  const keys = m.map((x) => x.key);
  assert.deepEqual(keys.slice(0, 4), ["attr:c", "attr:b", "attr:x", "cohort"]);
  assert.ok(keys.includes("arm:3G") && keys.includes("ev:o:3G") && keys.includes("ev:o:1G") && keys.includes("fu:o"));
  assert.ok(keys.includes("year:2016") && keys.includes("year:2018") && !keys.includes("year:2019"));
  assert.ok(keys.includes("cmp:v") && keys.includes("bm:b:tested") && !keys.includes("pt"));
  assert.ok(m.find((x) => x.key === "ev:o:3G")!.required);

  // Stale: counts that answered v1 for items changed in v2
  const v1 = pm.freezeItems(items);
  const v2 = pm.freezeItems(items.map((i) => (i.id === "b" ? { ...i, wording: "EGFR exon 19 deletion" } : i)));
  assert.deepEqual([...pm.changedItems(v1, v2)], ["b"]);
  const stale = pm.staleKeys(m, new Map([["attr:c", 1], ["attr:b", 1], ["cohort", 1], ["arm:3G", 2]]), new Map([[1, v1], [2, v2]]), 2);
  assert.deepEqual([...stale].sort(), ["attr:b", "cohort"]);

  // Entry: "<10", exact 1-9 stored as "<10", percentages, bad values
  assert.deepEqual(pm.parseCountCell("<10", "count"), { value: null, small: true });
  assert.deepEqual(pm.parseCountCell("7", "count"), { value: null, small: true });
  assert.deepEqual(pm.parseCountCell("1,234", "count"), { value: 1234, small: false });
  assert.equal(pm.parseCountCell("12.5", "count"), "bad");
  assert.deepEqual(pm.parseCountCell("87.5%", "percent"), { value: 87.5, small: false });
  assert.equal(pm.parseCountCell("", "count"), null);
  const pasted = pm.parsePasted('metric_key,what to count,value,note\nattr:c,"Meeting: NSCLC",500,\nattr:b,x,<10,', m);
  assert.deepEqual([...pasted.values], [["attr:c", "500"], ["attr:b", "<10"]]);
  assert.deepEqual([...pm.parsePasted("500\n480", m).values], [["attr:c", "500"], ["attr:b", "480"]]);

  // Checks
  const counts = new Map<string, { value: number | null; small: boolean }>([
    ["attr:c", { value: 500, small: false }],
    ["attr:b", { value: 120, small: false }],
    ["attr:x", { value: 130, small: false }],
    ["cohort", { value: 110, small: false }],
    ["arm:3G", { value: 70, small: false }],
    ["arm:1G", { value: 50, small: false }],
    ["ev:o:3G", { value: 80, small: false }],
    ["cmp:v", { value: 140, small: false }],
  ]);
  const probs = pm.countProblems(m, counts).join(" | ");
  assert.match(probs, /After excluding: Other cancer.*more than the step before/);
  assert.match(probs, /Arms: the parts add up to 120, more than the total of 110/);
  assert.match(probs, /80 events is more than the arm \(70\)/);
  assert.match(probs, /not a percentage/);
  assert.ok(pm.missingRequired(m, counts).some((x) => x.key === "ev:o:1G"));

  // Pooling and precision
  const p1 = new Map([["cohort", { value: 400, small: false }], ["arm:3G", { value: 200, small: false }], ["arm:1G", { value: 200, small: false }], ["ev:o:3G", { value: 120, small: false }], ["ev:o:1G", { value: 127, small: false }], ["bm:b:tested", { value: 900, small: false }], ["bm:b:positive", { value: 450, small: false }]]);
  const p2 = new Map([["cohort", { value: null, small: true }]]);
  const pooled = pm.pooledTable(m, [p1, p2]);
  const cohortRow = pooled.find((r) => r.metric.key === "cohort")!;
  assert.deepEqual(cohortRow.perPartner, ["400", "<10"]);
  assert.equal(cohortRow.pooled, "at least 400 (1 place reported <10)");
  const lines = pm.precisionLines(["comparative", "biomarker"], m, pooled);
  const comp = lines.find((l) => l.title.startsWith("Comparative"))!;
  assert.match(comp.text, /247 events .* 0\.70 or below/);
  assert.match(comp.text, /needs 247 events/);
  assert.match(lines.find((l) => l.title.startsWith("Biomarker"))!.text, /450 of 900 tested meet it \(50%\)/);
  // The same in plain words: 247 events detect HR 0.70 (a 30% lower risk), and 247 are exactly enough
  assert.match(comp.plain, /lowers the risk of the outcome by about 30% or more/);
  assert.match(comp.plain, /Showing a 30% lower risk needs 247 events: the pooled counts have enough/);
  assert.match(lines.find((l) => l.title.startsWith("Biomarker"))!.plain, /About 50% of tested patients meet the biomarker criterion, which gives 450 patients/);

  // The Excel file they travel in: read back as a hospital returns it, whatever else it wrote
  const { writeXlsx } = await import("../src/lib/xlsx-write");
  const { readXlsx } = await import("../src/lib/xlsx-lite");
  const sheets = pm.querySheets("lung <cancer> & more", 2, v2, m);
  const book = readXlsx(writeXlsx(sheets, { head: "005A70", fill: "EEF6F8", line: "DDE5E8" }));
  assert.deepEqual([...book.keys()], ["Counts", "Criteria and codes"]);
  const text = JSON.stringify([...book.values()]);
  assert.match(text, /planned study on lung <cancer> & more \(queries v2\)/);
  assert.match(text, /Write <10 for any count from 1 to 9/);
  assert.match(text, /EGFR exon 19 deletion/);
  const filled = [...book.values()].map((rows) => rows.map((r) => (r[0] === "attr:c" ? [r[0], r[1], "512", "from 2016"] : r[0] === "attr:b" ? [r[0], r[1], "<10"] : r)));
  const back = pm.parsePasted(pm.countsInSheets(filled, m), m);
  assert.deepEqual([back.values.get("attr:c"), back.values.get("attr:b"), back.values.get("cohort")], ["512", "<10", ""]);
  assert.equal(pm.countsInSheets([[["a", "b", "1"]]], m), "", "another file holds none of them");
  assert.ok(pm.sameQueries({ items: JSON.parse(JSON.stringify(v2)), metrics: m }, { items: v2.map((i) => Object.fromEntries(Object.entries(i).reverse())), metrics: m }), "the order of keys does not matter");
  assert.ok(!pm.sameQueries({ items: v1, metrics: m }, { items: v2, metrics: m }));
});

test("pooling says when a partner did not give a count; rows nobody gave are hidden unless required", async () => {
  const pm = await import("../src/lib/feasibility-partner-model");
  const m = [
    { key: "sex:female", label: "Women", group: "Sex" as const, kind: "count" as const, required: false, items: [] },
    { key: "age:18-44", label: "Aged 18 to 44", group: "Age at index" as const, kind: "count" as const, required: false, items: [] },
    { key: "cohort", label: "Final cohort", group: "Cohort" as const, kind: "count" as const, required: true, items: [] },
  ];
  const rows = pm.pooledTable(m, [new Map([["sex:female", { value: 205, small: false }]]), new Map()]);
  assert.equal(rows[0].pooled, "205 (1 place did not give it)");
  assert.deepEqual(pm.shownRows(rows).map((r) => r.metric.key), ["sex:female", "cohort"]);
});

test("plain-words helpers: code look-up links, next steps as rows, the glossary", async () => {
  const fm = await import("../src/lib/feasibility-model");
  assert.equal(fm.codeLookupUrl("ICD-10", "C34"), "https://icd.who.int/browse10/2019/en#/C34");
  assert.equal(fm.codeLookupUrl("ICD-10", "C34.1"), "https://icd.who.int/browse10/2019/en#/C34.1");
  assert.equal(fm.codeLookupUrl("ATC", "L01EB"), "https://atcddd.fhi.no/atc_ddd_index/?code=L01EB");
  assert.equal(fm.codeLookupUrl("LOINC", "4548-4"), "https://loinc.org/4548-4/");
  assert.equal(fm.codeLookupUrl("OMOP", "4115276"), "https://athena.ohdsi.org/search-terms/terms/4115276");
  // Malformed codes and systems without a stable public page get no link
  assert.equal(fm.codeLookupUrl("ICD-10", "C34<script>"), null);
  assert.equal(fm.codeLookupUrl("ICD-10-CM", "N18.6"), null);
  assert.equal(fm.codeLookupUrl("SNOMED CT", "254637007"), null);

  assert.deepEqual(fm.nextStepsFromRows(["Ask for counts", "", "Agree scope"], ["BC Platforms", "", ""], ["January 2027", "", ""]), [
    { action: "Ask for counts", owner: "BC Platforms", date: "January 2027" },
    { action: "Agree scope", owner: "", date: "" },
  ]);
  assert.deepEqual(fm.nextStepsFromRows(["", ""], ["", ""], ["", ""]), []);

  // Every kind has its plain-words line; the glossary explains the words the pages use
  for (const k of fm.KIND_ORDER) assert.ok(fm.KIND_HELP[k].length > 20);
  const words = new Set(terms.glossary.flatMap((g) => g.match.map((m) => m.toLowerCase())));
  for (const w of ["attrition", "index event", "covariate", "query pack", "pooled", "<10", "hazard ratio", "fit for purpose", "not stated", "omop", "person-years"]) assert.ok(words.has(w), `glossary explains "${w}"`);
});

test("text cited from a PDF gets its wrapped lines joined; headings, lists and sentence ends stay", () => {
  const pdf = [
    "Infliximab",
    "C1231002 NON-INTERVENTIONAL STUDY PROTOCOL",
    "Page 1 of 74",
    "Title PERSIST: Prospective ObsErvational CohoRt Study to",
    "Assess Persistence of CT-P13 (Infliximab) in patients",
    "with Rheumatoid Diseases who are either Naive to",
    "biologics or Switched from stable Remicade",
    "(infliximab)",
    "",
    "Inclusion criteria:",
    "1. Adults aged 18 years or older at diagnosis of rheumatoid",
    "arthritis according to the 2010 ACR/EULAR criteria.",
    "2. Patients who start CT-P13 within the routine clinical prac-",
    "tice of the participating sites.",
  ].join("\n");
  const out = reflowPdfText(pdf);
  assert.equal(
    out,
    [
      "Infliximab",
      "C1231002 NON-INTERVENTIONAL STUDY PROTOCOL",
      "Page 1 of 74",
      "Title PERSIST: Prospective ObsErvational CohoRt Study to Assess Persistence of CT-P13 (Infliximab) in patients with Rheumatoid Diseases who are either Naive to biologics or Switched from stable Remicade (infliximab)",
      "",
      "Inclusion criteria:",
      "1. Adults aged 18 years or older at diagnosis of rheumatoid arthritis according to the 2010 ACR/EULAR criteria.",
      "2. Patients who start CT-P13 within the routine clinical prac-",
      "tice of the participating sites.",
    ].join("\n"),
  );
  // Only line breaks change, so a quote across a former line break still matches
  assert.ok(findQuote(out, "diagnosis of rheumatoid arthritis according to the 2010 ACR/EULAR criteria"));
  assert.ok(findQuote(out, "routine clinical practice of the participating sites"));
});

test("public snapshot: the studies behind each institution count, with their registry links", async () => {
  const pm = await import("../src/lib/feasibility-public-model");
  const st = (observational: boolean, start: string, nct: string): import("../src/lib/feasibility-public-model").SnapStudy => ({
    title: `Fictional study ${nct}`,
    observational,
    type: observational ? "observational" : "interventional, PHASE3",
    start,
    sponsor: "Example Pharma (fictional)",
    links: [{ label: nct, href: `https://clinicaltrials.gov/study/${nct}` }],
  });
  const index = { A: st(true, "2024-03", "NCT00000001"), B: st(false, "2015-01", "NCT00000002"), C: st(false, "", "NCT00000003") };
  const inst = {
    key: "k", name: "Example Hospital (fictional)", city: "", country: "Finland", ror: null, studies: 3, observational: 1, recruiting: 1, recent: 1,
    latestStart: "2024-03", papers: null, registries: ["CT.gov"], sponsors: [],
    studyRefs: [{ key: "A", here: false }, { key: "B", here: true }, { key: "C", here: false }, { key: "gone", here: true }],
  };
  const keys = (f: import("../src/lib/feasibility-public-model").StudyFilter) => pm.studiesFor(inst, index, f, 2022).map((x) => x.key);
  assert.deepEqual(keys("all"), ["A", "B", "C"]);
  assert.deepEqual(keys("observational"), ["A"]);
  assert.deepEqual(keys("recruiting"), ["B"]);
  assert.deepEqual(keys("recent"), ["A"]);
  // A run saved before the studies were kept lists nothing
  assert.deepEqual(pm.studiesFor({ ...inst, studyRefs: undefined }, index, "all", 2022), []);
  assert.equal(pm.studiesFor(inst, index, "all", 2022)[0].study.links[0].href, "https://clinicaltrials.gov/study/NCT00000001");
});

test("institution links: ROR ids stored as full addresses are not prefixed twice, and old doubled links are repaired", async () => {
  const pm = await import("../src/lib/feasibility-public-model");
  assert.equal(pm.rorUrl("https://ror.org/040af2s02"), "https://ror.org/040af2s02");
  assert.equal(pm.rorUrl("040af2s02"), "https://ror.org/040af2s02");
  assert.equal(pm.fixLink("https://ror.org/https://ror.org/040af2s02"), "https://ror.org/040af2s02");
  assert.equal(pm.fixLink("https://ror.org/https://ror.org/https://ror.org/040af2s02"), "https://ror.org/040af2s02");
  assert.equal(pm.fixLink("https://catalogues.ema.europa.eu/node/1"), "https://catalogues.ema.europa.eu/node/1");
});

test("counts by country use every institution, and an older run that kept the first 150 says so", async () => {
  const pm = await import("../src/lib/feasibility-public-model");
  type Snap = import("../src/lib/feasibility-public-model").PublicSnapshot;
  const many = (n: number, over: (i: number) => [number, number] = () => [1, 0]): import("../src/lib/feasibility-public-model").InstRef[] => Array.from({ length: n }, (_, i) => [`k${i}`, `Hospital ${i}`, i % 2 ? "Finland" : "Germany", ...over(i)]);
  const run = (all: ReturnType<typeof many>, keepsAll = true): Snap => ({
    ranAt: "2026-12-17T10:00:00Z",
    params: { condition: "lung cancer", countries: ["Finland", "Germany"], since: null, sinceFrom: "" },
    registries: { studies: 9, institutions: all.slice(0, pm.SNAP_INSTITUTIONS).map(([key, name, country, studies, recruiting]) => ({ key, name, city: "", country, ror: null, studies, observational: 0, recruiting, recent: 0, latestStart: "", papers: null, registries: ["CT.gov"], sponsors: [] })), shown: pm.SNAP_INSTITUTIONS, notes: [], sourceLines: [], ...(keepsAll ? { all } : {}) },
    rwd: { cards: [], records: [], institutions: [], summary: { headline: "", points: [] }, sourceLines: [] },
    claims: [],
  }) as unknown as Snap;
  const land = (s: Snap) => Object.fromEntries(pm.landscape(s).map((c) => [c.country, [c.institutions, c.recruitingInstitutions, !!c.atLeast]]));
  const full = run(many(401, (i) => [1, i < 200 ? 1 : 0]));
  assert.deepEqual(land(full), { Finland: [200, 100, false], Germany: [201, 100, false] });
  const old = run(many(401), false);
  assert.deepEqual(land(old), { Finland: [75, 0, true], Germany: [75, 0, true] }, "at least");
  assert.match(pm.publicLimits(old, []).join(" "), /Only the first 150 trial institutions/);
  assert.doesNotMatch(pm.publicLimits(full, []).join(" "), /Only the first 150/);
});

test("six steps: every page belongs to one, none leads to a search, and old addresses find their page", async () => {
  const { OLD_TABS, STEP_TABS, stepOf, studySteps } = await import("../src/lib/feasibility-model");
  const tabs = Object.values(STEP_TABS).flat();
  assert.deepEqual([tabs.length, new Set(tabs).size], [9, 9], "each page in one step");
  for (const t of tabs) assert.ok(STEP_TABS[stepOf(t)].includes(t), t);
  for (const o of Object.values(OLD_TABS)) assert.ok(tabs.includes(o.tab));
  const steps = studySteps("s1", PROGRESS);
  assert.deepEqual(steps.map((s) => s.label), ["Overview", "Protocol", "Criteria", "Ranking", "Questions and queries", "Answers", "Report"]);
  assert.ok(steps.every((s) => s.href.startsWith("/feasibility/s1?tab=")));
  const done = (p: Partial<StudyProgress>) => studySteps("s1", { ...PROGRESS, ...p }).filter((s) => s.done).map((s) => s.id);
  assert.deepEqual(done({}), ["protocol", "criteria"]);
  assert.deepEqual(done({ asked: asked("not_sent") }), ["protocol", "criteria", "ranking"]);
  assert.deepEqual(done({ asked: asked("sent", "answered") }), ["protocol", "criteria", "ranking", "questions"]);
  assert.deepEqual(done({ asked: asked("excluded", "answered"), issued: true }), ["protocol", "criteria", "ranking", "questions", "answers", "report"]);
});
