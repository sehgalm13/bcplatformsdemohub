import { isShortForm, naming, spellings } from "./disease-names";
import { findQuote, foldWithMap } from "./protocol-check";
import { foldText, parsePubmedXml, plain } from "./pubmed-model";

/**
 * Site Intelligence, the disease overview at the top of a search (pure, unit-tested): which PubMed papers it is written from,
 * the checks every statement of Claude's must pass, and the medicines whose official indication (EMA, FDA) names the disease.
 * Nothing here is known by the hub itself: a statement stands on a passage of a paper, a medicine on its official text.
 */

// ---------- the papers ----------

export type PaperKind = "guideline" | "review" | "chapter";
export interface OverviewSource {
  /** PubMed number. */
  id: string;
  title: string;
  journal: string;
  year: string;
  kind: PaperKind;
  /** The full article was read, not only the abstract: its licence allows commercial reuse. */
  full?: string;
}
export interface SourceText extends OverviewSource {
  text: string;
  /** Digits only, "" when the article is not in PubMed Central. */
  pmcid: string;
}

const quoted = (words: string[], field: string) => `(${words.map((w) => `"${w.replace(/["[\](){}*:]/g, " ").replace(/\s+/g, " ").trim()}"[${field}]`).join(" OR ")})`;
/** Journals whose reviews are written for clinicians in general. */
const GENERAL = ["JAMA", "Lancet", "N Engl J Med", "Nat Rev Dis Primers", "BMJ", "Am Fam Physician", "Ann Intern Med", "CMAJ"];
/** The PubMed searches the papers come from, each with the kind it finds, how many are looked at and how many kept. */
export function overviewSearches(names: string[], year: number): { kind: PaperKind; term: string; look: number; keep: number }[] {
  const full = names.filter((n) => !isShortForm(n));
  const title = quoted((full.length ? full : names).flatMap(spellings), "ti");
  const base = `${title} AND english[la] AND hasabstract NOT (animals[mh] NOT humans[mh]) NOT (comment[pt] OR editorial[pt] OR letter[pt] OR retracted publication[pt])`;
  return [
    { kind: "review", term: `${base} AND review[pt] AND ${quoted(GENERAL, "ta")} AND ${year - 9}:3000[dp]`, look: 15, keep: 4 },
    { kind: "chapter", term: `${title} AND (statpearls[book] OR genereviews[book])`, look: 6, keep: 1 },
    { kind: "guideline", term: `${base} AND (practice guideline[pt] OR guideline[pt] OR guideline[ti] OR guidelines[ti] OR consensus[ti] OR recommendations[ti]) AND ${year - 6}:3000[dp]`, look: 25, keep: 6 },
    { kind: "review", term: `${base} AND (review[pt] OR systematic review[pt]) AND ${year - 6}:3000[dp]`, look: 40, keep: 9 },
  ];
}

/** The papers the treatments in practice are read from: guidelines first, then reviews of the treatment. */
export function treatmentSearches(names: string[], year: number): ReturnType<typeof overviewSearches> {
  const all = overviewSearches(names, year);
  const review = all[all.length - 1];
  return [
    { ...all.find((s) => s.kind === "guideline")!, keep: 5 },
    { ...review, term: `${review.term} AND (treatment[ti] OR therapy[ti] OR therapies[ti] OR management[ti] OR therapeutic[ti] OR therapeutics[ti])`, look: 25, keep: 5 },
    { ...review, look: 25, keep: 2 },
  ];
}

