/**
 * Settling criteria items (pure, unit-tested): what each item still needs, which fields its form
 * shows first, and the open decisions as questions for the customer.
 */
import { CODED_DOMAINS, itemGaps, type CodeHelp, type Gap } from "./feasibility-guidance-model";
import { KIND_ORDER, type StudyItem, type StudyQuestion } from "./feasibility-model";
import type { CodeSystem } from "./protocol-check";

export type AttentionReason = "decision" | "code-problem" | "ai-codes" | "gap";

export interface Attention {
  reasons: AttentionReason[];
  /** An open decision or a code with a wrong format: the criteria are not ready until it is settled. */
  blocking: boolean;
  /** Short labels in plain words, e.g. ["To decide", "AI codes to check"] */
  labels: string[];
}

/** What an item still needs. `gaps` are its placeholders (itemGaps). */
export function itemAttention(it: Pick<StudyItem, "decision" | "codes">, gaps: Gap[]): Attention {
  const reasons: AttentionReason[] = [];
  const labels: string[] = [];
  if (it.decision.trim()) {
    reasons.push("decision");
    labels.push("To decide");
  }
  if (it.codes.some((c) => c.problem)) {
    reasons.push("code-problem");
    labels.push("Code to correct");
  }
  const ai = it.codes.filter((c) => c.origin === "ai" && !c.problem).length;
  if (ai) {
    reasons.push("ai-codes");
    labels.push(`${ai} AI-suggested code${ai === 1 ? "" : "s"} to check`);
  }
  const open = gaps.filter((g) => g.field !== "decision");
  if (open.length) {
    reasons.push("gap");
    labels.push(`To complete: ${open.map((g) => g.label.replace(/:\s*—$/, "")).join(", ")}`);
  }
  return { reasons, blocking: reasons.includes("decision") || reasons.includes("code-problem"), labels };
}

export type FormField = "domain" | "codes" | "window" | "ages" | "duration" | "period" | "arm";

/**
 * What an item's form asks for, in one plain sentence, built from the fields its kind and domain need
 * (`mainFields`), so it never asks for something the item does not take.
 */
export function itemAsk(it: Pick<StudyItem, "kind" | "domain" | "codes" | "window" | "values" | "arm">): string {
  if (it.kind === "period") return "Fill the first and last year (or date) of the data the study needs.";
  if (it.kind === "index")
    return "Give the codes that find this event in the data. No date goes here: each patient's index date is the date of their own event, and the study period sets the years.";
  const f = mainFields(it);
  const parts: string[] = [];
  if (it.kind === "arm") parts.push("a short name for the group");
  if (f.has("codes"))
    parts.push(it.kind === "arm" ? "the codes that put a patient in it (e.g. the medicine)" : `the codes that find it in the data${it.domain === "observation" ? " (if it is recorded with a code)" : ""}`);
  if (f.has("ages")) parts.push("the age limits");
  if (f.has("duration")) parts.push(it.kind === "outcome" ? "how long patients are followed for it" : 'the time it states (e.g. 6 months for "at least 6 months")');
  if (f.has("window"))
    parts.push(
      it.kind === "outcome"
        ? "when it counts, if the protocol says"
        : it.kind === "covariate"
          ? "the window in which it is looked for (usually before the index date)"
          : "a window only if the protocol limits when it counts",
    );
  if (!parts.length) return "Check the wording; nothing else is needed for this item.";
  const list = parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;
  return `Give ${list}. Leave the other fields empty.`;
}

/**
 * The fields an item's form shows first, by kind and domain; the others sit under "More fields".
 * A field that already holds a value is always shown first, so nothing filled is hidden.
 */
export function mainFields(it: Pick<StudyItem, "kind" | "domain" | "codes" | "window" | "values" | "arm">): Set<FormField> {
  const f = new Set<FormField>();
  const v = it.values;
  if (it.kind !== "period") f.add("domain");
  if (CODED_DOMAINS.includes(it.domain) || it.domain === "observation" || it.codes.length) f.add("codes");
  // The index event is the time zero windows count from, so it rarely has a window of its own (under "More fields").
  if (["inclusion", "exclusion", "covariate", "outcome"].includes(it.kind) || it.window.trim()) f.add("window");
  if (it.domain === "demographic" || v.minAge !== undefined || v.maxAge !== undefined) f.add("ages");
  if (it.kind === "outcome" || v.days !== undefined || v.months !== undefined || v.years !== undefined) f.add("duration");
  if (it.kind === "period" || v.from !== undefined || v.to !== undefined) f.add("period");
  if (it.kind === "arm" || it.arm.trim()) f.add("arm");
  return f;
}

