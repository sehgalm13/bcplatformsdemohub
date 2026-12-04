import "server-only";
import { col, type SyntheticConfig } from "@demo-hub/content";
import { querySynthetic } from "./simulator";
import { count } from "./simulator-query";

export interface CatalogIndication {
  id: string;
  name: string;
  area: string;
  /** "Adults 35+", "Women 25+" */
  who: string;
  total: ReturnType<typeof count>;
  byCountry: Record<string, ReturnType<typeof count>>;
  /** Share of patients with each data type (0..1), illustrative. */
  coverage: Record<string, number>;
  stages: string[];
  subtypes: { name: string; values: string[] } | null;
  biomarkers: string[];
  treatments: string[];
  survival: boolean;
  /** What a storyline on this indication can show today. */
  canShow: string[];
}

let cached: { key: string; rows: Record<string, unknown>[] } | null = null;

/** What the synthetic extract already covers, per indication and country. Counts are illustrative. */
export async function syntheticCatalog(cfg: SyntheticConfig): Promise<CatalogIndication[]> {
  // Only config ids reach this SQL (data type ids become column names).
  const coverage = cfg.data_types.map((d) => `avg(has_${col(d.id)}::INT) AS "cov_${d.id}"`).join(", ");
  const sql = `SELECT indication, country_code, count(*) AS n, ${coverage} FROM feasibility_cohort GROUP BY ALL`;
  if (cached?.key !== sql) cached = { key: sql, rows: await querySynthetic(sql) };
  const rows = cached.rows;

  return cfg.indications.map((ind) => {
    const mine = rows.filter((r) => r.indication === ind.id);
    const n = (r: Record<string, unknown>) => Number(r.n);
    const totalN = mine.reduce((s, r) => s + n(r), 0);
    const byCountry = Object.fromEntries(
      cfg.countries.map((c) => [c.code, count(mine.filter((r) => r.country_code === c.code).reduce((s, r) => s + n(r), 0))]),
    );
    const cov = Object.fromEntries(
      cfg.data_types.map((d) => [
        d.id,
        totalN ? mine.reduce((s, r) => s + Number(r[`cov_${d.id}`]) * n(r), 0) / totalN : 0,
      ]),
    );
    const who = `${ind.sex === "F" ? "Women" : ind.sex === "M" ? "Men" : "Adults"} ${ind.min_age}+`;
    const canShow = [
      "Feasibility by country and site, on the map",
      ind.stages && "Cohorts by stage",
      ind.subtypes && `Cohorts by ${ind.subtypes.name.toLowerCase()}`,
      ind.biomarkers.length && "Biomarker testing and positivity",
      "First-line treatment mix by country",
      ind.survival && "Survival curves by treatment or biomarker",
      "Data completeness by country",
    ].filter(Boolean) as string[];
    return {
      id: ind.id,
      name: ind.name,
      area: ind.area,
      who,
      total: count(totalN),
      byCountry,
      coverage: cov,
      stages: ind.stages ? Object.keys(ind.stages) : [],
      subtypes: ind.subtypes ? { name: ind.subtypes.name, values: Object.keys(ind.subtypes.values) } : null,
      biomarkers: ind.biomarkers.map((b) => b.name),
      treatments: ind.treatments.map((t) => t.name),
      survival: Boolean(ind.survival),
      canShow,
    };
  });
}
