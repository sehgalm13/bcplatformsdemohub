/**
 * The feasibility workflow's logic (pure, unit-tested): what a study still needs, its status and next
 * step, what public metadata can check for each criterion, the count checks and pooling for partner
 * counts, and the precision a cohort gives. Nothing here estimates a count, a duration or a cost.
 */
import { codeOrigin, type CodeOrigin, type CodeSystem, type ItemDomain, type ItemKind, type ItemValues } from "./protocol-check";
import type { PublicMeta } from "./rwd-overview-model";
import { SMALL_CELL } from "./simulator-query";

export const STUDY_TYPES = ["descriptive", "comparative", "burden", "biomarker"] as const;
export type StudyType = (typeof STUDY_TYPES)[number];
export type Need = "condition" | "index" | "two_arms" | "outcome" | "period" | "biomarker";

export const KIND_LABEL: Record<ItemKind, string> = {
  inclusion: "Inclusion",
  exclusion: "Exclusion",
  index: "Index event",
  arm: "Arm or cohort",
  outcome: "Outcome",
  covariate: "Covariate",
  period: "Study period",
};
/** One line per kind, in plain words, shown under each group on the Criteria step. */
export const KIND_HELP: Record<ItemKind, string> = {
  period: "The calendar dates the study covers: data sources must hold data for these years.",
  inclusion: "Every patient must meet each of these. Partners count them in this order (the attrition), so put the broadest first.",
  exclusion: "Patients who meet any of these are removed, after the inclusion criteria, in this order.",
  index: "When each patient's follow-up starts. Windows such as \"90 days before index\" count from it.",
  arm: "The groups the study describes or compares.",
  outcome: "What is measured after the index event, with its follow-up time.",
  covariate: "Characteristics the analysis takes into account. They do not decide who is in, but the data must hold them.",
};

/** What an item's form asks for, by kind, in plain words: shown at the top of the form. */
export const KIND_ASK: Record<ItemKind, string> = {
  period: "Fill the first and last year (or date) of the data the study needs.",
  inclusion: "Give the codes that find this in the data, and a window only if the protocol limits when it must happen.",
  exclusion: "Give the codes that find this in the data, and a window only if the protocol limits when it counts (e.g. within 365 days before index).",
  index: "Give the codes that find this event in the data. No date goes here: each patient's index date is the date of their own event, and the study period sets the years.",
  arm: "Give the group a short name, and the codes that put a patient in it (e.g. the medicine).",
  outcome: "Give the codes that find the outcome in the data, and how long patients are followed for it.",
  covariate: "Give the codes that find this in the data, and the window in which it is looked for (usually before index).",
};

/** Where a code came from, as every page says it. */
export const CODE_TAG: Record<CodeOrigin, string> = {
  ai: "AI-suggested",
  checked: "AI-suggested, manually confirmed",
  user: "Manually entered",
};

/**
 * A code as the pages show it: the code, where it came from, then what it stands for in Claude's words
 * ("ICD-10 C34 · AI-suggested · malignant neoplasm of bronchus and lung"). An AI-suggested code
 * without a meaning says "meaning not given yet"; a manually entered code shows a name only when one is known.
 */
export function codeLabel(c: { system: string; code: string; origin: unknown; meaning?: string }): string {
  const o = codeOrigin(c.origin);
  const name = c.meaning || (o === "user" ? "" : "meaning not given yet");
  return [`${c.system} ${c.code}`, CODE_TAG[o], name].filter(Boolean).join(" · ");
}

/**
 * Where a presenter can look a code up (opened in their own browser; the hub never calls these sites).
 * Null for systems without a stable public page per code.
 */
export function codeLookupUrl(system: string, code: string): string | null {
  const c = code.trim();
  if (system === "ICD-10" && /^[A-Z]\d{2}(\.\d{1,2})?$/.test(c)) return `https://icd.who.int/browse10/2019/en#/${c}`;
  if (system === "ATC" && /^[A-Z](\d{2}([A-Z]([A-Z](\d{2})?)?)?)?$/.test(c)) return `https://atcddd.fhi.no/atc_ddd_index/?code=${c}`;
  if (system === "LOINC" && /^\d{1,7}-\d$/.test(c)) return `https://loinc.org/${c}/`;
  if (system === "OMOP" && /^\d+$/.test(c)) return `https://athena.ohdsi.org/search-terms/terms/${c}`;
  return null;
}

