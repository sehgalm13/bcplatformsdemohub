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

/** Short forms, spelled out so their words count: in a text, and when one is typed. In capitals only: "als" is a German word. */
const ACRONYMS: [RegExp, string][] = [
  [/\bNSCLC\b/gi, "non-small cell lung cancer"],
  [/\bSCLC\b/gi, "small cell lung cancer"],
  [/\bNHL\b/g, "non-Hodgkin lymphoma"],
  [/\bT2DM?\b/g, "type 2 diabetes"],
  [/\bT1DM?\b/g, "type 1 diabetes"],
  [/\bHCC\b/g, "hepatocellular carcinoma"],
  [/\bNASH\b/g, "non-alcoholic steatohepatitis"],
  [/\bMASH\b/g, "metabolic dysfunction-associated steatohepatitis"],
  [/\bNAFLD\b/g, "non-alcoholic fatty liver disease"],
  [/\bCOPD\b/g, "chronic obstructive pulmonary disease"],
  [/\bCLL\b/g, "chronic lymphocytic leukemia"],
  [/\bAML\b/g, "acute myeloid leukemia"],
  [/\bCML\b/g, "chronic myeloid leukemia"],
  // Not a drug's or a protein's number (CKD-704, MCL-1), the CKD-EPI formula, the ITP block (an anaesthetic) or anti-GBM (a kidney disease).
  [/\bCKD\b(?![- ]?(?:\d{3}|epi\b))/gi, "chronic kidney disease"],
  [/\bMCL\b(?!-?\d)/g, "mantle cell lymphoma"],
  [/\bITP\b(?! block)/g, "immune thrombocytopenia"],
  [/\b(?<!anti[- ])GBM\b/gi, "glioblastoma"],
  [/\bMDS\b/g, "myelodysplastic syndrome"],
  [/\bDLBCL\b/g, "diffuse large B-cell lymphoma"],
  [/\bCTCL\b/g, "cutaneous T-cell lymphoma"],
  [/\bTNBC\b/g, "triple negative breast cancer"],
  [/\bHNSCC\b/g, "head and neck squamous cell carcinoma"],
  [/\bRCC\b/g, "renal cell carcinoma"],
  [/\bGIST\b/g, "gastrointestinal stromal tumor"],
  [/\bALS\b/g, "amyotrophic lateral sclerosis"],
  [/\bSMA\b/g, "spinal muscular atrophy"],
  [/\bCIDP\b/g, "chronic inflammatory demyelinating polyneuropathy"],
  [/\bNMOSD\b/g, "neuromyelitis optica spectrum disorder"],
  [/\bIPF\b/g, "idiopathic pulmonary fibrosis"],
  [/\bPAH\b/g, "pulmonary arterial hypertension"],
  [/\bCTEPH\b/g, "chronic thromboembolic pulmonary hypertension"],
  [/\bPNH\b/g, "paroxysmal nocturnal hemoglobinuria"],
  [/\bG[Vv]HD\b/g, "graft versus host disease"],
  [/\bHAE\b/g, "hereditary angioedema"],
  [/\bPBC\b/g, "primary biliary cholangitis"],
  [/\bFSGS\b/g, "focal segmental glomerulosclerosis"],
  [/\bPKU\b/g, "phenylketonuria"],
  [/\bAMD\b/g, "age-related macular degeneration"],
  [/\bDME\b/g, "diabetic macular edema"],
  [/\bSLE\b/g, "systemic lupus erythematosus"],
  [/\bIBD\b/g, "inflammatory bowel disease"],
  [/\bPCOS\b/g, "polycystic ovary syndrome"],
  [/\bADHD\b/g, "attention deficit hyperactivity disorder"],
  [/\bPTSD\b/g, "post-traumatic stress disorder"],
  [/\bTB\b/g, "tuberculosis"],
  [/\bHBV\b/g, "hepatitis B"],
  [/\bHCV\b/g, "hepatitis C"],
];
/**
 * Short forms understood when typed, but no proof in a text, where they often mean something else: CRC a Collaborative Research
 * Centre, DMD also a gene, PSC an allergen unit, SCD a drug's code (read in CTIS, December 2026).
 */
