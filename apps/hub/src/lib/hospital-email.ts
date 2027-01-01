/**
 * The questions to a hospital as an email from the presenter's own mail app: words only, like the questions to the customer
 * (`questions-email.ts`). It holds the approved text and nothing else of the study: no customer, protocol or title. Pure;
 * unit-tested. `readReply` takes an answer to it apart again, so the questions keep their numbers and "Your answer:".
 */
import tokens from "../../../../packages/tokens/tokens.json";
import { KIND_HINT, type HospitalText } from "./hospital-questions-model";
import { escapeHtml as esc } from "./leave-behind-email";
import type { QuestionsEmail } from "./questions-email";

const C = tokens.color;
const FONT = tokens.font.sans.replace(/"/g, "'");
const day = (iso: string) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${iso}T00:00:00Z`));

export interface HospitalEmailInput {
  /** The hospital written to; "" for the text that fits any. */
  hospital: string;
  condition: string;
  text: HospitalText;
  /** The queries in the attached file: how many counts it asks for. */
  counts?: number;
}

export function hospitalEmail({ hospital, condition, text: t, counts = 0 }: HospitalEmailInput): QuestionsEmail {
  const subject = `A planned study on ${condition}: a few questions to your hospital`;
  const n = t.questions.length;
  const opening = [
    `Dear colleagues${hospital ? ` at ${hospital}` : ""},`,
    `BC Platforms is checking whether a study on ${condition} is feasible and which hospitals could take part. Could you answer the ${n === 1 ? "question" : `${n} short questions`} below${t.due ? ` by ${day(t.due)}` : ""}? Estimates from experience are enough. Please do not send any details of patients.`,
    "You can reply to this email and write each answer under its question.",
    ...(counts ? [`If you can search your hospital's records, please also fill in the attached Excel file: it lists ${counts === 1 ? "one count" : `${counts} counts`} with the exact criteria and codes. Counts only, never data of single patients, and <10 for any count from 1 to 9. If that takes longer, send the answers first.`] : []),
    "We share your hospital's answers with the company that plans the study.",
  ];
  const closing = "Please treat this message as confidential. Thank you very much for your help.";
  const hint = (q: HospitalText["questions"][number]) => (KIND_HINT[q.answer] ? ` (${KIND_HINT[q.answer]})` : "");

  const body = `font-family:${FONT};font-size:15px;line-height:1.5;color:${C.ink};`;
  const span = (inner: string) => `<span style="${body}">${inner}</span>`;
  const p = (inner: string, margin = "0 0 12px 0") => `<p style="margin:${margin};${body}">${span(inner)}</p>`;
  const bold = (s: string) => `<strong>${s}</strong>`;
  const html = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>${esc(subject)}</title></head>
<body style="margin:0;padding:16px;background:${C.paper};">
<div style="max-width:680px;${body}">
${[
  ...opening.map((x) => p(esc(x))),
  p(bold("About the study"), "20px 0 4px 0"),
  p(esc(t.about)),
  ...(t.criteria.length ? [p(bold("Main criteria"), "20px 0 4px 0"), `<ul style="margin:0 0 12px 0;padding-left:22px;${body}">${t.criteria.map((c) => `<li style="margin:0 0 3px 0;${body}">${span(esc(c))}</li>`).join("")}</ul>`] : []),
  p(bold("Questions"), "20px 0 4px 0"),
  ...t.questions.flatMap((q, i) => [p(`${bold(`${i + 1}. ${esc(q.text)}`)}${esc(hint(q))}`, "14px 0 4px 0"), p(`${bold("Your answer:")}&nbsp;`, "0 0 4px 22px"), p("&nbsp;", "0 0 0 22px")]),
  p(esc(closing), "20px 0 0 0"),
].join("\n")}
</div>
</body></html>`;
  const plain = [
    ...opening.flatMap((x) => [x, ""]),
    "About the study",
    t.about,
    "",
    ...(t.criteria.length ? ["Main criteria", ...t.criteria.map((c) => `- ${c}`), ""] : []),
    "Questions",
    "",
    ...t.questions.flatMap((q, i) => [`${i + 1}. ${q.text}${hint(q)}`, "   Your answer:", "", ""]),
    closing,
  ];
  return { subject, html, text: `${plain.join("\n")}\n` };
}
