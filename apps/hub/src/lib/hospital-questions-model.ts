/**
 * The questions a feasibility study asks hospitals, and their answers (pure, unit-tested). A hospital reads them in an email,
 * before any confidentiality agreement, so nothing that names the customer or its protocol may stand in them, and nobody sends
 * them before the text was approved (`textProblems`, versions). What Claude writes is checked against the criteria first.
 * The hospitals' numbers are their own estimates: shown as given, never mixed with data partners' counts.
 */
import type { HospitalQuestionsFile } from "@demo-hub/content";
import type { StudyItem } from "./feasibility-model";

export const ANSWER_KINDS = ["number", "yesno", "text"] as const;
export type AnswerKind = (typeof ANSWER_KINDS)[number];
export const KIND_WORDS: Record<AnswerKind, string> = { number: "Number", yesno: "Yes, partly, no", text: "Words" };
/** What the email says after a question. */
export const KIND_HINT: Record<AnswerKind, string> = { number: "a number or a range; an estimate is enough", yesno: "yes, partly or no", text: "" };

export interface HospitalQuestion {
  /** Recorded answers are stored under it, so it never changes. */
  id: string;
  /** The heading when the answers are compared. */
  short: string;
  text: string;
  answer: AnswerKind;
  /** standard: asked in every study; ai: written by Claude for this one; user: added or reworded by a person. */
  origin: "standard" | "ai" | "user";
  /** The criteria it comes from, in their words. */
  items: string[];
}
/** What a hospital is told and asked. */
export interface HospitalText {
  about: string;
  criteria: string[];
  questions: HospitalQuestion[];
  /** When answers are wanted (YYYY-MM-DD), or "". */
  due: string;
}
/** `pack`: the version of the queries that goes with the text; missing when only the questions are sent. */
export type HospitalVersion = HospitalText & { n: number; at: string; by: string; pack?: number };
export interface QuestionSet {
  draft: HospitalText;
  /** Only the questions are sent, no queries. */
  noQueries?: boolean;
  /** The approved texts, newest last; a hospital is sent the newest. */
  versions: HospitalVersion[];
  /** Claude's part: when, by whom, and what the checks left out. */
  ai?: { at: string; by: string; model: string; promptVersion: string; dropped: string[]; /** The study's design was not known when it was written. */ noDesign?: boolean };
}
export interface Answer {
  /** A number or range as given ("25 to 30"), or yes, partly, no; "" when only words were given. */
  value: string;
  text: string;
}
export type Answers = Record<string, Answer>;

export const LIMITS = { about: 900, criteria: 12, criterion: 240, questions: 16, question: 320, short: 24, answer: 1000 };
/** Claude's questions beside the standard ones, at most. */
export const AI_QUESTIONS = 5;

const clean = (s: string) => s.replace(/\s+/g, " ").trim();
const fold = (s: string) => clean(s).toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "");
const same = (a: string, b: string) => fold(a).replace(/[^a-z\d]+/g, " ").trim() === fold(b).replace(/[^a-z\d]+/g, " ").trim();
/** Whether a name stands in a text, as whole words. */
export function names(text: string, name: string): boolean {
  const n = fold(name);
  if (n.length < 2) return false;
  return new RegExp(`(?<![\\p{L}\\d])${n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\p{L}\\d])`, "u").test(fold(text));
}

// ---------- the text ----------

const MAIN: StudyItem["kind"][] = ["inclusion", "exclusion"];

/** The start without Claude: the standard questions, and the inclusion and exclusion criteria in their own words. */
export function plainText(std: HospitalQuestionsFile, items: Pick<StudyItem, "kind" | "wording">[], condition: string, countries: string[]): HospitalText {
  return {
    about: `We are checking whether a study of patients with ${condition} is feasible${countries.length ? ` in ${listed(countries)}` : ""}.`,
    criteria: items
      .filter((i) => MAIN.includes(i.kind))
      .sort((a, b) => MAIN.indexOf(a.kind) - MAIN.indexOf(b.kind))
      .slice(0, LIMITS.criteria)
      .map((i) => `${i.kind === "exclusion" ? "Not: " : ""}${clean(i.wording)}`.slice(0, LIMITS.criterion)),
    questions: withStandard(std, condition, []),
    due: "",
  };
}
const listed = (l: string[]) => (l.length < 2 ? l.join("") : `${l.slice(0, -1).join(", ")} and ${l.at(-1)}`);