export const KIND_ORDER: ItemKind[] = ["period", "inclusion", "exclusion", "index", "arm", "outcome", "covariate"];
export const DOMAIN_LABEL: Record<ItemDomain, string> = {
  condition: "Condition",
  drug: "Medicine",
  measurement: "Measurement or test",
  procedure: "Procedure",
  demographic: "Demographic",
  observation: "Observation",
  death: "Death",
  other: "Other",
};

/** An item as stored and shown (FeasibilityItem). */
export interface StudyItem {
  id: string;
  order: number;
  kind: ItemKind;
  arm: string;
  wording: string;
  domain: ItemDomain;
  codes: { system: CodeSystem; code: string; origin: CodeOrigin; problem?: string; meaning?: string }[];
  values: ItemValues;
  window: string;
  notes: string;
  quote: string;
  origin: "ai" | "manual";
  decision: string;
  /** Who settles the open decision: the customer (the default; in the questions email) or the team (blocks, never in the email). */
  decisionFor?: AskedOf;
}

/** Who settles a point: the customer (asked in the questions email) or the team itself. */
export type AskedOf = "customer" | "team";
export const asAskedOf = (v: unknown): AskedOf => (v === "team" ? "team" : "customer");

/** A point to settle about the study as a whole (not about one item), added by hand; open while `answer` is empty. */
export interface StudyQuestion {
  id: string;
  order: number;
  question: string;
  askedOf: AskedOf;
  answer: string;
  settledBy: string;
  /** YYYY-MM-DD, "" while open */
  settledOn: string;
}

// ---------- what a study still needs ----------

export interface Issue {
  /** "blocker": must be fixed before the criteria are ready; "check": worth a look, does not block. */
  level: "blocker" | "check";
  text: string;
  itemId?: string;
  /** A point about the study as a whole */
  questionId?: string;
  /** For "missing for this study type" blockers: what is missing (the page offers ways to add it). */
  need?: Need;
}

const isBiomarker = (it: Pick<StudyItem, "domain" | "wording" | "quote">, words: string[]) =>
  it.domain === "measurement" && words.some((w) => new RegExp(`(^|[^A-Za-z0-9])${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^A-Za-z0-9]|$)`, /[A-Z]/.test(w) ? "" : "i").test(`${it.wording} ${it.quote}`));

export function needMet(need: Need, items: StudyItem[], biomarkerWords: string[]): { ok: boolean; text: string } {
  switch (need) {
    case "condition":
      return { ok: items.some((i) => i.kind === "inclusion" && i.domain === "condition"), text: "A condition criterion (an inclusion item with domain Condition)" };
    case "index":
      return { ok: items.some((i) => i.kind === "index"), text: "An index event (the date follow-up starts)" };
    case "two_arms": {
      const arms = new Set(items.filter((i) => i.kind === "arm").map((i) => i.arm || i.wording));
      return { ok: arms.size >= 2, text: `At least two arms or cohorts (${arms.size} so far)` };
    }
    case "outcome":
      return { ok: items.some((i) => i.kind === "outcome"), text: "An outcome" };
    case "period":
      return { ok: items.some((i) => i.kind === "period"), text: "A study period" };
    case "biomarker":
      return { ok: items.some((i) => (i.kind === "inclusion" || i.kind === "arm") && isBiomarker(i, biomarkerWords)), text: "A biomarker criterion (a Measurement item naming the biomarker)" };
  }
}

export interface StudyTypeDef {
  id: StudyType;
  label: string;
  what: string;
  needs: Need[];
}

/**
 * The "ready" check for the criteria, in plain words: blockers stop the criteria being used (the public
 * search and, in Version 2, the query pack); checks are shown and do not block.
 */
