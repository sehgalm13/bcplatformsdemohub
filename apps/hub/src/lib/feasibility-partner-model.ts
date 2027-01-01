/**
 * The queries of a feasibility study (pure, unit-tested): the counts a hospital or data partner is asked to run on its own
 * records, the file they travel in, the checks on what comes back, pooling, and precision. Counts are aggregate only and
 * entered by BC staff; 1 to 9 is always "<10". Nothing here estimates a count, a duration or a cost.
 */
import {
  attritionProblems,
  detectableHr,
  eventsNeeded,
  normaliseCount,
  partsProblem,
  percentProblem,
  pool,
  proportionHalfWidth,
  rateCi,
  showCount,
  valuesText,
  KIND_LABEL,
  type CountValue,
  type StudyItem,
  type StudyType,
} from "./feasibility-model";
import { csvCell } from "./site-intel-model";
import type { Sheet } from "./xlsx-write";

export type MetricKind = "count" | "percent" | "number";
export interface Metric {
  key: string;
  label: string;
  group: "Attrition" | "Cohort" | "Arms" | "Index year" | "Sex" | "Age at index" | "Follow-up" | "Outcome events" | "Completeness" | "Biomarker" | "Person-time";
  kind: MetricKind;
  required: boolean;
  /** The items this count depends on (for stale marks when they change). */
  items: string[];
}

const isBio = (it: StudyItem, words: string[]) =>
  it.domain === "measurement" && words.some((w) => new RegExp(`(^|[^A-Za-z0-9])${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^A-Za-z0-9]|$)`, /[A-Z]/.test(w) ? "" : "i").test(`${it.wording} ${it.quote}`));

export const AGE_BANDS = ["18-44", "45-64", "65-74", "75+"];

/** The counts the queries ask for, in the order they should be filled. */
export function packMetrics(items: StudyItem[], studyTypes: StudyType[], biomarkerWords: string[]): Metric[] {
  const m: Metric[] = [];
  const crit = items.filter((i) => i.kind === "inclusion" || i.kind === "exclusion");
  for (const it of crit)
    m.push({ key: `attr:${it.id}`, label: `${it.kind === "exclusion" ? "After excluding" : "Meeting"}: ${it.wording}`, group: "Attrition", kind: "count", required: true, items: [it.id] });
  const all = crit.map((i) => i.id);
  m.push({ key: "cohort", label: "Final cohort (all criteria)", group: "Cohort", kind: "count", required: true, items: all });
  const arms = [...new Set(items.filter((i) => i.kind === "arm").map((i) => i.arm || i.wording))];
  for (const a of arms) m.push({ key: `arm:${a}`, label: `In arm: ${a}`, group: "Arms", kind: "count", required: studyTypes.includes("comparative"), items: [...all, ...items.filter((i) => i.kind === "arm" && (i.arm || i.wording) === a).map((i) => i.id)] });
  const period = items.find((i) => i.kind === "period" && i.values.from && i.values.to);
  if (period) {
    const from = Number(String(period.values.from).slice(0, 4));
    const to = Number(String(period.values.to).slice(0, 4));
    if (from && to && to >= from && to - from <= 20) for (let y = from; y <= to; y++) m.push({ key: `year:${y}`, label: `Index date in ${y}`, group: "Index year", kind: "count", required: false, items: [...all, period.id] });
  }
  m.push({ key: "sex:female", label: "Women", group: "Sex", kind: "count", required: false, items: all }, { key: "sex:male", label: "Men", group: "Sex", kind: "count", required: false, items: all });
  for (const b of AGE_BANDS) m.push({ key: `age:${b}`, label: `Aged ${b.replace("-", " to ")} at index`, group: "Age at index", kind: "count", required: false, items: all });
  const outcomes = items.filter((i) => i.kind === "outcome");
  for (const o of outcomes) {
    const months = o.values.months ?? (o.values.years !== undefined ? o.values.years * 12 : undefined);
    if (months !== undefined) m.push({ key: `fu:${o.id}`, label: `With at least ${months} months of follow-up (${o.wording})`, group: "Follow-up", kind: "count", required: false, items: [...all, o.id] });
    if (arms.length && studyTypes.includes("comparative"))
      for (const a of arms) m.push({ key: `ev:${o.id}:${a}`, label: `${o.wording}: events in arm ${a}`, group: "Outcome events", kind: "count", required: true, items: [...all, o.id] });
    else m.push({ key: `ev:${o.id}`, label: `${o.wording}: events`, group: "Outcome events", kind: "count", required: studyTypes.includes("burden"), items: [...all, o.id] });
  }
  for (const c of items.filter((i) => i.kind === "covariate")) m.push({ key: `cmp:${c.id}`, label: `${c.wording}: % of the cohort with a value`, group: "Completeness", kind: "percent", required: false, items: [...all, c.id] });
  for (const b of items.filter((i) => (i.kind === "inclusion" || i.kind === "arm") && isBio(i, biomarkerWords))) {
    m.push(
      { key: `bm:${b.id}:tested`, label: `${b.wording}: tested (before this criterion)`, group: "Biomarker", kind: "count", required: studyTypes.includes("biomarker"), items: [b.id] },
      { key: `bm:${b.id}:positive`, label: `${b.wording}: meeting it`, group: "Biomarker", kind: "count", required: studyTypes.includes("biomarker"), items: [b.id] },
    );
  }
  if (studyTypes.includes("burden")) m.push({ key: "pt", label: "Person-years of follow-up in the cohort", group: "Person-time", kind: "number", required: true, items: all });
  return m;
}

