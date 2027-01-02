import { naming } from "./disease-names";
import { digits, type Statement } from "./disease-overview-model";
import { orphaClassRange, TOTALS, type EpiFigure, type OrphaRow } from "./epi-model";
import { findQuote, foldWithMap } from "./protocol-check";
import { bareText } from "./treatments-model";

/**
 * Site Intelligence, how common a disease is in the searched countries, one line in the disease overview (pure, unit-tested; the
 * user's decision, 2 January 2027, in place of the pages "Disease epidemiology" and "Published studies"). Official statistics come
 * first (Orphanet, WHO, Eurostat); for the rest Claude does the research in PubMed, PubMed Central and on the web, and decides what
 * fits. Here every figure is only checked: its words, number, unit and year stand in the source it names. Nothing is estimated or
 * averaged; only men and women, where a register counts them apart, are added up, and the line says so.
 */
/** Raise it with every change to the checks or the research: every disease is then looked for again. */
export const FIGURE_RULES = 2;
export const MEASURES = ["prevalence", "incidence", "birth"] as const;
export type Measure = (typeof MEASURES)[number];
export const PERS = ["percent", "per_1000", "per_10000", "per_100000", "per_million", "one_in", "people"] as const;
export type Per = (typeof PERS)[number];

export interface CommonFigure {
  /** A country as the search names it, or "Europe", "Worldwide", "Region not stated". */
  area: string;
  measure: Measure;
  /** As shown: "0.47%", "22.3 per 100,000", "5,608 people". */
  value: string;
  /** The number of people the same paper gives beside a rate, as shown. */
  people?: string;
  /** What year or years it counts; "" when the source does not say. */
  year: string;
  /** Whom it counts when that is not everybody in the area: "adults", "Lombardy only", "self-reported". */
  who: string;
  /** An official figure evened out for age: it does not say how many people have it, so a study of the country goes before it. */
  standardised?: true;
  source: { name: string; url: string; /** The words it stands on, or what the statistic counts. */ said: string; /** A PubMed number or a page's address; absent for an official statistic. */ id?: string; year?: string };
}
/** What is kept of a disease: when each area was looked for, and what was found. */
export interface StoredFigures {
  areas: Record<string, string>;
  figures: CommonFigure[];
}
/** What one search shows. */
export interface CommonFigures {
  figures: CommonFigure[];
  /** Countries looked for without a figure that stands. */
  none: string[];
  /** Countries of the search not looked for: the largest are. */
  left: number;
}

// ---------- which countries ----------

/** Studies of several countries taken together, as reviews of a rare disease do. */
export const POOLED = "Several countries";
export const WIDE = ["Europe", "Worldwide", POOLED];
export const UNSTATED = "Region not stated";
/** More would be a table, not a line. */
export const FIGURE_COUNTRIES = 8;
/** By population, the largest first. */
const BY_SIZE = ["India", "China", "United States", "Brazil", "Japan", "Turkey (Türkiye)", "Germany", "United Kingdom", "France", "Italy", "South Korea", "Spain", "Canada", "Poland", "Australia", "Taiwan", "Romania", "Netherlands", "Belgium", "Sweden", "Czechia", "Greece", "Portugal", "Israel", "Hungary", "Austria", "Switzerland"];
/** The countries of a search the line is about: all of a few, else the largest. None chosen: no country, only Europe and the world. */
export function figureCountries(countries: string[]): string[] {
  if (countries.length <= FIGURE_COUNTRIES) return countries;
  const at = (c: string) => (BY_SIZE.indexOf(c) < 0 ? BY_SIZE.length : BY_SIZE.indexOf(c));
  return [...countries].sort((a, b) => at(a) - at(b)).slice(0, FIGURE_COUNTRIES);
}

// ---------- Claude's figures ----------

export interface RawFigure {
  area: string;
  measure: Measure;
  /** The number as the paper writes it. */
  value: string;
  per: Per;
  people: string;
  year: string;
  who: string;
  refs: { id: string; quote: string }[];
}

