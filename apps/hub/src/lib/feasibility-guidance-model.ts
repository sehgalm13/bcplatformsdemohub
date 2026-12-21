/**
 * Help for settling the feasibility workflow's blockers (pure, unit-tested):
 * - `itemGaps`: what an item still lacks, shown as highlighted placeholders ("ICD-10: —") with a hint;
 * - `codeSuggestions`: codes from the team list or the researched playbook whose words the item names;
 * - `playbookFor`: the researched suggestions (content/feasibility/guidance.yaml) for an open decision;
 * - `needFixes`: ways to add what a study type still needs (prefilled items, or a domain to correct).
 * Suggestions are starting points; the consultant and the customer decide. Nothing here invents a code:
 * codes come from the team list or the playbook, both checked when added.
 */
import type { CodeSystem, ItemDomain, ItemKind, ItemValues } from "./protocol-check";
import { cleanMeaning } from "./protocol-check";
import type { Need, StudyItem } from "./feasibility-model";

export interface CodeHelp {
  domain: string;
  system: string;
  example: string;
  what: string;
  find_title: string;
  find_url: string;
}
export interface Reference {
  id: string;
  title: string;
  url: string;
}
export interface PlaybookItem {
  kind: ItemKind;
  domain: ItemDomain;
  wording: string;
  codes?: string;
  window?: string;
}
export interface PlaybookOption {
  id: string;
  label: string;
  why?: string;
  reference?: string;
  settle: string;
  placeholder?: string;
  add_items?: PlaybookItem[];
}
export interface PlaybookEntry {
  id: string;
  title: string;
  match: string[];
  advice: string;
  references: string[];
  options: PlaybookOption[];
}
export interface Guidance {
  references: Reference[];
  code_help: CodeHelp[];
  playbook: PlaybookEntry[];
}
export interface TeamCondition {
  label: string;
  words: string[];
  codes: { system: string; code: string }[];
}

/** Fields a placeholder can point at; the edit form highlights the same field. */
export type GapField = "codes" | "months" | "from" | "to" | "arm" | "minAge" | "window" | "decision" | "wording";
export interface Gap {
  field: GapField;
  /** The placeholder as shown, e.g. "ICD-10: —" */
  label: string;
  /** What to fill, in plain words */
  hint: string;
  /** For codes: where to look them up */
  find?: { title: string; url: string };
  example?: string;
  /** Blocks the criteria (only an open decision does; the rest is "worth filling") */
  blocking: boolean;
}

export const CODED_DOMAINS: ItemDomain[] = ["condition", "drug", "measurement", "procedure"];
export const codeHelpFor = (domain: string, help: CodeHelp[]) => help.find((h) => h.domain === domain);

const hasNum = (v: ItemValues) => v.days !== undefined || v.months !== undefined || v.years !== undefined;
const text = (it: Pick<StudyItem, "wording" | "quote">) => `${it.wording} ${it.quote}`;
const AGE_WORDS = /\b(age|aged|adults?|years? old|older|younger|paediatric|pediatric|children)\b/i;
const LOOK_BACK_WORDS = /\b(prior|previous(ly)?|history|before|preceding|within|baseline|look-?back|washout)\b/i;

/** What an item still lacks, as placeholders to fill (in the order they are shown). */
export function itemGaps(it: StudyItem, help: CodeHelp[]): Gap[] {
  const out: Gap[] = [];
  if (it.decision) out.push({ field: "decision", label: "Decision: —", hint: `settle: ${it.decision}`, blocking: true });
  if (CODED_DOMAINS.includes(it.domain) && !it.codes.length) {
    const h = codeHelpFor(it.domain, help);
    const sys = h?.system ?? "Codes";
    out.push({
      field: "codes",
      label: `${sys}: —`,
      hint: `please fill the ${sys} code${it.kind === "covariate" || /\band\b|,/.test(it.wording) ? "s" : ""} for "${it.wording}"`,
      find: h ? { title: h.find_title, url: h.find_url } : undefined,
      example: h?.example,
      blocking: false,
    });
  }
  if (it.kind === "outcome" && !hasNum(it.values) && !it.window.trim())
    out.push({ field: "months", label: "Follow-up: —", hint: "please fill the follow-up time for this outcome (months or years)", blocking: false });
  if (it.kind === "period") {
    if (!it.values.from) out.push({ field: "from", label: "From: —", hint: "please fill the first year or date of the study period", blocking: false });
    if (!it.values.to) out.push({ field: "to", label: "To: —", hint: "please fill the last year or date of the study period", blocking: false });
  }
  if (it.kind === "arm" && !it.arm.trim()) out.push({ field: "arm", label: "Arm name: —", hint: "please fill a short name for this arm or cohort", blocking: false });
  if ((it.kind === "inclusion" || it.kind === "exclusion") && it.domain === "demographic" && it.values.minAge === undefined && it.values.maxAge === undefined && AGE_WORDS.test(text(it)))
    out.push({ field: "minAge", label: "Age from: —", hint: "please fill the age limits (from, to) this criterion sets", blocking: false });
  if ((it.kind === "exclusion" || it.kind === "inclusion" || it.kind === "covariate") && !it.window.trim() && !hasNum(it.values) && LOOK_BACK_WORDS.test(text(it)))
    out.push({ field: "window", label: "Window: —", hint: "please fill how far before the index date to look, e.g. \"within 365 days before index\" (agree it with the customer)", blocking: false });
  return out;
}