/** The items as frozen in a pack (what the counts answer). */
export type PackItem = Pick<StudyItem, "id" | "kind" | "arm" | "wording" | "domain" | "codes" | "values" | "window">;
export const freezeItems = (items: StudyItem[]): PackItem[] => items.map(({ id, kind, arm, wording, domain, codes, values, window }) => ({ id, kind, arm, wording, domain, codes, values, window }));

/** The queries as the criteria stand: each criterion with its codes, and every count asked for. */
export interface Queries {
  items: PackItem[];
  metrics: Metric[];
}
/** Postgres gives JSON back with its own order of keys. */
const canonical = (v: unknown): string => JSON.stringify(v, (_, x: unknown) => (x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))) : x));
export const sameQueries = (a: { items: unknown; metrics: unknown }, b: { items: unknown; metrics: unknown }): boolean => canonical(a.items) === canonical(b.items) && canonical(a.metrics) === canonical(b.metrics);

/** Items whose definition differs between two packs (added, removed or changed). */
export function changedItems(older: PackItem[], newer: PackItem[]): Set<string> {
  const a = new Map(older.map((i) => [i.id, JSON.stringify(i)]));
  const b = new Map(newer.map((i) => [i.id, JSON.stringify(i)]));
  const out = new Set<string>();
  for (const [id, v] of b) if (a.get(id) !== v) out.add(id);
  for (const id of a.keys()) if (!b.has(id)) out.add(id);
  return out;
}

/** Counts answering an older pack whose items changed since: they are marked, never mixed in silently. */
export function staleKeys(metrics: Metric[], countPacks: Map<string, number>, packs: Map<number, PackItem[]>, current: number): Set<string> {
  const out = new Set<string>();
  const now = packs.get(current) ?? [];
  for (const m of metrics) {
    const v = countPacks.get(m.key);
    if (v === undefined || v === current) continue;
    const changed = changedItems(packs.get(v) ?? [], now);
    if (m.items.some((i) => changed.has(i))) out.add(m.key);
  }
  return out;
}

// ---------- entering counts ----------

/** "<10", a number, or empty. */
export function parseCountCell(raw: string, kind: MetricKind): CountValue | null | "bad" {
  const t = raw.trim().replace(/\s|,(?=\d{3}\b)/g, "");
  if (!t) return null;
  if (/^<\s?10$/.test(t)) return kind === "count" ? { value: null, small: true } : "bad";
  const n = Number(t.replace(/%$/, ""));
  if (!Number.isFinite(n) || n < 0) return "bad";
  if (kind === "count" && !Number.isInteger(n)) return "bad";
  return kind === "count" ? normaliseCount({ value: n, small: false }) : { value: n, small: false };
}

