import { naming } from "./disease-names";
import { checkStatement, substanceKey, type Checkable, type MedicineList, type RawStatement, type SourceText, type Statement } from "./disease-overview-model";
import { foldWithMap } from "./protocol-check";
import { foldText, plain } from "./pubmed-model";

/**
 * Site Intelligence, the treatments of a disease beyond the medicines EMA and FDA list for it (pure, unit-tested): what is used in
 * practice without such an approval, what is being developed and what was stopped (the user's request, 29 December 2026, after
 * an answer of Claude chat). Claude looks for it in papers, the trial registry and on web pages it opens; every fact stands on words
 * copied from one of them, which the hub checks as it checks the overview. What a trial is (phase, status, end) comes from
 * ClinicalTrials.gov itself, and whether a medicine is on an agency's list from that list, never from Claude.
 */

/** Raise it with every change to the rules below: stored treatments are then looked for again. */
export const CARE_RULES = 1;

// ---------- where a fact comes from ----------

export type CareSource =
  | { id: string; from: "paper"; title: string; journal: string; year: string }
  | { id: string; from: "page"; title: string; site: string; read: string }
  | { id: string; from: "trial"; title: string };
export const careUrl = (s: CareSource) => (s.from === "paper" ? `https://pubmed.ncbi.nlm.nih.gov/${s.id}/` : s.from === "trial" ? `https://clinicaltrials.gov/study/${s.id}` : s.id);
export const careLabel = (s: CareSource) => (s.from === "paper" ? `${s.journal}, ${s.year}` : s.from === "trial" ? s.id : s.site);