// ---------- codes the team or the playbook already has ----------

const esc = (w: string) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** A word or phrase in a text: whole words; all-capital words (NSCLC, RA) only in capitals. */
export function names(textIn: string, word: string): boolean {
  const caps = word === word.toUpperCase() && /[A-Z]/.test(word);
  return new RegExp(`(^|[^A-Za-z0-9])${esc(word)}([^A-Za-z0-9]|$)`, caps ? "" : "i").test(textIn);
}

export interface CodeSuggestion {
  label: string;
  /** As typed on the Criteria page, e.g. "ICD-10: I21, I22, I25.2" */
  codes: string;
  source: string;
}

/** "Quan et al. 2005" from "Quan H, Sundararajan V, … Med Care. 2005;…" */
export function shortRef(title: string): string {
  const author = title.match(/^([A-Z][\p{L}'-]+)/u)?.[1];
  const year = title.match(/\b(19|20)\d{2}\b/)?.[0];
  return author && year ? `${author} et al. ${year}` : title.slice(0, 60);
}

/** Labels of playbook items with codes, without the "(Charlson)" style suffix, for matching. */
const plainLabel = (w: string) => w.replace(/\s*\([^)]*\)\s*$/, "").trim();

export function codeSuggestions(it: Pick<StudyItem, "wording" | "quote" | "domain" | "codes">, team: TeamCondition[], guidance: Guidance): CodeSuggestion[] {
  if (!CODED_DOMAINS.includes(it.domain)) return [];
  const t = text(it);
  const have = new Set(it.codes.map((c) => `${c.system}:${c.code.toUpperCase()}`));
  const out: CodeSuggestion[] = [];
  for (const c of team) {
    if (!c.words.some((w) => names(t, w))) continue;
    const missing = c.codes.filter((x) => !have.has(`${x.system}:${x.code.toUpperCase()}`));
    if (!missing.length) continue;
    const bySystem = new Map<string, string[]>();
    for (const x of missing) bySystem.set(x.system, [...(bySystem.get(x.system) ?? []), x.code]);
    out.push({ label: c.label, codes: [...bySystem].map(([s, cs]) => `${s}: ${cs.join(", ")}`).join("\n"), source: "team list" });
  }
  for (const p of guidance.playbook)
    for (const o of p.options)
      for (const a of o.add_items ?? []) {
        if (!a.codes || a.domain !== it.domain) continue;
        const label = plainLabel(a.wording);
        if (label.length < 5 || !names(t, label)) continue;
        const sys = a.codes.split(":")[0].trim();
        if (it.codes.some((c) => c.system === sys) || out.some((x) => x.label === label)) continue;
        const ref = guidance.references.find((r) => r.id === (o.reference ?? p.references[0]));
        out.push({ label, codes: a.codes, source: ref ? shortRef(ref.title) : p.title });
      }
  return out;
}

// ---------- the researched playbook ----------

/** Playbook entries whose words appear in the item's open decision, wording or quote. */
export function playbookFor(it: Pick<StudyItem, "decision" | "wording" | "quote">, playbook: PlaybookEntry[]): PlaybookEntry[] {
  const t = `${it.decision} ${it.wording} ${it.quote}`.toLowerCase();
  return playbook.filter((p) => p.match.some((m) => t.includes(m.toLowerCase())));
}

// ---------- ways to add what a study type still needs ----------

export type Fix =
  | { type: "set-domain"; itemId: string; wording: string; domain: ItemDomain; why: string }
  | {
      type: "add";
      label: string;
      why: string;
      kind: ItemKind;
      domain: ItemDomain;
      wording: string;
      /** Prefilled codes ("ICD-10: C34"), or "" with the placeholder in `codesHint` */
      codes: string;
      codesHint?: string;
      find?: { title: string; url: string };
      /** Fields shown with a placeholder to fill before adding */
      fill: GapField[];
      values?: ItemValues;
    };

/** The team condition the study's condition names (or that names it), if any. */
export function teamConditionFor(condition: string, team: TeamCondition[]): TeamCondition | null {
  const c = condition.trim();
  if (!c) return null;
  return team.find((t) => t.words.some((w) => names(c, w) || names(w, c)) || names(c, t.label)) ?? null;
}

const codeLine = (codes: { system: string; code: string }[]) => {
  const m = new Map<string, string[]>();
  for (const x of codes) m.set(x.system, [...(m.get(x.system) ?? []), x.code]);
  return [...m].map(([s, cs]) => `${s}: ${cs.join(", ")}`).join("\n");
};

export function needFixes(need: Need, ctx: { items: StudyItem[]; condition: string; team: TeamCondition[]; help: CodeHelp[] }): Fix[] {
  const cond = ctx.condition.trim();
  const tc = teamConditionFor(cond, ctx.team);
  const condName = cond || "— (the study's condition)";
  const icd = codeHelpFor("condition", ctx.help);
  const condCodes = tc ? codeLine(tc.codes) : "";
  const condFind = icd ? { title: icd.find_title, url: icd.find_url } : undefined;
  const namesCond = (it: StudyItem) => (cond && names(text(it), cond)) || (tc?.words.some((w) => names(text(it), w)) ?? false);
  const out: Fix[] = [];
  switch (need) {
    case "condition": {
      for (const it of ctx.items)
        if (it.kind === "inclusion" && it.domain !== "condition" && (namesCond(it) || /\b(diagnos\w*|disease|cancer|carcinoma|syndrome|disorder)\b/i.test(text(it))))
          out.push({ type: "set-domain", itemId: it.id, wording: it.wording, domain: "condition", why: `This inclusion item names a diagnosis but its domain is ${it.domain}. Setting the domain to Condition makes it the condition criterion.` });
      out.push({
        type: "add",
        label: `Add the inclusion criterion "Diagnosis of ${condName}"`,
        why: "Every study type needs one inclusion item with domain Condition: it is the first step partners count and what public catalogues are searched for.",
        kind: "inclusion",
        domain: "condition",
        wording: cond ? `Diagnosis of ${cond}` : "",
        codes: condCodes,
        codesHint: condCodes ? undefined : `ICD-10: — (please fill the ICD-10 code for ${cond || "the condition"})`,
        find: condFind,
        fill: cond ? (condCodes ? [] : ["codes"]) : ["wording", "codes"],
      });
      break;
    }
    case "index":
      out.push({
        type: "add",
        label: `Index event: the date of first diagnosis${cond ? ` of ${cond}` : ""}`,
        why: "Usual for descriptive and burden studies: follow-up starts at diagnosis.",
        kind: "index",
        domain: "condition",
        wording: `Date of first diagnosis${cond ? ` of ${cond}` : ""}`,
        codes: condCodes,
        codesHint: condCodes ? undefined : "ICD-10: — (please fill the ICD-10 code of the diagnosis)",
        find: condFind,
        fill: condCodes ? [] : ["codes"],
      });
      {
        const atc = codeHelpFor("drug", ctx.help);
        out.push({
          type: "add",
          label: "Index event: the start of a treatment",
          why: "Usual for treatment and comparative studies: follow-up starts when the treatment of interest starts.",
          kind: "index",
          domain: "drug",
          wording: "",
          codes: "",
          codesHint: "ATC: — (please fill the ATC code of the treatment)",
          find: atc ? { title: atc.find_title, url: atc.find_url } : undefined,
          fill: ["wording", "codes"],
        });
      }
      break;
    case "outcome":
      out.push({
        type: "add",
        label: "Outcome: overall survival (death from any cause)",
        why: "The most common outcome partners can count, when deaths are recorded or linked from a death registry.",
        kind: "outcome",
        domain: "death",
        wording: "Overall survival (death from any cause)",
        codes: "",
        fill: ["months"],
      });
      out.push({ type: "add", label: "Another outcome", why: "Write the outcome the protocol states.", kind: "outcome", domain: "condition", wording: "", codes: "", codesHint: "ICD-10: — (please fill the codes of the outcome, if it is a diagnosis)", find: condFind, fill: ["wording", "codes", "months"] });
      break;
    case "period":
      out.push({ type: "add", label: "Study period", why: "Data sources must hold data for these years; the public search starts from the first year.", kind: "period", domain: "other", wording: "Study period", codes: "", fill: ["from", "to"] });
      break;
    case "two_arms": {
      const atc = codeHelpFor("drug", ctx.help);
      out.push({
        type: "add",
        label: "Add an arm or cohort",
        why: "Comparative studies need at least two arms, for example the treatment of interest and a comparator.",
        kind: "arm",
        domain: "drug",
        wording: "",
        codes: "",
        codesHint: "ATC: — (please fill the ATC code of the arm's treatment)",
        find: atc ? { title: atc.find_title, url: atc.find_url } : undefined,
        fill: ["arm", "wording", "codes"],
      });
      break;
    }
    case "biomarker": {
      const loinc = codeHelpFor("measurement", ctx.help);
      out.push({
        type: "add",
        label: "Add a biomarker criterion",
        why: "Biomarker studies need an inclusion (or arm) item with domain Measurement that names the biomarker, for example \"EGFR mutation detected\".",
        kind: "inclusion",
        domain: "measurement",
        wording: "",
        codes: "",
        codesHint: "LOINC: — (please fill the LOINC code of the test, if known)",
        find: loinc ? { title: loinc.find_title, url: loinc.find_url } : undefined,
        fill: ["wording", "codes"],
      });
      break;
    }
  }
  return out;
}

// ---------- Claude's suggestions, checked before anyone sees them ----------

export interface RawSuggestion {
  summary: string;
  options: { label: string; why: string; settle: string; items: { kind: ItemKind; domain: ItemDomain; wording: string; codes: { system: CodeSystem; code: string; meaning?: string }[]; window: string }[] }[];
  codes: { system: CodeSystem; code: string; meaning?: string; why: string }[];
  ask_customer: string;
  references: string[];
}
export interface CheckedSuggestion {
  point: string;
  summary: string;
  options: { label: string; why: string; settle: string; items: PlaybookItem[] }[];
  codes: { system: CodeSystem; code: string; why: string; meaning?: string }[];
  askCustomer: string;
  /** What each suggested code stands for, in Claude's words, keyed "<system> <CODE>" (codeKey) */
  meanings?: Record<string, string>;
  references: string[];
  /** What the checks removed, in plain words */
  dropped: string[];
}

/** Web addresses are never shown from AI text: links come only from the checked reference list. */
const noLinks = (s: string) => s.replace(/\bhttps?:\/\/\S+|\bwww\.\S+/gi, "[link removed]").trim();

/**
 * Keep only what can be shown: codes in a valid format (a code that fails its format check is dropped
 * and counted), references from the team's list, no web addresses in the text, at most four options.
 */
export function checkSuggestion(raw: RawSuggestion, point: string, referenceIds: string[], codeProblem: (system: CodeSystem, code: string) => string): CheckedSuggestion {
  const dropped: string[] = [];
  const okCodes = <T extends { system: CodeSystem; code: string }>(codes: T[]) =>
    codes.filter((c) => {
      const p = codeProblem(c.system, c.code);
      if (p) dropped.push(`${c.system} ${c.code}: ${p}`);
      return !p;
    });
  const meanings: Record<string, string> = {};
  const note = (c: { system: CodeSystem; code: string; meaning?: string }) => {
    const m = cleanMeaning(c.meaning);
    if (m) meanings[`${c.system} ${c.code.trim().toUpperCase()}`] = m;
  };
  const refs = raw.references.filter((r) => referenceIds.includes(r));
  if (refs.length < raw.references.length) dropped.push(`${raw.references.length - refs.length} reference${raw.references.length - refs.length === 1 ? "" : "s"} not on the team's checked list`);
  return {
    point,
    summary: noLinks(raw.summary),
    options: raw.options.slice(0, 4).map((o) => ({
      label: noLinks(o.label),
      why: noLinks(o.why),
      settle: noLinks(o.settle).slice(0, 500),
      items: o.items
        .filter((i) => i.wording.trim().length >= 3)
        .map((i) => {
          const codes = okCodes(i.codes);
          codes.forEach(note);
          const bySystem = new Map<string, string[]>();
          for (const c of codes) bySystem.set(c.system, [...(bySystem.get(c.system) ?? []), c.code.trim().toUpperCase()]);
          return { kind: i.kind, domain: i.domain, wording: noLinks(i.wording).slice(0, 500), codes: [...bySystem].map(([s, cs]) => `${s}: ${cs.join(", ")}`).join("\n") || undefined, window: i.window.trim() || undefined };
        }),
    })),
    codes: okCodes(raw.codes).map((c) => {
      note(c);
      const meaning = cleanMeaning(c.meaning);
      return { system: c.system, code: c.code.trim().toUpperCase(), why: noLinks(c.why), ...(meaning ? { meaning } : {}) };
    }),
    askCustomer: noLinks(raw.ask_customer),
    meanings,
    references: refs,
    dropped,
  };
}