/**
 * Values pasted from the partner's returned template: CSV rows that start with the metric key (as the
 * template has them), or one value per line in the template's order.
 */
export function parsePasted(text: string, metrics: Metric[]): { values: Map<string, string>; problems: string[] } {
  const values = new Map<string, string>();
  const problems: string[] = [];
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const keys = new Set(metrics.map((m) => m.key));
  const csv = lines.filter((l) => !l.startsWith("#") && !/^metric[_ ]key/i.test(l));
  const keyed = csv.filter((l) => keys.has(splitCsv(l)[0] ?? ""));
  if (keyed.length) {
    for (const l of keyed) {
      const cells = splitCsv(l);
      values.set(cells[0], (cells[2] ?? "").trim());
    }
  } else if (csv.length) {
    if (csv.length > metrics.length) problems.push(`${csv.length} values pasted for ${metrics.length} counts: paste the value column of the template only.`);
    csv.slice(0, metrics.length).forEach((v, i) => values.set(metrics[i].key, v));
  }
  return { values, problems };
}
function splitCsv(line: string): string[] {
  const out: string[] = [];
  let cur = "";
  let q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (q) {
      if (c === '"' && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (c === '"') q = false;
      else cur += c;
    } else if (c === '"') q = true;
    else if (c === "," || c === ";" || c === "\t") {
      out.push(cur);
      cur = "";
    } else cur += c;
  }
  out.push(cur);
  return out;
}

/** The checks on one partner's counts, in words. */
export function countProblems(metrics: Metric[], counts: Map<string, CountValue>): string[] {
  const out: string[] = [];
  const attr = metrics.filter((m) => m.group === "Attrition");
  out.push(...attritionProblems([...attr, ...metrics.filter((m) => m.key === "cohort")].map((m) => ({ label: m.label, count: counts.get(m.key) }))));
  const cohort = counts.get("cohort");
  for (const [group, label] of [
    ["Sex", "Women and men"],
    ["Age at index", "Age bands"],
    ["Index year", "Index years"],
    ["Arms", "Arms"],
  ] as const) {
    const parts = metrics.filter((m) => m.group === group).map((m) => counts.get(m.key)).filter((c): c is CountValue => !!c);
    const p = partsProblem(label, cohort, parts);
    if (p) out.push(p);
  }
  for (const m of metrics.filter((x) => x.group === "Outcome events")) {
    const ev = counts.get(m.key);
    if (!ev || ev.value === null) continue;
    const arm = m.key.split(":")[2];
    const base = arm ? counts.get(`arm:${arm}`) : cohort;
    if (base && base.value !== null && ev.value > base.value) out.push(`${m.label}: ${ev.value} events is more than the ${arm ? "arm" : "cohort"} (${base.value}).`);
  }
  for (const m of metrics.filter((x) => x.group === "Biomarker" && x.key.endsWith(":positive"))) {
    const pos = counts.get(m.key);
    const tested = counts.get(m.key.replace(":positive", ":tested"));
    if (pos && tested && pos.value !== null && tested.value !== null && pos.value > tested.value) out.push(`${m.label}: more meeting it (${pos.value}) than tested (${tested.value}).`);
  }
  for (const m of metrics.filter((x) => x.kind === "percent")) {
    const p = percentProblem(m.label, counts.get(m.key));
    if (p) out.push(p);
  }
  return out;
}

export const missingRequired = (metrics: Metric[], counts: Map<string, CountValue>) => metrics.filter((m) => m.required && !counts.has(m.key));

// ---------- pooled results and precision ----------

/** Rows worth showing: required counts, and optional ones at least one partner gave. */
export const shownRows = (rows: PooledRow[]) => rows.filter((r) => r.metric.required || r.perPartner.some((v) => v !== "–"));

export interface PooledRow {
  metric: Metric;
  perPartner: string[];
  pooled: string;
  total: number;
  small: number;
}

