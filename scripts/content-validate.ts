/**
 * Usage: pnpm content:validate
 * Schema-validates all content and checks storylines against the demo principles.
 */
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import {
  PERSONAS,
  assembleDeck,
  checkStoryline,
  findRepoRoot,
  listStorylineFiles,
  loadBannedTerms,
  checkEhds,
  checkPatientSummary,
  checkPrimaryUse,
  checkSecondaryUse,
  loadSecondaryUse,
  loadPatientSummary,
  loadPrimaryUse,
  loadEhds,
  loadDetailedDiseases,
  loadRawStory,
  loadHome,
  loadSiteSponsors,
  loadSiteTopics,
  loadSiteAliases,
  loadSiteClaims,
  loadSiteEpidemiology,
  loadFeasibilityTerms,
  loadFeasibilityGuidance,
  loadSuggestPrompt,
  loadExplainPrompt,
  loadDiseasePrompts,
  loadBackgroundPrompts,
  loadParticipantsPrompt,
  loadSearchSummaryPrompt,
  loadSummaryPrompt,
  loadFeasibilitySample,
  loadHospitalQuestions,
  loadHospitalPrompt,
  loadReadingPrompts,
  loadPatterns,
  loadPersonas,
  leaveBehindProse,
  lintProspectText,
  loadStoryline,
  loadSyntheticConfig,
  type Issue,
} from "@demo-hub/content";
import { report } from "./report";
import { aliasIndex, ALL_COUNTRIES } from "../apps/hub/src/lib/site-intel-model";

const root = findRepoRoot();
const rel = (f: string) => path.relative(root, f);
const issues: Issue[] = [];