const UNIT: Record<Per, RegExp> = {
  percent: /%|\bper\s?cent\b|\b(?:per|\/)\s?100\b(?![\s,.]?0)/i,
  per_1000: /(?:per|\/)\s?(?:1[\s,.]?000|thousand)\b(?![\s,.]?000)/i,
  per_10000: /(?:per|\/)\s?10[\s,.]?000\b(?![\s,.]?000)/i,
  per_100000: /100[\s,.]?000|1,00,000|\b10\s?\^?5\b|10⁵|10⁻⁵|10\s?[-–−]\s?5|100\s?k\b|hundred thousand/i,
  per_million: /million|1[\s,.]?000[\s,.]?000|10⁶/i,
  one_in: /\b(?:one|1)(?: [a-z]+)? (?:in|of|per|out of)\b|\b1\s?[:\/]\s?\d/i,
  people: /\b(?:cases|patients|people|persons|individuals|inhabitants|subjects|adults|children|women|men|newborns|births)\b/i,
};
const num = (s: string) => Number(digits(s)[0] ?? NaN);
const thousands = (n: number) => n.toLocaleString("en-GB", { maximumFractionDigits: 20 });
const PER_100K: Partial<Record<Per, number>> = { per_1000: 100, per_10000: 10, per_100000: 1, per_million: 0.1 };
/** A rate as shown: every rate on 100,000, so the countries of a line can be read side by side; a share stays a share. */
export function shownValue(value: string, per: Per): string {
  const n = num(value);
  if (per === "people") return `${thousands(n)} people`;
  if (per === "one_in") return `1 in ${thousands(n)}`;
  if (per === "percent") return `${digits(value)[0]}%`;
  const k = PER_100K[per]!;
  // Exact: only the decimal point moves.
  return `${k === 1 ? thousands(n) : thousands(Number((n * k).toPrecision(8)))} per 100,000`;
}

const said = (refs: Statement["refs"]) => refs.map((r) => r.quote).join(" ; ");
/** A source Claude read: a paper by its PubMed number, a web page by its address. */
export interface FigureSource {
  id: string;
  /** The journal, or the website. */
  name: string;
  title: string;
  /** Of a paper. */
  year: string;
  url: string;
  text: string;
  page?: true;
}
/** "56.690" and "56 690" are whole numbers of people in many languages. */
const wholeNumber = (t: string) => (/^\d{1,3}(?:[.,\s\u00a0\u202f]\d{3})+$/.test(t.trim()) ? t.replace(/\D/g, "") : t);
const evened = (t: string) => t.replace(/\d{1,3}(?:[.,\s\u00a0\u202f]\d{3})+(?![\d.,]*\d)/g, (m) => m.replace(/\D/g, ""));

const MILLION = /^([\d.,]+)\s*(?:million|mio\.?|millionen|millions|millones|milioni|miljoen)$/i;
/** What the source says around a number, for a figure whose words were not found there. */
export function near(text: string, value: string): string {
  const d = value.replace(/[^\d]/g, "");
  if (d.length < 2) return "";
  const at = new RegExp(`(?<!\\d)${[...d].join("[.,·\\s\\u00a0\\u202f]?")}(?!\\d)`).exec(text);
  return at ? text.slice(Math.max(0, at.index - 140), at.index + 140).replace(/\s+/g, " ") : "";
}