/** The study's own questions between the standard ones. */
export function withStandard(std: HospitalQuestionsFile, condition: string, own: HospitalQuestion[]): HospitalQuestion[] {
  const of = (l: HospitalQuestionsFile["before"]): HospitalQuestion[] => l.map((q) => ({ id: q.id, short: q.short, text: q.text.replace("{condition}", condition), answer: q.answer, origin: "standard", items: [] }));
  return [...of(std.before), ...own, ...of(std.after)];
}

/** What Claude returned, before the checks. */
export interface RawHospitalText {
  about: string;
  criteria: string[];
  questions: { text: string; short: string; answer: AnswerKind; items: number[] }[];
}
export interface Secret {
  /** The customer, under every name registries list it, and the codes of the protocol and its title. */
  names: string[];
}

/**
 * The codes a protocol or study goes by ("FREESIA-3", "SAMPLE-001"), from its reference and title: words with capitals and a
 * digit that are not in the criteria (PD-L1 is a test, not a study), and their name part alone ("FREESIA").
 */
export function studyCodes(ref: string, title: string, criteria: string): string[] {
  const words = `${ref} ${title}`.match(/[A-Za-z\d][\w-]*[A-Za-z\d]/g) ?? [];
  const codes = words.filter((w) => w.length >= 5 && /^[A-Z]{2}/.test(w) && /\d/.test(w) && !names(criteria, w));
  const stems = codes.map((w) => w.split("-")[0]).filter((w) => w.length >= 5 && /^[A-Z]+$/.test(w) && !names(criteria, w));
  return [...new Set([...codes, ...stems])];
}

const digits = (s: string) => s.match(/\d+(?:[.,]\d+)?/g) ?? [];
const CONTACT = /@|https?:|www\.|\.(?:com|org|eu|net)\b/i;

/**
 * Claude's text, checked: a line or question is left out whole when it holds a number that is in none of the criteria, names the
 * customer or the study, gives an address, comes from no criterion, or asks a standard question again. `dropped` says why.
 */
export function checkWritten(raw: RawHospitalText, items: Pick<StudyItem, "wording" | "quote" | "window" | "values">[], context: string, secret: Secret, standard: HospitalQuestion[], id: () => string): { about: string; criteria: string[]; questions: HospitalQuestion[]; dropped: string[] } {
  const known = new Set(digits([context, ...items.flatMap((i) => [i.wording, i.quote, i.window, ...Object.values(i.values).map(String)])].join(" ")));
  const dropped: string[] = [];
  const wrong = (t: string): string => {
    const number = digits(t).find((d) => !known.has(d));
    if (number) return `the number ${number} is not in the criteria`;
    if (secret.names.some((s) => names(t, s))) return "it names the customer or the study";
    return CONTACT.test(t) ? "it holds an address" : "";
  };
  const keep = (t: string, why = wrong(t)) => {
    if (why) dropped.push(`${t}: ${why}`);
    return !why;
  };
  const about = (clean(raw.about).match(/[^.!?]+(?:[.!?](?!\s|$)[^.!?]*)*[.!?]?/g) ?? []).map(clean).filter((s) => s && keep(s));
  const criteria = raw.criteria.map(clean).filter((c) => c && c.length <= LIMITS.criterion && keep(c)).slice(0, LIMITS.criteria);
  const questions: HospitalQuestion[] = [];
  for (const q of raw.questions) {
    const text = clean(q.text);
    const from = [...new Set(q.items)].map((n) => items[n - 1]?.wording).filter((w): w is string => !!w);
    const why =
      wrong(text) ||
      (!from.length ? "it comes from no criterion" : "") ||
      (!/\?$/.test(text) || text.length > LIMITS.question ? "it is not one short question" : "") ||
      ([...standard, ...questions].some((s) => same(s.text, text)) ? "it is asked already" : "");
    if (!keep(text, why)) continue;
    if (questions.length === AI_QUESTIONS) break;
    questions.push({ id: id(), short: clean(q.short).slice(0, LIMITS.short) || "Question", text, answer: q.answer, origin: "ai", items: from });
  }
  return { about: about.join(" ").slice(0, LIMITS.about), criteria, questions, dropped };
}