function attempt<T>(file: string, fn: () => T): T | undefined {
  try {
    return fn();
  } catch (e) {
    const msg = e && typeof e === "object" && "issues" in e
      ? (e as { issues: { path: PropertyKey[]; message: string }[] }).issues
          .map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`)
          .join("; ")
      : String(e);
    issues.push({ level: "error", rule: "schema", message: msg, file });
    return undefined;
  }
}

const banned = attempt("content/rules/banned-terms.json", () => loadBannedTerms(root));
const personas = attempt("content/personas", () => loadPersonas(root));

// EHDS: regulation excerpts, programme, readiness model, 5-week plan and the fictional demo engagement.
const ehds = attempt("content/ehds", () => loadEhds(root));
if (ehds) {
  issues.push(...checkEhds(ehds));
  // Client-facing text of the demo engagement gets the prospect-page check.
  if (banned)
    for (const [domain, n] of Object.entries(ehds.demo.domain_notes))
      issues.push(
        ...lintProspectText(n.client_summary, { banned, file: "content/ehds/demo-engagement.yaml" }).map((i) => ({ ...i, line: undefined, message: `${domain}: ${i.message}` })),
      );
}

// EHDS Primary use (roadmap): offering, categories, templates and the fictional sample roadmap.
const primaryUse = attempt("content/ehds/primary-use.yaml", () => loadPrimaryUse(root));
if (primaryUse && ehds) {
  issues.push(...checkPrimaryUse(primaryUse, ehds.regulation));
  if (banned)
    for (const t of [
      primaryUse.offering.summary,
      ...primaryUse.offering.packages.map((r) => r.text),
      ...primaryUse.timeline.map((r) => r.text),
      ...primaryUse.phases.flatMap((p) => [p.text, ...p.activities, ...p.deliverables, p.roles.bc, p.roles.client, p.roles.supplier, p.done_when]),
      ...primaryUse.categories.flatMap((x) => x.contents),
      ...primaryUse.capabilities.flatMap((x) => [x.title, x.question]),
      ...primaryUse.faq.flatMap((f) => [f.q, f.a]),
      ...primaryUse.offering.in_brief.map((b) => b.text),
      ...(primaryUse.sample.note ? [primaryUse.sample.note] : []),
      ...primaryUse.glossary.flatMap((g) => (g.text ? [g.text] : [])),
    ])
      issues.push(...lintProspectText(t, { banned, file: "content/ehds/primary-use.yaml" }).map((i) => ({ ...i, line: undefined })));
}

// EHDS Secondary use (roadmap): offering, workflow, catalogue and the request walkthrough.
const secondaryUse = attempt("content/ehds/secondary-use.yaml", () => loadSecondaryUse(root));
if (secondaryUse && ehds) {
  const cfg = loadSyntheticConfig(root);
  issues.push(
    ...checkSecondaryUse(
      secondaryUse,
      ehds.regulation,
      ehds.programme.bc.statements.map((s) => s.id),
      cfg.indications.map((i) => i.id),
      cfg.countries.map((x) => x.code),
    ),
  );
  if (banned)
    for (const t of [
      secondaryUse.offering.summary,
      ...secondaryUse.offering.in_brief.map((b) => b.text),
      ...secondaryUse.offering.roles.map((r) => r.text),
      ...secondaryUse.timeline.map((t) => t.text),
      ...secondaryUse.workflow.flatMap((s) => [s.hospital, s.researcher]),
      ...secondaryUse.enablement.flatMap((p) => [p.text, ...p.activities, ...p.deliverables, p.roles.bc, p.roles.client, p.done_when]),
      ...secondaryUse.product.planned.map((p) => p.text),
      ...secondaryUse.needs.flatMap((n) => n.questions.map((q) => q.q)),
      secondaryUse.needs_note,
      ...secondaryUse.request.application.map((a) => a.text),
      ...secondaryUse.request.permit_checks.map((a) => a.text),
      ...Object.values(secondaryUse.request.statistics.steps).flatMap((s) => [s.hospital, s.researcher]),
      ...secondaryUse.request.outputs.map((o) => o.reason),
      secondaryUse.request.publication.acknowledgement,
      ...secondaryUse.opt_out.patterns.flatMap((p) => [p.name, p.text]),
      ...secondaryUse.opt_out.rules.flatMap((r) => [r.title, r.text]),
      secondaryUse.opt_out.timing.note,
      ...secondaryUse.opt_out.assumptions.map((a) => a.text),
      ...secondaryUse.faq.flatMap((f) => [f.q, f.a]),
      ...secondaryUse.glossary.flatMap((g) => (g.text ? [g.text] : [])),
    ])
      issues.push(...lintProspectText(t, { banned, file: "content/ehds/secondary-use.yaml" }).map((i) => ({ ...i, line: undefined })));
}

// The patient summary walkthrough: Annex I section wording verbatim, systems and synthetic catalogs.
const patientSummary = attempt("content/ehds/patient-summary.yaml", () => loadPatientSummary(root));
if (patientSummary && ehds) issues.push(...checkPatientSummary(patientSummary, ehds.regulation, attempt("content/synthea/diseases.yaml", () => loadDetailedDiseases(root))?.diseases.map((d) => d.id)));
if (patientSummary) {
  const known = new Set(loadSyntheticConfig(root).countries.map((x) => x.code));
  for (const cc of patientSummary.countries)
    if (!known.has(cc)) issues.push({ level: "error", rule: "patient-summary", message: `countries: ${cc} is not in the synthetic extract`, file: "content/ehds/patient-summary.yaml" });
}

// Home page: presenters may show it in meetings, so it gets the same check as prospect pages.
const home = attempt("content/home.yaml", () => loadHome(root));
attempt("content/unify/raw-story.yaml", () => {
  const story = loadRawStory(root);
  if (!loadDetailedDiseases(root).diseases.some((d) => d.id === story.opens_on)) throw new Error(`opens_on names a disease that is not in diseases.yaml: ${story.opens_on}`);
});
attempt("content/sites/sponsors.yaml", () => loadSiteSponsors(root));
attempt("content/sites/topics.yaml", () => loadSiteTopics(root));
// Site Intelligence alias list: known countries, no spelling claimed twice in one city, each ROR id once.
attempt("content/sites/aliases.yaml", () => {
  const f = loadSiteAliases(root);
  for (const a of f.institutions)
    if (!ALL_COUNTRIES.includes(a.country))
      issues.push({ level: "error", rule: "site-aliases", message: `${a.name}: unknown country "${a.country}" (use the name as Site Intelligence lists it)`, file: "content/sites/aliases.yaml" });
  aliasIndex(f.institutions);
  return f;
});
// Feasibility workflow: study types, terms and the instructions Claude reads protocols with.
attempt("content/feasibility/terms.yaml", () => loadFeasibilityTerms(root));
attempt("content/feasibility/reading-prompt.md and reading/*.md", () => loadReadingPrompts(root));
attempt("content/feasibility/sample-study.yaml", () => loadFeasibilitySample(root));
// Suggestions for settling blockers (references, code look-up help, playbook; no codes).
attempt("content/feasibility/guidance.yaml", () => loadFeasibilityGuidance(root));
attempt("content/feasibility/hospital-questions.yaml", () => loadHospitalQuestions(root));
attempt("content/feasibility/hospital-questions-prompt.md", () => loadHospitalPrompt(root));
attempt("content/feasibility/suggest-prompt.md", () => loadSuggestPrompt(root));
attempt("content/feasibility/explain-prompt.md", () => loadExplainPrompt(root));
attempt("content/sites/disease-*-prompt.md", () => loadDiseasePrompts(root));
attempt("content/sites/project-background-*prompt.md", () => loadBackgroundPrompts(root));
attempt("content/sites/participants-prompt.md", () => loadParticipantsPrompt(root));
attempt("content/sites/search-summary-prompt.md", () => loadSearchSummaryPrompt(root));
attempt("content/feasibility/summary-prompt.md", () => loadSummaryPrompt(root));
// Site Intelligence curated claims list: known countries, no email address or phone number in a quote
// (people's contact details are never kept), and a date read that is not in the future.
attempt("content/sites/epidemiology.yaml", () => {
  const f = loadSiteEpidemiology(root);
  const file = "content/sites/epidemiology.yaml";
  for (const c of f.conditions) {
    if (!c.eurostat && c.who.length === 0 && c.orpha.length === 0)
      issues.push({ level: "error", rule: "site-epidemiology", message: `${c.id}: no source code at all; remove the entry or add one`, file });
    for (const w of c.who)
      if (!/^[A-Z0-9_]+$/.test(w.code)) issues.push({ level: "error", rule: "site-epidemiology", message: `${c.id}: WHO indicator code "${w.code}" is not a GHO code`, file });
  }
});

attempt("content/sites/claims.yaml", () => {
  const f = loadSiteClaims(root);
  const file = "content/sites/claims.yaml";
  const today = new Date().toISOString().slice(0, 10);
  for (const d of f.databases) {
    for (const c of d.countries)
      if (!ALL_COUNTRIES.includes(c)) issues.push({ level: "error", rule: "site-claims", message: `${d.id}: unknown country "${c}" (use the name as Site Intelligence lists it)`, file });
    if (d.retrieved > today) issues.push({ level: "error", rule: "site-claims", message: `${d.id}: retrieved ${d.retrieved} is in the future`, file });
    for (const st of d.statements)
      for (const t of [st.text, st.en ?? ""])
        if (/@|\[email|\+?\d[\d ()-]{8,}\d/.test(t) && !/\d{1,3}([,.]\d{3})+/.test(t.match(/\+?\d[\d ()-]{8,}\d/)?.[0] ?? ""))
          issues.push({ level: "error", rule: "site-claims", message: `${d.id}: a statement looks like it holds an email address or phone number; cut it with "[…]"`, file });
  }
  return f;
});
if (home && banned) {
  const strings: string[] = [];
  const walk = (v: unknown) => {
    if (typeof v === "string") strings.push(v);
    else if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === "object") Object.values(v).forEach(walk);
  };
  walk(home);
  for (const text of strings) issues.push(...lintProspectText(text, { banned, file: "content/home.yaml" }).map((i) => ({ ...i, line: undefined })));
}

// Data access patterns: hybrid rules must be consistent.
const patterns = attempt("content/patterns/patterns.yaml", () => loadPatterns(root));
if (patterns) {
  const file = "content/patterns/patterns.yaml";
  const err = (message: string) => issues.push({ level: "error", rule: "pattern", message, file });
  const ids = new Set<string>();
  for (const p of patterns.patterns) {
    if (ids.has(p.id)) err(`Duplicate pattern id "${p.id}"`);
    ids.add(p.id);
    const usesWho = p.steps.some((s) => s.who !== "all");
    if (usesWho && !p.nodes.every((n) => n.mode)) err(`${p.id}: steps use who: pooled/code, so every node needs a mode`);
    if (p.rules_editable && !usesWho) err(`${p.id}: rules_editable needs steps with who: pooled or code`);
  }
}

if (personas) {
  for (const p of PERSONAS) {
    if (!personas.some((x) => x.id === p))
      issues.push({ level: "warning", rule: "persona-missing", message: `No persona file for ${p}`, file: "content/personas" });
  }
}

for (const file of listStorylineFiles(root)) {
  const s = attempt(rel(file), () => loadStoryline(file));
  if (!s) continue;
  if (path.basename(file, ".yaml") !== s.id)
    issues.push({ level: "error", rule: "id", message: `File name must match id "${s.id}"`, file: rel(file) });
  issues.push(...checkStoryline(s, { root, file: rel(file) }));

  // The leave-behind draft goes to the prospect: no pricing, competitors or other prospects.
  if (banned)
    for (const { field, text } of leaveBehindProse(s))
      for (const issue of lintProspectText(text, { banned, file: rel(file) }))
        issues.push({ ...issue, line: undefined, message: `${field}: ${issue.message}` });

  if (!issues.some((i) => i.rule === "module-missing" && i.file === rel(file))) {
    const deckFile = path.join(root, "decks", `${s.id}.md`);
    const expected = assembleDeck(s, { root, countries: loadSyntheticConfig(root).countries });
    if (!existsSync(deckFile) || readFileSync(deckFile, "utf8") !== expected) {
      issues.push({
        level: "error",
        rule: "deck-stale",
        message: `decks/${s.id}.md is missing or out of date. Run: pnpm deck:assemble ${s.id}`,
        file: rel(file),
      });
    }
  }
}

process.exit(report("content:validate", issues) > 0 ? 1 : 0);