export function readyIssues(input: {
  studyTypes: StudyType[];
  items: StudyItem[];
  types: StudyTypeDef[];
  biomarkerWords: string[];
  pendingProposals: number;
  uncovered: number;
  /** Points about the study as a whole; open ones block like an item's open decision */
  questions?: Pick<StudyQuestion, "id" | "question" | "answer">[];
}): Issue[] {
  const { items } = input;
  const out: Issue[] = [];
  for (const q of input.questions ?? []) if (!q.answer.trim()) out.push({ level: "blocker", questionId: q.id, text: `Open point about the study as a whole: ${q.question}` });
  if (!input.studyTypes.length) out.push({ level: "blocker", text: "Choose the study type (on the Protocol step)." });
  if (input.pendingProposals) out.push({ level: "blocker", text: `${input.pendingProposals} item${input.pendingProposals === 1 ? "" : "s"} from the protocol reading still need accepting or dropping (Protocol step).` });
  if (!items.length) out.push({ level: "blocker", text: "No criteria yet: read the protocol, or add items by hand." });
  const needs = new Set(input.studyTypes.flatMap((t) => input.types.find((d) => d.id === t)?.needs ?? []));
  for (const need of needs) {
    const r = needMet(need, items, input.biomarkerWords);
    if (!r.ok) out.push({ level: "blocker", need, text: `Missing for this study type: ${r.text.charAt(0).toLowerCase()}${r.text.slice(1)}.` });
  }
  for (const it of items) {
    if (it.decision) out.push({ level: "blocker", itemId: it.id, text: `"${it.wording}" has an open decision: ${it.decision}` });
    for (const c of it.codes) if (c.problem) out.push({ level: "blocker", itemId: it.id, text: `"${it.wording}": code ${c.system} ${c.code} is ${c.problem}.` });
    if (it.kind === "outcome" && it.values.months === undefined && it.values.years === undefined && it.values.days === undefined && !it.window.trim())
      out.push({ level: "check", itemId: it.id, text: `Outcome "${it.wording}" has no follow-up time.` });
    if (["condition", "drug", "measurement", "procedure"].includes(it.domain) && !it.codes.length && it.kind !== "covariate")
      out.push({ level: "check", itemId: it.id, text: `"${it.wording}" has no codes yet (partners need them in Version 2).` });
    if (it.codes.some((c) => c.origin === "ai")) out.push({ level: "check", itemId: it.id, text: `"${it.wording}" has AI-suggested codes: check them.` });
  }
  if (input.uncovered) out.push({ level: "check", text: `${input.uncovered} sentence${input.uncovered === 1 ? "" : "s"} of the protocol ${input.uncovered === 1 ? "is" : "are"} not covered by any item (Protocol step).` });
  return out;
}

// ---------- what public metadata can check ----------

export type Facet = "condition" | "country" | "period" | "age" | "dataModel" | "genomic" | "linkage" | "size";
export const FACET_LABEL: Record<Facet, string> = {
  condition: "Names the condition",
  country: "Covers the countries",
  period: "Data period",
  age: "Ages covered",
  dataModel: "Common data model",
  genomic: "Genetic or biomarker data",
  linkage: "Linked to other data (e.g. deaths)",
  size: "Declared size",
};

/** The facet of public metadata that can check an item, or null when public metadata cannot. */
export function itemFacet(it: Pick<StudyItem, "kind" | "domain" | "values" | "wording" | "quote">, biomarkerWords: string[]): Facet | null {
  if (it.kind === "period") return "period";
  if (it.domain === "condition" && (it.kind === "inclusion" || it.kind === "arm")) return "condition";
  if (it.domain === "demographic" && (it.values.minAge !== undefined || it.values.maxAge !== undefined)) return "age";
  if (it.domain === "measurement" && isBiomarker(it, biomarkerWords)) return "genomic";
  if (it.domain === "death" || (it.kind === "outcome" && /\b(death|mortality|survival|died)\b/i.test(`${it.wording} ${it.quote}`))) return "linkage";
  return null;
}

/** What one public record states (defined with the overview's records, where it is built). */
export type RecordMeta = PublicMeta;

export type CellState = "declared" | "declared-no" | "not-stated" | "not-checkable";
export interface Cell {
  state: CellState;
  text: string;
}

const year = (s: string | null) => (s ? Number(s.slice(0, 4)) : NaN);

