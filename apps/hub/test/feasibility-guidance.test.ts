import assert from "node:assert/strict";
import { test } from "node:test";
import { loadFeasibilityGuidance, loadFeasibilityTerms, loadSuggestPrompt } from "@demo-hub/content";
import { checkSuggestion, codeSuggestions, itemGaps, needFixes, playbookFor, teamConditionFor, type Guidance, type TeamCondition } from "../src/lib/feasibility-guidance-model";
import { readyIssues, type StudyItem } from "../src/lib/feasibility-model";
import { codeProblem } from "../src/lib/protocol-check";
import { parseCodeLines } from "../src/lib/feasibility-model";

const guidance = loadFeasibilityGuidance() as Guidance;
const team: TeamCondition[] = loadFeasibilityTerms().conditions.map((c) => ({ label: c.label, words: c.words, codes: c.codes }));
const item = (o: Partial<StudyItem>): StudyItem => ({ id: "i1", order: 1, kind: "inclusion", arm: "", wording: "Item", domain: "other", codes: [], values: {}, window: "", notes: "", quote: "", origin: "manual", decision: "", ...o });

test("every code in the researched playbook and the code help has a valid format", () => {
  for (const p of guidance.playbook)
    for (const o of p.options)
      for (const a of o.add_items ?? []) {
        if (!a.codes) continue;
        const parsed = parseCodeLines(a.codes);
        assert.deepEqual(parsed.errors, [], `${p.id}/${o.id}: ${a.wording}`);
        for (const c of parsed.codes) assert.equal(codeProblem(c.system, c.code), "", `${a.wording}: ${c.system} ${c.code}`);
      }
  const charlson = guidance.playbook.find((p) => p.id === "comorbidities")!.options.find((o) => o.id === "charlson-items")!;
  assert.equal(charlson.add_items!.length, 17, "the 17 Charlson conditions");
  assert.match(charlson.add_items![0].codes!, /^ICD-10: I21, I22, I25\.2$/, "Quan 2005: myocardial infarction");
  assert.ok(loadSuggestPrompt().version);
});

test("placeholders show what an item still lacks", () => {
  const g = itemGaps(item({ kind: "covariate", domain: "condition", wording: "Hypertension" }), guidance.code_help);
  assert.equal(g[0].label, "ICD-10: —");
  assert.match(g[0].hint, /please fill the ICD-10 codes for "Hypertension"/);
  assert.ok(g[0].find?.url.startsWith("https://"));
  assert.deepEqual(itemGaps(item({ kind: "outcome", domain: "death", wording: "Overall survival" }), guidance.code_help).map((x) => x.label), ["Follow-up: —"]);
  assert.deepEqual(itemGaps(item({ kind: "period", wording: "Study period", values: { from: "2016" } }), guidance.code_help).map((x) => x.label), ["To: —"]);
  assert.deepEqual(itemGaps(item({ kind: "inclusion", domain: "demographic", wording: "Adults" }), guidance.code_help).map((x) => x.label), ["Age from: —"]);
  assert.deepEqual(itemGaps(item({ kind: "exclusion", domain: "drug", wording: "Prior chemotherapy", codes: [{ system: "ATC", code: "L01", origin: "user" }] }), guidance.code_help).map((x) => x.label), ["Window: —"]);
  const d = itemGaps(item({ decision: "Which comorbidities?" }), guidance.code_help);
  assert.equal(d[0].field, "decision");
  assert.equal(d[0].blocking, true);
  assert.deepEqual(itemGaps(item({ kind: "inclusion", domain: "condition", wording: "Lung cancer", codes: [{ system: "ICD-10", code: "C34", origin: "team" }] }), guidance.code_help), []);
});

test("the comorbidities and socio-demographics decision gets the researched suggestions", () => {
  const it = item({ kind: "covariate", wording: "Comorbidities and socio-demographic characteristics at enrolment", decision: "The comorbidities to collect are not listed; decide which to extract." });
  assert.deepEqual(playbookFor(it, guidance.playbook).map((p) => p.id), ["comorbidities", "sociodemographics"]);
  assert.deepEqual(playbookFor(item({ decision: "Nothing known here" }), guidance.playbook), []);
});