/** Why a figure cannot stand, or the figure as it is shown. What a passage means is judged by the second reading, not here. */
export function checkFigure(raw: RawFigure, sources: Map<string, FigureSource>, names: string[], areas: string[]): CommonFigure | string {
  // "4.130 + 3.220": a register's men and women, each checked as a figure of its own.
  const both = raw.per === "people" ? raw.value.split("+").map((v) => v.trim()) : [];
  if (both.length === 2) {
    const [a, b] = both.map((value) => checkFigure({ ...raw, value, who: "" }, sources, names, areas));
    if (typeof a === "string" || typeof b === "string") return typeof a === "string" ? a : (b as string);
    if (/million/.test(a.value + b.value)) return "the numbers cannot be added up";
    return { ...a, value: `${thousands(num(a.value) + num(b.value))} people`, who: [raw.who.replace(/\s+/g, " ").trim().slice(0, 80), "men and women added up"].filter(Boolean).join(", ") };
  }
  if (!areas.includes(raw.area)) return "an area nobody asked for";
  const src = sources.get(raw.refs[0]?.id ?? "");
  if (!src) return "a source that was not read";
  if (raw.refs.some((r) => r.id !== src.id)) return "joins two sources";
  const folded = foldWithMap(src.text);
  const refs = raw.refs.flatMap((r) => {
    const at = r.quote.length >= 12 && r.quote.length <= 600 ? findQuote(src.text, src.page ? bareText(r.quote) : r.quote, folded) : null;
    return at ? [{ id: r.id, quote: src.text.slice(...at).trim() }] : [];
  });
  if (!refs.length) return "no passage of the source holds it";
  const words = said(refs);
  const millions = raw.per === "people" ? MILLION.exec(raw.value.trim())?.[1] : undefined;
  if (millions && !(new RegExp(`(?<![\\d.,])${millions.replace(/[.,]/, "[.,]")}[\\s\\u00a0]?m(?:illi|io|ilio|iljo)`, "i").test(words) && num(millions) < 1000)) return "the number is not in the passage";
  const count = raw.per === "people" || raw.per === "one_in";
  const value = count ? wholeNumber(raw.value) : raw.value;
  const have = new Set([...digits(words), ...digits(evened(words))]);
  if (!millions && (digits(value).length !== 1 || !have.has(digits(value)[0]))) return "the number is not in the passage";
  // A page in another language has its own word for patients; its unit and sense are judged by the second reading.
  if (!(src.page && raw.per === "people") && !UNIT[raw.per].test(words)) return "the unit is not in the passage";
  // "1,234 je 100.000": a comma that may be a decimal one.
  if (!count && /^\d{1,3},\d{3}$/.test(value.trim()) && /\d\.000\b/.test(words)) return "a number that can be read in two ways";
  const n = millions ? 1_000_000 : num(value);
  if (!(n > 0) || (raw.per === "percent" && n > 70) || (count && (n < 20 || !Number.isInteger(n)))) return "not a plausible level";
  const whole = `${src.title} ${src.text}`;
  const about = naming(names, `${src.title} ; ${words}`);
  // A source may use a name nobody gathered: what it is about is judged by the second reading.
  if (about === "other") return "another disease";
  const all = new Set([...digits(whole), src.year].filter(Boolean));
  const year = raw.year.trim().replace(/\s*(?:-|–|to)\s*/g, "–");
  if (year && (!/^\d{4}(?:–\d{4})?$/.test(year) || !year.split("–").every((y) => all.has(y)))) return "the year is not in the source";
  const who = raw.who.replace(/\s+/g, " ").trim();
  if (who.length > 80) return "says too much about whom it counts";
  const patients = wholeNumber(raw.people);
  const people = !count && digits(patients).length === 1 && have.has(digits(patients)[0]) && Number.isInteger(num(patients)) && num(patients) >= 20 ? `${thousands(num(patients))} people` : "";
  return { area: raw.area, measure: raw.measure, value: millions ? `${millions.replace(",", ".")} million people` : shownValue(value, raw.per), ...(people ? { people } : {}), year, who, source: { name: src.name, url: src.url, said: words, id: src.id, year: src.year } };
}
/** A figure as a sentence, for the second reading. */
export function asSentence(f: CommonFigure, name: string): string {
  const where = f.area === "Worldwide" ? "Worldwide" : f.area === POOLED ? "In studies of several countries taken together" : `In ${f.area}`;
  const what = f.measure === "prevalence" ? `people living with ${name}` : f.measure === "incidence" ? `new cases of ${name} a year` : `newborns with ${name}, of all births`;
  return `${where}, ${what}: ${f.value}${f.people ? `, ${f.people}` : ""}${f.year ? `, ${f.year}` : ""}; counted: ${f.who || "the whole population"}.`;
}

// ---------- official statistics ----------

/** A statistic of something wider or narrower than the disease is no figure for it. */
const OTHER_THING = /\b(?:broader|narrower) than\b/i;
const one = (n: number) => thousands(Number(n >= 1 ? n.toFixed(1) : n.toPrecision(2)));
const AREA: Record<string, string> = { [TOTALS.world]: "Worldwide", [TOTALS.who_eur]: "Europe", [TOTALS.eu]: "Europe", "Area not stated": UNSTATED };

