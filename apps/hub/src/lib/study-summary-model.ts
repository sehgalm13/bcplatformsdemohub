import { checkValues, findQuote, foldWithMap, numbersIn } from "./protocol-check";

/**
 * "The study at a glance" (pure, unit-tested): Claude's sixth request returns a summary, the medicines the
 * protocol names, its major gaps and the design as parts; the hub checks every part against the protocol
 * text (`checkSummary`) and draws the schematic from the checked parts and the criteria (`buildSchematic`).
 * Nothing is drawn that is not stated: a missing index date, group or window bound is shown as missing.
 */

export const OVERVIEW_TOPICS = ["question", "design", "population", "exposure", "comparator", "outcome", "data", "period", "follow_up"] as const;
export const DRUG_ROLES = ["exposure", "comparator", "criterion", "outcome", "background", "other"] as const;
export const DESIGN_SHAPES = ["cohort", "comparative_cohort", "single_arm_external", "case_control", "self_controlled", "cross_sectional", "other"] as const;
export const GROUP_ROLES = ["exposure", "comparator", "cohort", "case", "control", "subgroup"] as const;
export const WINDOW_KINDS = ["lookback", "washout", "exposure", "follow_up", "outcome", "grace", "other"] as const;
export const UNITS = ["days", "weeks", "months", "years"] as const;

export type OverviewTopic = (typeof OVERVIEW_TOPICS)[number];
export type DrugRole = (typeof DRUG_ROLES)[number];
export type DesignShape = (typeof DESIGN_SHAPES)[number];
export type GroupRole = (typeof GROUP_ROLES)[number];
export type WindowKind = (typeof WINDOW_KINDS)[number];
export type Unit = (typeof UNITS)[number];

export const TOPIC_LABEL: Record<OverviewTopic, string> = {
  question: "Question", design: "Design", population: "Population", exposure: "Exposure", comparator: "Comparator",
  outcome: "Outcome", data: "Data", period: "Period", follow_up: "Follow-up",
};
export const ROLE_LABEL: Record<DrugRole, string> = {
  exposure: "Exposure", comparator: "Comparator", criterion: "In a criterion", outcome: "Outcome", background: "Background treatment", other: "Other",
};
export const SHAPE_LABEL: Record<DesignShape, string> = {
  cohort: "Cohort study (one cohort described)",
  comparative_cohort: "Comparative cohort study",
  single_arm_external: "Single group against an external comparator",
  case_control: "Case-control study",
  self_controlled: "Self-controlled design",
  cross_sectional: "Cross-sectional study",
  other: "Other design",
};
export const GROUP_ROLE_LABEL: Record<GroupRole, string> = {
  exposure: "Exposure group", comparator: "Comparator", cohort: "Cohort", case: "Cases", control: "Controls", subgroup: "Subgroup",
};
export const WINDOW_LABEL: Record<WindowKind, string> = {
  lookback: "Look-back", washout: "Washout", exposure: "Exposure assessment", follow_up: "Follow-up", outcome: "Outcome assessment", grace: "Grace period", other: "Window",
};

/** Claude's answer, as the structured output gives it. */
export interface RawSummary {
  overview: { topic: OverviewTopic; text: string; quote: string }[];
  drugs: { name: string; role: DrugRole; drug_class: string; mechanism: string; quote: string }[];
  gaps: { topic: string; gap: string; why: string; question: string; quote: string }[];
  design: {
    shape: DesignShape;
    source: { text: string; quote: string };
    index: { text: string; quote: string };
    groups: { name: string; role: GroupRole; definition: string; quote: string }[];
    windows: { label: string; kind: WindowKind; start: number | null; end: number | null; unit: Unit; start_open: boolean; end_open: boolean; relative_to: string; text: string; quote: string }[];
    period: { from: string; to: string; quote: string };
    outcomes: { name: string; quote: string }[];
  };
  note: string;
}

type Span = [number, number];
export interface SummaryPoint { topic: OverviewTopic; text: string; quote: string; span: Span }
export interface SummaryDrug { name: string; role: DrugRole; drugClass: string; mechanism: string; quote: string; span?: Span }
export interface SummaryGap { topic: string; gap: string; why: string; question: string; quote: string; span?: Span; /** set once added as a point to settle */ added?: boolean }
export interface DesignPart { text: string; quote: string; span: Span }
export interface DesignGroup { name: string; role: GroupRole; definition: string; quote: string; span: Span }
export interface DesignWindow {
  label: string;
  kind: WindowKind;
  start: number | null;
  end: number | null;
  unit: Unit;
  startOpen: boolean;
  endOpen: boolean;
  relativeTo: string;
  text: string;
  quote: string;
  span: Span;
  /** numbers removed because they are not in the quote */
  removed: string[];
}
export interface CheckedDesign {
  shape: DesignShape;
  source: DesignPart | null;
  index: DesignPart | null;
  groups: DesignGroup[];
  windows: DesignWindow[];
  period: { from: string; to: string; quote: string; span: Span } | null;
  outcomes: { name: string; quote: string; span: Span }[];
}
export interface CheckedSummary {
  overview: SummaryPoint[];
  drugs: SummaryDrug[];
  gaps: SummaryGap[];
  design: CheckedDesign;
  note: string;
  dropped: { part: string; text: string; why: string }[];
}