/** A new text by Claude: what people added or reworded stays, as do the standard questions they kept. */
export function rewritten(old: HospitalText | null, std: HospitalQuestion[], fresh: { about: string; criteria: string[]; questions: HospitalQuestion[] }): HospitalText {
  const first = old?.questions ?? std;
  const mine = first.filter((q) => q.origin !== "ai" && !fresh.questions.some((f) => same(f.text, q.text)));
  // After the questions on patient numbers, where the study's own stand.
  const at = Math.max(0, mine.findLastIndex((q) => q.id === "patients" || q.id === "eligible") + 1);
  return { about: fresh.about || old?.about || "", criteria: fresh.criteria.length ? fresh.criteria : (old?.criteria ?? []), questions: [...mine.slice(0, at), ...fresh.questions, ...mine.slice(at)], due: old?.due ?? "" };
}

/** A text as typed in the editor. A reworded question is a person's from then on; an unknown id is a new question. */
export function editedText(raw: unknown, old: HospitalText, id: () => string): HospitalText {
  const o = (raw ?? {}) as Partial<Record<keyof HospitalText, unknown>>;
  const str = (v: unknown, max: number) => clean(typeof v === "string" ? v : "").slice(0, max);
  const before = new Map(old.questions.map((q) => [q.id, q]));
  const used = new Set<string>();
  return {
    about: str(o.about, LIMITS.about),
    criteria: (Array.isArray(o.criteria) ? o.criteria : []).map((c) => str(c, LIMITS.criterion)).filter(Boolean).slice(0, LIMITS.criteria),
    questions: (Array.isArray(o.questions) ? o.questions : []).slice(0, LIMITS.questions).flatMap((x): HospitalQuestion[] => {
      const q = (x ?? {}) as Record<string, unknown>;
      const text = str(q.text, LIMITS.question);
      if (!text) return [];
      const was = typeof q.id === "string" && !used.has(q.id) ? before.get(q.id) : undefined;
      const answer = ANSWER_KINDS.find((k) => k === q.answer) ?? "text";
      const next = { id: was?.id ?? id(), short: str(q.short, LIMITS.short) || text.slice(0, LIMITS.short), text, answer, origin: was && was.text === text && was.answer === answer ? was.origin : ("user" as const), items: was?.items ?? [] };
      used.add(next.id);
      return [next];
    }),
    due: typeof o.due === "string" && /^\d{4}-\d{2}-\d{2}$/.test(o.due) ? o.due : "",
  };
}

export const sameText = (a: HospitalText, b: HospitalText | undefined): boolean => {
  const body = (t: HospitalText) => JSON.stringify([t.about, t.criteria, t.questions.map((q) => [q.id, q.short, q.text, q.answer]), t.due]);
  return !!b && body(a) === body(b);
};
/**
 * Whether what stands there is what was approved last: the same text, and the same queries with it (or none). `pack`: the version
 * that holds the queries as the criteria stand now, if there is one.
 */
export function approvedAsIs(set: QuestionSet | null, pack: number | null): boolean {
  const last = set?.versions.at(-1);
  return !!set && !!last && sameText(set.draft, last) && (set.noQueries ? last.pack === undefined : last.pack !== undefined && last.pack === pack);
}
/** Every string of a text a hospital reads, by where it stands. */
export const strings = (t: HospitalText): Record<string, string> => ({
  "About the study": t.about,
  ...Object.fromEntries(t.criteria.map((c, i) => [`Criterion ${i + 1}`, c])),
  ...Object.fromEntries(t.questions.map((q, i) => [`Question ${i + 1}`, q.text])),
});

/** What must be put right before the text can be approved. */
export function textProblems(t: HospitalText, secret: Secret, today: string): string[] {
  const out: string[] = [];
  if (t.about.length < 30) out.push("Say in a sentence or two what the study is about.");
  if (!t.questions.length) out.push("Add at least one question.");
  if (t.questions.some((q) => q.id === "eligible") && !t.criteria.length) out.push("List the main criteria: a question asks how many patients meet them.");
  if (t.due && t.due <= today) out.push("The date for the answers has passed.");
  for (const [where, s] of Object.entries(strings(t))) {
    const hit = secret.names.find((n) => names(s, n));
    if (hit) out.push(`${where} names "${hit}": a hospital must not learn who the customer is or which protocol it is.`);
    else if (CONTACT.test(s)) out.push(`${where} holds an address: leave it out.`);
  }
  return out;
}
/** A reason the queries cannot be sent yet, and where it is put right. */
export interface QueryProblem {
  text: string;
  /** The Criteria view, and the item when it is about one. */
  view: "decisions" | "codes" | "all";
  item?: string;
}
/**
 * What must be put right before the queries can be sent: a hospital runs them as they are, so the criteria are settled and a
 * person has looked up every code; and they name neither the customer nor the study, like the questions.
 */