/** Orphanet's rows, one per area and measure: validated ones with a mean first. Its records give no year. */
export function fromOrphanet(rows: OrphaRow[], disease: { term: string; url: string }): CommonFigure[] {
  const out = new Map<string, CommonFigure>();
  const rank = (r: OrphaRow) => (r.validated ? 0 : 2) + (r.per100k === null ? 1 : 0);
  for (const r of [...rows].sort((a, b) => rank(a) - rank(b))) {
    const measure: Measure | null = /at birth/i.test(r.type) ? "birth" : /^point prevalence$/i.test(r.type) ? "prevalence" : /incidence/i.test(r.type) ? "incidence" : null;
    const range = orphaClassRange(r.cls);
    if (!measure || (r.per100k === null && (!range || !Number.isFinite(range[1])))) continue;
    const area = AREA[r.area] ?? r.area;
    const key = `${area}|${measure}`;
    if (out.has(key)) continue;
    const value = r.per100k !== null ? `${one(r.per100k)} per 100,000` : r.cls.replace(/\s*\/\s*/, " per ").replace(/(\d)-(\d)/, "$1 to $2").replace(/(\d) (?=\d{3})/g, "$1,");
    out.set(key, { area, measure, value, year: "", who: "", source: { name: "Orphanet", url: disease.url, said: `${disease.term}: ${r.type.toLowerCase()}, ${r.cls}${r.refs.length ? `; ${r.refs.map((x) => x.text).join(", ")}` : ""}` } });
  }
  return [...out.values()];
}
/** WHO's and Eurostat's figures: the latest year, both sexes, the widest age group; WHO's estimates before answers in a survey. */
export function fromStatistics(figs: EpiFigure[], covers: string): CommonFigure[] {
  if (OTHER_THING.test(covers)) return [];
  const out = new Map<string, CommonFigure>();
  const from = (f: EpiFigure) => Number(/aged (\d+)/.exec(f.label)?.[1] ?? 0);
  const order = (f: EpiFigure) => (f.source === "who" ? 0 : 1);
  for (const f of figs.filter((x) => x.sex === "T").sort((a, b) => order(a) - order(b) || from(a) - from(b) || b.year.localeCompare(a.year))) {
    const count = /\bnumber\b/i.test(f.label);
    const rate = /per 100 000/i.test(f.label);
    const measure: Measure = /\binciden|\bnew\b/i.test(f.label) ? "incidence" : "prevalence";
    const key = `${AREA[f.area] ?? f.area}|${measure}`;
    const was = out.get(key);
    const people = `${thousands(Math.round(f.value))} people`;
    if (was) {
      // The same source's number of people stands beside its share.
      if (count && !was.people && was.source.name === "WHO" && f.source === "who" && !/people$/.test(was.value) && was.year === f.year) was.people = people;
      continue;
    }
    const age = from(f);
    const standardised = /age.standardi[sz]ed/i.test(f.label);
    const whom = f.source === "eurostat" ? "aged 15 and over, self-reported" : /aged (\d+)–(\d+)/.exec(f.label)?.[0] ?? (age ? `aged ${age} and over` : "");
    const ci = f.low !== undefined && f.high !== undefined && !count ? `, likely range ${one(f.low)} to ${one(f.high)}` : "";
    out.set(key, {
      area: AREA[f.area] ?? f.area,
      measure,
      value: count ? people : rate ? `${one(f.value)} per 100,000` : `${one(f.value)}%`,
      year: f.year,
      who: [whom, standardised && "age-standardised"].filter(Boolean).join(", "),
      ...(standardised ? { standardised } : {}),
      source: { name: f.source === "who" ? "WHO" : "Eurostat", url: f.source === "who" ? "https://www.who.int/data/gho" : "https://ec.europa.eu/eurostat/databrowser/view/hlth_ehis_cd1e/default/table?lang=en", said: `${f.label}${ci}. ${covers}` },
    });
  }
  return [...out.values()];
}

// ---------- kept and shown ----------

const slot = (f: Pick<CommonFigure, "area" | "measure">) => `${f.area}|${f.measure}`;
/** The first figure of each area and measure; the official ones stand first in the list. */
export const firstOfEach = (l: CommonFigure[]): CommonFigure[] => l.filter((f, i) => l.findIndex((x) => slot(x) === slot(f)) === i);
export function withFound(old: StoredFigures | null, areas: string[], found: CommonFigure[], at: string): StoredFigures {
  // A disease whose source gives no region has one such figure, whatever was asked.
  const again = new Set([...areas, UNSTATED]);
  return { areas: { ...old?.areas, ...Object.fromEntries(areas.map((a) => [a, at])) }, figures: [...(old?.figures.filter((f) => !again.has(f.area)) ?? []), ...firstOfEach(found)] };
}
/** A search's line: its countries; Europe and the world only where a country has no figure; one without a region only where these have none either. */
export function forSearch(s: StoredFigures, countries: string[]): CommonFigures {
  const asked = figureCountries(countries);
  const here = asked.flatMap((c) => s.figures.filter((f) => f.area === c));
  const none = asked.filter((c) => !here.some((f) => f.area === c));
  const wide = none.length || !asked.length ? WIDE.flatMap((w) => s.figures.filter((f) => f.area === w)) : [];
  // One without a region helps where a country has none and nothing wider was found.
  const unstated = wide.length || (here.length && !none.length) ? [] : s.figures.filter((f) => f.area === UNSTATED);
  return { figures: [...here, ...wide, ...unstated], none, left: countries.length - asked.length };
}
export const MEASURE_LABEL: Record<Measure, string> = { prevalence: "People living with it", incidence: "New cases a year", birth: "At birth" };
/** What stands in brackets after a figure. */
export const aside = (f: CommonFigure) => [f.people && `about ${f.people}`, f.who, f.year || (f.source.id && f.source.year ? `published ${f.source.year}` : "")].filter(Boolean).join(", ");
/** The line in words, for Claude's project background and plain texts. */
export const inWords = (c: CommonFigures): string[] =>
  MEASURES.flatMap((m) => {
    const l = c.figures.filter((f) => f.measure === m);
    return l.length ? [`${MEASURE_LABEL[m]}: ${l.map((f) => `${f.area} ${f.value}${aside(f) ? ` (${aside(f)})` : ""}, ${f.source.name}`).join("; ")}.`] : [];
  });