/** One coverage-matrix cell: what the record's metadata says about one facet, for one item (if any). */
export function coverageCell(facet: Facet | null, meta: RecordMeta, ctx: { countries: string[]; item?: Pick<StudyItem, "values"> }): Cell {
  if (!facet) return { state: "not-checkable", text: "Not checkable from catalogue metadata" };
  switch (facet) {
    case "condition":
      return meta.conditionMatch === "strong" ? { state: "declared", text: "Names it" } : { state: "not-stated", text: "Weaker match only (description or a general source)" };
    case "country": {
      if (!meta.countries.length) return { state: "not-stated", text: "Countries not stated" };
      const hit = ctx.countries.length ? meta.countries.filter((c) => ctx.countries.includes(c)) : meta.countries;
      return hit.length ? { state: "declared", text: hit.join(", ") } : { state: "declared-no", text: `Covers ${meta.countries.join(", ")}` };
    }
    case "period": {
      if (!meta.periodFrom && !meta.periodTo) return { state: "not-stated", text: "Period not stated" };
      const span = `${meta.periodFrom ? meta.periodFrom.slice(0, 4) : "?"}–${meta.periodTo ? meta.periodTo.slice(0, 4) : "ongoing"}`;
      const from = ctx.item?.values.from ? year(ctx.item.values.from) : NaN;
      const to = ctx.item?.values.to ? year(ctx.item.values.to) : NaN;
      // Ends before the study period starts, or starts after it ends: no overlap.
      if ((Number.isFinite(from) && year(meta.periodTo) < from) || (Number.isFinite(to) && year(meta.periodFrom) > to)) return { state: "declared-no", text: `${span} (outside the study period)` };
      // Starts after the study period starts, or ends before it ends: only part of it.
      if ((Number.isFinite(from) && year(meta.periodFrom) > from) || (Number.isFinite(to) && year(meta.periodTo) < to)) return { state: "declared", text: `${span} (covers part of the period)` };
      return { state: "declared", text: span };
    }
    case "age": {
      if (meta.ageMin === null && meta.ageMax === null) return { state: "not-stated", text: "Ages not stated" };
      const span = `${meta.ageMin ?? 0}–${meta.ageMax ?? "any"}`;
      const v = ctx.item?.values;
      if (v?.minAge !== undefined && meta.ageMax !== null && meta.ageMax < v.minAge) return { state: "declared-no", text: `Ages ${span}` };
      if (v?.maxAge !== undefined && meta.ageMin !== null && meta.ageMin > v.maxAge) return { state: "declared-no", text: `Ages ${span}` };
      return { state: "declared", text: `Ages ${span}` };
    }
    case "dataModel":
      return meta.dataModel ? { state: "declared", text: meta.dataModel } : { state: "not-stated", text: "Data model not stated" };
    case "genomic":
      return meta.genomic === null ? { state: "not-stated", text: "Not stated" } : meta.genomic ? { state: "declared", text: "Captured, as declared" } : { state: "declared-no", text: "Declared as not captured" };
    case "linkage":
      return meta.linkage === null ? { state: "not-stated", text: "Not stated" } : meta.linkage ? { state: "declared", text: "Linkage declared" } : { state: "declared-no", text: "Declared as not linked" };
    case "size":
      return meta.size ? { state: "declared", text: meta.size } : { state: "not-stated", text: "Size not stated" };
  }
}

// ---------- status and next step ----------

/** Where the people asked stand: hospitals and data partners alike. */
export interface AskedFacts {
  status: string;
}
export interface StudyProgress {
  hasProtocol: boolean;
  studyTypes: number;
  pendingProposals: number;
  items: number;
  blockers: number;
  /** The saved search it rests on is set. */
  hasSearch: boolean;
  asked: AskedFacts[];
  /** The questions and queries: not written, written, or approved as they stand. */
  text: "none" | "draft" | "approved";
  /** The assessment on what there is: answers when somebody answered, else public data. */
  assessed: boolean;
  /** A report of what there is now (with answers, once there are some) was issued. */
  issued: boolean;
  /** Open points asked of the customer (part of `blockers`), how many the recorded email did not hold, and when it was sent */
  customer?: { open: number; unsent: number; sentOn: string };
  /** The latest issued report and whether it is the one on the account page */
  latestReport?: { version: number; published: boolean } | null;
}