export function queryProblems(items: StudyItem[], blockers: number, secret: Secret): QueryProblem[] {
  const out: QueryProblem[] = [];
  if (blockers) out.push({ text: `${blockers} thing${blockers === 1 ? " is" : "s are"} still to settle in the criteria.`, view: "decisions" });
  const open = items.reduce((n, i) => n + i.codes.filter((c) => c.origin === "ai").length, 0);
  if (open) out.push({ text: `${open} code${open === 1 ? "" : "s"} Claude suggested ${open === 1 ? "is" : "are"} not checked yet.`, view: "codes" });
  for (const i of items) {
    const hit = secret.names.find((n) => names(`${i.wording} ${i.arm} ${i.window}`, n));
    if (hit) out.push({ text: `"${i.wording}" names "${hit}": a hospital must not learn who the customer is or which study it is. Word it differently.`, view: "all", item: i.id });
  }
  return out;
}
const CLASS = /\b(?:inhibitors?|therap(?:y|ies)|treatments?|agents?|antibod(?:y|ies)|care|drugs?|medicines?|chemotherapy|placebo|vaccines?|class)\b/i;
/** The study's medicines the text names, to agree with the customer; a class ("an EGFR inhibitor") gives nothing away. */
export const medicinesNamed = (t: HospitalText, drugs: string[]): string[] => [...new Set(drugs)].filter((d) => !CLASS.test(d)).filter((d) => Object.values(strings(t)).some((s) => names(s, d)));

// ---------- answers ----------

export interface Amount {
  low: number;
  /** null: no upper end was given ("more than 20"). */
  high: number | null;
}
const NUM = String.raw`\d{1,3}(?:[ .,\u00a0\u202f]\d{3})+(?!\d)|\d+(?:[.,]\d+)?`;
const AMOUNT = new RegExp(String.raw`(?:(<|>|≥|≤|less than|fewer than|under|below|more than|over|above|at least|at most|up to|maximum|minimum)\s*)?(${NUM})(?:\s*(\+))?(?:\s*(?:-|–|—|to|bis|and)\s*(${NUM}))?`, "giu");
const num = (s: string) => Number(/^\d{1,3}(?:[ .,\u00a0\u202f]\d{3})+$/.test(s) ? s.replace(/\D/g, "") : s.replace(",", "."));

/** A number of patients a year as somebody writes it: "25 to 30", "about 40", "<10", "1,200", "more than 20". Null when none is given, or it counts per month or week. */
export function parseAmount(text: string): Amount | null {
  const t = clean(text);
  if (/\b(?:per|a|each|every)\s+(?:month|week|day|quarter)\b|\/\s*(?:month|week|day)|\b(?:monthly|weekly|daily|%)|%/i.test(t)) return null;
  if (/^(?:none|no patients|zero)\b/i.test(t)) return { low: 0, high: 0 };
  // "In 2025 we saw 40": a year is no number of patients.
  for (const m of t.matchAll(AMOUNT)) {
    const [, sign = "", a, plus, b] = m;
    if (!sign && !b && /^(?:19|20)\d\d$/.test(a)) continue;
    const [x, y] = [num(a), b === undefined ? null : num(b)];
    if (y !== null && y >= x) return { low: x, high: y };
    const s = sign.toLowerCase();
    if (/^(?:<|less than|fewer than|under|below)$/.test(s)) return { low: 0, high: Math.max(0, x - 1) };
    if (/^(?:≤|at most|up to|maximum)$/.test(s)) return { low: 0, high: x };
    if (plus || s) return { low: x, high: null };
    return { low: x, high: x };
  }
  return null;
}
/** "37 to 42 a year", "at least 37 a year". */
export function amountWords(a: Amount): string {
  const n = (x: number) => x.toLocaleString("en-GB", { maximumFractionDigits: 1 });
  return a.high === null ? `at least ${n(a.low)}` : a.high === a.low ? n(a.low) : `${n(a.low)} to ${n(a.high)}`;
}
export const addAmounts = (l: Amount[]): Amount => l.reduce((s, a) => ({ low: s.low + a.low, high: s.high === null || a.high === null ? null : s.high + a.high }), { low: 0, high: 0 } as Amount);