/** One line of plain text: no links or email addresses, at most `max` characters. */
export function line(s: unknown, max = 300): string {
  const t = String(s ?? "")
    .replace(/\bhttps?:\/\/\S+|\bwww\.\S+/gi, "")
    .replace(/\S+@\S+\.\S+/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t;
}

const unitWord = (n: number, u: Unit) => `${n} ${Math.abs(n) === 1 ? u.replace(/s$/, "") : u}`;
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Does the protocol name this medicine or class (whole words, folded case and spacing)? */
export function namesIn(text: string, name: string, folded = foldWithMap(text)): boolean {
  const n = foldWithMap(name).folded.trim();
  if (n.length < 3) return false;
  return new RegExp(`(^|[^a-z0-9])${esc(n)}($|[^a-z0-9])`).test(folded.folded);
}

/** Check Claude's answer against the protocol text: quotes found, medicines named, window numbers in their quotes. */
export function checkSummary(text: string, raw: RawSummary): CheckedSummary {
  const folded = foldWithMap(text);
  const dropped: CheckedSummary["dropped"] = [];
  const find = (q: string) => (q.trim() ? findQuote(text, q, folded) : null);
  const drop = (part: string, what: string, why = "quote not found in the protocol") => dropped.push({ part, text: line(what, 160), why });

  const overview: SummaryPoint[] = [];
  for (const p of raw.overview ?? []) {
    const t = line(p.text, 300);
    if (!t || overview.some((o) => o.topic === p.topic)) continue;
    const span = find(p.quote);
    if (!span) drop("summary", t);
    else overview.push({ topic: p.topic, text: t, quote: p.quote.trim(), span });
  }
  overview.sort((a, b) => OVERVIEW_TOPICS.indexOf(a.topic) - OVERVIEW_TOPICS.indexOf(b.topic));

  const drugs: SummaryDrug[] = [];
  for (const d of raw.drugs ?? []) {
    const name = line(d.name, 80);
    if (!name || drugs.some((x) => foldWithMap(x.name).folded === foldWithMap(name).folded)) continue;
    if (!namesIn(text, name, folded)) {
      drop("medicine", name, "not named in the protocol");
      continue;
    }
    const span = find(d.quote) ?? undefined;
    drugs.push({ name, role: d.role, drugClass: line(d.drug_class, 80), mechanism: line(d.mechanism, 200), quote: span ? d.quote.trim() : "", ...(span ? { span } : {}) });
  }

  const gaps: SummaryGap[] = [];
  for (const g of raw.gaps ?? []) {
    const gap = line(g.gap, 300);
    if (!gap || gaps.length >= 6) continue;
    const span = find(g.quote) ?? undefined;
    gaps.push({ topic: line(g.topic, 60) || "Gap", gap, why: line(g.why, 300), question: line(g.question, 300), quote: span ? g.quote.trim() : "", ...(span ? { span } : {}) });
  }

  const d = raw.design;
  const part = (name: string, p: { text: string; quote: string } | undefined): DesignPart | null => {
    const t = line(p?.text, 160);
    if (!t) return null;
    const span = find(p!.quote);
    if (!span) {
      drop(name, t);
      return null;
    }
    return { text: t, quote: p!.quote.trim(), span };
  };
  const groups: DesignGroup[] = [];
  for (const g of d?.groups ?? []) {
    const name = line(g.name, 80);
    if (!name) continue;
    const span = find(g.quote);
    if (!span) drop("group", name);
    else groups.push({ name, role: g.role, definition: line(g.definition, 200), quote: g.quote.trim(), span });
  }
  const windows: DesignWindow[] = [];
  for (const w of d?.windows ?? []) {
    const label = line(w.label, 60) || WINDOW_LABEL[w.kind];
    const span = find(w.quote);
    if (!span) {
      drop("window", label);
      continue;
    }
    const have = numbersIn(w.quote);
    const removed: string[] = [];
    const keep = (v: number | null, which: string) => {
      if (v === null || v === undefined || !Number.isFinite(v)) return null;
      if (v === 0 || have.has(Math.abs(v))) return v;
      removed.push(`${which} ${v < 0 ? "−" : ""}${unitWord(Math.abs(v), w.unit)} (not in the quote)`);
      return null;
    };
    const start = keep(w.start, "start");
    const end = keep(w.end, "end");
    windows.push({
      label, kind: w.kind, unit: w.unit, relativeTo: line(w.relative_to, 60) || "index date", text: line(w.text, 200), quote: w.quote.trim(), span, removed,
      start, end,
      startOpen: start === null && !!w.start_open && w.start === null,
      endOpen: end === null && !!w.end_open && w.end === null,
    });
  }
  let period: CheckedDesign["period"] = null;
  if (d?.period && (d.period.from || d.period.to)) {
    const span = find(d.period.quote);
    if (!span) drop("period", `${d.period.from}–${d.period.to}`);
    else {
      const v = checkValues({ from: d.period.from || undefined, to: d.period.to || undefined }, d.period.quote).values;
      if (v.from || v.to) period = { from: String(v.from ?? ""), to: String(v.to ?? ""), quote: d.period.quote.trim(), span };
    }
  }
  const outcomes: CheckedDesign["outcomes"] = [];
  for (const o of d?.outcomes ?? []) {
    const name = line(o.name, 120);
    if (!name) continue;
    const span = find(o.quote);
    if (!span) drop("outcome", name);
    else outcomes.push({ name, quote: o.quote.trim(), span });
  }
  return {
    overview,
    drugs,
    gaps,
    design: { shape: d?.shape ?? "other", source: part("source", d?.source), index: part("index date", d?.index), groups, windows, period, outcomes },
    note: line(raw.note, 400),
    dropped,
  };
}

// ---------- the schematic ----------

export interface SchematicItem {
  id: string;
  kind: string;
  arm: string;
  wording: string;
  quote: string;
  window?: string;
  values?: { from?: string; to?: string };
}

export interface FlowBox { text: string; detail?: string; itemId?: string; quote?: string }
export interface Bound { days: number | null; open: boolean; label: string }
export interface TimelineRow {
  label: string;
  kind: WindowKind;
  text: string;
  relativeTo: string;
  /** counted from something other than the index date: drawn, but said so */
  otherAnchor: boolean;
  from: Bound;
  to: Bound;
  quote: string;
  itemId?: string;
}
export interface Schematic {
  shape: DesignShape;
  shapeLabel: string;
  source: FlowBox | null;
  period: FlowBox | null;
  inclusion: FlowBox[];
  exclusion: FlowBox[];
  index: FlowBox | null;
  groups: (FlowBox & { role: GroupRole })[];
  outcomes: FlowBox[];
  rows: TimelineRow[];
  /** furthest stated distances before and after the index date, in days (for the scale) */
  before: number;
  after: number;
  /** what the drawing shows as missing, in plain words */
  missing: string[];
  /** where the criteria come from */
  itemsFrom: "confirmed" | "proposals" | "none";
}

const DAYS: Record<Unit, number> = { days: 1, weeks: 7, months: 30.44, years: 365.25 };

/** A window bound as days (for placing it) and a label in the protocol's own unit (for reading it). */
export function bound(v: number | null, open: boolean, unit: Unit, side: "start" | "end"): Bound {
  if (v !== null) return { days: v * DAYS[unit], open: false, label: v === 0 ? "index date" : `${unitWord(Math.abs(v), unit)} ${v < 0 ? "before" : "after"}` };
  if (open) return { days: null, open: true, label: side === "start" ? "any time before" : "until an event (open)" };
  return { days: null, open: false, label: "not stated" };
}

const norm = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();
/** The item whose protocol words overlap this part's quote, for a link to it. */
export function itemFor(quote: string, items: SchematicItem[], kinds?: string[]): string | undefined {
  const q = norm(quote);
  if (q.length < 8) return undefined;
  return items.find((i) => (!kinds || kinds.includes(i.kind)) && i.quote && (norm(i.quote).includes(q) || q.includes(norm(i.quote))))?.id;
}

/**
 * The schematic, from the checked design and the criteria (confirmed items, or the reading's proposals before
 * any is confirmed). The flow's criteria come from the items; groups, windows and outcomes from the design,
 * falling back to the items when the design has none.
 */
export function buildSchematic(design: CheckedDesign, items: SchematicItem[], itemsFrom: Schematic["itemsFrom"]): Schematic {
  const of = (k: string) => items.filter((i) => i.kind === k);
  const box = (i: SchematicItem): FlowBox => ({ text: i.wording, itemId: i.id, quote: i.quote, ...(i.window ? { detail: i.window } : {}) });
  const periodItem = of("period")[0];
  const indexItem = of("index")[0];
  const groups: Schematic["groups"] = design.groups.length
    ? design.groups.map((g) => ({ text: g.name, detail: g.definition, role: g.role, quote: g.quote, itemId: itemFor(g.quote, items, ["arm", "inclusion"]) }))
    : [...new Map(of("arm").map((i) => [i.arm || i.wording, i])).values()].map((i) => ({ text: i.arm || i.wording, detail: i.arm ? i.wording : undefined, role: "exposure" as GroupRole, itemId: i.id, quote: i.quote }));
  const outcomes: FlowBox[] = design.outcomes.length
    ? design.outcomes.map((o) => ({ text: o.name, quote: o.quote, itemId: itemFor(o.quote, items, ["outcome"]) }))
    : of("outcome").map(box);
  const rows: TimelineRow[] = design.windows.map((w) => {
    const otherAnchor = !/index/i.test(w.relativeTo);
    return {
      label: w.label,
      kind: w.kind,
      text: w.text,
      relativeTo: w.relativeTo,
      otherAnchor,
      from: bound(w.start, w.startOpen, w.unit, "start"),
      to: bound(w.end, w.endOpen, w.unit, "end"),
      quote: w.quote,
      itemId: itemFor(w.quote, items),
    };
  });
  rows.sort((a, b) => (a.from.days ?? (a.from.open ? -Infinity : a.to.days ?? 0)) - (b.from.days ?? (b.from.open ? -Infinity : b.to.days ?? 0)));
  const stated = rows.flatMap((r) => [r.from.days, r.to.days]).filter((d): d is number => d !== null);
  const before = Math.max(0, ...stated.map((d) => -d));
  const after = Math.max(0, ...stated);

  const period = design.period
    ? { text: [design.period.from, design.period.to].filter(Boolean).join(" to ") || "stated", quote: design.period.quote, itemId: itemFor(design.period.quote, items, ["period"]) }
    : periodItem?.values?.from || periodItem?.values?.to
      ? { text: [periodItem.values.from, periodItem.values.to].filter(Boolean).join(" to "), itemId: periodItem.id, quote: periodItem.quote }
      : null;
  const index = design.index
    ? { text: design.index.text, quote: design.index.quote, itemId: itemFor(design.index.quote, items, ["index"]) ?? indexItem?.id }
    : indexItem
      ? box(indexItem)
      : null;

  const missing: string[] = [];
  if (!index) missing.push("No index date (time zero) is stated.");
  if (!period) missing.push("No study period is stated.");
  if (!groups.length) missing.push("No cohort, arm or comparator is stated.");
  if (!outcomes.length) missing.push("No outcome is stated.");
  if (!rows.some((r) => r.kind === "follow_up")) missing.push("No follow-up window is stated.");
  for (const r of rows) {
    if (r.from.label === "not stated" && r.to.label === "not stated") missing.push(`${r.label}: neither end is stated.`);
    else if (r.from.label === "not stated") missing.push(`${r.label}: its start is not stated.`);
    else if (r.to.label === "not stated") missing.push(`${r.label}: its end is not stated.`);
  }

  return {
    shape: design.shape,
    shapeLabel: SHAPE_LABEL[design.shape],
    source: design.source ? { text: design.source.text, quote: design.source.quote } : null,
    period,
    inclusion: of("inclusion").map(box),
    exclusion: of("exclusion").map(box),
    index,
    groups,
    outcomes,
    rows,
    before,
    after,
    missing,
    itemsFrom,
  };
}

/** A short fingerprint of the criteria, to tell when they changed after the summary was written. */
export function itemsKey(items: { kind: string; arm: string; wording: string; window?: string }[]): string {
  const s = items
    .map((i) => [i.kind, i.arm, i.wording, i.window ?? ""].join("\u0001"))
    .sort()
    .join("\u0002");
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return `${items.length}-${(h >>> 0).toString(36)}`;
}

/** Horizontal place (0..1) of a day count on the timeline: each side of the index date scaled to its furthest stated point. */
export function place(days: number, before: number, after: number): number {
  const left = before > 0 ? (after > 0 ? Math.max(0.3, Math.min(0.7, before / (before + after))) : 0.82) : after > 0 ? 0.18 : 0.5;
  if (days <= 0) return before > 0 ? left * (1 + days / before) : left;
  return after > 0 ? left + (1 - left) * (days / after) : left;
}
