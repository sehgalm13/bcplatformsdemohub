import "server-only";
import { biomarkerResult, col, loadCatalyst, loadUnify, type CatalystFile } from "@demo-hub/content";
import type { PromptVocabulary } from "./catalyst-prompt";
import { getContent } from "./content";
import { buildCohort, querySynthetic, quote, runFeasibility } from "./simulator";
import { count, type Count, type SimulatorRequestInput, type SimulatorResult } from "./simulator-query";
import { readOnce } from "./shared";

/**
 * The BC Catalyst walkthrough: fixed queries on the harmonized synthetic OMOP extract (the one
 * the BC Unify walkthrough ends with). Every number is synthetic and computed at runtime; counts
 * from 1 to 9 show as "<10".
 */

export type SegmentDim = "country" | "sex" | "age" | "stage" | "subtype" | "treatment" | `biomarker:${string}`;

export interface Segment {
  key: string;
  label: string;
  n: Count;
}

export interface Composition {
  result: SimulatorResult;
  dim: SegmentDim;
  dimLabel: string;
  dims: { id: SegmentDim; label: string }[];
  segments: Segment[];
}

export function catalystContent(): Pick<CatalystFile, "product" | "framing" | "capabilities" | "benefits" | "questions" | "prompts"> {
  const c = readOnce("catalyst", () => loadCatalyst(getContent().root));
  return { product: c.product, framing: c.framing, capabilities: c.capabilities, benefits: c.benefits, questions: c.questions, prompts: c.prompts };
}

/** What the keyword reader may recognise: names from the synthetic config, plus aliases. */
export function promptVocabulary(): PromptVocabulary {
  const c = getContent();
  const aliases = loadCatalyst(c.root).aliases;
  return {
    indications: c.synthetic.indications.map((i) => ({
      id: i.id,
      name: i.name,
      aliases: aliases[i.id] ?? [],
      stages: Object.keys(i.stages ?? {}),
      subtypes: Object.keys(i.subtypes?.values ?? {}),
      biomarkers: i.biomarkers.map((b) => ({ id: b.id, name: b.name, labels: b.labels })),
      treatments: i.treatments.map((t) => ({ id: t.id, name: t.name })),
    })),
    countries: c.synthetic.countries.map((x) => ({ code: x.code, name: x.name })),
  };
}

const AGE_BANDS = [
  [0, 39, "Under 40"],
  [40, 49, "40-49"],
  [50, 59, "50-59"],
  [60, 69, "60-69"],
  [70, 79, "70-79"],
  [80, 200, "80+"],
] as const;