// ---------- questions for the customer ----------

export interface CustomerQuestion {
  /** The item the question is about; "" for a point about the study as a whole */
  itemId: string;
  /** Set for a point about the study as a whole */
  questionId?: string;
  kind: StudyItem["kind"] | "study";
  wording: string;
  quote: string;
  /** "p. 3 · 5.2 Exclusion criteria", when the protocol came from a PDF */
  where: string;
  question: string;
  /** A further question Claude suggested for the customer, when it differs */
  also: string;
}

/**
 * Every open point the customer settles: first those about the study as a whole, then the items' open
 * decisions in the order of the Criteria page. Points the team settles itself never go to the customer.
 */
export function customerQuestions(items: StudyItem[], also: Record<string, string>, where: (quote: string) => string, questions: StudyQuestion[] = []): CustomerQuestion[] {
  const study: CustomerQuestion[] = questions
    .filter((q) => !q.answer.trim() && q.askedOf !== "team")
    .sort((a, b) => a.order - b.order)
    .map((q) => ({ itemId: "", questionId: q.id, kind: "study", wording: "", quote: "", where: "", question: q.question.trim(), also: "" }));
  const fromItems = [...items]
    .filter((it) => it.decision.trim() && it.decisionFor !== "team")
    .sort((a, b) => KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind) || a.order - b.order)
    .map((it): CustomerQuestion => {
      const extra = (also[it.id] ?? "").trim();
      return { itemId: it.id, kind: it.kind, wording: it.wording, quote: it.quote, where: it.quote ? where(it.quote) : "", question: it.decision.trim(), also: extra && extra !== it.decision.trim() ? extra : "" };
    });
  return [...study, ...fromItems];
}

/** A question's identity in the email: a study point by its id, an item's point by the item and its words. */
export const questionKey = (q: Pick<CustomerQuestion, "itemId" | "questionId" | "question">) => (q.questionId ? `p:${q.questionId}` : `i:${q.itemId}:${q.question.trim()}`);

/** Who sent the questions email, when, and which questions it held (recorded by "I sent it"). */
export interface QuestionsSent {
  at: string;
  by: string;
  keys: string[];
}

export function asQuestionsSent(v: unknown): QuestionsSent | null {
  const o = v as Partial<QuestionsSent> | null;
  return o && typeof o.at === "string" && Array.isArray(o.keys) ? { at: o.at, by: String(o.by ?? ""), keys: o.keys.map(String) } : null;
}

/**
 * Where the customer's questions stand: how many are open, how many of those the recorded email did not
 * hold (new since, or never sent), and when it was sent.
 */
export function questionsState(open: Pick<CustomerQuestion, "itemId" | "questionId" | "question">[], sent: QuestionsSent | null): { open: number; unsent: number; sentOn: string } {
  const keys = new Set(sent?.keys ?? []);
  return { open: open.length, unsent: open.filter((q) => !keys.has(questionKey(q))).length, sentOn: sent ? sent.at.slice(0, 10) : "" };
}

/** Open points the team settles itself (blocking, never in the customer's email). */
export function teamPoints(items: StudyItem[], questions: StudyQuestion[] = []): number {
  return items.filter((it) => it.decision.trim() && it.decisionFor === "team").length + questions.filter((q) => !q.answer.trim() && q.askedOf === "team").length;
}

// The questions as an email to the customer (HTML and plain text): `lib/questions-email.ts`.

/** Code chips sent by the code editor: "ICD-10 C34" keys of AI-suggested codes the consultant checked. */
export const codeKey = (system: CodeSystem | string, code: string) => `${system} ${code.trim().toUpperCase()}`;

// ---------- the three stages of settling ----------

/**
 * Settling runs in three stages, one job each: 1 decisions (open points: the customer's or ours), 2 codes
 * (AI-suggested codes to check, wrong codes to correct), 3 details (fields still to fill). "all" lists
 * every item with its full editor; "questions" is the email to the customer.
 */
export type Stage = "decisions" | "codes" | "details";
export type CriteriaView = Stage | "all" | "questions";
export const STAGES: Stage[] = ["decisions", "codes", "details"];