/** A page Claude opened. */
export interface Page {
  url: string;
  title: string;
  text: string;
  read: string;
}
/** Text of a page without the marks of its layout, for the comparison and for show. */
export const bareText = (t: string) =>
  t
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]*)\]\((?:[^()]|\([^)]*\))*\)/g, "$1")
    .replace(/\*\*|__|`/g, "")
    .replace(/^[ \t]*(?:#{1,6}|[*•-])[ \t]+/gm, "")
    .replace(/[ \t]*\|[ \t]*/g, " ")
    .replace(/\s+/g, " ")
    .trim();
/** Sites never searched or opened: Medscape's terms forbid it (WebMD is its owner); the others only repeat what others say. */
export const BLOCKED_SITES = ["medscape.com", "webmd.com", "drugs.com", "wikipedia.org", "reddit.com", "facebook.com", "x.com", "youtube.com", "quora.com"];
const siteOf = (url: string) => {
  try {
    const u = new URL(url);
    return u.protocol === "https:" && !u.username ? u.hostname.replace(/^www\./, "") : "";
  } catch {
    return "";
  }
};
const blocked = (site: string) => BLOCKED_SITES.some((b) => site === b || site.endsWith(`.${b}`));

// ---------- the registry's trials ----------

export interface CareTrial {
  id: string;
  title: string;
  /** "Phase 2/3"; "" when the registry gives none. */
  phase: string;
  /** In words: "recruiting". */
  status: string;
  active: boolean;
  sponsor: string;
  medicines: string[];
  /** Expected or actual end, "2029-12". */
  ends: string;
  /** Why it was stopped, in the sponsor's words. */
  stopped: string;
}
const RUNNING: Record<string, string> = { RECRUITING: "recruiting", NOT_YET_RECRUITING: "not yet recruiting", ENROLLING_BY_INVITATION: "enrolling by invitation", ACTIVE_NOT_RECRUITING: "active, not recruiting" };
const OVER: Record<string, string> = { COMPLETED: "completed", TERMINATED: "terminated", WITHDRAWN: "withdrawn", SUSPENDED: "suspended", UNKNOWN: "status not confirmed lately" };
interface RawTrial {
  protocolSection?: {
    identificationModule?: { nctId?: string; briefTitle?: string };
    statusModule?: { overallStatus?: string; completionDateStruct?: { date?: string }; whyStopped?: string };
    sponsorCollaboratorsModule?: { leadSponsor?: { name?: string } };
    conditionsModule?: { conditions?: string[] };
    designModule?: { phases?: string[] };
    armsInterventionsModule?: { interventions?: { type?: string; name?: string }[] };
  };
}
export const TRIAL_FIELDS = "NCTId,BriefTitle,OverallStatus,Phase,InterventionType,InterventionName,LeadSponsorName,CompletionDate,Condition,WhyStopped";
const PLACEBO = /\bplacebo\b|\bsham\b|\bvehicle\b/i;
/** One record, when its title or conditions name the disease. */
export function careTrial(raw: unknown, names: string[]): CareTrial | null {
  const p = (raw as RawTrial).protocolSection;
  const id = p?.identificationModule?.nctId ?? "";
  const title = p?.identificationModule?.briefTitle ?? "";
  const state = p?.statusModule?.overallStatus ?? "";
  if (!/^NCT\d{8}$/.test(id) || naming(names, `${title} ; ${(p?.conditionsModule?.conditions ?? []).join(" ; ")}`) !== "named") return null;
  const phases = (p?.designModule?.phases ?? []).flatMap((x) => /^(?:EARLY_)?PHASE(\d)$/.exec(x)?.[1] ?? []);
  return {
    id,
    title: title.replace(/\s+/g, " ").trim(),
    phase: phases.length ? `Phase ${phases.join("/")}` : "",
    status: RUNNING[state] ?? OVER[state] ?? "",
    active: state in RUNNING,
    sponsor: p?.sponsorCollaboratorsModule?.leadSponsor?.name ?? "",
    medicines: (p?.armsInterventionsModule?.interventions ?? []).filter((i) => i.name && !PLACEBO.test(i.name)).map((i) => i.name!.trim()),
    ends: /^\d{4}(?:-\d\d)?/.exec(p?.statusModule?.completionDateStruct?.date ?? "")?.[0] ?? "",
    stopped: (p?.statusModule?.whyStopped ?? "").replace(/\s+/g, " ").trim(),
  };
}
const step = (t: CareTrial) => Math.max(0, ...(t.phase.match(/\d/g) ?? []).map(Number));
/** The trials Claude is given: running ones, the latest phase first, then those stopped with a reason. */
export function trialsToRead(trials: CareTrial[], running = 45, stopped = 12): CareTrial[] {
  const by = (l: CareTrial[], n: number) => [...l].sort((a, b) => Math.min(3, step(b)) - Math.min(3, step(a))).slice(0, n);
  return [...by(trials.filter((t) => t.active), running), ...by(trials.filter((t) => !t.active && t.stopped), stopped)];
}
/** A trial as one text, which a fact can be copied from. */
export const trialText = (t: CareTrial) =>
  [t.title, t.phase && `${t.phase} trial`, t.status && `Status: ${t.status}`, t.medicines.length && `Studied: ${t.medicines.join("; ")}`, t.sponsor && `Lead sponsor: ${t.sponsor}`, t.ends && `Completion: ${t.ends}`, t.stopped && `Why stopped: ${t.stopped}`]
    .filter(Boolean)
    .join(". ");

// ---------- what Claude reports ----------

export const PRACTICE_KINDS = ["medicine", "other"] as const;
export interface RawCare {
  specific: RawStatement[];
  practice: { setting: string; treatment: string; kind: (typeof PRACTICE_KINDS)[number]; on_list: string[]; facts: RawStatement[] }[];
  pipeline: { name: string; brand: string; company: string; what: string; trials: string[]; facts: RawStatement[]; stopped: boolean }[];
}
/** What the hub can say about a row's approval for this disease: off-label or approved only when a source says so. */
export type Standing = "off-label" | "approved" | "unlisted" | "other";
export interface PracticeRow {
  setting: string;
  treatment: string;
  standing: Standing;
  facts: Statement[];
}
export interface PipelineRow {
  name: string;
  brand: string;
  company: string;
  /** What kind of medicine it is. */
  what: string;
  /** The latest phase of its trials for this disease, from the registry; "" when none is cited. */
  stage: string;
  stopped: boolean;
  trials: Pick<CareTrial, "id" | "phase" | "status" | "ends">[];
  facts: Statement[];
}
export interface Care {
  /** What a source says about the approval situation, beside the agencies' lists. */
  specific: Statement[];
  practice: PracticeRow[];
  pipeline: PipelineRow[];
  /** Only those a fact stands on. */
  sources: CareSource[];
  read: { papers: number; pages: number; trials: number; searches: number };
  dropped: number;
}

/** What the facts are checked against: papers by PubMed number, trials by NCT number, opened pages by address. */
export interface Found {
  papers: SourceText[];
  trials: CareTrial[];
  pages: Page[];
}
function checkable(f: Found): { texts: Checkable; sources: Map<string, CareSource> } {
  const texts: Checkable = new Map();
  const sources = new Map<string, CareSource>();
  const add = (s: CareSource, text: string, year?: string) => {
    texts.set(s.id, { text, title: s.title, ...(year ? { year } : {}), folded: foldWithMap(text) });
    sources.set(s.id, s);
  };
  for (const p of f.papers) add({ id: p.id, from: "paper", title: p.title, journal: p.journal, year: p.year }, p.text, p.year);
  for (const t of f.trials) add({ id: t.id, from: "trial", title: t.title }, trialText(t));
  for (const p of f.pages) {
    const site = siteOf(p.url);
    const text = bareText(p.text);
    if (site && !blocked(site) && text.length > 100) add({ id: p.url, from: "page", title: plain(p.title) || site, site, read: p.read }, text);
  }
  return { texts, sources };
}
/** A page's address as Claude writes it and as it was opened can differ in a last slash or a fragment. */
const sameId = (id: string, texts: Checkable) => {
  const t = id.trim();
  if (texts.has(t)) return t;
  const even = (x: string) => x.replace(/#.*$/, "").replace(/\/$/, "").replace(/^https?:\/\/(?:www\.)?/, "").toLowerCase();
  return [...texts.keys()].find((k) => even(k) === even(t)) ?? t;
};

const OFF_LABEL = /\boff.label\b|\bunlicen[cs]ed\b|\b(?:not|no|none|nor|without|lack\w*|yet to be)\b[^.;]{0,60}\b(?:approv\w*|licen[cs]\w*|authori[sz]\w*)/i;
const ON_LABEL = /\b(?:approved|licen[cs]ed|authori[sz]ed|indicated)\b/i;
const tidy = (s: string, max: number) => s.replace(/\s+/g, " ").trim().slice(0, max);
/** Whether two names of medicines are the same substance, or one of a combination. */
const parts = (name: string) => substanceKey(name).split(" + ").filter(Boolean);
/** The approved medicine of the agencies' lists a name stands for, by substance or brand. */
export function listed(name: string, m: MedicineList | null): string | null {
  const keys = parts(name);
  const brand = foldText(name);
  const all = (m?.treats ?? []).filter((x) => x.eu || x.us);
  return all.find((x) => keys.length > 0 && x.name === keys.join(" + "))?.name ?? all.find((x) => [...(x.eu?.brands ?? []), ...(x.us?.brands ?? [])].some((b) => foldText(b.name) === brand))?.name ?? null;
}

export const PRACTICE_MAX = 10;
export const PIPELINE_MAX = 10;

/** Claude's report with only what stands: every fact on copied words, every label in the texts of its row, trials as the registry has them. */
export function checkCare(raw: RawCare, found: Found, meds: MedicineList | null, names: string[], searches: number, leftOut?: (text: string, why: string) => void): Care {
  const { texts, sources } = checkable(found);
  let dropped = 0;
  const out = (text: string, why: string) => {
    leftOut?.(text, why);
    dropped++;
  };
  const fact = (s: RawStatement): Statement[] => {
    const r = checkStatement({ ...s, refs: s.refs.map((x) => ({ id: sameId(x.id, texts), quote: bareText(x.quote) })) }, texts, names, true);
    if (typeof r !== "string") return [r];
    out(s.text, r);
    return [];
  };
  const textOf = (facts: Statement[]) => foldText(facts.flatMap((f) => f.refs.map((r) => `${texts.get(r.id)!.title ?? ""} ; ${texts.get(r.id)!.text}`)).join(" ; "));
  const quotes = (facts: Statement[]) => facts.flatMap((f) => f.refs.map((r) => r.quote)).join(" ; ");

  const practice = raw.practice.flatMap((p): PracticeRow[] => {
    const treatment = tidy(p.treatment, 120);
    const facts = p.facts.flatMap(fact);
    if (!treatment) return [];
    const no = (why: string): PracticeRow[] => {
      out(treatment, why);
      return [];
    };
    if (!facts.length) return no("no fact holds it");
    // The approved medicines have their own table.
    if (p.kind === "medicine" && (listed(treatment, meds) || p.on_list.some((x) => listed(x, meds)))) return no("is on an agency's list");
    const said = quotes(facts);
    const byPage = facts.some((f) => f.refs.some((r) => sources.get(r.id)?.from === "page" && ON_LABEL.test(r.quote) && !OFF_LABEL.test(r.quote) && naming(names, r.quote) === "named"));
    return [{ setting: tidy(p.setting, 60), treatment, standing: p.kind === "other" ? "other" : OFF_LABEL.test(said) ? "off-label" : byPage ? "approved" : "unlisted", facts }];
  });

  const trials = new Map(found.trials.map((t) => [t.id, t]));
  const seen = new Set<string>();
  const pipeline = raw.pipeline.flatMap((p): PipelineRow[] => {
    const name = tidy(p.name, 90);
    const key = substanceKey(name) || foldText(name);
    const facts = p.facts.flatMap(fact);
    const own = p.trials.flatMap((id) => trials.get(id.trim().toUpperCase()) ?? []);
    if (!name || seen.has(key)) return [];
    const no = (why: string): PipelineRow[] => {
      out(name, why);
      return [];
    };
    if (!facts.length && !own.length) return no("no fact holds it");
    if (listed(name, meds) || (p.brand && listed(p.brand, meds))) return no("is on an agency's list");
    const about = `${textOf(facts)} ; ${foldText(own.map(trialText).join(" ; "))}`;
    if (!about.includes(foldText(name))) return no("its sources do not name it");
    seen.add(key);
    const inTexts = (s: string, max: number) => (s && foldText(s).split(" ").every((w) => about.includes(w)) ? tidy(s, max) : "");
    // A trial counts for a candidate only when the registry says it studies it.
    const its = own.filter((t) => foldText(`${t.medicines.join(" ; ")} ; ${t.title}`).includes(foldText(name)) || parts(name).some((k) => foldText(t.medicines.join(" ; ")).includes(k)));
    const running = its.filter((t) => t.active);
    const from = running.length ? running : its;
    const top = [...from].sort((a, b) => step(b) - step(a))[0];
    return [{ name, brand: inTexts(p.brand, 60), company: inTexts(p.company, 90), what: tidy(p.what, 90), stage: top?.phase ?? "", stopped: p.stopped && !running.length, trials: its.map(({ id, phase, status, ends }) => ({ id, phase, status, ends })), facts }];
  });
  return withCareSources({ specific: raw.specific.flatMap(fact).slice(0, 2), practice, pipeline, sources: [], read: { papers: found.papers.length, pages: found.pages.length, trials: found.trials.length, searches }, dropped }, sources);
}

const rank = (p: PipelineRow) => Math.max(0, ...(p.stage.match(/\d/g) ?? []).map(Number));
const factsOf = (c: Care): Statement[] => [...c.specific, ...c.practice.flatMap((p) => p.facts), ...c.pipeline.flatMap((p) => p.facts)];
function withCareSources(c: Care, sources: Map<string, CareSource>): Care {
  const pipeline = [...c.pipeline].sort((a, b) => Number(a.stopped) - Number(b.stopped) || rank(b) - rank(a));
  const kept = { ...c, practice: c.practice.slice(0, PRACTICE_MAX), pipeline: [...pipeline.filter((p) => !p.stopped).slice(0, PIPELINE_MAX), ...pipeline.filter((p) => p.stopped).slice(0, 5)] };
  return { ...kept, sources: [...new Set(factsOf(kept).flatMap((s) => s.refs.map((r) => r.id)))].map((id) => sources.get(id)!) };
}

// ---------- the second reading ----------

export interface CareEntry {
  n: number;
  /** What the row says beside its facts, "" for a statement on its own. */
  label: string;
  statements: { text: string; passages: { source: string; text: string }[] }[];
}
/** The rows as the second reader sees them: what each says, and only the words it stands on. */
export function careEntries(c: Care): CareEntry[] {
  const src = new Map(c.sources.map((s) => [s.id, s]));
  const of = (facts: Statement[]) => facts.map((f) => ({ text: f.text, passages: f.refs.map((r) => ({ source: `${src.get(r.id)!.title} (${careLabel(src.get(r.id)!)})`, text: r.quote })) }));
  const rows = [
    ...c.specific.map((s) => ({ label: "", statements: of([s]) })),
    ...c.practice.map((p) => ({ label: `Used in practice: ${p.treatment}${p.setting ? ` (${p.setting})` : ""}`, statements: of(p.facts) })),
    ...c.pipeline.map((p) => ({ label: `${p.stopped ? "Development stopped" : "In development"}: ${p.name}${p.what ? `, ${p.what}` : ""}`, statements: of(p.facts) })),
  ];
  return rows.map((r, n) => ({ n, ...r }));
}
export interface CareVerdict {
  n: number;
  /** The passages show what the label says. */
  label: boolean;
  /** One per statement, in order: "" to keep it, "-" to leave it out, else the shorter one its passages hold. */
  fixes: string[];
}
/** After the second reading. A row whose label its passages do not show is left out; a pipeline row with a trial of its own stands on the registry. */
export function afterCareReading(c: Care, found: Found, verdicts: CareVerdict[], names: string[]): Care {
  const { texts, sources } = checkable(found);
  const by = new Map(verdicts.map((v) => [v.n, v]));
  let n = 0;
  let dropped = c.dropped;
  const read = (facts: Statement[]): { ok: boolean; facts: Statement[] } => {
    const v = by.get(n++);
    if (!v) {
      dropped += facts.length;
      return { ok: false, facts: [] };
    }
    const left = facts.flatMap((f, i) => {
      const fix = v.fixes[i]?.trim() ?? "-";
      if (!fix) return [f];
      const r = fix === "-" ? "" : checkStatement({ text: fix, refs: f.refs, medicines: [] }, texts, names, true);
      if (typeof r !== "string") return [r];
      dropped++;
      return [];
    });
    return { ok: v.label, facts: left };
  };
  const specific = c.specific.flatMap((s) => read([s]).facts);
  const practice = c.practice.flatMap((p) => {
    const r = read(p.facts);
    return r.ok && r.facts.length ? [{ ...p, facts: r.facts }] : [];
  });
  const pipeline = c.pipeline.flatMap((p) => {
    const r = read(p.facts);
    return r.ok && r.facts.length ? [{ ...p, facts: r.facts }] : !p.stopped && p.trials.length ? [{ ...p, what: r.ok ? p.what : "", facts: r.ok ? r.facts : [] }] : [];
  });
  return withCareSources({ ...c, specific, practice, pipeline, dropped }, sources);
}

/** What stands in short, for the folded panel and the email. */
export const practiceNames = (c: Care) => c.practice.map((p) => p.treatment);
export const pipelineNames = (c: Care) => c.pipeline.filter((p) => !p.stopped).map((p) => (p.stage ? `${p.name} (${p.stage.toLowerCase()})` : p.name));
/** A medicine approved since the treatments were looked for moves to the approved ones. */
export const withoutListed = (c: Care, m: MedicineList | null): Care => ({ ...c, pipeline: c.pipeline.filter((p) => !listed(p.name, m)) });
