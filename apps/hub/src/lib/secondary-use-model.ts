/**
 * EHDS Secondary use (roadmap): the dataset description (Article 77(1)) and the data quality and
 * utility label (Article 78(3), points a to f), built from facts computed on the synthetic extract.
 * Pure functions, unit-tested. Nothing is estimated: what the data cannot show (accuracy,
 * representativity) is marked "not assessed", and what only the hospital knows is "declared".
 */
import type { SecondaryUseContent } from "@demo-hub/content";

type Dataset = SecondaryUseContent["catalogue"]["datasets"][number];

export interface DatasetFacts {
  datasetId: string;
  patients: number;
  female: number;
  male: number;
  ageBands: { band: string; n: number }[];
  period: { from: string; to: string };
  extractEnd: string;
  meanFollowUpMonths: number;
  /** Share of patients with each kind of data (0 to 1). */
  completeness: { id: string; label: string; share: number }[];
  duplicates: number;
  invalidAges: number;
  outsideObservation: number;
  afterDeath: number;
  /** Share of patients linked to the mortality registry; null where the dataset has no such link. */
  mortalityLinked: number | null;
  tables: { table: string; rows: number }[];
  concepts: number;
  byIndication: { id: string; name: string; n: number }[];
}

export type LabelStatus = "ok" | "flag" | "declared" | "not-assessed";
export interface LabelItem {
  label: string;
  value: string;
  status: LabelStatus;
}
export interface LabelElement {
  point: string;
  name: string;
  how: string;
  items: LabelItem[];
}

/** Counts 1 to 9 are shown as "<10", as everywhere in the hub. */
export const fmtCount = (n: number) => (n > 0 && n < 10 ? "<10" : n.toLocaleString("en-GB"));
const pct = (share: number) => `${Math.round(share * 100)}%`;
const monthName = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
const monthsBetween = (a: string, b: string) => (Number(b.slice(0, 4)) - Number(a.slice(0, 4))) * 12 + Number(b.slice(5, 7)) - Number(a.slice(5, 7));

export function buildLabel(
  c: SecondaryUseContent,
  ds: Dataset,
  f: DatasetFacts,
  maturity: { level: number; name: string; source: string } | null,
): LabelElement[] {
  const how = new Map<string, { name: string; how: string }>(c.catalogue.label.map((l) => [l.point, l]));
  const el = (point: string, items: LabelItem[]): LabelElement => ({ point, name: how.get(point)!.name, how: how.get(point)!.how, items });
  const zero = (n: number): LabelStatus => (n === 0 ? "ok" : "flag");
  const flagBelow = c.catalogue.flag_below;
  const lag = monthsBetween(f.period.to, f.extractEnd);

  return [
    el("a", [
      { label: "Data model", value: ds.model, status: ds.mapped ? "ok" : "flag" },
      ds.mapped
        ? { label: "Data dictionary", value: `${f.tables.length} tables, ${fmtCount(f.concepts)} concepts in use`, status: "ok" }
        : { label: "Data dictionary", value: "Not yet in a standard model", status: "flag" },
      { label: "Sources", value: ds.sources.join(", "), status: "ok" },
    ]),
    el("b", [
      ...f.completeness.map((x) => ({ label: `Completeness: ${x.label}`, value: pct(x.share), status: (x.share < flagBelow ? "flag" : "ok") as LabelStatus })),
      { label: "Uniqueness", value: f.duplicates === 0 ? "No duplicate records" : `${fmtCount(f.duplicates)} duplicate records`, status: zero(f.duplicates) },
      { label: "Validity", value: f.invalidAges + f.outsideObservation === 0 ? "Ages and dates within range" : `${fmtCount(f.invalidAges + f.outsideObservation)} records out of range`, status: zero(f.invalidAges + f.outsideObservation) },
      { label: "Consistency", value: f.afterDeath === 0 ? "No diagnosis after death" : `${fmtCount(f.afterDeath)} diagnoses after death`, status: zero(f.afterDeath) },
      { label: "Timeliness", value: lag === 0 ? `Latest record ${monthName(f.period.to)}, the end of the extract` : `Latest record ${monthName(f.period.to)}; ${lag} ${lag === 1 ? "month" : "months"} before the end of the extract`, status: "ok" },
      { label: "Accuracy", value: "Needs checks against the source records", status: "not-assessed" },
    ]),
    el("c", [
      maturity
        ? { label: "Quality management maturity", value: `${maturity.level} ${maturity.name}`, status: maturity.level >= 3 ? "ok" : "flag" }
        : { label: "Quality management maturity", value: "Not assessed", status: "not-assessed" },
      { label: "Source", value: maturity?.source ?? "EHDS Readiness Assessment", status: "ok" },
    ]),
    el("d", [
      { label: "Period", value: `${monthName(f.period.from)} to ${monthName(f.period.to)}`, status: "ok" },
      { label: "Population", value: `${fmtCount(f.patients)} patients: ${pct(f.female / Math.max(1, f.patients))} female, ${pct(f.male / Math.max(1, f.patients))} male`, status: "ok" },
      { label: "Age at diagnosis", value: f.ageBands.map((b) => `${b.band}: ${pct(b.n / Math.max(1, f.patients))}`).join(", "), status: "ok" },
      { label: "Average time a person appears", value: `${f.meanFollowUpMonths.toFixed(1)} months of follow-up`, status: "ok" },
      { label: "Representativity", value: "Needs a reference population", status: "not-assessed" },
    ]),
    el("e", [
      { label: "From collection to the dataset", value: ds.declared.refresh, status: "declared" },
      { label: "Time to provide data after a permit", value: ds.declared.provision, status: "declared" },
    ]),
    el("f", [
      f.mortalityLinked === null
        ? { label: "Linked to the mortality registry", value: "No link", status: "ok" }
        : { label: "Linked to the mortality registry", value: `${pct(f.mortalityLinked)} of patients`, status: f.mortalityLinked < flagBelow ? "flag" : "ok" },
      { label: "Merged sources", value: ds.sources.length > 1 ? `${ds.sources.length} sources linked by patient` : "One source", status: "ok" },
    ]),
  ];
}

