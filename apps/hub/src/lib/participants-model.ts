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
  /** What each number counts, when it is not people (Claude's reading only). */
  units?: CountUnit[];
  /** The numbers are targets: a design or protocol paper (Claude's reading only). */
  planned?: true;
}
export type CountUnit = "people" | "pregnancies" | "samples" | "families";

const UNITS: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19 };
const TENS: Record<string, number> = { twenty: 20, thirty: 30, forty: 40, fourty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
const WORD = `(?:${[...Object.keys(TENS), ...Object.keys(UNITS)].join("|")}|hundred|thousand)`;
/** "304", "1,234", "1 234", "forty-two", "three hundred and two"; never a decimal, a percentage or a part of a code. */
const NUM = `(?:(?<![\\w.,/–-])\\d{1,3}(?:[,  ]\\d{3})+(?![\\w%]|[.,]\\d)|(?<![\\w.,/–-])\\d+(?![\\w%]|[.,]\\d)|(?<![\\d.] |[\\p{L}\\d][-–])\\b${WORD}(?:(?:[- ]| and )${WORD})*\\b)`;

/** Every whole number a text holds, in figures or words. */
export function numbersIn(text: string): number[] {
  const figures = [...text.matchAll(/\d{1,3}(?:[,.·'\s]\d{3})+(?!\d)|\d+/gu)].flatMap((m) => [Number(m[0].replace(/\D/g, "")), ...(m[0].match(/\d+/g) ?? []).map(Number)]);
  const words = [...text.matchAll(new RegExp(`(?<![\\p{L}])${WORD}(?:(?:[-\\s]+(?:and\\s+)?)${WORD})*(?![\\p{L}])`, "giu"))].flatMap((m) => [numberOf(m[0]), ...m[0].split(/\s+(?:and\s+)?/).map(numberOf)]);
  return [...figures, ...words.filter((n): n is number => n !== null)];
}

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

const NOUN = "(?:patients?|participants?|subjects|individuals|adults|children|adolescents|adolescent|people|persons|women|men|infants|neonates|newborns|volunteers|respondents|probands|beneficiaries|survivors|veterans|mothers|donors|students|physicians|clinicians|recipients|carriers|workers|miners|veterans|residents|users|smokers|females|males|girls|boys|cases)";
const NAMES_PEOPLE = new RegExp(`\\b${NOUN}\\b`, "i");
/** Words that may stand between a number and the people it counts ("304 consecutive adult UC patients"). */
const STOPS = "of|with|were|was|and|or|to|had|have|in|from|at|by|for|on|per|the|than|years?|months?|weeks?|days?|hours?|minutes|mg|kg|ml|centers?|centres?|hospitals?|sites?|countries|studies|trials|cohorts?|groups?|arms?|controls?|samples?|biopsies|specimens|lesions|times?|age|aged|vs|versus|who|that|mice|rats|items?|doses?|cycles?|different|other|deaths|events|questions|out|reports?|about|pairs|analys[ie]s|comparing|deaths?";
const BETWEEN = `(?:(?!(?:${STOPS})\\b|\\d+[,\\s])[\\p{L}\\d][\\p{L}\\d'’/+–-]*(?:\\s*\\([^()]{1,30}\\))?,?\\s+){0,7}?`;
const PEOPLE = new RegExp(`(${NUM})\\s+(${BETWEEN})(${NOUN})\\b(?![-\\s](?:years?|days?|months?|samples|visits|level|reported)\\b)`, "giu");
/** "patients (n = 304)", "participants [N=52]". */
const IN_BRACKETS_ONE = new RegExp(`\\b(${NOUN})\\b((?:\\s+[\\p{L}\\d'’/-]+){0,6})\\s*[([]\\s*n\\s*=\\s*(\\d[\\d,  ]*)(?=\\s*[)\\];,])`, "iu");
/** The next group beside the first: "... and 150 patients with UC", ", and 40 healthy controls", " versus 32 controls". */
const NEXT_GROUP = new RegExp(`^((?:(?!\\b(?:were|was|had|have|received|showed)\\b)[^.;:\\d()]|\\([^()]*\\)){0,80}?)(?:,|\\band\\b|,? and|\\bor\\b|\\bversus\\b|\\bvs\\.?|\\bas well as\\b|\\bcompared (?:with|to)\\b|\\bplus\\b)\\s+(?:in\\s+|with\\s+)?(${NUM})\\s+(${BETWEEN})(${NOUN}|(?:healthy |matched |[\\p{L}-]+ ){0,3}controls?)\\b(?!\\s*[([]\\s*\\d+(?:[.,·]\\d+)?\\s*%\\s*[)\\];,])`, "iu");
/** "627 CD and 546 UC patients", "16 PD, 11 PDD and 16 DLB patients": numbers before one noun. */
const PAIR = new RegExp(`((?:(?!(?:19|20)\\d\\d,)${NUM}(?:\\s+(?!(?:${STOPS})\\b)\\p{L}[\\p{L}\\d+-]*){0,4},\\s+)*)(${NUM})\\s+(${BETWEEN}),?\\s*(?:and|or|versus|vs\\.?)\\s+(${NUM})\\s+(${BETWEEN})(${NOUN})\\b(?![-\\s](?:years?|days?|months?|samples|visits)\\b)`, "giu");
/** Controls beside the patients: not counted. */
const CONTROL = /\b(?:controls?(?!led| trial)|HCs?|CTRL|matched|volunteers? and healthy|healthy|unaffected|non-?(?:diabetic|asthmatic)s?|general population|comparators?)\b/i;
/** A second group given without a noun ("and 10 who did not", "and 11,878 in the other group"): the first number is not all. */
const REST = new RegExp(`(?:\\band|\\bor|,|\\bversus|\\bvs\\.?|\\bcompared\\s+(?:to|with))\\s+(?:in\\s+|all\\s+|the\\s+|another\\s+)?(?!(?:19|20)\\d\\d\\b)${NUM}(?:,|\\s+(?:in|with|without|who|did|from|on|to|at|of(?!\\s+(?:them|whom|these|those|which))|had|assigned|${NOUN})\\b)`, "iu");

const STRONG = "included|enrolled|recruited|randomi[sz]ed|randomly (?:assigned|allocated)|analy[sz]ed|evaluated|studied|assessed|examined|registered|reviewed|investigated|surveyed|interviewed|evaluable|considered|entered";
const LY = "(?:\\w+ly\\s+|then\\s+|also\\s+|therefore\\s+)*";
const CLAUSE = "(?:[^.;:()]|\\.\\d|\\([^()]*\\)){0,280}?";
const AFTER = new RegExp(`^${CLAUSE}\\b(?:(?:were|was|are|have been|had been)\\s+${LY}(?:${STRONG})|participated|consented|took part|entered (?:the|this)|(?:completed|answered|responded to|filled (?:in|out)) (?:the|our|this|an?)\\s+(?:\\w+\\s+){0,2}(?:survey|questionnaire|study|trial))\\b`, "iu");
const AFTER_WEAK = new RegExp(`^${CLAUSE}\\b(?:(?:were|was)\\s+${LY}(?:identified|treated|followed(?:[- ]up)?|selected|available|tested|collected|used|found|retrieved)|received|underwent|completed|performed|wore|provided|started|had|were)\\b`, "iu");
const FILL = "(?:\\s+(?:a|the|data|from|of|on|information|total|all|our|for|in|an|overall|sample|cohort|group|consecutive|patients|participants|medical|clinical|records|charts))*\\s*";
const BEFORE = new RegExp(`\\b(?:(?:${STRONG})|includes?|including|enrol(?:l)?s?|enrol(?:l)?ing|recruits|compris(?:ed|es|ing)(?: of)?|consist(?:ed|s|ing) of|involv(?:ed|ing|es)|encompass(?:ed|es|ing)|recruiting|evaluating|(?:we|to|this study) (?:analy[sz]e|evaluate|study|include|assess|investigate|review)|(?:review|analysis|study|trial|survey|evaluation|assessment) (?:of|in|on|with|among|involving)|data (?:from|of|on|for)|(?:records|charts|files) (?:of|from)|cohorts? (?:of|with)|samples? (?:of|size (?:was|of))|series of|(?:population|sample|cohort)(?: [^.;:()]{0,60})? (?:of|comprised|consisted of|was|were)|registry of|database of|there (?:were|are)|(?:performed|conducted|carried out) (?:in|on|with|among))${FILL}$`, "iu");
const BEFORE_WEAK = new RegExp(`\\b(?:in|among|from|for|results for|of|with|using|to|identified|tested)${FILL}$`, "iu");
const TOTAL = /\b(?:(?:a|in|the|an overall)\s+(?:grand\s+)?total(?:\s+(?:number|population|cohort|sample|study population))?(?:\s+(?:of|was|were))?|overall|altogether|in all)\s*,?\s*(?:of\s+)?(?:we\s+(?:\w+\s+){1,2}|(?:data|records|results)\s+(?:of|from)\s+|(?:the\s+)?(?:study|trial|cohort)\s+(?:included|enrolled|comprised)\s+)?$/iu;
/** A share of a larger number: "31 patients (12%)", "7 (24%) patients", "27/40 patients". */
const PART = /^[^.;:,()\d]{0,60}[([]\s*(?:n\s*=\s*\d+[,;]\s*)?(?:~|≈)?\s*\d+(?:[.,·]\d+)?\s*%\s*[)\];,]|^[^.;,()]{0,40}[([]\s*\d+\s*\/\s*\d+/u;
const SHARE = new RegExp(`(?:${NUM}|%|\\b(?:most|majority|half|thirds?|quarter|proportion|percentage|rest|none|some|many|each|any|subset|subgroup|number))\\s*(?:[([][^)\\]]*[)\\]]\\s*)?(?:(?:patients|participants|subjects|cases)\\s+)?(?:out\\s+)?of\\s+(?:the|these|those|all|our|total)?\\s*$`, "iu");
const NOT_ALL_BEFORE = /(?:[<>≥≤~±=/]\s*|\b(?:at least|more than|less than|fewer than|greater than|over|under|up to|nearly|almost|around|about|approximately|every|per|each|phase|week|weeks|month|day|type|stage|grade|age|aged|between|remaining|additional|further|another|only|extra|first|last|than|other|(?<!\bin )which|(?<!\bin )whom|these|those|one in|1 in|two in|matched|subset of|subgroup of|a median of|median|mean|to)\s*)$/iu;
/** Not this study's people. */
const EARLIER = /\b(?:(?:previous|earlier)(?:ly)? (?:stud|report|publish|trial|cohort)\w*|prior (?:study|studies|work|reports?)|worldwide|globally|affects?|estimated (?:number|to (?:affect|have|occur|live|suffer))|aim(?:ed|s)? to (?:recruit|enrol\w*|include)|will (?:be|include|enrol|recruit)|to be (?:enrolled|recruited|included)|planned|per (?:100|1,?000)|sample size (?:calculation|of|was)|power calculation|replicated|simulated|synthetic|averted|modelled patients|(?:each|either|per) (?:group|arm|cohort)|(?:top|bottom|highest|lowest) (?:quartile|tertile|quintile|decile)|mice|rats|literature|meta-analys\w+|would|statistical power|% power|studies (?:with|including|involving|comprising))\b/i;
/** The people of a study named in brackets behind it: "the ENDEAVOR study (N=929)", "a cohort (N = 85 patients)", "N = 33 patients". */
const NAMED_N = new RegExp(`\\b(?:study|trial|cohort|sample|population|survey)\\b[^.;()]{0,60}\\(\\s*n\\s*=\\s*(\\d[\\d,  ]*)(?:\\s+${NOUN})?\\s*\\)|\\bn\\s*=\\s*(\\d[\\d,  ]*)\\s+${NOUN}\\b`, "iu");
/** A larger pool the study's people were taken from. */
const POOL = /\b(?:drawn|selected|taken|chosen|sampled|derived)\s+(?:from|within|out of)\s+(?:a|an|the|our)\s+[^.;,]{0,60}\b(?:cohort|registry|database|population|sample|pool|series)\s+of\s+$/i;
/** Who the people are, right behind them: "96 patients [male:female 1.5:1; median age 65 years]". */
const DESCRIBED = /^[^.;,]{0,80}?[([][^)\]]*\b(?:male|female|men|women|median age|mean age|aged)\b/i;

/** Whether the numbers that follow add up to it: "85 patients, 54 men (63.5%) and 31 women (36.5%)". Then it is the whole. */
export function addsUp(n: number, after: string): boolean {
  const list = [...after.replace(/\d+(?:[.,·]\d+)?\s*%/g, " ").replace(/\d+[.·]\d+/g, " ").matchAll(new RegExp(NUM, "giu"))].slice(0, 12).map((m) => numberOf(m[0]) ?? 0);
  return n >= 6 && list.some((_, i) => {
    let sum = 0;
    for (let k = i; k < Math.min(list.length, i + 6); k++) {
      sum += list[k];
      if (k > i && sum === n && list.slice(i, k + 1).every((x) => x > 0)) return true;
    }
    return false;
  });
}

/** Groups told one after the other in the same words: "353 patients were assigned to receive A and 356 to receive B", "four subjects received A, five received B, and two received placebo". */
const SAME_WORDS: [first: RegExp, next: string][] = [
  [/^\s+(?:were|was)\s+(?:randomly\s+)?(?:assigned|allocated|randomi[sz]ed)\s+to\b/i, "(?:were\\s+(?:assigned|allocated|randomi[sz]ed)\\s+)?to"],
  [/^\s+received\b/i, "received"],
  [/^\s+had\b/i, "had"],
  [/^\s+at\b/i, "at"],
  [/^[^.;,]{0,60}\bin the\s+[^.;,]{0,40}\b(?:group|arm|cohort)\b/i, "in the"],
];
function toldInTurn(after: string): { counts: number[]; end: number } | null {
  const form = SAME_WORDS.find(([first]) => first.test(after));
  if (!form) return null;
  const next = new RegExp(`^(?:[^.;\\d]|(?<=[\\p{L}\\d-])\\d|\\d+(?:[.·]\\d+)?\\s*(?:%|mg|g|µg|μg|kg|mL|ml|weeks?|days?|months?|years?)|\\([^()]*\\)){0,140}?(?:,\\s+and|,|\\band)\\s+(${NUM})\\s+${form[1]}\\b`, "iu");
  const counts: number[] = [];
  let end = 0;
  for (let m = next.exec(after); m && counts.length < 5; m = next.exec(after.slice(end))) {
    const n = numberOf(m[1]);
    if (!n) return null;
    counts.push(n);
    end += m[0].length;
  }
  return counts.length ? { counts, end } : null;
}
/** What happened to some of them: "diagnosed in 6,396 men". */
const HAPPENED_TO = /^(?:[^.;:]|\.\d){0,90}?\b(?:sustained|developed|died|experienced|relapsed|progressed|discontinued|dropped out|withdrew|switched|reported|achieved|responded|refused|declined|showed|presented with|suffered|tested positive|were lost)\b/i;
/** "63 UC (mean age 49.9), 63 CD ...": a group before this one that has no noun of its own. */
const UNREAD = new RegExp(`${NUM}\\s+(?!(?:January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Aug|Sept?|Oct|Nov|Dec|${STOPS}|${NOUN})\\b)[\\p{L}-]+(?:\\s*\\([^()]*\\))?,\\s*$`, "iu");
/** A later look at some of them. */
const AGAIN = /^[^.;,]{0,40}\b(?:re-?(?:evaluated|examined|assessed|biopsied|treated|tested)|with (?:available|paired|complete|evaluable)|in (?:remission|the (?:control|placebo|intervention) (?:group|arm)))\b/i;
const HAPPENED = /\b(?:diagnosed|detected|observed|occurred|found|reported|developed|seen|present|achieved|noted|recorded|documented|obtained a \w+|identified|confirmed|required|positive)\s+(?:in|among|for|by)\s+(?:the\s+)?$/i;
/** Those looked at before the study's own people were chosen. */
const LOOKED_AT = /^[^.;]{0,140}?\b(?:were|was)\s+(?:\w+ly\s+)?(?:screened|invited|approached|contacted|assessed for eligibility)\b/i;
const CHOSEN = new RegExp(`^[^.;]{0,160}?[,;]\\s*(?:(?:and\\s+|only\\s+|the\\s+)?(${NUM})\\s+(?!pairs|eyes|lesions|samples|visits|cycles|procedures)(?:[^.;]|\\.\\d){0,140}?\\b(?:(?:met|fulfilled|satisfied) (?:the |our |all )?(?:inclusion|eligibility|selection|study|entry)|(?:were|was) (?:\\w+ly )?(?:included|enrolled|randomi[sz]ed|analy[sz]ed|selected)|participated|responded|returned (?:it|the)|consented|agreed|took part|completed (?:the|a|our) (?:survey|questionnaire)|had (?:complete|available|sufficient))\\b|we\\s+(?:focused|included|analy[sz]ed|studied|enrolled|selected|identified|recruited|found)\\b[^.;\\d]{0,40}(${NUM})\\s)`, "iu");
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
  /** "Of 5205 patients treated ...": those the study chose from. */
  of?: boolean;
  /** A total that was included, enrolled ...: stands against a larger number of people only looked at. */
  sure?: boolean;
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
  if (s.length > 1500 || !(NAMES_PEOPLE.test(s) || NAMED_N.test(s)) || !/\d|hundred|teen|ty\b|\b(?:two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\b/i.test(s)) return out;
  const add = (counts: (number | null)[], at: number, len: number, skip = 0) => {
    const list = counts.filter((n): n is number => !!n);
    if (list.length !== counts.length) return;
    const before = s.slice(0, at);
    const after = s.slice(at + len);
    const said = cut(s, at, len);
    if (EARLIER.test(s) || /^\s*(?:were|was|are|would be)\s+eligible\b/i.test(after) || /^\s*screened\b/i.test(after) || LOOKED_AT.test(after) || UNREAD.test(before) || /\b(?:screened|invited)\b/i.test(s.slice(at, at + len))) return;
    const alone = after.replace(/\([^()]*\)|\[[^\][]*\]/g, " ").replace(/\([^()]*\)|\[[^\][]*\]/g, " ");
    if (POOL.test(before)) return void out.push({ at, counts: list, rank: 0, said, aside: true });
    const whole = list.length === 1 && addsUp(list[0], after.slice(0, 400));
    const shared = NOT_ALL_BEFORE.test(before) || SHARE.test(before) || HAPPENED.test(before) || AGAIN.test(after);
    // "Of 137 patients 94 were included".
    const kept = whole ? null : CHOSEN.exec(alone) ?? (OF.test(before) ? new RegExp(`^[^.;,\\d]{0,80}?\\s(${NUM})\\s+(?:were|was)\\s+(?:\\w+ly\\s+)?(?:included|enrolled|randomi[sz]ed|analy[sz]ed|selected)\\b`, "iu").exec(alone) : null);
    // "93 patients for A, and 42 patients for B were enrolled": two groups, not the second chosen from the first.
    const twoGroups = kept && !OF.test(before) && new RegExp(`${kept[1] ?? kept[2]}\\s+${BETWEEN}${NOUN}\\b`, "iu").test(alone);
    if (twoGroups) return void out.push({ at, counts: list, rank: 0, said });
    if (kept) return void out.push({ at, counts: [numberOf(kept[1] ?? kept[2])!], rank: 2, said });
    const total = TOTAL.test(before);
    if (!total && shared) return void out.push({ at, counts: list, rank: 0, said, aside: /[<>≥≤~±=/]\s*$/.test(before) });
    if (!skip && !whole && PART.test(after)) return void out.push({ at, counts: list, rank: 0, said });
    // "the data of 3173 patients allowed us to include 190 patients".
    if (/\b(?:allowed|enabled|able|led)\b[^.;]{0,30}\bto (?:include|analy[sz]e)\s+$/i.test(before)) return void out.push({ at, counts: list, rank: 3, said, sure: true });
    const taken = AFTER.test(after) || BEFORE.test(before);
    const turns = !whole && list.length === 1 && !OF.test(before) ? toldInTurn(after) : null;
    if (turns) return void out.push({ at, counts: [list[0], ...turns.counts], rank: total || taken ? 2 : 1, said });
    // Another group follows that could not be read: the number is not all of them.
    const rest = !whole && !OF.test(before) && REST.test(alone.slice(0, 220).split(/[:;]|\bincluding\b|\bof (?:whom|which|these)\b/i)[0]);
    const events = HAPPENED_TO.exec(after);
    const eventsOnly = !whole && !!events && !AFTER.test(events[0]) && !(total && /\b(?:underwent|treated|received|followed)\b/i.test(events[0])) && !BEFORE.test(before) && !OF.test(before);
    const weak = AFTER_WEAK.test(after) || BEFORE_WEAK.test(before);
    // "Overall, seven patients had ...": the word alone does not make it the total.
    const sum = total && (taken || !/\b(?:overall|in all|altogether)\s*,?\s*$/i.test(before));
    const rank = rest || eventsOnly ? 0 : sum ? 3 : /\balso\b/i.test(before) ? 0 : taken || whole || (at === 0 && DESCRIBED.test(after)) ? 2 : weak || total ? 1 : 0;
    out.push({ at, counts: list, rank, said, of: OF.test(before), sure: sum && taken });
  };
  const used: [number, number][] = [];
  for (const m of s.matchAll(PAIR)) {
    // "in group 1 and 18 patients in group 2".
    if (/\b(?:group|arm|cohort|part|step|stage|phase)\s+$/i.test(s.slice(0, m.index))) continue;
    // "One hundred and sixty-one children" is one number.
    if (!m[1] && new RegExp(`^${NUM}`, "iu").exec(s.slice(m.index))![0].length > m[2].length) continue;
    const listed = [...m[1].matchAll(new RegExp(`(${NUM})([^,]*)`, "giu"))].map((x) => ({ n: numberOf(x[1]), who: x[2] }));
    // "85 patients, 54 men and 31 women": the parts of the first number.
    if (listed[0]?.n && addsUp(listed[0].n, s.slice(m.index + m[1].indexOf(",")))) continue;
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
    const parts = !!counts[0] && addsUp(counts[0], s.slice(end, end + 400));
    for (let g = partOf || parts ? null : NEXT_GROUP.exec(s.slice(end)); g && counts.length < 5; g = NEXT_GROUP.exec(s.slice(end))) {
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
  const named = out.some((h) => h.rank) ? null : NAMED_N.exec(s);
  if (named && !EARLIER.test(s) && (!!named[2] || !CONTROL.test(s)) && !/\b(?:general population|representative|separate|second|another)\b/i.test(s) && !LOOKED_AT.test(s.slice(named.index + named[0].length))) {
    // Every group of such a sentence: "a rural (n = 516) and an urban population (n = 522)".
    const all = [...s.matchAll(/\(\s*n\s*=\s*(\d[\d,  ]*)\s*\)/giu)].map((m) => numberOf(m[1].trim())!);
    out.push({ at: named.index, counts: !named[2] && all.length > 1 ? all.slice(0, 5) : [numberOf((named[1] ?? named[2]).trim())!], rank: 1, said: cut(s, named.index, named[0].length) });
  }
  for (const h of out) {
    h.line = s;
    h.semi = s.slice(0, h.at).replace(/\([^()]*\)|\[[^\][]*\]/g, "").split(";").length;
  }
  return out.sort((a, b) => a.at - b.at);
}

const SMALL = new Set(["with", "and", "of", "the", "a", "&", "who", "have", "having", "living"]);
/**
 * The short forms a text itself gives for its people: "women and girls (W&Gs)", "people with Huntington's disease (PwHD)",
 * "pregnant women (PW)". The letters must stand for the words before the bracket, from the people on: in "patients with
 * ulcerative colitis (UC)" they stand for the disease alone.
 */
export function shortForms(text: string): string[] {
  const out = new Set<string>();
  for (const m of text.matchAll(/[([]\s*(\p{L}[\p{L}&/-]{1,9})\s*[)\]]/gu)) {
    const form = m[1].replace(/(?<=\p{Lu})s$/u, "");
    const letters = form.replace(/[^\p{L}]/gu, "").toLowerCase();
    if (letters.length < 2 || !/\p{Lu}/u.test(form)) continue;
    // The words before the bracket, as far as the sentence goes.
    const words = (/[^.;:,()[\]]*$/.exec(text.slice(Math.max(0, m.index - 120), m.index))?.[0] ?? "").trim().split(/\s+/).slice(-9);
    for (let i = 0; i < words.length; i++) {
      const rest = words.slice(i);
      if (!rest.some((w) => NAMES_PEOPLE.test(w))) break;
      // A word all in capitals gives its letters ("people with HD": PwHD); small words may be left out.
      const part = (w: string) => (/^\p{Lu}{2,}s?$/u.test(w) ? w.replace(/s$/, "") : w[0]).toLowerCase();
      if ([rest, rest.filter((w) => !SMALL.has(w.toLowerCase()))].some((l) => l.map(part).join("") === letters)) {
        out.add(form);
        break;
      }
    }
  }
  return [...out].slice(0, 6);
}
/** The text with those short forms read as "participants", each marked so that the words quoted are the paper's own again. */
const MARK = "\u2063";
function spelledOut(texts: string[], forms: string[]): string[] {
  return texts.map((t) => forms.reduce((x, f, i) => x.replace(new RegExp(`(?<![\\p{L}\\d&])${f.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&")}(s?)(?![\\p{L}\\d&])`, "gu"), (_, s: string) => `participants${MARK.repeat(2 * i + (s ? 2 : 1))}`), t));
}
const inOwnWords = (said: string, forms: string[]) =>
  said.replace(new RegExp(`participants(${MARK}+)`, "g"), (_, k: string) => `${forms[Math.floor((k.length - 1) / 2)]}${k.length % 2 ? "" : "s"}`);

const largest = (h: Hit) => Math.max(...h.counts);
/** The people a paper studied, or null when its title and abstract do not give it clearly. */
export function peopleIn(title: string, parts: string[], whole = parts.join(" ")): PeopleCount | null {
  const forms = shortForms(`${title} ${whole}`);
  if (forms.length) {
    const found = peopleOfText(spelledOut([title], forms)[0], spelledOut(parts, forms));
    return found && { ...found, said: inOwnWords(found.said, forms) };
  }
  return peopleOfText(title, parts);
}
function peopleOfText(title: string, parts: string[]): PeopleCount | null {
  const hits = [...hitsIn(title), ...parts.flatMap(sentences).flatMap(hitsIn)];
  const best = Math.max(0, ...hits.map((h) => h.rank));
  if (!best) return null;
  let found = hits.find((h) => h.rank === best)!;
  // Later analyses look at some of them ("expression was studied in 22 individuals"): the larger number before is the study's.
  const before = hits.slice(0, hits.indexOf(found)).find((h) => h.rank && largest(h) > largest(found));
  if (before && (best < 3 || (before.rank === 2 && !found.sure))) found = before;
  // A larger number elsewhere in the text: it is not clear which one is the study's.
  if (hits.some((h) => !h.aside && !(found.sure && (h.of || h.rank < 2)) && largest(h) > found.counts.reduce((a, b) => a + b, 0))) return null;
  if (found.rank < 3 && SECOND.test(parts.join(" "))) return null;
  // "487 patients were enrolled in DELTA 1; 473 patients were enrolled in DELTA 2": neither is all of them.
  if (hits.some((h) => h !== found && h.line === found.line && h.rank >= 2 && h.semi !== found.semi && largest(h) * 2 > largest(found))) return null;
  // A mere mention counts only when it is the first number of people the text gives.
  if (found.rank === 1 && (hits.find((h) => !h.aside) !== found || found.counts.reduce((a, b) => a + b, 0) < 10)) return null;
  return { counts: found.counts, said: found.said };
}
