import assert from "node:assert/strict";
import { test } from "node:test";
import { loadFeasibilityTerms, loadReadingPrompt } from "@demo-hub/content";
import {
  checkCodes,
  checkValues,
  codeProblem,
  findQuote,
  foldWithMap,
  loincCheckDigit,
  teamCodes,
  uncoveredSentences,
  verifyItems,
  type ProposedItem,
} from "../src/lib/protocol-check";
import {
  attritionProblems,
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
const team = teamCodes(terms.conditions.flatMap((c) => c.codes));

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

test("an invented quote drops the item; numbers not in the quote are removed, the item stays", () => {
  const r = verifyItems(
    PROTOCOL,
    [
      item({ wording: "Age 18 or older", domain: "demographic", quote: "Adults aged ≥18 years at diagnosis", values: { minAge: 18, maxAge: 75 } }),
      item({ wording: "ECOG 0-1", domain: "observation", quote: "ECOG performance status 0 or 1" }),
      item({ kind: "outcome", domain: "observation", wording: "Follow-up 6 months", quote: "At least six months of follow-up after the index date", values: { months: 6 } }),
      item({ kind: "period", domain: "other", wording: "2015-2022", quote: "Study period: 1 January 2015 to 31 December 2022.", values: { from: "2015", to: "2022" } }),
    ],
    team,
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

test("codes: formats, LOINC check digit, team list and duplicates", () => {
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
    team,
  );
  assert.deepEqual(c.map((x) => [x.code, x.origin, !!x.problem]), [["C34.1", "team", false], ["L01EB", "ai", false], ["XX", "ai", true]]);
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
  const items = [st({ domain: "condition", wording: "NSCLC", codes: [{ system: "ICD-10", code: "C34", origin: "team" }] }), st({ kind: "index", wording: "Start of first-line treatment" })];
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
  assert.equal(coverageCell("period", meta, { countries: [], item: { values: { from: "2015" } } }).state, "declared-no");
  assert.equal(coverageCell("country", meta, { countries: ["Germany"] }).state, "declared-no");
  assert.equal(coverageCell("country", meta, { countries: ["Finland", "Germany"] }).text, "Finland");
  assert.equal(coverageCell(null, meta, { countries: [] }).state, "not-checkable");
  assert.equal(coverageCell("condition", { ...meta, conditionMatch: "weak" }, { countries: [] }).state, "not-stated");
});

test("next step follows the work in order", () => {
  const p: StudyProgress = { hasProtocol: false, studyTypes: 0, pendingProposals: 0, items: 0, blockers: 0, publicRuns: 0, candidates: 0, publicAssessed: false, reportsIssued: 0, withPartners: false, partners: [], packs: 0, partnerAssessed: false, partnerReportIssued: false };
  assert.equal(nextStep(p).tab, "protocol");
  assert.equal(nextStep({ ...p, hasProtocol: true, pendingProposals: 3 }).button, "Review the items");
  assert.equal(nextStep({ ...p, hasProtocol: true, items: 4, studyTypes: 1, blockers: 2 }).tab, "criteria");
  const ready = { ...p, hasProtocol: true, items: 4, studyTypes: 1 };
  assert.equal(nextStep(ready).tab, "public");
  assert.equal(nextStep({ ...ready, publicRuns: 1, candidates: 2 }).tab, "assessment");
  assert.equal(nextStep({ ...ready, publicRuns: 1, candidates: 2, publicAssessed: true }).tab, "report");
  const v2 = { ...ready, publicRuns: 1, candidates: 2, publicAssessed: true, reportsIssued: 1, withPartners: true };
  assert.equal(nextStep(v2).button, "Choose partners");
  assert.equal(nextStep({ ...v2, partners: [{ status: "not_sent", countsComplete: false }] }).button, "Create the query pack");
  const waiting = nextStep({ ...v2, packs: 1, partners: [{ status: "sent", countsComplete: false }, { status: "received", countsComplete: true }] });
  assert.equal(waiting.status, "Waiting for counts");
  assert.match(waiting.text, /1 of 2 partners answered/);
  assert.equal(nextStep({ ...v2, packs: 1, partners: [{ status: "received", countsComplete: true }, { status: "declined", countsComplete: false }] }).tab, "partner-assessment");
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
  assert.equal(p.text, "at least 150 (1 partner reported <10)");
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
  assert.ok(terms.conditions.some((c) => c.codes.some((x) => x.code === "C34")));
  const prompt = loadReadingPrompt();
  assert.match(prompt.version, /^\d+$/);
  assert.match(prompt.text, /quote/);
});

test("code lines as typed: one system per line, unknown lines explained", async () => {
  const { parseCodeLines, codeLines } = await import("../src/lib/feasibility-model");
  const r = parseCodeLines("ICD-10: C34, c34.1\natc L01EB\nsomething else");
  assert.deepEqual(r.codes, [{ system: "ICD-10", code: "C34" }, { system: "ICD-10", code: "C34.1" }, { system: "ATC", code: "L01EB" }]);
  assert.equal(r.errors.length, 1);
  assert.equal(codeLines(r.codes), "ICD-10: C34, C34.1\nATC: L01EB");
  assert.deepEqual(parseCodeLines("SNOMED CT: 254637007").codes, [{ system: "SNOMED CT", code: "254637007" }]);
});