/** One row per metric: each partner's count as shown, and the pooled count ("at least N" when any reported "<10"). Percentages are not pooled. */
export function pooledTable(metrics: Metric[], partners: Map<string, CountValue>[]): PooledRow[] {
  return metrics.map((m) => {
    const cells = partners.map((p) => p.get(m.key));
    if (m.kind !== "count") return { metric: m, perPartner: cells.map((c) => (c?.value === null || !c ? "–" : m.kind === "percent" ? `${c.value}%` : c.value.toLocaleString("en-GB"))), pooled: m.kind === "number" ? pool(cells).text : "not pooled", total: pool(cells).total, small: 0 };
    const p = pool(cells);
    const gaps = p.missing && p.missing < cells.length ? ` (${p.missing} place${p.missing === 1 ? "" : "s"} did not give it)` : "";
    return { metric: m, perPartner: cells.map((c) => showCount(c)), pooled: p.missing === cells.length ? "–" : `${p.text}${gaps}`, total: p.total, small: p.small };
  });
}

/** Precision of the pooled cohort for the study's types, each line with its formula. */
export function precisionLines(studyTypes: StudyType[], metrics: Metric[], pooled: PooledRow[]): { title: string; text: string; formula: string; plain: string }[] {
  const get = (key: string) => pooled.find((p) => p.metric.key === key);
  const cohort = get("cohort");
  const out: { title: string; text: string; formula: string; plain: string }[] = [];
  const atLeast = (r?: PooledRow) => (r && r.small ? "at least " : "");
  if (cohort && cohort.total > 0 && (studyTypes.includes("descriptive") || !studyTypes.length)) {
    const hw = proportionHalfWidth(cohort.total);
    out.push({ title: "Descriptive", text: `With ${atLeast(cohort)}${cohort.total.toLocaleString("en-GB")} patients, a proportion is estimated to within ±${(hw * 100).toFixed(1)} percentage points (95% CI, widest case).`, formula: "Half-width = 1.96 × √(p(1−p)/n), p = 0.5", plain: `Any percentage reported for this cohort (for example the share of patients on a treatment) would be accurate to about ±${(hw * 100).toFixed(1)} percentage points.` });
  }
  if (studyTypes.includes("comparative")) {
    const evRows = pooled.filter((p) => p.metric.group === "Outcome events" && p.metric.key.split(":").length === 3);
    const byOutcome = new Map<string, PooledRow[]>();
    for (const r of evRows) byOutcome.set(r.metric.key.split(":")[1], [...(byOutcome.get(r.metric.key.split(":")[1]) ?? []), r]);
    for (const rows of byOutcome.values()) {
      const events = rows.reduce((n, r) => n + r.total, 0);
      const arms = rows.map((r) => get(`arm:${r.metric.key.split(":")[2]}`)?.total ?? 0);
      const all = arms.reduce((a, b) => a + b, 0);
      const share = all > 0 && arms.length === 2 ? Math.min(arms[0], arms[1]) / all : 0.5;
      if (events > 0) {
        const d = detectableHr(events, 0.8, share);
        const name = rows[0].metric.label.split(": events")[0];
        out.push({
          title: `Comparative: ${name}`,
          text: `${events.toLocaleString("en-GB")} events in the two arms detect a hazard ratio of ${d.below.toFixed(2)} or below (or ${d.above.toFixed(2)} or above) with 80% power at two-sided 5%. A hazard ratio of 0.70 needs ${eventsNeeded(0.7, 0.8, share).toLocaleString("en-GB")} events.`,
          formula: `Schoenfeld: D = (1.96 + 0.84)² / (q(1−q) × ln(HR)²), q = ${share.toFixed(2)} (the smaller arm's share)`,
          plain: (() => {
            const pct = Math.round((1 - d.below) * 100);
            const need = eventsNeeded(0.7, 0.8, share);
            return `If one arm lowers the risk of the outcome by about ${pct}% or more compared with the other, the study would have a good chance (80%) of showing it; smaller differences could be missed. Showing a 30% lower risk needs ${need.toLocaleString("en-GB")} events: ${events >= need ? "the pooled counts have enough" : `${(need - events).toLocaleString("en-GB")} more than the pooled counts give`}.`;
          })(),
        });
      }
    }
  }
  if (studyTypes.includes("burden")) {
    const pt = get("pt");
    for (const r of pooled.filter((p) => p.metric.group === "Outcome events" && p.metric.key.split(":").length === 2)) {
      if (pt && pt.total > 0 && r.total > 0) {
        const ci = rateCi(r.total, pt.total, 1000);
        out.push({ title: `Burden: ${r.metric.label.replace(": events", "")}`, text: `${ci.rate.toFixed(1)} per 1,000 person-years (95% CI ${ci.low.toFixed(1)} to ${ci.high.toFixed(1)}).`, formula: "Rate = events / person-years; CI by Byar's approximation to the exact Poisson limits", plain: `About ${ci.rate.toFixed(1)} events for every 1,000 patients followed for one year; the true rate most likely lies between ${ci.low.toFixed(1)} and ${ci.high.toFixed(1)}.` });
      }
    }
  }
  if (studyTypes.includes("biomarker")) {
    for (const r of pooled.filter((p) => p.metric.key.endsWith(":positive"))) {
      const tested = get(r.metric.key.replace(":positive", ":tested"));
      if (tested && tested.total > 0)
        out.push({ title: `Biomarker: ${r.metric.label.replace(": meeting it", "")}`, text: `${atLeast(r)}${r.total.toLocaleString("en-GB")} of ${atLeast(tested)}${tested.total.toLocaleString("en-GB")} tested meet it (${((r.total / tested.total) * 100).toFixed(0)}%).`, formula: "Share = meeting it / tested (pooled released counts)", plain: `About ${((r.total / tested.total) * 100).toFixed(0)}% of tested patients meet the biomarker criterion, which gives ${atLeast(r)}${r.total.toLocaleString("en-GB")} patients for the subgroup.` });
    }
  }
  void metrics;
  return out;
}

