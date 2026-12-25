/**
 * How many people a paper studied, read from its own title and abstract (pure, unit-tested; no AI). PubMed has no field
 * for it. A number counts only where the text says that so many people were included, enrolled, analysed ...; parts of
 * them ("31 patients (12%)", "7 of 31 patients"), earlier work and numbers that compete with each other do not. When
 * the text does not give one clear number, there is none: nothing is added up or guessed.
 */
export interface PeopleCount {
  /** Without healthy or control participants. One number, or one per group when the text counts them side by side ("328 patients with CD and 150 with UC"); never added up. */
  counts: number[];
  /** The words of the abstract the numbers stand in. */
  said: string;
}

const UNITS: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19 };
const TENS: Record<string, number> = { twenty: 20, thirty: 30, forty: 40, fourty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
const WORD = `(?:${[...Object.keys(TENS), ...Object.keys(UNITS)].join("|")}|hundred|thousand)`;
/** "304", "1,234", "1 234", "forty-two", "three hundred and two"; never a decimal, a percentage or a part of a code. */
const NUM = `(?:(?<![\\w.,/–-])\\d{1,3}(?:[,  ]\\d{3})+(?![\\w%]|[.,]\\d)|(?<![\\w.,/–-])\\d+(?![\\w%]|[.,]\\d)|(?<![\\d.] |[\\p{L}\\d][-–])\\b${WORD}(?:(?:[- ]| and )${WORD})*\\b)`;

/** The value of a number in figures or words; null when it is none. */
export function numberOf(text: string): number | null {
  if (/^\d/.test(text)) return Number(text.replace(/\D/g, ""));
  let all = 0;
  let part = 0;
  for (const w of text.toLowerCase().split(/[\s-]+/)) {
    if (w === "and") continue;
    if (w === "hundred") part = (part || 1) * 100;
    else if (w === "thousand") {
      all += (part || 1) * 1000;
      part = 0;
    } else if (w in UNITS || w in TENS) part += UNITS[w] ?? TENS[w];
    else return null;
  }
  return all + part || null;
}

const NOUN = "(?:patients?|participants?|subjects|individuals|adults|children|adolescents|adolescent|people|persons|women|men|infants|neonates|newborns|volunteers|respondents|probands|beneficiaries|survivors|veterans|mothers|cases)";
const NAMES_PEOPLE = new RegExp(`\\b${NOUN}\\b`, "i");
/** Words that may stand between a number and the people it counts ("304 consecutive adult UC patients"). */
const STOPS = "of|with|were|was|and|or|to|had|have|in|from|at|by|for|on|per|the|than|years?|months?|weeks?|days?|hours?|minutes|mg|kg|ml|centers?|centres?|hospitals?|sites?|countries|studies|trials|cohorts?|groups?|arms?|controls?|samples?|biopsies|specimens|lesions|times?|age|aged|vs|versus|who|that|mice|rats|items?|doses?|cycles?|different|other|deaths|events|questions|out|reports?|about|pairs";
const BETWEEN = `(?:(?!(?:${STOPS})\\b|\\d+[,\\s])[\\p{L}\\d][\\p{L}\\d'’/+–-]*(?:\\s*\\([^()]{1,30}\\))?,?\\s+){0,7}?`;
const PEOPLE = new RegExp(`(${NUM})\\s+(${BETWEEN})(${NOUN})\\b(?![-\\s](?:years?|days?|months?|samples|visits|level|reported)\\b)`, "giu");
/** "patients (n = 304)", "participants [N=52]". */
const IN_BRACKETS_ONE = new RegExp(`\\b(${NOUN})\\b((?:\\s+[\\p{L}\\d'’/-]+){0,6})\\s*[([]\\s*n\\s*=\\s*(\\d[\\d,  ]*)(?=\\s*[)\\];,])`, "iu");
/** The next group beside the first: "... and 150 patients with UC", ", and 40 healthy controls", " versus 32 controls". */
const NEXT_GROUP = new RegExp(`^((?:(?!\\b(?:were|was|had|have|received|showed)\\b)[^.;:\\d()]|\\([^()]*\\)){0,80}?)(?:,|\\band\\b|,? and|\\bor\\b|\\bversus\\b|\\bvs\\.?|\\bas well as\\b|\\bcompared (?:with|to)\\b|\\bplus\\b)\\s+(?:in\\s+|with\\s+)?(${NUM})\\s+(${BETWEEN})(${NOUN}|(?:healthy |matched |[\\p{L}-]+ ){0,3}controls?)\\b(?!\\s*[([]\\s*\\d+(?:[.,·]\\d+)?\\s*%\\s*[)\\];,])`, "iu");
/** "627 CD and 546 UC patients", "16 PD, 11 PDD and 16 DLB patients": numbers before one noun. */
const PAIR = new RegExp(`((?:${NUM}(?:\\s+(?!(?:${STOPS})\\b)\\p{L}[\\p{L}\\d+-]*){0,4},\\s+)*)(${NUM})\\s+(${BETWEEN}),?\\s*(?:and|or|versus|vs\\.?)\\s+(${NUM})\\s+(${BETWEEN})(${NOUN})\\b(?![-\\s](?:years?|days?|months?|samples|visits)\\b)`, "giu");
/** Controls beside the patients: not counted. */
const CONTROL = /\b(?:controls?(?!led| trial)|HCs?|CTRL|matched|volunteers? and healthy|healthy|unaffected|non-?(?:diabetic|asthmatic)s?|general population|comparators?)\b/i;
/** A second group given without a noun ("and 10 who did not", "and 11,878 in the other group"): the first number is not all. */
const REST = new RegExp(`(?:\\band|\\bor|,|\\bversus|\\bvs\\.?)\\s+(?:in\\s+|all\\s+|the\\s+|another\\s+)?${NUM}(?:,|\\s+(?:in|with|without|who|did|from|on|to|at|of|had|assigned|${NOUN})\\b)`, "iu");

const STRONG = "included|enrolled|recruited|randomi[sz]ed|randomly (?:assigned|allocated)|analy[sz]ed|evaluated|studied|assessed|examined|registered|reviewed|investigated|surveyed|interviewed|evaluable|considered|entered";
const LY = "(?:\\w+ly\\s+|then\\s+|also\\s+|therefore\\s+)*";
const CLAUSE = "(?:[^.;:()]|\\.\\d|\\([^()]*\\)){0,150}?";
const AFTER = new RegExp(`^${CLAUSE}\\b(?:(?:were|was|are|have been|had been)\\s+${LY}(?:${STRONG})|participated|consented|took part|entered (?:the|this)|(?:completed|answered|responded to|filled (?:in|out)) (?:the|our|this|an?)\\s+(?:\\w+\\s+){0,2}(?:survey|questionnaire|study|trial))\\b`, "iu");
const AFTER_WEAK = new RegExp(`^${CLAUSE}\\b(?:(?:were|was)\\s+${LY}(?:identified|treated|followed(?:[- ]up)?|selected|available|tested|collected|used|found|retrieved)|received|underwent|completed|had|were)\\b`, "iu");
const FILL = "(?:\\s+(?:a|the|data|from|of|on|information|total|all|our|for|in|an|overall|sample|cohort|group|consecutive|patients|participants|medical|clinical|records|charts))*\\s*";
const BEFORE = new RegExp(`\\b(?:(?:${STRONG})|includes?|including|enrol(?:l)?s?|enrol(?:l)?ing|recruits|compris(?:ed|es|ing)(?: of)?|consist(?:ed|s|ing) of|involv(?:ed|ing|es)|recruiting|evaluating|(?:we|to|this study) (?:analy[sz]e|evaluate|study|include|assess|investigate|review)|(?:review|analysis|study|trial|survey|evaluation|assessment) (?:of|in|on|with|among|involving)|data (?:from|of|on|for)|(?:records|charts|files) (?:of|from)|cohorts? (?:of|with)|samples? (?:of|size (?:was|of))|series of|population (?:of|comprised|consisted of|was)|registry of|database of|there (?:were|are)|(?:performed|conducted|carried out) (?:in|on|with|among))${FILL}$`, "iu");
const BEFORE_WEAK = new RegExp(`\\b(?:in|among|from|for|results for|of|with)${FILL}$`, "iu");
const TOTAL = /\b(?:(?:a|in|the|an overall)\s+(?:grand\s+)?total(?:\s+(?:number|population|cohort|sample|study population))?(?:\s+(?:of|was|were))?|overall|altogether|in all)\s*,?\s*(?:of\s+)?(?:we\s+(?:\w+\s+){1,2}|(?:data|records|results)\s+(?:of|from)\s+|(?:the\s+)?(?:study|trial|cohort)\s+(?:included|enrolled|comprised)\s+)?$/iu;
/** A share of a larger number: "31 patients (12%)", "7 (24%) patients", "27/40 patients". */
const PART = /^[^.;,()]{0,60}[([]\s*(?:n\s*=\s*\d+[,;]\s*)?(?:~|≈)?\s*\d+(?:[.,·]\d+)?\s*%\s*[)\];,]|^[^.;,()]{0,40}[([]\s*\d+\s*\/\s*\d+/u;
const SHARE = new RegExp(`(?:${NUM}|%|\\b(?:most|majority|half|thirds?|quarter|proportion|percentage|rest|none|some|many|each|any|subset|subgroup|number))\\s*(?:[([][^)\\]]*[)\\]]\\s*)?(?:(?:patients|participants|subjects|cases)\\s+)?(?:out\\s+)?of\\s+(?:the|these|those|all|our|total)?\\s*$`, "iu");
const NOT_ALL_BEFORE = /(?:[<>≥≤~±=/]\s*|\b(?:at least|more than|less than|fewer than|greater than|over|under|up to|nearly|almost|around|about|approximately|every|per|each|phase|week|weeks|month|day|type|stage|grade|age|aged|between|remaining|additional|further|another|only|extra|first|last|than|other|which|whom|these|those|one in|1 in|two in|matched|subset of|subgroup of|a median of|median|mean|to)\s*)$/iu;
/** Not this study's people. */
const EARLIER = /\b(?:(?:previous|earlier)(?:ly)? (?:stud|report|publish|trial|cohort)\w*|prior (?:study|studies|work|reports?)|worldwide|globally|affects?|estimated (?:number|to)|will (?:be|include|enrol|recruit)|to be (?:enrolled|recruited|included)|planned|per (?:100|1,?000)|sample size (?:calculation|of|was)|power calculation|replicated|simulated|synthetic|(?:each|either|per) (?:group|arm|cohort)|(?:top|bottom|highest|lowest) (?:quartile|tertile|quintile|decile)|mice|rats|literature|meta-analys\w+|would|statistical power|% power|studies (?:with|including|involving|comprising))\b/i;
/** What happened to some of them: "diagnosed in 6,396 men". */
const HAPPENED_TO = /^(?:[^.;:]|\.\d){0,90}?\b(?:sustained|developed|died|experienced|relapsed|progressed|discontinued|dropped out|withdrew|switched|reported|achieved|responded|refused|declined|showed|presented with|suffered|tested positive|were lost)\b/i;
/** "63 UC (mean age 49.9), 63 CD ...": a group before this one that has no noun of its own. */
const UNREAD = new RegExp(`${NUM}\\s+(?!(?:January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Aug|Sept?|Oct|Nov|Dec|${STOPS}|${NOUN})\\b)[\\p{L}-]+(?:\\s*\\([^()]*\\))?,\\s*$`, "iu");
/** A later look at some of them. */
const AGAIN = /^[^.;,]{0,40}\b(?:re-?(?:evaluated|examined|assessed|biopsied|treated|tested)|with (?:available|paired|complete|evaluable)|in (?:remission|the (?:control|placebo|intervention) (?:group|arm)))\b/i;
const HAPPENED = /\b(?:diagnosed|detected|observed|occurred|found|reported|developed|seen|present|achieved|noted|recorded|documented|obtained a \w+|identified|confirmed|required|positive)\s+(?:in|among|for|by)\s+(?:the\s+)?$/i;
/** Those looked at before the study's own people were chosen. */
const LOOKED_AT = /^[^.;]{0,140}?\b(?:were|was)\s+(?:\w+ly\s+)?(?:screened|invited|approached|contacted|assessed for eligibility)\b/i;
const CHOSEN = new RegExp(`^[^.;]{0,160}?[,;]\\s*(?:(?:and\\s+|only\\s+|the\\s+)?(${NUM})\\s+(?!pairs|eyes|lesions|samples|visits|cycles|procedures)(?:[^.;]|\\.\\d){0,140}?\\b(?:(?:met|fulfilled|satisfied) (?:the |our |all )?(?:inclusion|eligibility|selection|study|entry)|(?:were|was) (?:\\w+ly )?(?:included|enrolled|randomi[sz]ed|analy[sz]ed|selected)|participated|responded|consented|agreed|took part|completed (?:the|a|our) (?:survey|questionnaire)|had (?:complete|available|sufficient))\\b|we\\s+(?:focused|included|analy[sz]ed|studied|enrolled|selected|identified|recruited|found)\\b[^.;\\d]{0,40}(${NUM})\\s)`, "iu");
/** Another set of people beside the first one: a number for one of them is not the paper's. */
const SECOND = /\b(?:validation|replication|external|independent|discovery|derivation|training|test(?:ing)?|second)\s+(?:\w+\s+)?(?:cohorts?|sets?|samples?|population|data ?sets?)\b|\b(?:externally|independently) validated\b|\bexternal(?:ly)? validat/i;

/** The text of an abstract: a sentence per line, without the sections that speak of others' work. */
export const abstractParts = (xml: string): string[] => {
  const parts = [...xml.matchAll(/<AbstractText\b([^>]*)>([\s\S]*?)<\/AbstractText>/g)].map((m) => ({ label: /Label="([^"]*)"/.exec(m[1])?.[1] ?? "", text: m[2] }));
  return parts.filter((p) => !/background|introduction|conclusion|discussion|interpretation|importance|context|rationale|relevance|registration|funding/i.test(p.label) || /method|result|patients|finding/i.test(p.label)).map((p) => p.text);
};
const ABBREVIATED = /(?:\b(?:vs|e\.g|i\.e|al|approx|no|dr|st|fig|resp|ca)|\b\p{Lu})\.$/iu;
export function sentences(text: string): string[] {
  const out: string[] = [];
  for (const piece of text.replace(/\b(Background|Objectives?|Aims?|Purpose|Methods|Materials|Results|Findings|Conclusions?)(?=\p{Lu}\p{Ll}|\d)/gu, "$1: ").replace(/\s+/g, " ").split(/(?<=[\p{L}\d)\]%"”][.!?])\s*(?=\p{Lu}[\p{L}\s-]|\s\d|[([“"]\p{Lu})/u)) {
    if (out.length && ABBREVIATED.test(out[out.length - 1])) out[out.length - 1] += ` ${piece}`;
    else out.push(piece.trim());
  }
  return out;
}

/** "Of 503 patients, ...", "Among the 90 participants ...": the study's people, then a part of them. */
const OF = /(?:(?:^|[.,:]\s*)(?:of|among)\s+(?:the\s+|all\s+)?|\bpopulation of\s+)$/i;

interface Hit {
  /** Its sentence, and the part of it between semicolons. */
  line?: string;
  semi?: number;
  /** Where in the sentence. */
  at: number;
  counts: number[];
  /** A number of people the text gives, but not the study's own (screened, a share, "more than ..."): only compared with. */
  aside?: boolean;
  /** 3: called the total; 2: included, enrolled, analysed ...; 1: "in 57 patients", "76 patients received"; 0: only mentioned. */
  rank: number;
  said: string;
}
const cut = (text: string, at: number, len: number) => {
  const s = text.replace(/\.{2,}$/, ".");
  if (s.length <= 240) return s;
  const from = at < 110 ? 0 : s.lastIndexOf(" ", at - 90) + 1;
  const to = s.indexOf(" ", Math.min(s.length, at + len + 110));
  return `${from ? "… " : ""}${s.slice(from, to < 0 ? undefined : to).trim()}${to < 0 ? "" : " …"}`;
};

function hitsIn(s: string): Hit[] {
  const out: Hit[] = [];
  if (s.length > 1500 || !NAMES_PEOPLE.test(s) || !/\d|hundred|teen|ty\b|\b(?:two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\b/i.test(s)) return out;
  const add = (counts: (number | null)[], at: number, len: number, skip = 0) => {
    const list = counts.filter((n): n is number => !!n);
    if (list.length !== counts.length) return;
    const before = s.slice(0, at);
    const after = s.slice(at + len);
    const said = cut(s, at, len);
    if (EARLIER.test(s) || /^\s*(?:were|was|are|would be)\s+eligible\b/i.test(after) || /^\s*screened\b/i.test(after) || LOOKED_AT.test(after) || UNREAD.test(before) || /\b(?:screened|invited)\b/i.test(s.slice(at, at + len))) return;
    const alone = after.replace(/\([^()]*\)|\[[^\][]*\]/g, " ");
    const kept = CHOSEN.exec(alone);
    // "93 patients for A, and 42 patients for B were enrolled": two groups, not the second chosen from the first.
    const twoGroups = kept && !OF.test(before) && new RegExp(`${kept[1] ?? kept[2]}\\s+${BETWEEN}${NOUN}\\b`, "iu").test(alone);
    if (twoGroups) return void out.push({ at, counts: list, rank: 0, said });
    if (kept) return void out.push({ at, counts: [numberOf(kept[1] ?? kept[2])!], rank: 2, said });
    const total = TOTAL.test(before);
    if (!total && (NOT_ALL_BEFORE.test(before) || SHARE.test(before) || HAPPENED.test(before) || AGAIN.test(after))) return void out.push({ at, counts: list, rank: 0, said, aside: /[<>≥≤~±=/]\s*$/.test(before) });
    if (!skip && PART.test(after)) return void out.push({ at, counts: list, rank: 0, said });
    // Another group follows that could not be read: the number is not all of them.
    const rank = !OF.test(before) && REST.test(alone.slice(0, 220).split(/[:;]|\bincluding\b|\bof (?:whom|which|these)\b/i)[0]) ? 0 : HAPPENED_TO.test(after) && !AFTER.test(HAPPENED_TO.exec(after)![0]) && !BEFORE.test(before) && !OF.test(before) ? 0 : total ? 3 : /\balso\b/i.test(before) ? 0 : AFTER.test(after) || BEFORE.test(before) ? 2 : AFTER_WEAK.test(after) || BEFORE_WEAK.test(before) ? 1 : 0;
    out.push({ at, counts: list, rank, said });
  };
  const used: [number, number][] = [];
  for (const m of s.matchAll(PAIR)) {
    // "One hundred and sixty-one children" is one number.
    if (!m[1] && new RegExp(`^${NUM}`, "iu").exec(s.slice(m.index))![0].length > m[2].length) continue;
    const listed = [...m[1].matchAll(new RegExp(`(${NUM})([^,]*)`, "giu"))].map((x) => ({ n: numberOf(x[1]), who: x[2] }));
    const people = [...listed, { n: numberOf(m[2]), who: m[3] }, { n: numberOf(m[4]), who: m[5] }].filter((x) => !CONTROL.test(x.who));
    if (people.length) add(people.map((x) => x.n), m.index, m[0].length);
    used.push([m.index, m.index + m[0].length]);
  }
  for (const m of s.matchAll(PEOPLE)) {
    if (used.some(([a, b]) => m.index >= a && m.index < b)) continue;
    // Healthy people beside the patients are left out, whichever comes first.
    const counts = [CONTROL.test(m[2]) ? null : numberOf(m[1])];
    let end = m.index + m[0].length;
    // "Of the 269 patients, 72 patients ...": the second is a part of the first.
    const partOf = OF.test(s.slice(0, m.index));
    for (let g = partOf ? null : NEXT_GROUP.exec(s.slice(end)); g && counts.length < 5; g = NEXT_GROUP.exec(s.slice(end))) {
      // "A total of 76 subjects, 38 patients and 38 volunteers": the parts of the total.
      if (!g[1].trim() && /^\s*,/.test(g[0]) && TOTAL.test(s.slice(0, m.index))) break;
      if (!CONTROL.test(g[3] + g[4])) counts.push(numberOf(g[2]));
      end += g[0].length;
      used.push([m.index, end]);
    }
    const people = counts.filter((n) => n !== null);
    if (people.length) add(people, m.index, end - m.index);
  }
  // "patients with ATTR (n = 204) and HCM (n = 78)": every group of the sentence, unless it gives their total in words.
  const first = IN_BRACKETS_ONE.exec(s);
  if (first && !out.length) {
    const all = [...s.matchAll(/\bn\s*=\s*(\d[\d,  ]*)(?=\s*[)\];,])/giu)];
    const last = all[all.length - 1];
    const shut = s.slice(last.index).search(/[)\]]/) < 0 ? -1 : last.index + s.slice(last.index).search(/[)\]]/);
    // The words since the group before say who they are.
    const people = all.filter((m, k) => !CONTROL.test(s.slice(k ? all[k - 1].index + all[k - 1][0].length : 0, m.index)));
    // "Healthy men (n = 34) and women (n = 21)": without the word, it is not clear that the others are patients.
    if (people.length && (people.length === all.length || /patient|with\b/i.test(s.slice(0, people[0].index)))) add(people.map((m) => numberOf(m[1])), first.index, (shut < 0 ? s.length : shut + 1) - first.index, 1);
  }
  for (const h of out) {
    h.line = s;
    h.semi = s.slice(0, h.at).replace(/\([^()]*\)|\[[^\][]*\]/g, "").split(";").length;
  }
  return out.sort((a, b) => a.at - b.at);
}