/** Cohort Composer: the cohort for the criteria, split by one characteristic. */
export async function compose(input: SimulatorRequestInput, dimIn: string | null): Promise<Composition> {
  const result = await runFeasibility(input);
  const { ind, cfg, all } = buildCohort(input);
  const dims: Composition["dims"] = [
    { id: "country", label: "Country" },
    { id: "sex", label: "Sex" },
    { id: "age", label: "Age at diagnosis" },
    ...(ind.stages ? [{ id: "stage" as const, label: "Stage" }] : []),
    ...(ind.subtypes ? [{ id: "subtype" as const, label: ind.subtypes.name }] : []),
    { id: "treatment", label: "First-line treatment" },
    ...ind.biomarkers.map((b) => ({ id: `biomarker:${b.id}` as const, label: `${b.name} result` })),
  ];
  const dim = (dims.find((d) => d.id === dimIn) ?? dims[0]).id;
  const dimLabel = dims.find((d) => d.id === dim)!.label;

  let expr: string;
  let order: string[] = [];
  let label = (k: string) => k;
  if (dim === "country") {
    expr = "country_code";
    order = cfg.countries.map((c) => c.code);
    label = (k) => cfg.countries.find((c) => c.code === k)?.name ?? k;
  } else if (dim === "sex") {
    expr = "sex";
    order = ["F", "M"];
    label = (k) => (k === "F" ? "Female" : k === "M" ? "Male" : k);
  } else if (dim === "age") {
    expr = `CASE ${AGE_BANDS.map(([a, b, l]) => `WHEN age_at_dx BETWEEN ${a} AND ${b} THEN ${quote(l)}`).join(" ")} END`;
    order = AGE_BANDS.map((b) => b[2]);
  } else if (dim === "stage") {
    expr = "stage";
    order = Object.keys(ind.stages ?? {});
    label = (k) => `Stage ${k}`;
  } else if (dim === "subtype") {
    expr = "subtype";
    order = Object.keys(ind.subtypes?.values ?? {});
  } else if (dim === "treatment") {
    expr = "treatment";
    order = ind.treatments.map((t) => t.id);
    label = (k) => ind.treatments.find((t) => t.id === k)?.name ?? k;
  } else {
    const b = ind.biomarkers.find((x) => `biomarker:${x.id}` === dim)!;
    const c = col(b.id);
    const pos = biomarkerResult(b, true);
    const neg = biomarkerResult(b, false);
    expr = `CASE WHEN bm_${c}_tested AND bm_${c}_pos THEN ${quote(pos)} WHEN bm_${c}_tested THEN ${quote(neg)} ELSE 'Not tested' END`;
    order = [pos, neg, "Not tested"];
  }
  const rows = await querySynthetic(`SELECT ${expr} AS k, count(*) AS n FROM feasibility_cohort WHERE ${all} GROUP BY 1`);
  const byKey = new Map(rows.map((r) => [String(r.k), Number(r.n)]));
  const keys = [...order.filter((k) => byKey.has(k)), ...[...byKey.keys()].filter((k) => !order.includes(k))];
  return {
    result,
    dim,
    dimLabel,
    dims,
    segments: keys.map((k) => ({ key: k, label: label(k), n: count(byKey.get(k) ?? 0) })),
  };
}

export interface BiomarkerRow {
  country: string;
  code: string;
  n: Count;
  /** Share of patients tested; null when the group is too small to show. */
  tested: number | null;
  /** Share with the positive result, among those tested. */
  positive: number | null;
}

export interface BiomarkerView {
  indication: { id: string; name: string };
  countries: string[];
  biomarkers: {
    id: string;
    name: string;
    positiveLabel: string;
    negativeLabel: string;
    overall: { n: Count; tested: number | null; positive: number | null };
    rows: BiomarkerRow[];
    /** First-line treatment by result (shares within each result group). */
    treatments: { result: string; n: Count; shares: { name: string; share: number }[] | null }[];
  }[];
}

/** Biomarker view (patient data only): testing, results and first-line treatment by result. */
export async function biomarkerView(indicationId: string, countryCodes: string[]): Promise<BiomarkerView> {
  const c = getContent();
  const ind = c.synthetic.indications.find((i) => i.id === indicationId) ?? c.synthetic.indications[0];
  const countries = c.synthetic.countries.filter((x) => !countryCodes.length || countryCodes.includes(x.code));
  const where = `indication = ${quote(ind.id)} AND country_code IN (${countries.map((x) => quote(x.code)).join(", ")})`;
  const out: BiomarkerView["biomarkers"] = [];
  for (const b of ind.biomarkers) {
    const k = col(b.id);
    const rows = await querySynthetic(`
      SELECT country_code AS cc, count(*) AS n,
             sum(CASE WHEN bm_${k}_tested THEN 1 ELSE 0 END) AS tested,
             sum(CASE WHEN bm_${k}_tested AND bm_${k}_pos THEN 1 ELSE 0 END) AS pos
        FROM feasibility_cohort WHERE ${where} GROUP BY 1`);
    const rate = (num: number, den: number) => (den >= 10 ? num / den : null);
    const tot = rows.reduce<{ n: number; t: number; p: number }>((a, r) => ({ n: a.n + Number(r.n), t: a.t + Number(r.tested), p: a.p + Number(r.pos) }), { n: 0, t: 0, p: 0 });
    const tx = await querySynthetic(`
      SELECT CASE WHEN bm_${k}_pos THEN 'pos' ELSE 'neg' END AS r, treatment AS t, count(*) AS n
        FROM feasibility_cohort WHERE ${where} AND bm_${k}_tested GROUP BY 1, 2`);
    const groups = (["pos", "neg"] as const).map((r) => {
      const g = tx.filter((x) => x.r === r);
      const n = g.reduce((s, x) => s + Number(x.n), 0);
      return {
        result: biomarkerResult(b, r === "pos"),
        n: count(n),
        shares:
          n >= 10
            ? ind.treatments
                .map((t) => ({ name: t.name, share: Number(g.find((x) => x.t === t.id)?.n ?? 0) / n }))
                .filter((s) => s.share > 0)
                .sort((a, z) => z.share - a.share)
            : null,
      };
    });
    out.push({
      id: b.id,
      name: b.name,
      positiveLabel: b.labels.positive,
      negativeLabel: b.labels.negative,
      overall: { n: count(tot.n), tested: rate(tot.t, tot.n), positive: rate(tot.p, tot.t) },
      rows: countries
        .map((x) => {
          const r = rows.find((y) => y.cc === x.code);
          const n = Number(r?.n ?? 0);
          return { country: x.name, code: x.code, n: count(n), tested: r ? rate(Number(r.tested), n) : null, positive: r ? rate(Number(r.pos), Number(r.tested)) : null };
        })
        .filter((r) => r.n.value !== 0),
      treatments: groups,
    });
  }
  return { indication: { id: ind.id, name: ind.name }, countries: countries.map((x) => x.code), biomarkers: out };
}

