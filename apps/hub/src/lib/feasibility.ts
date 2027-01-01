import "server-only";
import { loadFeasibilityGuidance, loadFeasibilityTerms, type FeasibilityTermsFile } from "@demo-hub/content";
import type { GlossEntry } from "@/components/primary-use/Gloss";
import { db } from "./db";
import {
  hasAnswered,
  nextStep,
  readyIssues,
  studySteps,
  type StudyProgress,
  asAskedOf,
  type StudyQuestion,
  type Issue,
  type NextStep,
  type StudyItem,
  type StudyType,
  type StudyTypeDef,
} from "./feasibility-model";
import type { CheckedSuggestion, Guidance } from "./feasibility-guidance-model";
import { codeOrigin, findQuote, foldWithMap, reflowPdfText, uncoveredSentences, type CheckedItem } from "./protocol-check";
import type { GroupRun } from "./protocol-reading";
import { layoutOf, pickedRanges } from "./protocol-layout";
import { freezeItems, packMetrics, sameQueries } from "./feasibility-partner-model";
import { approvedAsIs, type QuestionSet } from "./hospital-questions-model";
import { asQuestionsSent, customerQuestions, questionsState } from "./feasibility-settle-model";

/** Server side of the feasibility workflow: loading a study with what the pages need, and the audit log. */

let terms: FeasibilityTermsFile | null = null;
export function feasibilityTerms(): FeasibilityTermsFile {
  return (terms ??= loadFeasibilityTerms());
}
export function studyTypeDefs(): StudyTypeDef[] {
  return feasibilityTerms().study_types as StudyTypeDef[];
}
/** The feasibility glossary as Gloss entries (terms explained in place). */
let gloss: (GlossEntry & { group: string })[] | null = null;
export function fzGlossary(): (GlossEntry & { group: string })[] {
  return (gloss ??= feasibilityTerms().glossary.map((g) => ({ term: g.term, match: g.match, tip: g.text, group: g.group })));
}
/** The researched suggestions for settling blockers (content/feasibility/guidance.yaml). */
let guidance: Guidance | null = null;
export function feasibilityGuidance(): Guidance {
  return (guidance ??= loadFeasibilityGuidance() as Guidance);
}
/** Claude's last suggestions for an item, as stored (checked before saving). */
export interface StoredSuggestion extends CheckedSuggestion {
  at: string;
  by: string;
  model: string;
  promptVersion: string;
  inputTokens: number;
  outputTokens: number;
}

/** Codes as stored on an item or a proposal, with origins as shown today (older "team"/"protocol" are AI-suggested). */
export function storedCodes(codes: unknown): StudyItem["codes"] {
  return ((codes ?? []) as StudyItem["codes"]).map((c) => ({ ...c, origin: codeOrigin(c.origin) }));
}

/** An item Claude proposed, after the checks, waiting for (or past) the consultant's decision. */
export interface Proposal extends CheckedItem {
  key: string;
  status: "pending" | "accepted" | "dropped";
}

/** The last AI reading, as stored on the study. */
export interface StoredReading {
  at: string;
  by: string;
  model: string;
  promptVersion: string;
  inputTokens: number;
  outputTokens: number;
  note: string;
  proposals: Proposal[];
  dropped: { wording: string; quote: string; why: string; group?: string }[];
  /** The five readers of the last reading (older readings, made in one request, have none). */
  groups?: GroupRun[];
  cacheReadTokens?: number;
  cacheWriteTokens?: number;
  studyTypes: StudyType[];
  condition: string;
  countries: string[];
}

export async function logStudy(studyId: string, by: string, action: string, detail = "") {
  await db.feasibilityLog.create({ data: { studyId, by, action, detail: detail.slice(0, 2000) } });
}

export function toStudyItem(i: {
  id: string;
  order: number;
  kind: string;
  arm: string;
  wording: string;
  domain: string;
  codes: unknown;
  values: unknown;
  window: string;
  notes: string;
  quote: string;
  origin: string;
  decision: string;
  decisionFor?: string;
}): StudyItem {
  return { ...i, kind: i.kind as StudyItem["kind"], domain: i.domain as StudyItem["domain"], codes: storedCodes(i.codes), values: (i.values ?? {}) as StudyItem["values"], origin: i.origin as StudyItem["origin"], decisionFor: asAskedOf(i.decisionFor) };
}

/**
 * Studies whose PDF was cited before the lines were rejoined (December 2026) kept the PDF's printed
 * lines. Once, and only while the text is exactly as cited (not edited since), the lines are rejoined
 * (`reflowPdfText`), the pages are marked `flowed`, and pending proposals get their places in the new
 * text. Quotes still match: only line breaks change.
 */