// ---------- the file the queries travel in ----------

const HEAD = ["Key", "What to count", "Your count", "Comment"];
export const unitOf = (m: Pick<Metric, "kind" | "required">) => `${m.kind === "percent" ? " (%)" : m.kind === "number" ? " (number)" : ""}${m.required ? "" : " (if available)"}`;

/** The two sheets of the Excel file a hospital fills in: what to count, and the criteria with their codes. It names no customer and no study. */
export function querySheets(condition: string, version: number, items: PackItem[], metrics: Metric[]): Sheet[] {
  return [
    {
      name: "Counts",
      widths: [26, 80, 16, 40],
      rows: [
        [{ t: `Counts for a planned study on ${condition} (queries v${version})`, style: "title" }],
        [{ t: "Please write one number in the third column. Counts only, never data of single patients. Write <10 for any count from 1 to 9, and leave empty what your records cannot give." }],
        [],
        HEAD.map((t) => ({ t, style: "head" as const })),
        ...metrics.map((m) => [{ t: m.key, style: "key" as const }, { t: `${m.label}${unitOf(m)}` }, { t: "", style: "fill" as const }, { t: "", style: "fill" as const }]),
      ],
    },
    {
      name: "Criteria and codes",
      widths: [18, 70, 46, 60],
      rows: [
        [{ t: "The criteria, in the order to apply them", style: "title" }],
        [],
        ["Kind", "Criterion", "Details", "Codes"].map((t) => ({ t, style: "head" as const })),
        ...items.map((i) => [
          { t: KIND_LABEL[i.kind] },
          { t: i.wording },
          { t: [valuesText(i.values), i.window ? `window: ${i.window}` : "", i.arm ? `arm: ${i.arm}` : ""].filter(Boolean).join("; ") },
          { t: i.codes.map((c) => `${c.system} ${c.code}`).join(", ") },
        ]),
      ],
    },
  ];
}

/** The rows of a returned Excel file as text `parsePasted` reads: the sheet that holds the keys, whatever was done to the rest. */
export function countsInSheets(sheets: Iterable<string[][]>, metrics: Metric[]): string {
  const keys = new Set(metrics.map((m) => m.key));
  for (const rows of sheets) {
    const mine = rows.filter((r) => keys.has((r[0] ?? "").trim()));
    if (mine.length) return mine.map((r) => [r[0].trim(), "", (r[2] ?? "").trim()].map(csvCell).join(",")).join("\n");
  }
  return "";
}