/** yes, partly or no at the start of an answer, in the languages hospitals of the search write most. */
export function parseYesNo(text: string): "yes" | "partly" | "no" | "" {
  const t = fold(text).replace(/^[^a-z]+/, "");
  if (/^(?:partly|partially|in part|teilweise|en partie|parcialmente|in parte|gedeeltelijk|delvis)\b/.test(t)) return "partly";
  if (/^(?:yes|ja|oui|si|sim|kylla)\b/.test(t)) return "yes";
  return /^(?:no|nein|non|nee|nej|nei|ei)\b/.test(t) ? "no" : "";
}

const QUOTED = /^[\s>|]+/;
const HEAD = /^(?:question\s*)?(\d{1,2})\s*[.):](?:\s+|$)(.*)$/i;
/** Where a reply ends: our email's closing line, the sign-off, or the message it answers. */
const END = /^(?:please treat this message as confidential|(?:kind|best|warm|many|with)?\s*(?:kind\s+|best\s+)?(?:regards|thanks|wishes)\b|sincerely|yours\b|mit freundlichen|cordialement|saluti|cordiali|un saludo|saludos|met vriendelijke|med v|--\s*$|_{5,}|-{5,}|(?:from|sent|von|gesendet|de|envoye|da|inviato)\s*:\s)|original message/i;
const PHONE = /(?:\+|\b00)\d[\d ()/-]{7,}/;

/**
 * A hospital's reply, taken apart: the words under each numbered question, without the question itself. Meant to fill the form a
 * person then checks. The reply may hold answers above the questions, among them, or both; the sign-off, addresses and telephone
 * numbers are left out. Nothing of the pasted text is kept but the answers that are saved.
 */
export function readReply(reply: string, questions: HospitalQuestion[]): Answers {
  const parts: { n: number; lines: string[] }[] = [];
  let on: { n: number; lines: string[] } | null = null;
  for (const raw of reply.replace(/\r/g, "").split("\n")) {
    const line = clean(raw.replace(QUOTED, ""));
    const m = HEAD.exec(line);
    const n = m ? Number(m[1]) : 0;
    // The next number, or 1 again: a list of the answers above, then the email itself.
    if (m && n >= 1 && n <= questions.length && (n === 1 || (on && n > on.n) || (!on && !parts.length))) parts.push((on = { n, lines: [m[2]] }));
    else if (END.test(fold(line))) on = null;
    else if (on && !/@/.test(line) && !PHONE.test(line)) on.lines.push(line);
  }
  const out: Answers = {};
  for (const p of parts) {
    const q = questions[p.n - 1];
    if (out[q.id]) continue;
    const all = clean(p.lines.join(" "));
    const marker = all.search(/your answer\s*:/i);
    let text = marker >= 0 ? all.slice(marker).replace(/^your answer\s*:/i, "") : all;
    // The question may have been typed or quoted without the line "Your answer:".
    const at = text.toLowerCase().indexOf(clean(q.text).toLowerCase());
    if (at >= 0) text = text.slice(at + clean(q.text).length).replace(/^\s*\([^)]*\)/, "");
    text = clean(text).slice(0, LIMITS.answer);
    if (text) out[q.id] = asAnswer(q, text);
  }
  return out;
}
const FILLER = /\b(?:about|around|approximately|approx|roughly|circa|ca|etwa|ungefahr|environ|some|to|bis|between|and|at least|at most|more than|less than|fewer than|over|under|up to|patients?|patienten|per|pro|par|a|an|each|every|year|years|yearly|annually|jahr|an?nee)\b/g;
/** Words given to a question as its answer: the number, or yes and no, apart; the words stay beside it when they say more. */
export function asAnswer(q: Pick<HospitalQuestion, "answer">, text: string): Answer {
  if (q.answer === "yesno") {
    const value = parseYesNo(text);
    return { value, text: value ? clean(text.replace(/^[^\p{L}]*\p{L}+(?:\s+part(?:ie|e)?\b)?[\s,.;:–-]*/u, "")) : text };
  }
  if (q.answer === "number") {
    const a = parseAmount(text);
    const value = a ? amountWords(a) : "";
    // "about 240 patients a year" says no more than the number does.
    return { value, text: value && !fold(text).replace(FILLER, " ").replace(/[\d\s.,;~<>+–—-]+/g, "") ? "" : text };
  }
  return { value: "", text };
}