async function reflowOldPdfText(s: { id: string; protocolSource: string; protocolText: string; protocolPages: unknown; reading: unknown }) {
  const pages = (Array.isArray(s.protocolPages) ? s.protocolPages : []) as { page: number; text: string; flowed?: boolean }[];
  if (!s.protocolSource.startsWith("pdf:") || !pages.length || pages.some((p) => p.flowed)) return;
  if (pages.map((p) => p.text).join("\n\n") !== s.protocolText) return;
  const flowed = pages.map((p) => ({ ...p, text: reflowPdfText(p.text), flowed: true }));
  const text = flowed.map((p) => p.text).join("\n\n");
  const reading = s.reading as StoredReading | null;
  const folded = foldWithMap(text);
  const respanned = reading
    ? { ...reading, proposals: reading.proposals.map((p) => (p.status === "pending" ? { ...p, span: findQuote(text, p.quote, folded) ?? p.span } : p)) }
    : null;
  await db.feasibilityStudy.update({ where: { id: s.id }, data: { protocolText: text, protocolPages: flowed as object, ...(respanned ? { reading: respanned as object } : {}) } });
  s.protocolText = text;
  s.protocolPages = flowed;
  if (respanned) s.reading = respanned;
}

export async function loadStudy(id: string) {
  const s = await db.feasibilityStudy.findUnique({
    where: { id },
    include: {
      items: { orderBy: { order: "asc" } },
      questions: { orderBy: { order: "asc" } },
      _count: { select: { runs: true, candidates: true, reports: true } },
      packs: { orderBy: { version: "desc" }, select: { version: true, items: true, metrics: true } },
      hospitals: { select: { status: true } },
      reports: { select: { kind: true, version: true, id: true }, orderBy: { version: "desc" } },
      account: { select: { id: true, name: true, pages: { select: { feasibilityReportId: true } } } },
    },
  });
  if (!s) return null;
  await reflowOldPdfText(s);
  const items = s.items.map(toStudyItem);
  const questions: StudyQuestion[] = s.questions.map((q) => ({ id: q.id, order: q.order, question: q.question, askedOf: asAskedOf(q.askedOf), answer: q.answer, settledBy: q.settledBy, settledOn: q.settledAt ? q.settledAt.toISOString().slice(0, 10) : "" }));
  const stored = (s.reading ?? null) as StoredReading | null;
  const reading = stored ? { ...stored, proposals: stored.proposals.map((p) => ({ ...p, codes: storedCodes(p.codes) })) } : null;
  const pending = reading?.proposals.filter((p) => p.status === "pending") ?? [];
  // Sentences no item (confirmed or proposed) quotes
  const folded = foldWithMap(s.protocolText);
  // a window stated once for many items (a look-back sentence) counts as covered too
  const windowSpans = (reading?.proposals ?? []).filter((p) => p.status !== "dropped" && p.windowSpan).map((p) => p.windowSpan);
  const spans = [...items.filter((i) => i.quote).map((i) => findQuote(s.protocolText, i.quote, folded)), ...pending.map((p) => p.span), ...windowSpans].filter((x): x is [number, number] => !!x);
  const layout = layoutOf(s.protocolPages);
  // Sentences a person marked as needing no item are left out
  const checked = new Set(s.uncoveredChecked);
  const uncovered = s.protocolText ? uncoveredSentences(s.protocolText, spans, layout ? pickedRanges(s.protocolText, layout) : undefined).filter((u) => !checked.has(u)) : [];
  const t = feasibilityTerms();
  const issues: Issue[] = readyIssues({
    studyTypes: s.studyTypes as StudyType[],
    items,
    types: studyTypeDefs(),
    biomarkerWords: t.biomarker_words,
    pendingProposals: pending.length,
    uncovered: uncovered.length,
    questions,
  });
  const blockers = issues.filter((i) => i.level === "blocker" && !i.text.startsWith("Choose the study type") && !i.text.includes("from the protocol reading") && !i.text.startsWith("No criteria yet")).length;
  const set = (s.hospitalQuestions ?? null) as unknown as QuestionSet | null;
  const now = { items: freezeItems(items), metrics: packMetrics(items, s.studyTypes as StudyType[], t.biomarker_words) };
  const pack = s.packs.find((p) => sameQueries(p, now))?.version ?? null;
  const answered = s.hospitals.some(hasAnswered);
  const progress: StudyProgress = {
    hasProtocol: !!s.protocolText.trim() || items.length > 0,
    studyTypes: s.studyTypes.length,
    pendingProposals: pending.length,
    items: items.length,
    blockers,
    hasSearch: !!s.search || s._count.runs > 0,
    asked: s.hospitals,
    text: !set ? "none" : approvedAsIs(set, pack) ? "approved" : "draft",
    assessed: answered ? !!s.partnerAssessment : !!s.publicAssessment,
    issued: s.reports.some((r) => !answered || r.kind === "partners"),
    customer: questionsState(customerQuestions(items, {}, () => "", questions), asQuestionsSent(s.questionsSent)),
    latestReport: s.reports[0] ? { version: s.reports[0].version, published: s.account.pages.some((p) => p.feasibilityReportId === s.reports[0].id) } : null,
  };
  const next: NextStep = nextStep(progress);
  const suggestions: Record<string, StoredSuggestion> = {};
  for (const i of s.items) if (i.suggestion) suggestions[i.id] = i.suggestion as unknown as StoredSuggestion;
  return { study: s, items, questions, reading, pending, uncovered, issues, blockers, answered, next, steps: studySteps(s.id, progress), suggestions, layout };
}
export type LoadedStudy = NonNullable<Awaited<ReturnType<typeof loadStudy>>>;
