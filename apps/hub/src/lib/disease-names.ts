/**
 * How a disease's name is searched and recognised, the same for every registry, catalogue and PubMed (pure, unit-tested).
 * A search engine's own idea of a match is not enough: ClinicalTrials.gov answers "small cell lung cancer" mostly with
 * non-small cell trials, and "Parkinson disease" with cancer trials whose keyword PD-1 its index took for Parkinson's.
 */

const BRITISH: [RegExp, string][] = [
  [/haem/g, "hem"], [/aemia\b/g, "emia"], [/oedema/g, "edema"], [/oesoph/g, "esoph"], [/tumour/g, "tumor"], [/foet/g, "fet"], [/paediatric/g, "pediatric"], [/coeliac/g, "celiac"], [/ischaem/g, "ischem"], [/leucop/g, "leukop"], [/paenia\b/g, "penia"],
];
const AMERICAN: [RegExp, string][] = [
  [/\bhem(?=o|a)/g, "haem"], [/emia\b/g, "aemia"], [/\bedema/g, "oedema"], [/\besoph/g, "oesoph"], [/tumor/g, "tumour"], [/\bfetal/g, "foetal"], [/pediatric/g, "paediatric"], [/\bceliac/g, "coeliac"], [/ischemi/g, "ischaemi"], [/penia\b/g, "paenia"],
];
/** Diseases named after a person, written with or without "'s". */
const EPONYM =
  /\b(Crohn|Alzheimer|Parkinson|Hodgkin|Huntington|Sj[oö]gren|Beh[cç]et|Graves|Cushing|Addison|Gaucher|Fabry|Pompe|Wilson|Still|Kawasaki|Takayasu|Paget|Barrett|Ewing|Raynaud|Hashimoto|Hirschsprung|Meniere|Ménière|Bell|Burkitt|Castleman|Chagas|Duchenne|Friedreich|Down|Turner|Marfan|Wegener|Waldenstr[oö]m|Merkel|Tourette|Stargardt|Niemann)\b(?!['’]s)(?=\s+(?:disease|lymphoma|syndrome|chorea|granulomatosis|sarcoma|ophthalmopathy|orbitopathy|(?:o)?esophagus|thyroiditis|arteritis|palsy|phenomenon|ataxia|macroglobulin(?:a)?emia))/giu;

/** The name as typed, its British and American spellings, and "Crohn's", "Crohn" and "Crohns" alike: always searched together. */
export function spellings(name: string): string[] {
  const low = name.trim();
  const us = BRITISH.reduce((s, [a, b]) => s.replace(new RegExp(a.source, "gi"), b), low);
  const uk = AMERICAN.reduce((s, [a, b]) => s.replace(new RegExp(a.source, "gi"), b), us);
  const seen = new Set<string>();
  const owned = [low, us, uk].flatMap((n) => {
    const plainly = n.replace(/(\p{L})[’'´`]s\b/gu, "$1's");
    const bare = plainly.replace(/'s\b/g, "");
    if (bare !== plainly) return [plainly, bare, plainly.replace(/'s\b/g, "s")];
    const eponym = bare.replace(EPONYM, "$1's");
    return eponym !== bare ? [n, eponym, bare.replace(EPONYM, "$1s")] : [n];
  });
  return owned.filter((x) => !seen.has(x.toLowerCase()) && !!seen.add(x.toLowerCase()));
}

/** Short forms, spelled out so their words count. Not CRC: in German registries it is also a Collaborative Research Centre. */
const ACRONYMS: [RegExp, string][] = [
  [/\bNSCLC\b/gi, " non-small cell lung cancer "],
  [/\bSCLC\b/gi, " small cell lung cancer "],
  [/\bNHL\b/g, " non-Hodgkin lymphoma "],
  [/\bT2DM?\b/g, " type 2 diabetes "],
  [/\bT1DM?\b/g, " type 1 diabetes "],
  [/\bHCC\b/g, " hepatocellular carcinoma "],
  [/\bNASH\b/g, " non-alcoholic steatohepatitis "],
  [/\bNAFLD\b/g, " non-alcoholic fatty liver disease "],
  [/\bCOPD\b/g, " chronic obstructive pulmonary disease "],
  [/\bCLL\b/g, " chronic lymphocytic leukemia "],
  [/\bAML\b/g, " acute myeloid leukemia "],
  [/\bCML\b/g, " chronic myeloid leukemia "],
];
const CANCER_WORDS = new Set(["cancer", "carcinoma", "neoplasm", "tumor", "tumour", "malignancy"]);
const STOP = new Set(["of", "the", "and", "in", "with", "for", "a", "an"]);
/** Where one statement ends: words on both sides do not belong together. */
const BREAK = "|";

/** A text as words: accents, case, plurals and "'s" evened out, "non-small" as one denied word ("~small"). */
function wordsOf(text: string): string[] {
  let t = text;
  for (const [re, full] of ACRONYMS) t = t.replace(re, full);
  t = t
    // Characters pasted from Word's Symbol font: "non\uf02dsmall" is "non-small".
    .replace(/[\uf020-\uf07e]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xf000))
    // "Haemophilia A", "hepatitis B and C": the letter is part of the name, the article "a" elsewhere is not.
    .replace(/\b(ha?emophilia|hepatitis|influenza)\s+(?:type\s+)?([A-E])\b(?:(\s*(?:and|or|\/|,|&)\s*)([A-E])\b)?/gi, (_, n: string, a: string, sep?: string, b?: string) => `${n} type${a}${b ? `${sep}type${b}` : ""}`)
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[\u2010-\u2015\u2212]/g, "-")
    .replace(/\bsmallcell\b/g, "small cell")
    .replace(/\btype(?=\d)/g, "type ")
    .replace(/(\p{L})[’'´`‘]s\b/gu, "$1")
    .replace(/\bnon[\s-]+(?=[a-z]{4})|\bnon(?=(?:small|hodgkin|alcoholic|cystic|tubercul|insulin|squamous|diabetic|melanoma)[a-z]*)/g, "non-")
    .replace(/[;|\n\r•]+|\.(?=\s|$)/g, ` ${BREAK} `);
  return (t.match(/\||non-[a-z0-9]+|[a-z0-9]+/g) ?? []).map((w) => {
    const denied = w.startsWith("non-");
    const s = (denied ? w.slice(4) : w).replace(/(?<=[a-z]{3})s$/, "");
    return denied ? `~${s}` : s;
  });
}
const MYELOID = new Set(["myeloid", "myelogenou", "myelocytic", "myelogenous"]);
const alike = (want: string, have: string) => want === have || (MYELOID.has(want) && MYELOID.has(have)) || (CANCER_WORDS.has(want) && CANCER_WORDS.has(have));
/** At most this many other words between those of a name ("carcinoma of the breast", "Type 1 and Type 2 Diabetes"). */
const SLACK = 3;

const nameWords = new Map<string, string[]>();
function wanted(name: string): string[] {
  let w = nameWords.get(name);
  if (!w) {
    w = wordsOf(name).filter((x) => !STOP.has(x) && x !== BREAK);
    // "Dementia of the Alzheimer type" is Alzheimer's disease.
    if (w.includes("alzheimer")) w = w.filter((x) => x !== "disease");
    if (nameWords.size > 500) nameWords.clear();
    nameWords.set(name, w);
  }
  return w;
}
function near(want: string[], have: string[]): boolean {
  const span = want.length + SLACK;
  for (let i = 0; i < have.length; i++) {
    if (!want.some((w) => alike(w, have[i]))) continue;
    const end = have.indexOf(BREAK, i);
    const part = have.slice(i, Math.min(i + span, end < 0 ? have.length : end));
    if (want.every((w) => part.some((h) => alike(w, h)))) return true;
  }
  return false;
}

/** The same disease of another type: "type 2" for "type 1", haemophilia B for A. */
function otherTypes(words: string[]): string[][] {
  const at = words.findIndex((w, i) => /^type[a-e]$/.test(w) || (/^[12]$/.test(w) && words[i - 1] === "type"));
  if (at < 0) return [];
  const others = /^\d$/.test(words[at]) ? ["1", "2"] : ["typea", "typeb", "typec", "typed", "typee"];
  return others.filter((o) => o !== words[at]).map((o) => words.map((w, i) => (i === at ? o : w)));
}

export type Naming =
  /** The text names the disease. */
  | "named"
  /** It names only its opposite or another type: "non-small cell" for small cell, "type 2" for type 1 diabetes. */
  | "other"
  /** Neither. */
  | "unnamed";

/** The names' words, and a quick look that rules out most texts: the start of each name's longest word, or a short form. */
const prepared = new Map<string, { all: string[][]; maybe: RegExp }>();
function prepare(names: string[]) {
  const key = names.join("\u0001");
  let p = prepared.get(key);
  if (!p) {
    const all = [...new Set(names.flatMap(spellings))].map(wanted).filter((w) => w.length > 0);
    const starts = all.map((w) => [...w].map((x) => x.replace(/^~|^type(?=[a-e]$)/, "")).filter((x) => !CANCER_WORDS.has(x)).sort((a, b) => b.length - a.length)[0] ?? "").map((x) => (MYELOID.has(x) ? "myel" : x.slice(0, 5)));
    p = { all, maybe: new RegExp(starts.some((x) => !x) ? "" : [...new Set(starts), ...ACRONYMS.map(([re]) => re.source)].join("|"), "i") };
    if (prepared.size > 200) prepared.clear();
    prepared.set(key, p);
  }
  return p;
}

/** Whether a text names one of the names: all the words of the name close together, in any order, in any spelling. */
export function naming(names: string[], text: string): Naming {
  const { all, maybe } = prepare(names);
  // Accented letters are evened out below, so such texts are always read.
  if (!maybe.test(text) && !/[\u00c0-\u024f]/.test(text)) return "unnamed";
  const have = wordsOf(text);
  if (all.some((w) => near(w, have))) return "named";
  if (all.some((w) => otherTypes(w).some((o) => near(o, have)))) return "other";
  // The first letters are enough: "non-tuberculous" is not tuberculosis.
  const denied = (w: string) => have.some((h) => h.startsWith("~") && !w.startsWith("~") && w.slice(0, 8) === h.slice(1, 9));
  // Asked for "non-small cell", a text on small cell only is the other one.
  const plainOnly = (w: string) => w.startsWith("~") && have.includes(w.slice(1)) && !have.includes(w);
  return all.some((words) => words.some((w) => denied(w) || plainOnly(w))) ? "other" : "unnamed";
}

/** Every word of `query` in any of its spellings (stop words aside) is somewhere in `text`, which may be a bare list of words. */
export function allWordsIn(query: string, text: string): boolean {
  const have = new Set(wordsOf(text));
  const cancer = [...CANCER_WORDS].some((w) => have.has(w));
  return spellings(query).some((n) => {
    const want = wanted(n);
    return want.length > 0 && want.every((w) => have.has(w) || (CANCER_WORDS.has(w) && cancer));
  });
}

/**
 * ICD-10 categories of common diseases, so that a study coded C34 counts for "lung cancer" whatever its title says. Not used
 * for a subtype the category does not separate ("small cell").
 */
const CONDITION_ICD: [RegExp, string[]][] = [
  [/\b(lung|bronch\w*) (cancer|carcinoma|neoplasm)/i, ["C34"]],
  [/\bbreast (cancer|carcinoma|neoplasm)/i, ["C50"]],
  [/\b(colorectal|colon|bowel) (cancer|carcinoma)/i, ["C18", "C19", "C20"]],
  [/\brectal (cancer|carcinoma)/i, ["C20"]],
  [/\bprostate (cancer|carcinoma)/i, ["C61"]],
  [/\bmelanoma\b/i, ["C43"]],
  [/\bovarian (cancer|carcinoma)/i, ["C56"]],
  [/\b(gastric|stomach) (cancer|carcinoma)/i, ["C16"]],
  [/\bpancreatic (cancer|carcinoma)/i, ["C25"]],
  [/\bbladder (cancer|carcinoma)/i, ["C67"]],
  [/\bcervical (cancer|carcinoma)/i, ["C53"]],
  [/(?<!non[- ]?)\bhodgkin\W*s? (lymphoma|disease)/i, ["C81"]],
  [/\bmultiple myeloma/i, ["C90.0"]],
  [/\bchronic lympho?cytic leuk\w+/i, ["C91.1"]],
  [/\bacute myel\w+ leuk\w+/i, ["C92.0"]],
  [/\btype 2 diabetes|\bdiabetes mellitus,? type 2|\bt2dm?\b/i, ["E11"]],
  [/\btype 1 diabetes|\bdiabetes mellitus,? type 1|\bt1dm?\b/i, ["E10"]],
  [/\bcystic fibrosis/i, ["E84"]],
  [/\bmultiple sclerosis/i, ["G35"]],
  [/\bparkinson\W*s? disease/i, ["G20"]],
  [/\balzheimer\W*s? disease/i, ["G30"]],
  [/\bheart failure/i, ["I50"]],
  [/\bcrohn\W*s? disease/i, ["K50"]],
  [/\bulcerative colitis/i, ["K51"]],
  [/\bh(a)?emophilia a$/i, ["D66"]],
  [/\bh(a)?emophilia b$/i, ["D67"]],
  [/\brheumatoid arthritis/i, ["M05", "M06"]],
  [/\bstroke\b/i, ["I60", "I61", "I63", "I64"]],
  // Motor neuron disease: ICD-10 has no narrower code for ALS.
  [/\bamyotrophic lateral sclerosis|^ALS$/i, ["G12.2"]],
];
/** Whether a study's ICD-10 code is one of the categories or a part of it ("C81.1" for C81). A block such as "C81-C96" (all blood cancers) names none of them. */
export const hasIcd = (codes: string[], categories: string[]) => codes.some((c) => categories.some((p) => c === p || (c.startsWith(p.includes(".") ? p : `${p}.`) && !c.includes("-"))));
export function conditionIcd(condition: string): string[] {
  if (/\bsmall[- ]cell\b/i.test(condition)) return [];
  return CONDITION_ICD.filter(([re]) => re.test(condition.trim())).flatMap(([, codes]) => codes);
}