export type Tab = "overview" | "terms" | "protocol" | "criteria" | "ranking" | "questions" | "answers" | "assessment" | "report";
/** Addresses from before the steps after the criteria were put in one line. */
export const OLD_TABS: Record<string, { tab: Tab; view?: string }> = {
  public: { tab: "ranking" },
  candidates: { tab: "ranking", view: "data" },
  hospitals: { tab: "questions" },
  partners: { tab: "questions" },
  counts: { tab: "answers", view: "counts" },
  "partner-assessment": { tab: "assessment" },
};

// ---------- the steps of a study ----------

/** The six steps, and the overview before them. Each opens on its first page; the others stand as tabs under its heading. */
export type StepId = "overview" | "protocol" | "criteria" | "ranking" | "questions" | "answers" | "report";
export const STEP_TABS: Record<StepId, Tab[]> = {
  overview: ["overview", "terms"],
  protocol: ["protocol"],
  criteria: ["criteria"],
  ranking: ["ranking"],
  questions: ["questions"],
  answers: ["answers"],
  report: ["assessment", "report"],
};
export const stepOf = (tab: Tab): StepId => (Object.keys(STEP_TABS) as StepId[]).find((s) => STEP_TABS[s].includes(tab))!;
export interface StudyStep {
  id: StepId;
  label: string;
  done: boolean;
  /** Where the step opens. */
  href: string;
}
/** Nobody is waited for any more: answered, declined or left out. */
export const isClosed = (a: AskedFacts) => a.status === "answered" || a.status === "declined" || a.status === "excluded";
export const hasAnswered = (a: AskedFacts) => a.status === "answered";

export function studySteps(id: string, p: StudyProgress): StudyStep[] {
  const at = (tab: Tab) => `/feasibility/${id}?tab=${tab}`;
  const some = p.asked.length > 0;
  return [
    { id: "overview", label: "Overview", done: false, href: at("overview") },
    { id: "protocol", label: "Protocol", done: p.hasProtocol && !p.pendingProposals && p.studyTypes > 0, href: at("protocol") },
    { id: "criteria", label: "Criteria", done: p.items > 0 && p.blockers === 0, href: at("criteria") },
    { id: "ranking", label: "Ranking", done: some, href: at("ranking") },
    { id: "questions", label: "Questions and queries", done: some && p.asked.every((a) => a.status !== "not_sent"), href: at("questions") },
    { id: "answers", label: "Answers", done: some && p.asked.every(isClosed), href: at("answers") },
    { id: "report", label: "Report", done: p.issued, href: at(p.assessed ? "report" : "assessment") },
  ];
}

export interface NextStep {
  status: string;
  text: string;
  tab: Tab;
  /** The Criteria view the button opens (decisions, questions, …) */
  view?: string;
  button: string;
}