export interface Icd10Row {
  id: string;
  name: string;
  area: string;
  codes: string;
  total: Count;
  byCountry: Record<string, Count>;
  /** Synthetic sites with at least 10 patients. */
  sites: number;
  topSites: { name: string; country: string; n: Count }[];
}

/** ICD-10 Explorer: disease distribution by ICD-10 category, country and synthetic site. */
export async function icd10View(countryCodes: string[]): Promise<{ countries: { code: string; name: string }[]; rows: Icd10Row[] }> {
  const c = getContent();
  const dx = loadUnify(c.root).diagnoses;
  const countries = c.synthetic.countries.filter((x) => !countryCodes.length || countryCodes.includes(x.code));
  const inC = `country_code IN (${countries.map((x) => quote(x.code)).join(", ")})`;
  const byCountry = await querySynthetic(`SELECT indication AS i, country_code AS cc, count(*) AS n FROM feasibility_cohort WHERE ${inC} GROUP BY 1, 2`);
  const bySite = await querySynthetic(`
    SELECT f.indication AS i, cs.care_site_name AS name, f.country_code AS cc, count(*) AS n
      FROM feasibility_cohort f JOIN care_site cs USING (care_site_id) WHERE f.${inC} GROUP BY 1, 2, 3`);
  const rows: Icd10Row[] = c.synthetic.indications.map((ind) => {
    const d = dx[ind.id];
    const codes = d ? [d.code, ...Object.values(d.by_subtype ?? {}).map((x) => x.code)].join(", ") : "";
    const bc = byCountry.filter((r) => r.i === ind.id);
    const sites = bySite.filter((r) => r.i === ind.id).sort((a, b) => Number(b.n) - Number(a.n));
    // Totals add up released counts only, as everywhere else in the hub.
    const released = bc.reduce((s, r) => s + (Number(r.n) >= 10 ? Number(r.n) : 0), 0);
    return {
      id: ind.id,
      name: ind.name,
      area: ind.area,
      codes,
      total: count(released),
      byCountry: Object.fromEntries(countries.map((x) => [x.code, count(Number(bc.find((r) => r.cc === x.code)?.n ?? 0))])),
      sites: sites.filter((s) => Number(s.n) >= 10).length,
      topSites: sites.slice(0, 5).map((s) => ({ name: String(s.name), country: String(s.cc), n: count(Number(s.n)) })),
    };
  });
  return { countries: countries.map((x) => ({ code: x.code, name: x.name })), rows: rows.sort((a, b) => (b.total.value ?? 0) - (a.total.value ?? 0)) };
}