/** A book chapter in PubMed's XML (StatPearls, GeneReviews); `parsePubmedXml` reads journal articles only. Authors are never read. */
function parseChapters(xml: string) {
  return (xml.match(/<PubmedBookArticle>[\s\S]*?<\/PubmedBookArticle>/g) ?? []).flatMap((raw) => {
    const a = raw.replace(/<AuthorList[\s\S]*?<\/AuthorList>/g, "").replace(/<ReferenceList>[\s\S]*<\/ReferenceList>/g, "");
    const of = (name: string) => plain(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`).exec(a)?.[1] ?? "");
    const pmid = of("PMID");
    const title = of("ArticleTitle").replace(/\.$/, "");
    const text = [...a.matchAll(/<AbstractText[^>]*>([\s\S]*?)<\/AbstractText>/g)].map((m) => plain(m[1])).join(" ");
    const dates = [/<ContributionDate>([\s\S]*?)<\/ContributionDate>/, /<DateRevised>([\s\S]*?)<\/DateRevised>/, /<PubDate>([\s\S]*?)<\/PubDate>/].map((re) => /\b20\d\d\b/.exec(re.exec(a)?.[1] ?? "")?.[0] ?? "");
    return /^\d+$/.test(pmid) && title && text ? [{ id: pmid, title, journal: of("BookTitle"), year: dates.sort().pop() ?? "", text, pmcid: "" }] : [];
  });
}
export function parseSources(xml: string): Omit<SourceText, "kind">[] {
  const articles = parsePubmedXml(xml).map((r) => ({ id: r.pmid, title: r.title, journal: r.journal, year: r.year, pmcid: r.pmcid, text: r.abstract.map((p) => (p.label ? `${p.label}: ${p.text}` : p.text)).join(" ") }));
  return [...articles, ...parseChapters(xml)].filter((r) => r.text.length > 300);
}

const NEUTRAL = new Set(
  "a an the of and in for to from on with by at as its 2017 2018 2019 2020 2021 2022 2023 2024 2025 2026 2027 2028 review reviews update updated overview management managing diagnosis diagnostic treatment treatments treating therapy therapies therapeutic current clinical practice guideline guidelines consensus statement recommendations recommendation international european american global national expert position paper adults adult pathogenesis epidemiology pathophysiology etiology advances recent new emerging novel disease diseases syndrome systematic comprehensive state art options approach approaches perspectives perspective care evidence based insights understanding molecular mechanisms version report society association seminar primer patients".split(" "),
);
/** How far a title goes into one aspect: the words that are neither the disease's name nor what any overview is called. */
export function narrowness(title: string, names: string[]): number {
  const own = new Set(names.flatMap(spellings).flatMap((n) => foldText(n).split(" ")));
  return foldText(title).split(" ").filter((w) => w && !own.has(w) && !NEUTRAL.has(w) && !/^\d+$/.test(w)).length;
}
/** The papers kept of one search: those whose title names the disease, the most general first; PubMed's own order decides between equals. */
export function choosePapers<T extends { id: string; title: string }>(found: T[], names: string[], keep: number, taken: Set<string>): T[] {
  return found
    .map((p, rank) => ({ p, rank, narrow: narrowness(p.title, names) }))
    .filter((x) => !taken.has(x.p.id) && naming(names, x.p.title) === "named" && x.narrow <= 7)
    .sort((a, b) => a.narrow - b.narrow || a.rank - b.rank)
    .slice(0, keep)
    .map((x) => x.p);
}

// ---------- Claude's text ----------

export const CLINICAL_HEADINGS = ["What it is", "Causes and risk factors", "Symptoms and signs", "Diagnosis", "Types and stages", "How common it is", "Course and outlook"] as const;
export const TREATMENT_HEADINGS = ["Aims and approach", "First treatments", "Later treatments", "Other care", "In development"] as const;

export interface Statement {
  text: string;
  refs: { id: string; quote: string }[];
}
export interface Part {
  heading: string;
  points: Statement[];
}
export interface RawStatement extends Statement {
  /** Every medicine the statement names. */
  medicines: string[];
}
export interface RawOverview {
  plain: RawStatement[];
  clinical: { heading: string; points: RawStatement[] }[];
  treatment: { heading: string; points: RawStatement[] }[];
}
export interface OverviewText {
  plain: Statement[];
  clinical: Part[];
  treatment: Part[];
  /** Only the papers a statement stands on, in the order they are first used. */
  sources: OverviewSource[];
  /** Papers read. */
  read: number;
  /** Statements left out by the checks. */
  dropped: number;
}

export const digits = (s: string): string[] =>
  (s.replace(/(\d)[\u00a0\u202f ](?=\d{3}(?!\d))/g, "$1").match(/\d+(?:[.,·]\d+)*/g) ?? []).map((n) => n.replace(/,(?=\d{3}(?!\d))/g, "").replace(/[,·]/g, "."));
/** Names with a digit: PD-L1, HPA-1a, CD8. */
const CODED = /(?<![\p{L}\d])(?=[\p{L}\d-]*\p{L})(?=[\p{L}\d-]*\d)\p{L}[\p{L}\d]*(?:-[\p{L}\d]+)*/gu;
/** Whether a medicine is approved is said by the agencies' own lists, never by a paper's sentence. */
const APPROVAL = /\b(?:un)?(?:approv\w*|licen[cs]ed|authori[sz]ed)\b|\b(?:FDA|EMA)\b/i;
export const MAX_QUOTE = 320;

const APPROVED = /\b(?:un)?(?:approv\w*|licen[cs]ed|authori[sz]ed)\b/i;
const AGENCY = /\bFDA\b|\bEMA\b|\bFood and Drug\b|\bEuropean Medicines Agency\b/i;
/** What a statement is checked against, by the source's id. */
export type Checkable = Map<string, { text: string; year?: string; title?: string; folded: ReturnType<typeof foldWithMap> }>;
/** Words of a passage that say something about approval; only then may a statement say it. */
const SAYS_APPROVAL = /approv|licen[cs]|authori[sz]|\boff.label\b|\bindicated\b|\bindications?\b|designat|fast track|orphan|\blabel/i;

/** The sentence of a cited source that holds a number, the nearest to the copied words and not far from them. */
function beside(refs: Statement["refs"], sources: Checkable, n: string): Statement["refs"][number] | null {
  let best: { id: string; from: number; to: number; far: number } | null = null;
  for (const r of refs) {
    const text = sources.get(r.id)!.text;
    const at = text.indexOf(r.quote);
    if (at < 0) continue;
    for (const m of text.matchAll(/(?<!\p{L}-?)\d+(?:[.,·]\d+)*/gu)) {
      const far = Math.max(at - m.index, m.index - at - r.quote.length, 0);
      if (far > 1500 || (best && far >= best.far) || digits(m[0])[0] !== n) continue;
      const before = text.slice(Math.max(0, m.index - 220), m.index);
      const after = text.slice(m.index, m.index + 220);
      const start = Math.max(...[...before.matchAll(/[.!?;]\s+/g)].map((x) => x.index + x[0].length), 0);
      const end = /[.!?;](?=\s|$)/.exec(after)?.index;
      best = { id: r.id, from: m.index - before.length + start, to: m.index + (end === undefined ? after.length : end + 1), far };
    }
  }
  return best && { id: best.id, quote: sources.get(best.id)!.text.slice(best.from, best.to).trim() };
}

/** Why a statement cannot stand, or the statement with the passages that hold it. `approval`: it may say what is approved when its passage does (treatments, from web pages). */
export function checkStatement(s: RawStatement, sources: Checkable, names: string[], approval = false): Statement | string {
  const text = s.text.replace(/\s+/g, " ").trim();
  if (!text) return "empty";
  const refs = s.refs.flatMap((r) => {
    const src = sources.get(r.id);
    const at = src && r.quote.length >= 20 && r.quote.length <= MAX_QUOTE * 1.5 ? findQuote(src.text, r.quote, src.folded) : null;
    return at ? [{ id: r.id, quote: src!.text.slice(...at).trim() }] : [];
  });
  if (!refs.length) return "no passage of a paper holds it";
  const said = refs.map((r) => r.quote).join(" ; ");
  if (APPROVAL.test(text) && !(approval && (SAYS_APPROVAL.test(said) || (!APPROVED.test(text) && AGENCY.test(said))))) return "says what is approved";
  const whole = foldText(refs.map((r) => `${sources.get(r.id)!.title ?? ""} ; ${sources.get(r.id)!.text}`).join(" ; "));
  const tight = whole.replace(/ /g, "");
  const coded = (text.match(CODED) ?? []).map((c) => c.replace(/-(?:positive|negative|mutated|mutant|altered|driven|related|targeted|low|high)$/i, ""));
  // "IL15" stands for the paper's "IL-15", "HbA1c" for its "A1C", "interleukin-15" for its "IL-15".
  const known = (c: string) => {
    const x = foldText(c).replace(/ /g, "");
    const tail = /[a-z]?\d.*$/.exec(x)![0];
    return tight.includes(x) || foldText(names.join(" ; ")).replace(/ /g, "").includes(x) || (/[a-z]$/.test(x) && tail.length >= 3 && tight.includes(tail)) || (/^[a-z]{8,}-\d+$/i.test(c) && new RegExp(`\\b[a-z]+ ?${/\d+$/.exec(x)![0]}\\b`).test(whole));
  };
  if (!coded.every(known)) return "names something its papers do not";
  // The year of a paper, or in its title, may be said of it ("a 2024 review").
  const have = new Set([...digits(approval ? said.replace(CODED, " ") : said), ...digits(names.join(" ; ")), ...refs.flatMap((r) => [...digits(sources.get(r.id)!.year ?? ""), ...digits(sources.get(r.id)!.title ?? "")])]);
  const missing = [...new Set(digits(text.replace(CODED, " ").replace(/\bphases? (\d)/gi, (m, n: string) => (new RegExp(`\\bphase ${["", "i", "ii", "iii", "iv"][Number(n)] ?? "-"}\\b`, "i").test(said) ? " " : m))).filter((n) => !have.has(n)))];
  // Treatments only: a figure that stands beside the copied words is added with its sentence, for the second reading to judge.
  for (const n of missing) {
    const more = approval && refs.length < 7 ? beside(refs, sources, n) : null;
    if (!more) return "a number is not in the passage";
    if (!refs.some((r) => r.id === more.id && r.quote.includes(more.quote))) refs.push(more);
  }
  // Names of substances only: a class can stand in the paper in its long or short form ("ACE inhibitors"), which the second reading judges.
  const substance = (m: string) => (/^[\p{L}-]{5,}$/u.test(m.trim()) ? foldText(m).replace(/s$/, "") : "");
  if (s.medicines.some((m) => !whole.includes(substance(m)))) return "names a medicine its papers do not";
  return { text, refs };
}

const inOrder = (parts: RawOverview["clinical"], headings: readonly string[], check: (s: RawStatement) => Statement | null): Part[] =>
  headings.flatMap((heading) => {
    const points = parts.filter((p) => p.heading === heading).flatMap((p) => p.points).flatMap((s) => check(s) ?? []);
    return points.length ? [{ heading, points }] : [];
  });
/** Claude's overview with only the statements that pass; null when too little is left to be an overview. */
export function checkOverview(raw: RawOverview, papers: SourceText[], names: string[], leftOut?: (text: string, why: string) => void): OverviewText | null {
  const by = new Map(papers.map((p) => [p.id, { text: p.text, year: p.year, title: p.title, folded: foldWithMap(p.text) }]));
  let dropped = 0;
  const check = (s: RawStatement) => {
    const r = checkStatement(s, by, names);
    if (typeof r !== "string") return r;
    leftOut?.(s.text, r);
    dropped++;
    return null;
  };
  const text = { plain: raw.plain.flatMap((s) => check(s) ?? []), clinical: inOrder(raw.clinical, CLINICAL_HEADINGS, check), treatment: inOrder(raw.treatment, TREATMENT_HEADINGS, check) };
  return withSources({ ...text, sources: [], read: papers.length, dropped }, papers);
}
const enough = (t: OverviewText) => t.plain.length > 0 && t.clinical.length > 0;
export const statementsOf = (t: Pick<OverviewText, "plain" | "clinical" | "treatment">): Statement[] => [...t.plain, ...t.clinical.flatMap((p) => p.points), ...t.treatment.flatMap((p) => p.points)];
function withSources(t: OverviewText, papers: OverviewSource[]): OverviewText | null {
  if (!enough(t)) return null;
  const used = [...new Set(statementsOf(t).flatMap((s) => s.refs.map((r) => r.id)))];
  const by = new Map(papers.map((p) => [p.id, p]));
  return { ...t, sources: used.map((id) => by.get(id)!).map(({ id, title, journal, year, kind, full }) => ({ id, title, journal, year, kind, ...(full ? { full } : {}) })) };
}
/**
 * After the second reading: a statement (numbered as `statementsOf` lists them) whose passages do not say all it says is replaced by
 * the shorter one they do hold (`fixed`, checked like any other), or left out. The first plain sentence names the disease.
 */
export function afterSecondReading(t: OverviewText, papers: SourceText[], names: string[], doubtful: Map<number, string>): OverviewText | null {
  const by = new Map(papers.map((p) => [p.id, { text: p.text, year: p.year, title: p.title, folded: foldWithMap(p.text) }]));
  let n = 0;
  let dropped = t.dropped;
  const read = (l: Statement[]) =>
    l.flatMap((s) => {
      const fixed = doubtful.get(n++);
      if (fixed === undefined) return [s];
      const r = fixed.trim() ? checkStatement({ text: fixed, refs: s.refs, medicines: [] }, by, names) : "";
      if (typeof r !== "string") return [r];
      dropped++;
      return [];
    });
  const parts = (l: Part[]) => l.map((p) => ({ ...p, points: read(p.points) })).filter((p) => p.points.length);
  const plainly = read(t.plain);
  const name = names[0] ? names[0].charAt(0).toUpperCase() + names[0].slice(1) : "";
  if (plainly[0] && name) plainly[0] = { ...plainly[0], text: plainly[0].text.replace(/^(?:It|The disease|This disease)(?= )/, name) };
  const clinical = parts(t.clinical);
  const treatment = parts(t.treatment);
  return withSources({ ...t, plain: plainly, clinical, treatment, dropped }, papers);
}

// ---------- the medicines ----------

export type Agency = "eu" | "us";
/** One product on an agency's list, with its official indication. */
export interface Product {
  agency: Agency;
  brand: string;
  substance: string;
  indication: string;
  url: string;
  /** "conditional", "biosimilar", "generic" ... as the agency marks it. */
  marks: string[];
  /** The agency's own group for it ("" when it gives none). */
  group: string;
  /** Sorts the original before the later ones: the date or application number. */
  since: string;
}

const SALTS = /\b(?:hydrochloride|dihydrochloride|hydrobromide|hydroiodide|sodium|disodium|potassium|calcium|magnesium|zinc|mesylate|mesilate|dimesylate|maleate|malate|tartrate|bitartrate|succinate|fumarate|hemifumarate|phosphate|diphosphate|sulfate|sulphate|hemisulfate|acetate|citrate|tosylate|tosilate|ditosylate|besylate|besilate|camsylate|esylate|lactate|nitrate|bromide|chloride|monohydrate|dihydrate|trihydrate|hydrate|hemihydrate|sesquihydrate|heptahydrate|pentahydrate|anhydrous|propanediol|dimethyl sulfoxide|medoxomil|etexilate|benzoate|dipotassium|tromethamine|kamedoxomil|hydrogen|hcl|human|recombinant|oral|injection|tablets?|capsules?|extended[- ]release|er|xr|film coated|\d+(?:\.\d+)? ?mg)\b/g;
/** American names of substances EMA lists under their international one. */
const INN: [RegExp, string][] = [[/\bglycopyrrolate\b/, "glycopyrronium"], [/\bbeclomethasone(?: dipropionate)?\b/, "beclometasone"], [/\balbuterol\b/, "salbutamol"], [/\bcyclosporine?\b/, "ciclosporin"], [/\brifampin\b/, "rifampicin"]];
/** One name per substance on both lists: salts, letter suffixes of biologics ("bevacizumab-maly") and the order of a combination evened out. */
export function substanceKey(name: string): string {
  return name
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\([^)]*\)/g, " ")
    // "glyburide-metformin": two substances; "protein-bound" is one word.
    .replace(/\b([a-z]{8,})-([a-z]{8,})\b/g, "$1 + $2")
    .split(/\s*(?:;|,|\/|\+|\band\b)\s*/)
    .map((p) => p.replace(/^(?:fam|ado)-/, "").replace(/\b([a-z]{4,})-[a-z]{4}\b/g, "$1").replace(SALTS, " ").replace(/[^a-z0-9-]+/g, " ").replace(/sulph/g, "sulf").trim())
    .map((p) => INN.reduce((x, [us, inn]) => x.replace(us, inn), p))
    .filter(Boolean)
    .sort()
    .filter((p, i, l) => l.indexOf(p) === i)
    .join(" + ");
}

const sentences = (t: string) => t.split(/(?<=[.;:!?])\s+|\s+(?=\(\s?\d+(?:\.\d+)?\s?\))|\s+(?=•)/);
/** The parts of an official text that name the disease, word for word, with the sentence before and after; its opening words say what kind of medicine it is. */
export function excerpt(text: string, names: string[], max = 1800): string {
  const t = text.replace(/\s+/g, " ").trim();
  if (t.length <= max) return t;
  const s = sentences(t);
  const keep = new Set<number>([0]);
  s.forEach((x, i) => naming(names, x) === "named" && [i - 1, i, i + 1].forEach((j) => j >= 0 && j < s.length && keep.add(j)));
  const out: string[] = [];
  let size = 0;
  let last = -1;
  for (const i of [...keep].sort((a, b) => a - b)) {
    const part = s[i].slice(0, max);
    if (size + part.length > max && out.length > 1) break;
    out.push(last >= 0 && i !== last + 1 ? `[…] ${part}` : part);
    size += part.length;
    last = i;
  }
  return out.join(" ") + (last < s.length - 1 ? " […]" : "");
}

/** The rules that match and group the medicines: raise it with every change to them, so stored lists are made again (Claude is asked only where the texts it gets changed). */
export const MEDICINE_RULES = 2;
/** Products of one substance and agency judged apart: the original ones (their indications can differ), else one of the copies. */
const JUDGED = 4;
export interface Candidate {
  id: string;
  key: string;
  product: Product;
  text: string;
  /** Other products of the same substance on this list that name the disease and are not judged one by one. */
  others: number;
  /** Brands of the substance for which EMA's list gives no indication, only "refer to the product information" (Humira). */
  unstated?: { name: string; url: string }[];
}
/** EMA's list leaves out the indication of a few medicines. */
const UNSTATED = /^please refer to\b.{0,120}$/i;
/** The FDA often names a salt the list above does not know ("ertugliflozin pidolate"): where EMA lists the substance itself, it is that one. */
function withoutSalt(part: string, eu: Set<string>): string {
  const words = part.split(" ");
  for (let n = words.length; n > 0; n--) {
    const base = words.slice(0, n).join(" ");
    if (eu.has(base) && (n === words.length || base.length >= 8)) return base;
    if (!/(?:ate|ide|ium|xetil)$/.test(words[n - 1])) return part;
  }
  return part;
}
export function candidates(products: Product[], names: string[]): Candidate[] {
  const eu = new Set(products.filter((p) => p.agency === "eu").flatMap((p) => substanceKey(p.substance).split(" + ")));
  const groups = new Map<string, Product[]>();
  for (const p of products) {
    if (naming(names, p.indication) !== "named") continue;
    const key = substanceKey(p.substance).split(" + ").map((x) => withoutSalt(x, eu)).join(" + ");
    if (key) groups.set(`${key}|${p.agency}`, [...(groups.get(`${key}|${p.agency}`) ?? []), p]);
  }
  const unstated = new Map<string, { name: string; url: string }[]>();
  for (const p of products) if (p.agency === "eu" && UNSTATED.test(p.indication)) unstated.set(substanceKey(p.substance), [...(unstated.get(substanceKey(p.substance)) ?? []), { name: p.brand, url: p.url }]);
  const out: Candidate[] = [];
  for (const [k, l] of [...groups].sort((a, b) => a[0].localeCompare(b[0]))) {
    const copy = (p: Product) => p.marks.some((m) => m === "generic" || m === "biosimilar") || foldText(p.brand) === foldText(p.substance) || substanceKey(p.brand) === substanceKey(p.substance);
    const sorted = [...l].sort((a, b) => Number(copy(a)) - Number(copy(b)) || a.since.localeCompare(b.since) || a.brand.localeCompare(b.brand));
    const seen = new Set<string>();
    const distinct = sorted.filter((p) => !seen.has(foldText(p.brand)) && !!seen.add(foldText(p.brand)));
    const originals = distinct.filter((p) => !copy(p));
    const judged = (originals.length ? originals : distinct.slice(0, 1)).slice(0, JUDGED);
    const key = k.slice(0, k.lastIndexOf("|"));
    const also = k.endsWith("|eu") ? unstated.get(key) : undefined;
    judged.forEach((product, i) => out.push({ id: `m${out.length + 1}`, key, product, text: excerpt(product.indication, names), others: i === 0 ? distinct.length - judged.length : 0, ...(i === 0 && also ? { unstated: also } : {}) }));
  }
  return out;
}

export const USES = ["treats", "related", "no"] as const;
export interface Verdict {
  id: string;
  use: (typeof USES)[number];
  quote: string;
  kind: string;
}
export interface AgencyEntry {
  brands: { name: string; url: string; marks: string[] }[];
  others: number;
  /** The official wording, word for word. */
  quote: string;
  /** In a row of medicines for the disease: this agency lists it only for something that comes with it. */
  related?: true;
}
export interface Medicine {
  name: string;
  /** What kind of medicine it is, in the official text's or the agency's words. */
  kind: string;
  eu?: AgencyEntry;
  us?: AgencyEntry;
}
export interface MedicineList {
  /** Approved for the disease itself. */
  treats: Medicine[];
  /** Approved for something that comes with it: a complication, a symptom, its diagnosis. */
  related: Medicine[];
  /** False: Claude could not sort them, so every medicine whose indication names the disease is in `treats`. */
  sorted: boolean;
  eu: { read: string; failed?: string };
  us: { read: string; failed?: string };
}

/** Whether the agency lists the medicine for the disease itself. */
export const forIt = (e?: AgencyEntry): boolean => !!e && !e.related;
/** The passage that names the disease, when no verdict gives one. */
const ownPassage = (c: Candidate, names: string[]) => (sentences(c.text).find((s) => naming(names, s) === "named") ?? c.text).slice(0, 400);
/** Without the label's own section number or bullet before it. */
const bare = (q: string) => q.trim().replace(/^(?:\(\s?\d+(?:\.\d+)*\s?\)|\d+\.\d+|[•–-])\s*/, "");
const titled = (s: string) => (s === s.toUpperCase() ? s.toLowerCase().replace(/(?<![\p{L}'’])\p{L}/gu, (c) => c.toUpperCase()) : s);

/**
 * The medicines by substance. A verdict counts only when its quote stands in the official text; one that fails leaves the medicine
 * out of "treats" (it is listed under "related", where its official wording can be read), never the other way round.
 */
export function medicineList(cands: Candidate[], verdicts: Verdict[] | null, names: string[], read: Pick<MedicineList, "eu" | "us">): MedicineList {
  const by = new Map(verdicts?.map((v) => [v.id, v]));
  const rows = new Map<string, { treats: Medicine; related: Medicine }>();
  for (const c of cands) {
    const v = by.get(c.id);
    const span = v && v.use !== "no" ? findQuote(c.text, v.quote) : null;
    // Not judged by Claude in a list that was: shown as related, with its own words.
    const use = !verdicts ? "treats" : !v ? "related" : v.use === "no" ? null : span ? v.use : "related";
    if (!use) continue;
    const kind = v && v.kind.trim() && foldText(c.text).includes(foldText(v.kind)) ? v.kind.trim() : "";
    const row = rows.get(c.key) ?? { treats: { name: c.key, kind: "" }, related: { name: c.key, kind: "" } };
    rows.set(c.key, row);
    for (const r of [row.treats, row.related]) r.kind ||= kind;
    const m = row[use];
    const e = (m[c.product.agency] ??= { brands: [], others: c.others, quote: bare(span ? c.text.slice(...span) : ownPassage(c, names)) });
    for (const u of c.unstated ?? []) e.brands.push({ ...u, marks: ["read its product information"] });
    e.brands.push({ name: titled(c.product.brand), url: c.product.url, marks: c.product.marks });
  }
  const group = new Map<string, string>();
  for (const c of cands) if (c.product.group && !group.has(c.key)) group.set(c.key, c.product.group);
  const list = (use: "treats" | "related") =>
    [...rows]
      .filter(([, r]) => r[use].eu || r[use].us)
      // A substance approved for the disease by one agency is not listed again: its row says what the other lists it for.
      .filter(([, r]) => use === "treats" || !(r.treats.eu || r.treats.us))
      .map(([k, r]) => {
        const m: Medicine = { ...r[use], kind: r[use].kind || group.get(k) || "" };
        if (use === "treats") for (const a of ["eu", "us"] as const) if (!m[a] && r.related[a]) m[a] = { ...r.related[a], related: true };
        return m;
      })
      .sort((a, b) => Number(forIt(b.eu) && forIt(b.us)) - Number(forIt(a.eu) && forIt(a.us)) || a.name.localeCompare(b.name));
  return { treats: list("treats"), related: list("related"), sorted: !!verdicts, ...read };
}

// ---------- the agencies' files ----------

/** EMA's published list of medicines, one record: only authorised human medicines, only these fields. */
export function emaProduct(r: Record<string, string>): Product | null {
  if (r.category !== "Human" || r.medicine_status !== "Authorised" || !r.name_of_medicine || !r.therapeutic_indication) return null;
  const marks = ([["generic", "generic"], ["biosimilar", "biosimilar"], ["conditional_approval", "conditional"], ["exceptional_circumstances", "exceptional circumstances"], ["orphan_medicine", "orphan"]] as const).filter(([k]) => r[k] === "Yes").map(([, m]) => m);
  const d = /^(\d\d)\/(\d\d)\/(\d{4})$/.exec(r.marketing_authorisation_date ?? "");
  return {
    agency: "eu",
    brand: plain(r.name_of_medicine).replace(/\s*\(previously[^)]*\)/i, ""),
    substance: plain(r.international_non_proprietary_name_common_name || r.active_substance || ""),
    indication: plain(r.therapeutic_indication),
    url: /^https:\/\/www\.ema\.europa\.eu\//.test(r.medicine_url ?? "") ? r.medicine_url : "",
    marks,
    group: plain((r.pharmacotherapeutic_group_human ?? "").split(/[;,]/)[0]),
    since: d ? `${d[3]}-${d[2]}-${d[1]}` : "",
  };
}

/** openFDA's search for prescription labels whose indication names the disease and that belong to an approved application (new drugs and biologics, or generics). */
export function fdaSearch(names: string[], kind: "NDA* BLA*" | "ANDA*", more = ""): string {
  const full = names.filter((n) => !isShortForm(n));
  const said = [...new Set((full.length ? full : names).flatMap(spellings).map((n) => n.replace(/["\\]/g, "").trim()))];
  return `indications_and_usage:(${said.map((n) => `"${n}"`).join(" ")}) AND openfda.product_type.exact:"HUMAN PRESCRIPTION DRUG" AND openfda.application_number:(${kind})${more ? ` AND ${more}` : ""}`;
}
export interface FdaLabel {
  set_id?: string;
  indications_and_usage?: string[];
  openfda?: { application_number?: string[]; brand_name?: string[]; generic_name?: string[]; substance_name?: string[] };
}
export function fdaProduct(r: FdaLabel): Product | null {
  const o = r.openfda ?? {};
  // A label shared by several brands names them all ("Ozempic", "Rybelsus").
  const brands = [...new Set(o.brand_name ?? [])].slice(0, 3);
  const app = o.application_number?.find((a) => /^(NDA|BLA|ANDA)\d+/.test(a));
  // The registered substances are tidier than the label's own wording ("ibuprofen famotidine", "prednisone d/p").
  const substance = (o.substance_name?.length && o.substance_name.length <= 5 ? o.substance_name.join("; ") : "") || o.generic_name?.[0] || "";
  const indication = plain((r.indications_and_usage ?? []).join(" "));
  if (!app || !substance || !indication) return null;
  return {
    agency: "us",
    brand: brands.join(" / ") || substance,
    substance: substance.replace(/,\s*(?=[A-Z])/g, "; "),
    indication: indication.replace(/^(?:\d+\s+)?INDICATIONS\s*(?:AND|&)\s*USAGE\s*/i, ""),
    url: /^[0-9a-f-]{36}$/i.test(r.set_id ?? "") ? `https://dailymed.nlm.nih.gov/dailymed/lookup.cfm?setid=${r.set_id}` : "",
    marks: app.startsWith("ANDA") ? ["generic"] : [],
    group: "",
    since: app.replace(/\D/g, "").padStart(7, "0"),
  };
}
// ---------- what is asked for ----------

/** The disease an overview can be written for, or why not: a search in a registry's own syntax names no single disease. */
export function overviewKey(condition: string, names: string[]): string | null {
  const t = condition.trim();
  if (t.length < 3 || t.length > 90 || /["()[\]{}|:]|\b(?:AND|OR|NOT)\b/.test(t) || !/\p{L}{3}/u.test(t)) return null;
  return foldText(names[0] ?? t) || null;
}
