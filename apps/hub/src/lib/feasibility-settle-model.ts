/**
 * Settling criteria items (pure, unit-tested): what each item still needs, which fields its form
 * shows first, and the open decisions as questions for the customer.
 */
import { CODED_DOMAINS, type Gap } from "./feasibility-guidance-model";
import { KIND_LABEL, KIND_ORDER, type StudyItem } from "./feasibility-model";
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

export interface AttentionSummary {
  /** Items needing anything (= settle + look) */
  items: number;
  /** Items that block the criteria (an open decision or a wrong code): "To settle" */
  settle: number;
  /** Items that need something but do not block: "Worth a look" */
  look: number;
  decide: number;
  correct: number;
  /** AI-suggested codes (not items) still to check */
  aiCodes: number;
  complete: number;
  /** Items that need nothing: no open decision, no code to correct or check, nothing to complete */
  clear: number;
  total: number;
}

/** Which items a Criteria view lists: "clear" those that need nothing, "settle" those that block, "look" those that need something but do not block. */
export function inView(a: Attention, view: string): boolean {
  if (view === "clear") return a.reasons.length === 0;
  if (view === "settle") return a.blocking;
  if (view === "look") return a.reasons.length > 0 && !a.blocking;
  return true;
}

export function attentionSummary(entries: { item: Pick<StudyItem, "codes">; attention: Attention }[]): AttentionSummary {
  const s: AttentionSummary = { items: 0, settle: 0, look: 0, decide: 0, correct: 0, aiCodes: 0, complete: 0, clear: 0, total: entries.length };
  for (const { item, attention: a } of entries) {
    if (!a.reasons.length) {
      s.clear++;
      continue;
    }
    s.items++;
    if (a.blocking) s.settle++;
    else s.look++;
    if (a.reasons.includes("decision")) s.decide++;
    if (a.reasons.includes("code-problem")) s.correct++;
    if (a.reasons.includes("gap")) s.complete++;
    s.aiCodes += item.codes.filter((c) => c.origin === "ai" && !c.problem).length;
  }
  return s;
}

/**
 * The summary in plain words, what blocks first:
 * "To settle (blocking): 3 decisions · Worth a look (not blocking): 10 AI-suggested codes to check, 4 items to complete".
 */
export function attentionText(s: AttentionSummary): string {
  const block: string[] = [];
  if (s.decide) block.push(`${s.decide} decision${s.decide === 1 ? "" : "s"}`);
  if (s.correct) block.push(`${s.correct} code${s.correct === 1 ? "" : "s"} to correct`);
  const look: string[] = [];
  if (s.aiCodes) look.push(`${s.aiCodes} AI-suggested code${s.aiCodes === 1 ? "" : "s"} to check`);
  if (s.complete) look.push(`${s.complete} item${s.complete === 1 ? "" : "s"} to complete`);
  const parts: string[] = [];
  if (s.total) parts.push(s.clear === s.total ? `All ${s.total} items clear` : `${s.clear} of ${s.total} items clear`);
  if (block.length) parts.push(`To settle (blocking): ${block.join(", ")}`);
  if (look.length) parts.push(`Worth a look (not blocking): ${look.join(", ")}`);
  return parts.join(" · ");
}

export type FormField = "domain" | "codes" | "window" | "ages" | "duration" | "period" | "arm";

/**
 * The fields an item's form shows first, by kind and domain; the others sit under "More fields".
 * A field that already holds a value is always shown first, so nothing filled is hidden.
 */
export function mainFields(it: Pick<StudyItem, "kind" | "domain" | "codes" | "window" | "values" | "arm">): Set<FormField> {
  const f = new Set<FormField>();
  const v = it.values;
  if (it.kind !== "period") f.add("domain");
  if (CODED_DOMAINS.includes(it.domain) || it.domain === "observation" || it.codes.length) f.add("codes");
  if (["inclusion", "exclusion", "covariate", "outcome", "index"].includes(it.kind) || it.window.trim()) f.add("window");
  if (it.domain === "demographic" || v.minAge !== undefined || v.maxAge !== undefined) f.add("ages");
  if (it.kind === "outcome" || v.days !== undefined || v.months !== undefined || v.years !== undefined) f.add("duration");
  if (it.kind === "period" || v.from !== undefined || v.to !== undefined) f.add("period");
  if (it.kind === "arm" || it.arm.trim()) f.add("arm");
  return f;
}

/** The next item that needs something, after `id` in page order (wrapping to the first); "" when none. */
export function nextToSettle(order: { id: string; needs: boolean }[], id: string): string {
  const i = order.findIndex((o) => o.id === id);
  const rest = [...order.slice(i + 1), ...order.slice(0, Math.max(i, 0))];
  return rest.find((o) => o.needs && o.id !== id)?.id ?? "";
}

// ---------- questions for the customer ----------

export interface CustomerQuestion {
  itemId: string;
  kind: StudyItem["kind"];
  wording: string;
  quote: string;
  /** "p. 3 · 5.2 Exclusion criteria", when the protocol came from a PDF */
  where: string;
  question: string;
  /** A further question Claude suggested for the customer, when it differs */
  also: string;
}

/** Every open decision, in the order of the Criteria page. */
export function customerQuestions(items: StudyItem[], also: Record<string, string>, where: (quote: string) => string): CustomerQuestion[] {
  return [...items]
    .filter((it) => it.decision.trim())
    .sort((a, b) => KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind) || a.order - b.order)
    .map((it) => {
      const extra = (also[it.id] ?? "").trim();
      return { itemId: it.id, kind: it.kind, wording: it.wording, quote: it.quote, where: it.quote ? where(it.quote) : "", question: it.decision.trim(), also: extra && extra !== it.decision.trim() ? extra : "" };
    });
}

/** The questions as plain text for an email or a printout. */
export function questionsText(title: string, qs: CustomerQuestion[]): string {
  const lines = [`Questions on the protocol: ${title}`, "", `To prepare the feasibility assessment, we need your decision on ${qs.length === 1 ? "one point" : `${qs.length} points`} the protocol leaves open.`, ""];
  qs.forEach((q, n) => {
    lines.push(`${n + 1}. ${KIND_LABEL[q.kind]}: ${q.wording}`);
    if (q.quote) lines.push(`   Protocol${q.where ? ` (${q.where})` : ""}: "${q.quote}"`);
    lines.push(`   Question: ${q.question}`);
    if (q.also) lines.push(`   Also: ${q.also}`);
    lines.push("");
  });
  return lines.join("\n").trimEnd() + "\n";
}

/** Code chips sent by the code editor: "ICD-10 C34" keys of AI-suggested codes the consultant checked. */
export const codeKey = (system: CodeSystem | string, code: string) => `${system} ${code.trim().toUpperCase()}`;