const TYPED_ONLY: Record<string, string> = {
  CRC: "colorectal cancer", DMD: "Duchenne muscular dystrophy",
  PSC: "primary sclerosing cholangitis", SCD: "sickle cell disease",
};
const isWhole = (re: RegExp, t: string) => new RegExp(`^(?:${re.source})$`, "i").test(t);
const fullOf = (t: string) => ACRONYMS.find(([re]) => isWhole(re, t))?.[1] ?? TYPED_ONLY[t.toUpperCase()] ?? null;
const evenName = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/['’´`]s\b/g, "").replace(/[^a-z0-9]+/g, " ").trim();

/** Whether a name is a short form: not looked for in papers' texts, where three letters mean many things. */
export const isShortForm = (name: string) => !!fullOf(name.trim()) || /^[A-Z][A-Z0-9]{2,5}$/.test(name.trim());

/**
 * All names of the disease typed, the same list in the same order whichever of them was typed: its group in the team's list
 * (`title_names`, true equivalents only) and its short form. The first is the full name. Any other name stands alone.
 */
export function diseaseNames(typed: string, groups: string[][]): string[] {
  const t = typed.trim();
  const typedKeys = new Set(spellings(t).map(evenName));
  const full = fullOf(t) ?? ACRONYMS.map(([, f]) => f).find((f) => typedKeys.has(evenName(f))) ?? Object.values(TYPED_ONLY).find((f) => typedKeys.has(evenName(f))) ?? null;
  const keys = new Set([...typedKeys, ...(full ? spellings(full).map(evenName) : [])]);
  const group = groups.find((g) => g.some((n) => keys.has(evenName(n)))) ?? [full ?? t];
  const names = group.filter((n) => !TYPED_ONLY[n.toUpperCase()]);
  const short = ACRONYMS.filter(([, f]) => names.some((n) => evenName(n) === evenName(f)) || f === full).map(([re]) => /[A-Z][A-Z0-9]+/.exec(re.source.replace("[Vv]", "V"))?.[0] ?? "").filter((x) => x.length > 2 && !names.some((n) => n.toUpperCase().startsWith(x)));
  // A full name first: the registries' own synonyms are asked for that one.
  return [...names.filter((n) => !isShortForm(n)), ...names.filter(isShortForm), ...short];
}

/** The names without those that hold another one whole ("type 2 diabetes mellitus" beside "type 2 diabetes"): a search for the shorter finds them. */
export function shortestNames(names: string[]): string[] {
  const even = names.map((n) => ` ${evenName(n)} `);
  return names.filter((_, i) => !even.some((o, j) => j !== i && even[i].includes(o) && (even[i] !== o || j < i)));
}

const CANCER_WORDS = new Set(["cancer", "carcinoma", "neoplasm", "tumor", "tumour", "malignancy"]);
const STOP = new Set(["of", "the", "and", "in", "with", "for", "a", "an"]);
/** Where one statement ends: words on both sides do not belong together. */
const BREAK = "|";

/** British spellings inside words, evened out: "thrombocytopaenic", "haemoglobinuria", "leukaemic". */
const EVEN_SPELLING: [RegExp, string][] = [
  [/haem/g, "hem"], [/aemi/g, "emi"], [/paeni/g, "peni"], [/oedem/g, "edem"], [/oesoph/g, "esoph"], [/tumour/g, "tumor"], [/foet/g, "fet"], [/paediat/g, "pediat"], [/coeliac/g, "celiac"], [/leuco/g, "leuko"],
];
/** The same the other way round, for the quick look at a text as it is written. */
const BRITISH_PARTS = [["hem", "haem"], ["emi", "aemi"], ["peni", "paeni"], ["edem", "oedem"], ["esoph", "oesoph"], ["fet", "foet"], ["pediat", "paediat"], ["celiac", "coeliac"], ["leuko", "leuco"]];
/**
 * A text as words: accents, case, spelling, plurals and "'s" evened out, "non-small" as one denied word ("~small"). `bag`: a bare list
 * of words, where words side by side do not belong together.
 */
function wordsOf(text: string, bag = false): string[] {
  let t = text;
  for (const [re, full] of ACRONYMS) t = t.replace(re, ` ${full} `);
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
    .replace(/\bposttraumatic\b/g, "post traumatic");
  if (/ae|oe|tumour|leuco/.test(t)) for (const [re, us] of EVEN_SPELLING) t = t.replace(re, us);
  if (!bag)
    t = t
      // Another disease with the same last words: thrombotic purpura is not immune thrombocytopenia, and hypertension of the lungs,
      // the portal vein, the brain or the eye is not high blood pressure.
      .replace(/\bthrombotic thrombocytopenic\b/g, "ttp")
      .replace(/\bhigh blood pressure (?:in|of) the (?:[a-z]+ ){0,9}?(portal|pulmonary|lung|liver)/g, "$1 non-hypertension")
      .replace(/\bhypertension,? \(?(pulmonary(?: arterial)?|portal|portopulmonary|intracranial|ocular)\b/g, "$1 non-hypertension")
      .replace(/\b(pulmonary?(?:,? (?:arterial|artery|venous))?|portal|portopulmonary|intracranial|ocular) hypertension\b/g, "$1 non-hypertension");
  t = t
    .replace(/\b(?:vs|v)\b\.?/g, "versus")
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
function near(want: string[], have: string[], slack = SLACK): boolean {
  const span = want.length + slack;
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

/** The words of a name side by side, in their order; the small ones between them ("malignant neoplasm of the lung") aside. */
function stands(want: string[], have: string[]): boolean {
  const l = have.filter((w) => !STOP.has(w));
  return l.some((_, i) => want.every((w, k) => l[i + k] !== undefined && alike(w, l[i + k])));
}

export type Naming =
  /** The text names the disease. */
  | "named"
  /** It names only its opposite or another type: "non-small cell" for small cell, "type 2" for type 1 diabetes. */
  | "other"
  /** Neither. */
  | "unnamed";

/** The names' words, and a quick look that rules out most texts: the start of each name's longest word, or a short form. */
const prepared = new Map<string, Prepared>();
interface Prepared {
  all: string[][];
  /** Of the names Claude gathered: found only as they stand. */
  tight: string[][];
  /** The same for a bare list of words, where a disease is not told apart from its neighbours (`wordsOf`'s `bag`). */
  loose: string[][];
  maybe: RegExp;
}
function prepare(names: string[]) {
  const key = names.join("\u0001");
  let p = prepared.get(key);
  if (!p) {
    const own = names.filter((n) => !gathered.has(n));
    const words = (l: string[]) => [...new Set(l.flatMap(spellings))].map(wanted).filter((w) => w.length > 0);
    const all = words(own.length ? own : names);
    const tight = own.length ? words(names.filter((n) => gathered.has(n))) : [];
    const starts = [...all, ...tight].map((w) => [...w].map((x) => x.replace(/^~|^type(?=[a-e]$)/, "")).filter((x) => !CANCER_WORDS.has(x)).sort((a, b) => b.length - a.length)[0] ?? "").flatMap((x) => (MYELOID.has(x) ? ["myel"] : [x, ...BRITISH_PARTS.map(([us, uk]) => x.replace(us, uk))].map((y) => y.slice(0, 5))));
    const loose = all.map((l) => l.flatMap((w) => (w === "ttp" ? ["thrombotic", "thrombocytopenic"] : w === "~hypertension" ? ["hypertension"] : [w])));
    p = { all, tight, loose, maybe: new RegExp(starts.some((x) => !x) ? "" : [...new Set(starts), ...ACRONYMS.filter(([, full]) => starts.some((x) => full.toLowerCase().includes(x))).map(([re]) => re.source)].join("|"), "i") };
    if (prepared.size > 200) prepared.clear();
    prepared.set(key, p);
  }
  return p;
}

/** Whether a text names one of the names: all the words of the name close together, in any order, in any spelling. */
export function naming(names: string[], text: string): Naming {
  const { all, tight, maybe } = prepare(names);
  // Accented letters are evened out below, so such texts are always read.
  if (!maybe.test(text) && !/[\u00c0-\u024f]/.test(text)) return "unnamed";
  const have = wordsOf(text);
  if (all.some((w) => near(w, have)) || tight.some((w) => stands(w, have))) return "named";
  if (all.some((w) => otherTypes(w).some((o) => near(o, have)))) return "other";
  // The first letters are enough: "non-tuberculous" is not tuberculosis.
  const denied = (w: string) => have.some((h) => h.startsWith("~") && !w.startsWith("~") && w.slice(0, 8) === h.slice(1, 9));
  // Asked for "non-small cell", a text on small cell only is the other one.
  const plainOnly = (w: string) => w.startsWith("~") && have.includes(w.slice(1)) && !have.includes(w);
  return all.some((words) => words.some((w) => denied(w) || plainOnly(w))) ? "other" : "unnamed";
}

/** The names a search of a catalogue looks for: all of the disease's, set by the server (`withAllNames`), else the one typed. */
export const queryNames = (q: { condition: string; names?: string[] }): string[] => (q.names?.length ? q.names : q.condition ? [q.condition] : []);

/**
 * Whether a text kept as its distinct words, in their order (`textWords`), names the disease: the words side by side, at most one
 * other between them, because the commas and full stops that kept two diseases apart are gone.
 */
export function namedInWords(names: string[], words: string): boolean {
  const { all, tight, maybe } = prepare(names);
  if (!maybe.test(words) && !/[\u00c0-\u024f]/.test(words)) return false;
  const have = wordsOf(words);
  return all.some((w) => near(w, have, 1)) || tight.some((w) => stands(w, have));
}

/** Every word of one of the names in any of its spellings (stop words aside) is somewhere in `text`, which may be a bare list of words: a weak match, the words may belong to different things. */
export function allWordsIn(query: string | string[], text: string): boolean {
  const { loose, maybe } = prepare([query].flat());
  if (!maybe.test(text) && !/[\u00c0-\u024f]/.test(text)) return false;
  const have = new Set(wordsOf(text, true));
  const cancer = [...CANCER_WORDS].some((w) => have.has(w));
  return loose.some((want) => want.every((w) => have.has(w) || (CANCER_WORDS.has(w) && cancer)));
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
/** What Claude gathered of a disease beside its names (`learned-names.ts` sets the source): the server only. */
export interface Beside {
  /** ICD-10 categories that hold this disease and nothing else. */
  icd10: string[];
  french: string[];
  dutch: string[];
}
const NOTHING: Beside = { icd10: [], french: [], dutch: [] };
/** `has`: a name only Claude gave. It counts in a text as it stands, word beside word: with words between, "pulmonary embolism in cancer" would be pulmonary cancer. */
export const gathered: { of: (names: string[]) => Beside; has: (name: string) => boolean } = { of: () => NOTHING, has: () => false };
/** French and Dutch names as words to look for, without the small ones between them. */
const foreignWords = (names: string[]): string[][] =>
  names.map((n) => evenName(n.replace(/['’]/g, " ")).split(" ").filter((w) => w.length > 1 && !/^(?:de|du|des|la|le|les|et|en|au|aux|une?|van|het|een|der|met)$/.test(w))).filter((w) => w.length > 0);
/** The team's words with the gathered names that are not among them. */
export const withForeign = (team: string[][], names: string[]): string[][] => [...team, ...foreignWords(names).filter((w) => !team.some((t) => t.every((x) => w.includes(x))))];
/** More of them for the biobanks' collections, which often name their diseases by code only. */
const COLLECTION_ICD: [RegExp, string[]][] = [
  [/\b(kidney|renal) (cancer|carcinoma)|\brenal cell carcinoma/i, ["C64"]],
  [/\bliver cancer/i, ["C22"]],
  [/\bhepatocellular carcinoma/i, ["C22.0"]],
  [/\bo?esophageal (cancer|carcinoma)/i, ["C15"]],
  [/^(essential |arterial )?hypertension$/i, ["I10"]],
  [/\bischa?emic heart disease|\bcoronary (heart|artery) disease/i, ["I20", "I21", "I22", "I24", "I25"]],
  [/\bmyocardial infarction/i, ["I21", "I22"]],
  [/\batrial fibrillation/i, ["I48"]],
  [/\bchronic obstructive pulmonary disease/i, ["J44"]],
  [/^asthma$/i, ["J45"]],
  [/\batopic dermatitis/i, ["L20"]],
  [/^psoriasis$/i, ["L40"]],
  [/\bsystemic lupus/i, ["M32"]],
  [/\bchronic kidney disease/i, ["N18"]],
  [/^tuberculosis$/i, ["A15", "A16", "A17", "A18", "A19"]],
  [/^hiv( infection)?$/i, ["B20", "B21", "B22", "B23", "B24"]],
  [/^hepatitis b$/i, ["B16", "B18.0", "B18.1"]],
  [/^hepatitis c$/i, ["B17.1", "B18.2"]],
  [/\bimmune thrombocytopenia/i, ["D69.3"]],
  [/^epilepsy$/i, ["G40"]],
];
export function collectionIcd(names: string[]): string[] {
  const own = once("collection", names, () => [...new Set([...teamIcd(names), ...COLLECTION_ICD.filter(([re]) => names.some((n) => re.test(n.trim()))).flatMap(([, codes]) => codes)])]);
  return own.length ? own : gathered.of(names).icd10;
}
/** Whether a study's ICD-10 code is one of the categories or a part of it ("C81.1" for C81). A block such as "C81-C96" (all blood cancers) names none of them. */
export const hasIcd = (codes: string[], categories: string[]) => codes.some((c) => categories.some((p) => c === p || (c.startsWith(p.includes(".") ? p : `${p}.`) && !c.includes("-"))));
/** Asked for every record of a copy, so each search's answer is kept. */
const keptCodes = new Map<string, string[]>();
function once(kind: string, names: string[], find: () => string[]): string[] {
  const key = `${kind}|${names.join("|")}`;
  let codes = keptCodes.get(key);
  if (!codes) {
    codes = find();
    if (keptCodes.size > 200) keptCodes.clear();
    keptCodes.set(key, codes);
  }
  return codes;
}
const teamIcd = (names: string[]) => once("condition", names, () => (names.some((n) => /\bsmall[- ]cell\b/i.test(n)) ? [] : CONDITION_ICD.filter(([re]) => names.some((n) => re.test(n.trim()))).flatMap(([, codes]) => codes)));
/** The team's codes for the disease, else those gathered for it. */
export function conditionIcd(condition: string | string[]): string[] {
  const names = [condition].flat();
  const own = teamIcd(names);
  return own.length ? own : gathered.of(names).icd10;
}