/** The view a link asks for; older names still work (settle, look, clear, attention). "" means: the first stage with work. */
export function parseView(v: string | undefined, edit?: string): CriteriaView | "" {
  const map: Record<string, CriteriaView> = { decisions: "decisions", codes: "codes", details: "details", all: "all", questions: "questions", settle: "decisions", attention: "decisions", look: "codes", clear: "all" };
  if (v && map[v]) return map[v];
  // An item opened for editing (?edit=<id>) is shown in the full list.
  return edit ? "all" : "";
}

export interface StageCounts {
  /** Open points the customer settles (they go into the email), the ones we settle, and what the study type still lacks */
  decisions: { customer: number; team: number; missing: number };
  /** AI-suggested codes still to check; items with a code in a wrong format (these block) */
  codes: { check: number; correct: number };
  /** Items with a field still to fill */
  details: number;
}

/** Open work per stage. `missing` counts what the study type needs and no item gives (e.g. a condition criterion). */
export function stageCounts(items: Pick<StudyItem, "decision" | "decisionFor" | "codes">[], gapsOf: (i: number) => Gap[], questions: Pick<StudyQuestion, "answer" | "askedOf">[], missing: number): StageCounts {
  const c: StageCounts = { decisions: { customer: 0, team: 0, missing }, codes: { check: 0, correct: 0 }, details: 0 };
  items.forEach((it, i) => {
    if (it.decision.trim()) c.decisions[it.decisionFor === "team" ? "team" : "customer"]++;
    c.codes.check += it.codes.filter((x) => x.origin === "ai" && !x.problem).length;
    if (it.codes.some((x) => x.problem)) c.codes.correct++;
    if (detailGaps(gapsOf(i)).length) c.details++;
  });
  for (const q of questions) if (!q.answer.trim()) c.decisions[q.askedOf === "team" ? "team" : "customer"]++;
  return c;
}

/** The stages of a study's criteria, as the Criteria step counts them. */
export function stagesFor(items: StudyItem[], questions: Pick<StudyQuestion, "answer" | "askedOf">[], help: CodeHelp[], missing: number): StageCounts {
  return stageCounts(items, (i) => itemGaps(items[i], help), questions, missing);
}

/** What a stage still holds. */
export function stageOpen(c: StageCounts, s: Stage): number {
  if (s === "decisions") return c.decisions.customer + c.decisions.team + c.decisions.missing;
  if (s === "codes") return c.codes.check + c.codes.correct;
  return c.details;
}

/** The stage to open when none is asked for: the first with work that is ours to do, else the first still open, else the full list. */
export function firstStage(c: StageCounts): CriteriaView {
  if (c.decisions.team + c.decisions.missing) return "decisions";
  if (stageOpen(c, "codes")) return "codes";
  if (c.details) return "details";
  if (c.decisions.customer) return "decisions";
  return "all";
}

/** The line under a stage's name, in plain words. */
export function stageLine(c: StageCounts, s: Stage): string {
  const n = (k: number, one: string, many = `${one}s`) => `${k} ${k === 1 ? one : many}`;
  if (s === "decisions") {
    const parts: string[] = [];
    if (c.decisions.missing) parts.push(`${n(c.decisions.missing, "thing")} missing`);
    if (c.decisions.team) parts.push(`${n(c.decisions.team, "decision")} for us`);
    if (c.decisions.customer) parts.push(`${c.decisions.customer} waiting for the customer`);
    return parts.join(" · ") || "Done";
  }
  if (s === "codes") {
    const parts: string[] = [];
    if (c.codes.correct) parts.push(`${n(c.codes.correct, "item")} with a wrong code`);
    if (c.codes.check) parts.push(`${n(c.codes.check, "code")} to check`);
    return parts.join(" · ") || "Done";
  }
  return c.details ? `${n(c.details, "item")} to complete` : "Done";
}

/** The fields of an item still to fill (an open decision is a stage of its own). */
export const detailGaps = (gaps: Gap[]) => gaps.filter((g) => g.field !== "decision");

/** One status per item: nothing left, something for us, or only an open point the customer answers. */
export type ItemStatusKind = "clear" | "you" | "customer";
export function itemStatus(it: Pick<StudyItem, "decision" | "decisionFor">, a: Attention): ItemStatusKind {
  if (!a.reasons.length) return "clear";
  if (a.reasons.length === 1 && a.reasons[0] === "decision" && it.decisionFor !== "team") return "customer";
  return "you";
}
