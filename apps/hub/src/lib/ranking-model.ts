/**
 * Which hospitals to ask first for a feasibility study (pure, unit-tested). Each registered study of the disease is compared
 * with the study's criteria, treatments and outcomes by the words both use, rare words counting more than common ones; a
 * hospital's place is the sum over its studies of how close each is, less with every year since it started, twice for the
 * customer's own. No AI, nothing leaves the server.
 *
 * Every part of this was tested before it was built (1 January 2027; `pnpm check:ranking` repeats it): 459 real observational
 * studies in 20 diseases were hidden, hospitals ranked with what was public before each began, and compared with those that
 * took part. Counting studies found 26% of the places in the first 15, this 30 to 31%; picking among them at random 5%. What
 * did not help was left out: counting observational studies double, small studies more, papers, the protocol's full text.
 */

/** What one registered study says that can be compared. */
export interface StudyText {
  key: string;
  text: string;
}

const fold = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/ß/g, "ss");
/** Words that name something: three letters or more, or with a number ("hpa-1a", "cd38"); numbers alone say nothing. */
export const wordsOf = (text: string): string[] => (fold(text).match(/[a-z\d]+(?:-[a-z\d]+)*/g) ?? []).filter((w) => w.length > 2 && /[a-z]/.test(w) && (w.length > 3 || /\d/.test(w)));

/** Words every protocol has, and words that only describe: they say nothing about what is studied, so they count for nothing. */
const PLAIN = new Set(
  ("about according additional adequate adult adults after again against aged also analysis anti appropriate assessed assessment assessments associated based baseline because been before being between both cannot care case cases center centre change changes clinical clinically cohort collected collection combination common complete completed condition conditions confirmed consent consider considered containing control current currently daily data date days defined definition described design detailed determined developed development diagnosed diagnosis different disease diseases disorder disorders documented dose doses due duration during each early either eligibility eligible end ended enrolled enrollment enrolment ensure established evaluate evaluated evaluation event events every evidence exclusion excluded expected experience failure female females first following follow-up form from full further general given group groups have having health healthcare high higher history hospital hospitals however human identified impact improvement include included includes including inclusion incidence increase increased increasing individual individuals information informed initial initiation inpatient institution intended interest investigator known laboratory last least legal less level levels life line long long-term lower main major male males management mean measure measured measurement measures medical medication medications medicine meet method methods mild minimum moderate month months more most multiple must national necessary need next normal number observation observational obtained occur occurring older ongoing only open other outcome outcomes outpatient over overall parameters parent parents part participant participants participate participating participation patient patients percentage percent period persistent person personal persons phase physician planned point points positive possible potential practice present previous previously primary prior problem procedure procedures product products program proportion protocol provide provided quality range rate rates reason received receiving recent recorded records related relevant report reported reporting require required requiring research respectively response result results risk routine safety same sample scale score scores screening second secondary seen severe severity short should signed significant signs similar since site sites specific sponsor stable standard start started state status stop study studies subject subjects such sufficient suitable surgery symptoms system systemic table term test tested testing tests than that their them then therapeutic therapies therapy there these they this those three through time times total treated treating treatment treatments trial trials type types under understand unless until upon usual value values various versus visit visits week weeks were what when where whether which while whom willing with within without women would written year years young able ability agree allowed another any starting starts begin beginning inadequate inadequately insufficient severely moderately mildly newly currently possibly ability intolerance intolerant least line lines sign written assign assigned allocated randomised randomized randomly blind blinded placebo-controlled double-blind open-label multicentre multicenter phase-3 prospective retrospective cohort real-world non-interventional noninterventional subscore regular regularly judgement judgment opinion discretion willingness comply compliance documentation documentary record presence absence occurrence frequency rated rating ratings questionnaire questionnaires confirmed suspected known unknown concomitant concurrent simultaneous significantly relevant capable capacity").split(" "),
);

/** Words are counted by a number worked out from their letters (20 bits), so that none has to be kept. */
const BUCKETS = 1 << 20;
function numberOf(word: string): number {
  let h = 2166136261;
  for (let i = 0; i < word.length; i++) h = Math.imul(h ^ word.charCodeAt(i), 16777619);
  return ((h ^ (h >>> 15)) >>> 0) % BUCKETS;
}