/** The study's status (never set by hand) and the one thing to do next. */
export function nextStep(p: StudyProgress): NextStep {
  if (!p.hasProtocol) return { status: "Draft", text: "Start with the protocol: paste it or upload the PDF.", tab: "protocol", button: "Add the protocol" };
  if (p.pendingProposals) return { status: "Draft", text: `${p.pendingProposals} item${p.pendingProposals === 1 ? "" : "s"} read from the protocol wait for you to accept or drop.`, tab: "protocol", button: "Review the items" };
  if (!p.items) return { status: "Draft", text: "Read the protocol with Claude, or add the criteria by hand.", tab: "protocol", button: "Read the protocol" };
  if (!p.studyTypes) return { status: "Draft", text: "Choose the study type, so the hub knows what the criteria must include.", tab: "protocol", button: "Choose the study type" };
  const asked = p.customer ?? { open: 0, unsent: 0, sentOn: "" };
  const ours = p.blockers - asked.open;
  const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;
  if (ours > 0)
    return {
      status: "Criteria in progress",
      text: `${plural(ours, "thing")} for us to settle in the criteria${asked.open ? ` (and ${asked.open} waiting for the customer)` : ""}.`,
      tab: "criteria",
      button: "Open Criteria",
    };
  if (asked.unsent)
    return {
      status: "Criteria in progress",
      text: `Send the customer ${asked.unsent === asked.open ? `the ${plural(asked.unsent, "question")}` : `the ${plural(asked.unsent, "new question")}`} the protocol leaves open, in one email, then mark it sent.`,
      tab: "criteria",
      view: "questions",
      button: "Open the email",
    };
  // While the customer answers, hospitals can be chosen and the text written; the queries and the report wait.
  const wait = asked.open ? `While the customer answers ${plural(asked.open, "question")} (sent on ${asked.sentOn}): ` : "";
  const st = (x: string) => (asked.open ? "Waiting for the customer" : x);
  const lower = (t: string) => (wait ? t.charAt(0).toLowerCase() + t.slice(1) : t);
  const pub: NextStep | null =
    p.latestReport && !p.latestReport.published
      ? { status: "Report issued", text: `Put report v${p.latestReport.version} on the customer's account page, so their private link shows it.`, tab: "report", button: "Open the report" }
      : null;
  const report = (status: string): NextStep =>
    asked.open
      ? {
          status: "Waiting for the customer",
          text: `The report waits for the customer's answers to ${plural(asked.open, "question")} (sent on ${asked.sentOn}). When they reply, write each answer in Decisions.`,
          tab: "criteria",
          view: "decisions",
          button: "Open Decisions",
        }
      : { status, text: "Issue the report.", tab: "report", button: "Open the report" };
  if (!p.hasSearch) return { status: st("Criteria ready"), text: wait + lower("Choose the saved search the hospitals come from."), tab: "ranking", button: "Choose the search" };
  if (!p.asked.length) {
    if (p.issued) return pub ?? { status: "Report issued (public data)", text: "Choose hospitals to ask when the customer needs numbers of eligible patients.", tab: "ranking", button: "Open the ranking" };
    if (p.assessed) return report("Assessed (public data)");
    return { status: st("Criteria ready"), text: wait + lower("The hospitals are ranked by your protocol: choose the ones to ask."), tab: "ranking", button: "Open the ranking" };
  }
  const n = p.asked.length;
  const unsent = p.asked.filter((a) => a.status === "not_sent").length;
  if (unsent && p.text === "none") return { status: st("Hospitals chosen"), text: wait + lower(`Prepare the questions and queries for the ${plural(n, "hospital")} you chose.`), tab: "questions", button: "Prepare them" };
  if (unsent && p.text === "draft") return { status: st("Questions in progress"), text: wait + lower("Check the questions and queries, agree them with the customer and approve them."), tab: "questions", button: "Check them" };
  if (unsent) return { status: "Ready to send", text: `Send ${unsent === n ? `the ${plural(n, "email")}` : `${plural(unsent, "more email")}`}, then mark ${unsent === 1 ? "it" : "them"} as sent.`, tab: "questions", button: "Get the emails" };
  const open = p.asked.filter((a) => !isClosed(a)).length;
  const answered = p.asked.filter(hasAnswered).length;
  if (!answered && open) return { status: "Waiting for answers", text: `${plural(n, "hospital")} asked, none answered yet. Write each reply in as it arrives.`, tab: "answers", button: "Open Answers" };
  if (p.issued) return pub ?? { status: "Report issued", text: open ? `${answered} of ${n} answered. Write in what still arrives, then issue a new version.` : "Done. Issue a new version when the criteria or the answers change.", tab: open ? "answers" : "report", button: open ? "Open Answers" : "Open the report" };
  if (p.assessed) return report("Assessed");
  if (open) return { status: "Answers coming in", text: `${answered} of ${n} answered. Write in the others as they arrive, or assess what there is.`, tab: "answers", button: "Open Answers" };
  return { status: "Answers in", text: "Everybody answered: give your verdict.", tab: "assessment", button: "Open the assessment" };
}

// ---------- partner counts ----------

export interface CountValue {
  value: number | null;
  small: boolean;
}

/** A count as shown: exact from 10, "<10" for 1 to 9 (or reported as such), "0", or "–" when missing. */
export function showCount(c: CountValue | undefined): string {
  if (!c) return "–";
  if (c.small) return "<10";
  if (c.value === null) return "–";
  if (c.value > 0 && c.value < SMALL_CELL) return "<10";
  return c.value.toLocaleString("en-GB");
}