/** The answers of a form; what was typed for a number must be one. */
export function answersFrom(get: (name: string) => string, questions: HospitalQuestion[]): { answers: Answers; problems: string[] } {
  const answers: Answers = {};
  const problems: string[] = [];
  for (const q of questions) {
    let value = clean(get(`v_${q.id}`)).slice(0, 60);
    const text = get(`t_${q.id}`).replace(/\r\n/g, "\n").trim().slice(0, LIMITS.answer);
    if (q.answer === "yesno" && !["yes", "partly", "no"].includes(value)) value = "";
    if (q.answer === "text") value = "";
    if (q.answer === "number" && value && !parseAmount(value)) problems.push(`${q.short}: "${value}" is no number of patients a year. Write a number or a range such as 25 to 30, and anything else beside it.`);
    if (value || text) answers[q.id] = { value, text };
  }
  return { answers, problems };
}

export const YES_NO: Record<string, string> = { yes: "Yes", partly: "Partly", no: "No" };
/** An answer in short, for the table: the value, else the beginning of its words. */
export const answerWords = (q: Pick<HospitalQuestion, "answer">, a: Answer | undefined): string => (!a ? "" : q.answer === "yesno" ? (YES_NO[a.value] ?? a.text) : a.value || a.text);

// ---------- the hospitals ----------

export const HOSPITAL_STATUS = { not_sent: "Not sent", sent: "Sent", answered: "Answered", declined: "Declined", excluded: "Left out" } as const;
export type HospitalStatus = keyof typeof HOSPITAL_STATUS;
export interface AskedHospital {
  id: string;
  /** What it is: "inst:<hospital>" of the ranking, "own:…" added by hand, "partner:<id>" from our lists. */
  key: string;
  name: string;
  city: string;
  country: string;
  /** Its rank in the study's search when it was taken: the place, how many share it, how many were ranked and the day. */
  rank: HospitalRank | null;
  /** Its ROR page, or "". */
  ror: string;
  status: HospitalStatus;
  /** The approved text it was sent. */
  version: number | null;
  sentOn: string;
  answers: Answers;
  notes: string;
  /** One of BC Platforms' data partners, asked from our lists: what the lists say about its data. */
  partner: { id: string; setting: string; dataModel: string; dataPeriod: string; accessRoute: string } | null;
  /** The queries it was sent. */
  packVersion: number | null;
  /** Why it declined or is left out. */
  reason: string;
  governance: { step: string; duration: string }[];
  fit: Record<string, string>;
  countSource: string;
  dataAsOf: string;
}
export interface HospitalRank {
  place: number;
  tied: number;
  of: number;
  on: string;
  /** Where it stood in the list: hospitals sharing a place keep the order of the search. */
  at?: number;
}
export const byRank = (a: AskedHospital, b: AskedHospital) => (a.rank?.place ?? Infinity) - (b.rank?.place ?? Infinity) || (a.rank?.at ?? 0) - (b.rank?.at ?? 0) || 0;

/** The questions a hospital was asked: its version's, else the newest. */
export const askedOf = (set: QuestionSet, h: Pick<AskedHospital, "version">): HospitalQuestion[] => (set.versions.find((v) => v.n === h.version) ?? set.versions.at(-1) ?? set.draft).questions;
/** Whether a hospital answered other words than those the column now stands for. */
export const reworded = (set: QuestionSet, h: AskedHospital, q: HospitalQuestion): boolean => {
  const was = askedOf(set, h).find((x) => x.id === q.id);
  return !!was && !same(was.text, q.text);
};

export interface AnswerFigures {
  asked: number;
  answered: number;
  declined: number;
  overdue: number;
  /** Null when nobody said whether they would take part. */
  interested: number | null;
  /** The hospitals' own estimates of eligible patients a year, together; null when none gave one. */
  eligible: (Amount & { hospitals: number }) | null;
}
export function answerFigures(rows: AskedHospital[], due: (h: AskedHospital) => string, today: string): AnswerFigures {
  const answered = rows.filter((r) => r.status === "answered");
  const amounts = answered.flatMap((r) => (r.answers.eligible?.value ? [parseAmount(r.answers.eligible.value)] : [])).filter((a): a is Amount => !!a);
  return {
    asked: rows.filter((r) => r.status !== "not_sent").length,
    answered: answered.length,
    declined: rows.filter((r) => r.status === "declined").length,
    overdue: rows.filter((r) => r.status === "sent" && due(r) && due(r) < today).length,
    interested: answered.some((r) => r.answers.interest?.value) ? answered.filter((r) => r.answers.interest?.value === "yes").length : null,
    eligible: amounts.length ? { ...addAmounts(amounts), hospitals: amounts.length } : null,
  };
}
