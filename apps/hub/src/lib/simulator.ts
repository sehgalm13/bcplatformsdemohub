import "server-only";
import { existsSync } from "node:fs";
import { DuckDBInstance } from "@duckdb/node-api";
import { biomarkerResult, col, duckdbPath, findRepoRoot, loadSyntheticConfig } from "@demo-hub/content";
import { kaplanMeier } from "./km";
import { shared } from "./shared";
import {
  SIMULATOR_LABEL,
  SMALL_CELL,
  SimulatorRequest,
  count,
  type SimulatorRequestInput,
  type SimulatorResult,
} from "./simulator-query";

export { SimulatorRequest };

export class SimulatorError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

const SURVIVAL_MIN_GROUP = 20;
const SURVIVAL_MAX_GROUPS = 3;

const duck = shared("simulator.duckdb", () => ({ instance: null as Promise<DuckDBInstance> | null }));
function getDb(path: string) {
  duck.instance ??= DuckDBInstance.create(path, { access_mode: "READ_ONLY", threads: "2", memory_limit: "192MB" });
  return duck.instance;
}

const cache = shared("simulator.cache", () => new Map<string, SimulatorResult>());

/** Read-only query against the synthetic extract, for fixed SQL written in this codebase only. */
export async function querySynthetic(sql: string): Promise<Record<string, unknown>[]> {
  const file = duckdbPath(findRepoRoot());
  if (!existsSync(file)) throw new SimulatorError("Synthetic extract missing. Run: pnpm data:generate", 503);
  const conn = await (await getDb(file)).connect();
  try {
    return (await conn.runAndReadAll(sql)).getRowObjectsJS();
  } finally {
    conn.closeSync();
  }
}

export const quote = (s: string) => `'${s.replace(/'/g, "''")}'`;

/**
 * Validates a question and turns it into SQL filters on feasibility_cohort. Every identifier
 * that reaches SQL is checked against data/synthetic/config.yaml first; anything else is rejected.
 * Shared by the simulator and the evidence view, so both run exactly the same cohort.
 */
export function buildCohort(input: SimulatorRequestInput) {
  const req = SimulatorRequest.parse(input);

  const root = findRepoRoot();
  const cfg = loadSyntheticConfig(root);
  const bad = (msg: string) => new SimulatorError(msg, 400);

  const ind = cfg.indications.find((i) => i.id === req.indication);
  if (!ind) throw bad(`Unknown indication "${req.indication}"`);
  const countries = cfg.countries.filter((c) => req.countries.includes(c.code));
  if (countries.length !== new Set(req.countries).size) throw bad("Unknown country");
  if (req.minAge > req.maxAge) throw bad("minAge is above maxAge");
  for (const s of req.stages) if (!ind.stages || !(s in ind.stages)) throw bad(`Unknown stage "${s}"`);
  for (const s of req.subtypes) if (!ind.subtypes || !(s in ind.subtypes.values)) throw bad(`Unknown subtype "${s}"`);
  const biomarkers = req.biomarkers.map((b) => {
    const def = ind.biomarkers.find((x) => x.id === b.id);
    if (!def) throw bad(`Unknown biomarker "${b.id}"`);
    return { ...b, def };
  });
  const treatment = req.treatment ? ind.treatments.find((t) => t.id === req.treatment) : undefined;
  if (req.treatment && !treatment) throw bad(`Unknown treatment "${req.treatment}"`);
  const dataTypes = req.dataTypes.map((d) => {
    const def = cfg.data_types.find((x) => x.id === d);
    if (!def) throw bad(`Unknown data type "${d}"`);
    return def;
  });

  const file = duckdbPath(root);
  if (!existsSync(file)) throw new SimulatorError("Synthetic extract missing. Run: pnpm data:generate", 503);

  // ---- Criteria as ordered funnel steps ----
  const countryNames = countries.map((c) => c.name);
  const steps: { label: string; where: string }[] = [
    {
      label: `${ind.name}, ${countryNames.length === cfg.countries.length ? "all countries" : countryNames.length > 3 ? `${countryNames.length} countries` : countryNames.join(", ")}`,
      where: `indication = ${quote(ind.id)} AND country_code IN (${countries.map((c) => quote(c.code)).join(", ")})`,
    },
  ];
  if (req.minAge > ind.min_age || req.maxAge < 120)
    steps.push({ label: `Aged ${req.minAge}${req.maxAge < 120 ? `-${req.maxAge}` : "+"} at diagnosis`, where: `age_at_dx BETWEEN ${req.minAge} AND ${req.maxAge}` });
  if (req.stages.length)
    steps.push({ label: `Stage ${req.stages.join(" or ")}`, where: `stage IN (${req.stages.map(quote).join(", ")})` });
  if (req.subtypes.length)
    steps.push({ label: `${ind.subtypes!.name}: ${req.subtypes.join(" or ")}`, where: `subtype IN (${req.subtypes.map(quote).join(", ")})` });
  for (const b of biomarkers) {
    const c = col(b.id);
    steps.push({ label: `${b.def.name} tested`, where: `bm_${c}_tested` });
    if (b.status === "positive") steps.push({ label: biomarkerResult(b.def, true), where: `bm_${c}_pos` });
    if (b.status === "negative") steps.push({ label: biomarkerResult(b.def, false), where: `NOT bm_${c}_pos` });
  }
  const treatmentStep = treatment ? { label: `First line: ${treatment.name}`, where: `treatment = ${quote(treatment.id)}` } : null;
  if (treatmentStep) steps.push(treatmentStep);
  for (const d of dataTypes) steps.push({ label: `With ${d.name.toLowerCase()}`, where: `has_${col(d.id)}` });
  if (req.minFollowUp > 0)
    steps.push({ label: `At least ${req.minFollowUp} months of follow-up`, where: `(followup_months >= ${req.minFollowUp} OR died)` });

  const all = steps.map((s) => `(${s.where})`).join(" AND ");
  const beforeTreatment = steps.filter((s) => s !== treatmentStep).map((s) => `(${s.where})`).join(" AND ");
  return { req, cfg, ind, countries, biomarkers, treatment, dataTypes, steps, all, beforeTreatment, file, bad };
}