test("codes are suggested from the team list and the playbook, never twice", () => {
  const s = codeSuggestions(item({ kind: "inclusion", domain: "condition", wording: "Diagnosis of NSCLC" }), team, guidance);
  assert.deepEqual(s.map((x) => [x.label, x.codes, x.source]), [["Lung cancer", "ICD-10: C34", "team list"]]);
  const mi = codeSuggestions(item({ kind: "covariate", domain: "condition", wording: "History of myocardial infarction" }), team, guidance);
  assert.equal(mi[0].codes, "ICD-10: I21, I22, I25.2");
  assert.equal(mi[0].source, "Quan et al. 2005");
  assert.deepEqual(codeSuggestions(item({ kind: "inclusion", domain: "condition", wording: "NSCLC", codes: [{ system: "ICD-10", code: "C34", origin: "team" }] }), team, guidance), []);
  assert.deepEqual(codeSuggestions(item({ domain: "demographic", wording: "NSCLC" }), team, guidance), [], "only coded domains");
});

test("a missing condition criterion offers to fix a domain or add a prefilled item", () => {
  assert.equal(teamConditionFor("non-small cell lung cancer", team)?.label, "Lung cancer");
  const items = [item({ id: "a", kind: "inclusion", domain: "other", wording: "Patients diagnosed with NSCLC" })];
  const fixes = needFixes("condition", { items, condition: "lung cancer", team, help: guidance.code_help });
  assert.equal(fixes[0].type, "set-domain");
  const add = fixes[1];
  assert.ok(add.type === "add");
  if (add.type === "add") {
    assert.equal(add.wording, "Diagnosis of lung cancer");
    assert.equal(add.codes, "ICD-10: C34");
    assert.deepEqual(add.fill, []);
  }
  const unknown = needFixes("condition", { items: [], condition: "sarcoidosis", team, help: guidance.code_help })[0];
  assert.ok(unknown.type === "add" && unknown.codes === "" && /ICD-10: — \(please fill the ICD-10 code for sarcoidosis\)/.test(unknown.codesHint ?? ""));
  const none = needFixes("condition", { items: [], condition: "", team, help: guidance.code_help })[0];
  assert.ok(none.type === "add" && none.fill.includes("wording") && none.fill.includes("codes"));
  assert.ok(needFixes("period", { items: [], condition: "", team, help: guidance.code_help })[0].type === "add");
  // The blocker carries its need, so the page can offer the fixes
  const issues = readyIssues({ studyTypes: ["descriptive"], items: [], types: [{ id: "descriptive", label: "D", what: "x", needs: ["condition"] }], biomarkerWords: [], pendingProposals: 0, uncovered: 0 });
  assert.equal(issues.find((i) => i.need)?.need, "condition");
});

test("Claude's suggestions are checked: bad codes, unknown references and web addresses removed", () => {
  const c = checkSuggestion(
    {
      summary: "See https://example.invalid/x for more.",
      options: [{ label: "A", why: "w", settle: "Decided A.", items: [{ kind: "covariate", domain: "condition", wording: "Thing", codes: [{ system: "ICD-10", code: "Z00.6", meaning: "examination of a clinical trial participant (www.example.invalid)" }, { system: "ICD-10", code: "ZZ9", meaning: "nothing" }], window: "" }] }],
      codes: [{ system: "LOINC", code: "39156-4", why: "bad check digit" }],
      ask_customer: "",
      references: ["record-2015", "made-up"],
    },
    "point",
    guidance.references.map((r) => r.id),
    codeProblem,
  );
  assert.equal(c.summary, "See [link removed] for more.");
  assert.equal(c.options[0].items[0].codes, "ICD-10: Z00.6");
  assert.deepEqual(c.codes, []);
  assert.deepEqual(c.references, ["record-2015"]);
  assert.equal(c.dropped.length, 3);
  // What each kept code stands for, in Claude's words, without links; nothing kept for a dropped code
  assert.deepEqual(c.meanings, { "ICD-10 Z00.6": "examination of a clinical trial participant" });
});