/**
 * The words of every study of a search, as numbers only: three and a half thousand studies take about 5 MB. The live server has
 * little to spare beside a large search; kept as texts they stopped it (1 January 2027).
 */
export class WordIndex {
  private readonly df = new Uint16Array(BUCKETS);
  private readonly keys: string[] = [];
  private readonly has = new Set<string>();
  /** Where each study's words begin in `words` and `counts`. */
  private readonly from: number[] = [];
  private words = new Uint32Array(1 << 16);
  private counts = new Uint8Array(1 << 16);
  private used = 0;

  get size(): number {
    return this.keys.length;
  }
  add({ key, text }: StudyText): void {
    if (this.has.has(key)) return;
    this.has.add(key);
    const n = new Map<number, number>();
    for (const word of wordsOf(text)) if (!PLAIN.has(word)) n.set(numberOf(word), (n.get(numberOf(word)) ?? 0) + 1);
    if (this.used + n.size > this.words.length) {
      const more = Math.max(this.words.length * 1.5, this.used + n.size) | 0;
      const [w, c] = [new Uint32Array(more), new Uint8Array(more)];
      w.set(this.words);
      c.set(this.counts);
      [this.words, this.counts] = [w, c];
    }
    this.keys.push(key);
    this.from.push(this.used);
    for (const [id, k] of n) {
      this.df[id]++;
      this.words[this.used] = id;
      this.counts[this.used++] = Math.min(k, 255);
    }
  }
  /**
   * What a word is worth: nothing when only one study has it, or when more than four in ten have it. Of a rare disease's few
   * studies most can name the one medicine there is: there a word counts unless every study has it.
   */
  private worth(id: number): number {
    const d = this.df[id];
    const n = this.size;
    return d < 2 || d > Math.max(0.4 * n, Math.min(n - 1, 10)) ? 0 : Math.log(n / d);
  }

  /**
   * How close each study is to a text, from 0 to 1 for the closest, with the words that made it so. A cosine of the two lists of
   * words; studies not in the index have no value (they were not compared, which is not "far").
   */
  closeness(question: string): Map<string, Closeness> {
    // As the protocol writes them: "anti-HPA-1a", not "anti-hpa-1a".
    const spelled = new Map((question.match(/[\p{L}\p{M}\d]+(?:-[\p{L}\p{M}\d]+)*/gu) ?? []).map((w) => [fold(w), /^\p{Lu}[\p{Ll}-]+$/u.test(w) ? w.toLowerCase() : w]));
    const ask = new Map<number, { word: string; n: number; v: number }>();
    for (const word of wordsOf(question)) {
      if (PLAIN.has(word)) continue;
      const x = ask.get(numberOf(word)) ?? { word, n: 0, v: 0 };
      x.n++;
      ask.set(numberOf(word), x);
    }
    for (const [id, x] of ask) x.v = (1 + Math.log(x.n)) * this.worth(id);
    const out = new Map<string, Closeness>();
    let top = 0;
    for (let k = 0; k < this.keys.length; k++) {
      let dot = 0;
      let len = 0;
      const shared: { word: string; v: number }[] = [];
      for (let i = this.from[k]; i < (this.from[k + 1] ?? this.used); i++) {
        const v = (1 + Math.log(this.counts[i])) * this.worth(this.words[i]);
        if (!v) continue;
        len += v * v;
        const a = ask.get(this.words[i]);
        if (a) {
          dot += a.v * v;
          shared.push({ word: a.word, v: a.v * v });
        }
      }
      const c = len ? dot / Math.sqrt(len) : 0;
      if (c > top) top = c;
      out.set(this.keys[k], { c, words: shared.sort((a, b) => b.v - a.v).slice(0, 4).map((x) => spelled.get(x.word) ?? x.word) });
    }
    if (top) for (const x of out.values()) x.c /= top;
    return out;
  }
}
export interface Closeness {
  /** 1 for the closest study of the search. */
  c: number;
  /** The words both use, those that counted most first. */
  words: string[];
}