/** A count entered as an exact value from 1 to 9 is stored as "<10": the hub never keeps a small cell. */
export function normaliseCount(c: CountValue): CountValue {
  if (!c.small && c.value !== null && c.value > 0 && c.value < SMALL_CELL) return { value: null, small: true };
  return c;
}

/**
 * Attrition steps never rise: each step must be at most the one before it. A "<10" step followed by a
 * value of 10 or more is a rise; two "<10" steps cannot be compared.
 */
export function attritionProblems(steps: { label: string; count: CountValue | undefined }[]): string[] {
  const out: string[] = [];
  let prev: { label: string; c: CountValue } | null = null;
  for (const s of steps) {
    if (!s.count || (s.count.value === null && !s.count.small)) continue;
    if (prev) {
      const pv = prev.c.small ? SMALL_CELL - 1 : prev.c.value!;
      const cv = s.count.small ? 1 : s.count.value!;
      if (cv > pv) out.push(`"${s.label}" (${showCount(s.count)}) is more than the step before it, "${prev.label}" (${showCount(prev.c)}). Each step must be at most the one before.`);
    }
    prev = { label: s.label, c: s.count };
  }
  return out;
}

/** Parts never exceed their total (only exact counts are added; "<10" parts are left out of the sum). */
export function partsProblem(label: string, total: CountValue | undefined, parts: CountValue[]): string | null {
  if (!total || total.value === null) return null;
  const sum = parts.reduce((n, p) => n + (p.small || p.value === null ? 0 : p.value), 0);
  return sum > total.value ? `${label}: the parts add up to ${sum.toLocaleString("en-GB")}, more than the total of ${total.value.toLocaleString("en-GB")}.` : null;
}

export function percentProblem(label: string, v: CountValue | undefined): string | null {
  if (!v || v.value === null) return null;
  return v.value < 0 || v.value > 100 ? `${label}: ${v.value} is not a percentage between 0 and 100.` : null;
}

/**
 * Pooled across partners: exact counts of 10 or more are added; a partner reporting "<10" adds
 * nothing and is counted, and the total then reads "at least".
 */
export function pool(counts: (CountValue | undefined)[]): { total: number; small: number; missing: number; text: string } {
  let total = 0;
  let small = 0;
  let missing = 0;
  for (const c of counts) {
    if (!c || (c.value === null && !c.small)) missing++;
    else if (c.small || (c.value! > 0 && c.value! < SMALL_CELL)) small++;
    else total += c.value!;
  }
  const n = total.toLocaleString("en-GB");
  const text = small ? `at least ${n} (${small} partner${small === 1 ? "" : "s"} reported <10)` : n;
  return { total, small, missing, text };
}

// ---------- precision (formulas shown on the page) ----------

const Z = { "0.975": 1.959964, "0.95": 1.644854, "0.8": 0.841621, "0.9": 1.281552 } as const;

/** 95% CI half-width of a proportion at cohort size n (Wald; widest at p = 0.5). */
export function proportionHalfWidth(n: number, p = 0.5): number {
  if (n <= 0) return NaN;
  return Z["0.975"] * Math.sqrt((p * (1 - p)) / n);
}

/** A rate and its 95% CI from events and person-time (Byar's approximation to the exact Poisson limits). */
export function rateCi(events: number, personTime: number, per = 1000): { rate: number; low: number; high: number } {
  const z = Z["0.975"];
  const d = events;
  const low = d === 0 ? 0 : d * Math.pow(1 - 1 / (9 * d) - z / (3 * Math.sqrt(d)), 3);
  const high = (d + 1) * Math.pow(1 - 1 / (9 * (d + 1)) + z / (3 * Math.sqrt(d + 1)), 3);
  return { rate: (d / personTime) * per, low: (low / personTime) * per, high: (high / personTime) * per };
}