export interface DatasetDescription {
  fields: { id: "source" | "scope" | "characteristics" | "nature" | "conditions"; label: string; value: string }[];
  machine: Record<string, unknown>;
}

/** The description Article 77(1) asks for: source, scope, main characteristics, nature, conditions. */
const listWith = (xs: string[], word: "and" | "or") => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} ${word} ${xs[xs.length - 1]}`);

export function datasetDescription(c: SecondaryUseContent, ds: Dataset, f: DatasetFacts, categoryNames: Record<string, string>): DatasetDescription {
  const cats = ds.categories.map((p) => `(${p}) ${categoryNames[p] ?? ""}`.trim());
  const fields: DatasetDescription["fields"] = [
    { id: "source", label: "Source", value: `${c.catalogue.hospital}: ${ds.sources.join(", ")}` },
    { id: "scope", label: "Scope", value: `${fmtCount(f.patients)} patients with ${listWith(f.byIndication.map((i) => i.name.toLowerCase()), "or")}, diagnosed ${monthName(f.period.from)} to ${monthName(f.period.to)}` },
    {
      id: "characteristics",
      label: "Main characteristics",
      value: `${listWith(f.completeness.map((x) => x.label.toLowerCase()), "and")}${f.mortalityLinked === null ? "" : ", linked to the mortality registry"}; follow-up ${f.meanFollowUpMonths.toFixed(1)} months on average`,
    },
    { id: "nature", label: "Nature", value: `Patient-level records. ${ds.model}. Categories in Article 51(1): ${cats.join("; ")}` },
    { id: "conditions", label: "Conditions for making the data available", value: ds.conditions },
  ];
  // Illustrative machine-readable view: not the format the catalogue will use.
  const machine = {
    illustrative: true,
    dataset: ds.id,
    title: ds.name,
    holder: c.catalogue.hospital,
    article_51_categories: ds.categories,
    population: f.patients,
    period: f.period,
    data_model: ds.model,
    completeness: Object.fromEntries(f.completeness.map((x) => [x.id, Math.round(x.share * 100) / 100])),
    conditions: ds.conditions,
  };
  return { fields, machine };
}

/** Article 51(1) category names, read from the verbatim excerpt ("(a) electronic health data from EHRs;"). */
export function categoryNamesFrom(excerptText: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const line of excerptText.split("\n")) {
    const m = line.match(/^\(([a-q])\) (.+?)[;.]?$/);
    if (m) out[m[1]] = m[2].replace(/;? and$/, "");
  }
  return out;
}