/** What is compared of the study's own criteria: who, treatments and outcomes. Covariates, the period and dropped proposals are not. */
const ASKED = new Set(["inclusion", "exclusion", "index", "arm", "outcome"]);
export function questionOf(study: { title: string; condition: string }, items: { kind: string; wording: string }[]): string {
  const said = [...new Set(items.filter((i) => ASKED.has(i.kind)).map((i) => i.wording.trim()).filter(Boolean))];
  return said.length ? [study.title, study.condition, ...said].join(". ") : "";
}

/** The names a customer registers trials under: its company's in the list (content/sites/sponsors.yaml), else its own. */
export function customerNames(customer: string, companies: { names: string[] }[]): string[] {
  const own = plain(customer);
  if (!own) return [];
  const of = companies.find((c) => c.names.some((n) => starts(own, plain(n))));
  return of ? of.names : [customer];
}
const plain = (s: string) => fold(s).replace(/&/g, " and ").replace(/[^a-z\d]+/g, " ").trim();
const starts = (name: string, with_: string) => !!with_ && (name === with_ || name.startsWith(`${with_} `));
export const isCustomers = (sponsor: string, names: string[]): boolean => names.some((n) => starts(plain(sponsor).replace(/^(?:f|eli) /, ""), plain(n).replace(/^eli /, "")));

/** A study loses a tenth of its weight with every year since it started. */
export const FADE = 0.9;
/** Without a start date a study counts like one that began ten years ago. */
const UNDATED = 10;
/** Studies a hospital's place is explained with. */
export const REASONS = 3;

export interface RankedStudy {
  key: string;
  /** Missing when the study is in another registry only, so it could not be compared. */
  words?: string[];
  own: boolean;
}
export interface Ranked {
  /** 1 for the hospital to ask first; hospitals with equally close studies share a place. */
  place: number;
  /** How many others share it. */
  tied: number;
  /** Its position in the list (ties in the order given). */
  at: number;
  score: number;
  /** The studies that count most for it. */
  reasons: RankedStudy[];
  /** How many of its studies were the customer's. */
  own: number;
}
interface RankStudy {
  key: string;
  nctId?: string;
  start: string;
  status: string;
  sponsor: string;
}

/**
 * Every hospital's place. A study that could not be compared (only in CTIS, ISRCTN or DRKS) counts like the middle one of those
 * that were; one that was withdrawn never had a patient and counts for nothing. Equal hospitals stay in the order given.
 */
export function rankSites(sites: { key: string; studies: RankStudy[] }[], close: Map<string, Closeness>, customer: string[], year: number): Map<string, Ranked> {
  const all = [...close.values()].map((x) => x.c).sort((a, b) => a - b);
  const middle = all.length ? all[all.length >> 1] : 1;
  const rows = sites.map((s, order) => {
    const parts = s.studies.map((st) => {
      const x = close.get(st.nctId ?? st.key);
      const began = Number(st.start.slice(0, 4));
      const own = isCustomers(st.sponsor, customer);
      const v = /^withdrawn/i.test(st.status) ? 0 : (x ? x.c : middle) * FADE ** (began ? Math.max(0, year - began) : UNDATED) * (own ? 2 : 1);
      return { key: st.key, words: x?.words, own, v };
    });
    return {
      key: s.key,
      order,
      score: parts.reduce((n, p) => n + p.v, 0),
      own: parts.filter((p) => p.own).length,
      reasons: parts
        .filter((p) => p.v > 0)
        .sort((a, b) => b.v - a.v)
        .slice(0, REASONS)
        .map(({ key, words, own }): RankedStudy => ({ key, ...(words ? { words } : {}), own })),
    };
  });
  rows.sort((a, b) => b.score - a.score || a.order - b.order);
  const out = new Map<string, Ranked>();
  for (let i = 0; i < rows.length; ) {
    let j = i;
    while (j < rows.length && rows[i].score - rows[j].score < 1e-9) j++;
    for (let k = i; k < j; k++) out.set(rows[k].key, { place: i + 1, tied: j - i - 1, at: k, score: rows[k].score, reasons: rows[k].reasons, own: rows[k].own });
    i = j;
  }
  return out;
}