/** Runs a feasibility question against the synthetic extract. */
export async function runFeasibility(input: SimulatorRequestInput): Promise<SimulatorResult> {
  const req = SimulatorRequest.parse(input);
  const key = JSON.stringify(req);
  const hit = cache.get(key);
  if (hit) return hit;
  const { cfg, ind, countries, steps, all, beforeTreatment, file, bad } = buildCohort(req);

  const conn = await (await getDb(file)).connect();
  const rows = async (sql: string) => (await conn.runAndReadAll(sql)).getRowObjectsJS();
  try {
    // Funnel: cumulative counts in one pass.
    const funnelSql = steps
      .map((_, i) => `count(*) FILTER (WHERE ${steps.slice(0, i + 1).map((s) => `(${s.where})`).join(" AND ")}) AS s${i}`)
      .join(", ");
    const [f] = await rows(`SELECT ${funnelSql} FROM feasibility_cohort WHERE indication = ${quote(ind.id)}`);
    const funnel = steps.map((s, i) => ({ label: s.label, count: count(Number(f[`s${i}`])) }));
    const total = funnel[funnel.length - 1].count;

    // Where the patients are.
    const sites = await rows(`
      SELECT care_site_id AS id, country_code AS country, latitude AS lat, longitude AS lon, care_site_name AS name
      FROM care_site WHERE country_code IN (${countries.map((c) => quote(c.code)).join(", ")}) ORDER BY care_site_id`);
    const siteCounts = new Map(
      (await rows(`SELECT care_site_id AS id, count(*) AS n FROM feasibility_cohort WHERE ${all} GROUP BY 1`)).map((r) => [
        Number(r.id),
        Number(r.n),
      ]),
    );
    const bySite = sites.map((r) => ({
      id: Number(r.id),
      name: String(r.name),
      country: String(r.country),
      lat: Number(r.lat),
      lon: Number(r.lon),
      count: count(siteCounts.get(Number(r.id)) ?? 0),
    }));
    const byCountry = countries.map((c) => ({
      code: c.code,
      name: c.name,
      count: count(bySite.filter((s) => s.country === c.code).reduce((n, s) => n + (siteCounts.get(s.id) ?? 0), 0)),
    }));

    // Treatment patterns (before any treatment criterion), by country.
    const txRows = await rows(`
      SELECT country_code AS code, treatment, count(*) AS n FROM feasibility_cohort
      WHERE ${beforeTreatment} GROUP BY ALL`);
    const treatments = {
      series: ind.treatments.map((t) => ({ id: t.id, name: t.name })),
      rows: countries.map((c) => {
        const mine = txRows.filter((r) => r.code === c.code);
        const n = mine.reduce((s, r) => s + Number(r.n), 0);
        return {
          code: c.code,
          country: c.name,
          n: count(n),
          shares:
            n >= SMALL_CELL
              ? Object.fromEntries(ind.treatments.map((t) => [t.id, Number(mine.find((r) => r.treatment === t.id)?.n ?? 0) / n]))
              : null,
        };
      }),
    };

    // Survival (Kaplan-Meier) among patients with mortality follow-up.
    let survival: SimulatorResult["survival"] = null;
    if (ind.survival) {
      let groupExpr = "treatment";
      let title = "Overall survival by first-line treatment";
      let labelOf = (k: string) => ind.treatments.find((t) => t.id === k)?.name ?? k;
      const bm = req.survivalBy.startsWith("biomarker:") ? ind.biomarkers.find((b) => b.id === req.survivalBy.slice(10)) : undefined;
      if (req.survivalBy.startsWith("biomarker:")) {
        if (!bm) throw bad(`Unknown biomarker "${req.survivalBy.slice(10)}"`);
        groupExpr = `CASE WHEN NOT bm_${col(bm.id)}_tested THEN NULL WHEN bm_${col(bm.id)}_pos THEN 'detected' ELSE 'not-detected' END`;
        title = `Overall survival by ${bm.name} status`;
        labelOf = (k) => biomarkerResult(bm, k === "detected");
      }
      const km = await rows(`
        SELECT ${groupExpr} AS g, followup_months AS t, died AS e FROM feasibility_cohort
        WHERE ${all} AND has_outcomes AND died IS NOT NULL`);
      const groups = new Map<string, { time: number; event: boolean }[]>();
      for (const r of km) {
        if (r.g === null) continue;
        const g = String(r.g);
        if (!groups.has(g)) groups.set(g, []);
        groups.get(g)!.push({ time: Number(r.t), event: Boolean(r.e) });
      }
      survival = {
        by: req.survivalBy,
        title,
        groups: [...groups.entries()]
          .filter(([, v]) => v.length >= SURVIVAL_MIN_GROUP)
          .sort((a, b) => b[1].length - a[1].length)
          .slice(0, SURVIVAL_MAX_GROUPS)
          .map(([k, v]) => ({ key: k, label: labelOf(k), ...kaplanMeier(v) })),
      };
    }

    // Data completeness per site.
    const compRows = await rows(`
      SELECT care_site_id AS id, count(*) AS n,
        ${cfg.data_types.map((d) => `avg(has_${col(d.id)}::INT) AS r_${col(d.id)}`).join(", ")}
      FROM feasibility_cohort WHERE ${all} GROUP BY ALL`);
    const completeness = {
      dataTypes: cfg.data_types.map((d) => ({ id: d.id, name: d.name, short: d.short ?? d.name })),
      rows: bySite.map((s) => {
        const r = compRows.find((x) => Number(x.id) === s.id);
        const n = r ? Number(r.n) : 0;
        return {
          siteId: s.id,
          site: s.name,
          country: s.country,
          n: count(n),
          rates: n >= SMALL_CELL ? Object.fromEntries(cfg.data_types.map((d) => [d.id, Number(r![`r_${col(d.id)}`])])) : null,
        };
      }),
    };

    const result: SimulatorResult = {
      label: SIMULATOR_LABEL,
      indication: { id: ind.id, name: ind.name },
      criteria: steps.map((s) => s.label),
      total,
      funnel,
      byCountry,
      bySite,
      treatments,
      survival,
      completeness,
    };
    if (cache.size > 200) cache.clear();
    cache.set(key, result);
    return result;
  } finally {
    conn.closeSync();
  }
}