const largest = (h: Hit) => Math.max(...h.counts);
/** The people a paper studied, or null when its title and abstract do not give it clearly. */
export function peopleIn(title: string, parts: string[]): PeopleCount | null {
  const hits = [...hitsIn(title), ...parts.flatMap(sentences).flatMap(hitsIn)];
  const best = Math.max(0, ...hits.map((h) => h.rank));
  if (!best) return null;
  let found = hits.find((h) => h.rank === best)!;
  // Later analyses look at some of them ("expression was studied in 22 individuals"): the larger number before is the study's.
  const before = hits.slice(0, hits.indexOf(found)).find((h) => h.rank && largest(h) > largest(found));
  if (before && best < 3) found = before;
  // A larger number elsewhere in the text: it is not clear which one is the study's.
  if (hits.some((h) => !h.aside && largest(h) > found.counts.reduce((a, b) => a + b, 0))) return null;
  if (found.rank < 3 && SECOND.test(parts.join(" "))) return null;
  // "487 patients were enrolled in DELTA 1; 473 patients were enrolled in DELTA 2": neither is all of them.
  if (hits.some((h) => h !== found && h.line === found.line && h.rank >= 2 && h.semi !== found.semi && largest(h) * 2 > largest(found))) return null;
  // A mere mention counts only when it is the first number of people the text gives.
  if (found.rank === 1 && (hits.find((h) => !h.aside) !== found || largest(found) < 10)) return null;
  return { counts: found.counts, said: found.said };
}
