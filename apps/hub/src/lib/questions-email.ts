/**
 * The open decisions of a feasibility study as an email to the customer, sent from the presenter's own
 * mail app (no email service). Nicely formatted text only (the user's decision, December 2026): no band,
 * logo, boxes or colours, so it reads like a message the presenter wrote and their own signature follows
 * it. An HTML version (bold, italics, indents; inline styles repeated on an inner span, as mail editors
 * reset block styles on paste), a plain-text version, and the Outlook draft through `emlDraft`. Pure;
 * unit-tested.
 *
 * Holds only what the customer may see: the item's wording, the protocol's own words and where they are,
 * the question, Claude's further question when it differs, and a "Your answer:" line under each question
 * so the customer can reply in place. Never internal notes, codes, AI reading details or the log.
 */
import tokens from "../../../../packages/tokens/tokens.json";
import { escapeHtml as esc } from "./leave-behind-email";
import type { CustomerQuestion } from "./feasibility-settle-model";
import type { ItemKind } from "./protocol-check";

const C = tokens.color;
const FONT = tokens.font.sans.replace(/"/g, "'");

/** The item's kind as the customer reads it. */
export const QUESTION_KIND: Record<ItemKind | "study", string> = {
  study: "About the study as a whole",
  inclusion: "Inclusion criterion",
  exclusion: "Exclusion criterion",
  index: "Index event",
  arm: "Arm or cohort",
  outcome: "Outcome",
  covariate: "Covariate",
  period: "Study period",
};

export interface QuestionsEmailInput {
  title: string;
  /** The protocol's reference and version, as the customer gives it ("" when not given) */
  protocolRef: string;
  questions: CustomerQuestion[];
}

export interface QuestionsEmail {
  subject: string;
  html: string;
  text: string;
}

export const questionsSubject = (i: Pick<QuestionsEmailInput, "title">) => `Questions on your protocol: ${i.title}`;

const points = (n: number) => (n === 1 ? "one point" : `${n} points`);
const intro = (n: number) =>
  `Thank you for sharing the protocol. To prepare the feasibility assessment, we need your answer on ${points(n)} the protocol leaves open. You can reply to this email and write your answer under each question.`;
const studyLine = (i: QuestionsEmailInput) => (i.protocolRef.trim() ? `${i.title} (${i.protocolRef.trim()})` : i.title);

/** "1. Exclusion criterion: Recent cardiovascular event", or "1. About the study as a whole". */
const heading = (q: CustomerQuestion, n: number) => `${n + 1}. ${QUESTION_KIND[q.kind]}${q.wording ? `: ${q.wording}` : ""}`;

export function questionsEmail(i: QuestionsEmailInput): QuestionsEmail {
  const subject = questionsSubject(i);
  const style = (size: number, color: string, extra = "") => `font-family:${FONT};font-size:${size}px;line-height:1.5;color:${color};${extra}`;
  const span = (s: string, inner: string) => `<span style="${s}">${inner}</span>`;
  const BODY = style(15, C.ink);
  const p = (inner: string, margin: string, s = BODY) => `<p style="margin:${margin};${s}">${span(s, inner)}</p>`;
  const bold = (t: string) => `<strong>${t}</strong>`;
  const INDENT = "0 0 6px 22px";

  const blocks = i.questions.map((q, n) =>
    [
      p(bold(esc(heading(q, n))), "22px 0 6px 0"),
      q.quote
        ? p(`${esc(`In the protocol${q.where ? ` (${q.where})` : ""}:`)}<br><em>“${esc(q.quote)}”</em>`, INDENT, style(14, C.muted))
        : "",
      p(`${bold("Question:")} ${esc(q.question)}`, INDENT),
      q.also ? p(`${bold("Also:")} ${esc(q.also)}`, INDENT) : "",
      p(`${bold("Your answer:")}&nbsp;`, INDENT),
      p("&nbsp;", "0 0 0 22px"),
    ]
      .filter(Boolean)
      .join("\n"),
  );

  const body = [p(bold(esc(`Questions on your protocol: ${studyLine(i)}`)), "0 0 12px 0", style(17, C.ink)), p(esc(intro(i.questions.length)), "0 0 4px 0"), ...blocks].join("\n");
  const html = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>${esc(subject)}</title></head>
<body style="margin:0;padding:16px;background:${C.paper};">
<div style="max-width:680px;${BODY}">
${body}
</div>
</body></html>`;
  return { subject, html, text: questionsText(i) };
}

/** The same questions as plain text, for mail apps that show text only. */
export function questionsText(i: QuestionsEmailInput): string {
  const out = [`Questions on your protocol: ${studyLine(i)}`, "", intro(i.questions.length), ""];
  i.questions.forEach((q, n) => {
    out.push(heading(q, n));
    if (q.quote) out.push(`   In the protocol${q.where ? ` (${q.where})` : ""}:`, `   "${q.quote}"`);
    out.push(`   Question: ${q.question}`);
    if (q.also) out.push(`   Also: ${q.also}`);
    out.push("   Your answer:", "", "");
  });
  return out.join("\n").trimEnd() + "\n";
}