/** Events needed to detect a hazard ratio (Schoenfeld), two-sided alpha 0.05; `share` is one arm's share of patients. */
export function eventsNeeded(hr: number, power: 0.8 | 0.9 = 0.8, share = 0.5): number {
  const zs = Z["0.975"] + Z[String(power) as "0.8" | "0.9"];
  return Math.ceil((zs * zs) / (share * (1 - share) * Math.log(hr) ** 2));
}

/** The smallest hazard ratio below 1 detectable with `events` (and its reciprocal above 1), two-sided alpha 0.05. */
export function detectableHr(events: number, power: 0.8 | 0.9 = 0.8, share = 0.5): { below: number; above: number } {
  const zs = Z["0.975"] + Z[String(power) as "0.8" | "0.9"];
  const lnHr = zs / Math.sqrt(events * share * (1 - share));
  return { below: Math.exp(-lnHr), above: Math.exp(lnHr) };
}

// ---------- code lists as typed ----------

const SYSTEM_ALIASES: Record<string, CodeSystem> = {
  "icd-10": "ICD-10", icd10: "ICD-10", icd: "ICD-10", "icd-10-cm": "ICD-10-CM", icd10cm: "ICD-10-CM",
  atc: "ATC", loinc: "LOINC", snomed: "SNOMED CT", "snomed ct": "SNOMED CT", sct: "SNOMED CT", omop: "OMOP",
};

/**
 * Codes as a consultant types them, one system per line: "ICD-10: C34, C34.1" or "ATC L01EB". Returns
 * the codes and, in words, any line that could not be read.
 */
export function parseCodeLines(text: string): { codes: { system: CodeSystem; code: string }[]; errors: string[] } {
  const codes: { system: CodeSystem; code: string }[] = [];
  const errors: string[] = [];
  for (const raw of text.split(/\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const m = line.match(/^(icd-?10-?cm|icd-?10|icd|atc|loinc|snomed(?: ct)?|sct|omop)\s*[:\s]\s*(.+)$/i);
    if (!m) {
      errors.push(`"${line}": start the line with the code system (ICD-10, ICD-10-CM, ATC, LOINC, SNOMED CT or OMOP), e.g. "ICD-10: C34".`);
      continue;
    }
    const system = SYSTEM_ALIASES[m[1].toLowerCase().replace(/\s+/g, " ")] ?? SYSTEM_ALIASES[m[1].toLowerCase().replace(/[\s-]/g, "")];
    for (const c of m[2].split(/[,;\s]+/).map((s) => s.trim()).filter(Boolean)) codes.push({ system, code: c.toUpperCase() });
  }
  return { codes, errors };
}

/** Codes back to the typed form, one system per line. */
export function codeLines(codes: { system: string; code: string }[]): string {
  const by = new Map<string, string[]>();
  for (const c of codes) by.set(c.system, [...(by.get(c.system) ?? []), c.code]);
  return [...by].map(([s, cs]) => `${s}: ${cs.join(", ")}`).join("\n");
}

/** An item's values in a fixed, readable order ("age from 18 · from 2016 · to 2023 · months 6"). */
export function valuesText(v: ItemValues): string {
  const parts: string[] = [];
  if (v.minAge !== undefined) parts.push(`age from ${v.minAge}`);
  if (v.maxAge !== undefined) parts.push(`age to ${v.maxAge}`);
  if (v.from) parts.push(`from ${v.from}`);
  if (v.to) parts.push(`to ${v.to}`);
  if (v.days !== undefined) parts.push(`${v.days} days`);
  if (v.months !== undefined) parts.push(`${v.months} months`);
  if (v.years !== undefined) parts.push(`${v.years} years`);
  return parts.join(" · ");
}

/** Next steps typed as rows (action, owner, date): fully empty rows are skipped; a partly filled row is kept so the check can name it. */
export function nextStepsFromRows(actions: string[], owners: string[], dates: string[]): { action: string; owner: string; date: string }[] {
  const out: { action: string; owner: string; date: string }[] = [];
  for (let i = 0; i < actions.length; i++) {
    const row = { action: (actions[i] ?? "").trim().slice(0, 500), owner: (owners[i] ?? "").trim().slice(0, 200), date: (dates[i] ?? "").trim().slice(0, 100) };
    if (row.action || row.owner || row.date) out.push(row);
  }
  return out;
}
