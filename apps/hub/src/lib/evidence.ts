import "server-only";
import { biomarkerResult, col, valueConceptName } from "@demo-hub/content";
import { addLifeTables, curveFromLifeTable, kaplanMeier, lifeTable, type LifeTable } from "./km";
import { fitLogistic } from "./logistic";
import { buildCohort, querySynthetic, quote, runFeasibility } from "./simulator";
import { SMALL_CELL, count, type Count, type SimulatorRequestInput, type SimulatorResult } from "./simulator-query";

/**
 * The evidence view: for one question on the synthetic extract, what sits inside each data
 * holder, what travels out, and what comes back in each data access pattern. Everything here
 * is computed at runtime from synthetic data and is shown with the synthetic label.
 */

export interface EvidenceSite {
  id: number;
  name: string;
  country: string;
  /** Patients matching the question at this site. */
  n: Count;
  /** Rows in each OMOP table for people with a record at this site. */
  inventory: { table: string; label: string; rows: string }[];
  /** Share of matching patients with each data type. */
  coverage: { name: string; rate: number }[] | null;
  /** Federated analysis: what this site returns. */
  aggregates: {
    treatments: { name: string; n: Count }[];
    survival: { group: string; n: Count; events: Count; median: string }[] | null;
  };
  /** Federated learning: this site's model update (odds ratios), or null when too small to train. */
  model: { n: Count; events: Count; oddsRatios: number[] } | null;
}

export interface Evidence {
  question: string[];
  indication: { id: string; name: string };
  /** Federated queries: per step, the sum of the counts sites release and how many sites reported under SMALL_CELL. */
  federatedQuery: { steps: { label: string; released: number; small: number; sites: number }[] };
  /** The cohort definition as it travels: each criterion with its OMOP domain and concept. */
  definition: { criterion: string; domain: string; concept: string }[];
  totalSites: number;
  /** Sites with at least SMALL_CELL patients, largest first (up to four), and one small site. */
  sites: EvidenceSite[];
  small: { name: string; display: string; inventory: EvidenceSite["inventory"] } | null;
  /** One synthetic patient-level record from the first site: what stays inside the boundary. */
  record: {
    id: string;
    summary: { label: string; value: string }[];
    events: { table: string; date: string; what: string; value: string }[];
  } | null;
  /** Combined result across the analysis sites (federated analysis, read out in the workspace). */
  /** Federated analysis: curves from the life tables the data holders return. */
  combined: { survival: SimulatorResult["survival"]; treatments: { name: string; n: Count }[] };
  /** Centralised TRE: curves computed inside the TRE from pooled records. */
  pooledSurvival: SimulatorResult["survival"];
  /** Federated TRE (hybrid): the same aggregates from all four sites, combined. */
  hybridCombined: { survival: SimulatorResult["survival"]; treatments: { name: string; n: Count }[] };
  /** Federated learning. */
  model: {
    outcome: string;
    /** The outcome window, in months. */
    months: number;
    features: string[];
    federated: number[];
    pooled: number[];
  } | null;
  /** Centralised TRE: a sample of pooled patient-level rows and the row count per site. */
  pooled: { columns: string[]; rows: string[][]; perSite: { name: string; rows: Count }[] };
  /** The full simulator result, for the existing charts (funnel). */
  result: SimulatorResult;
}

const cache = new Map<string, Evidence>();

/** The synthetic vocabulary (concept ids by name and domain), read once. */
let vocab: Promise<{ id: number; name: string; domain: string }[]> | null = null;
function synthConcepts() {
  vocab ??= querySynthetic("SELECT concept_id AS id, concept_name AS name, domain_id AS domain FROM concept")
    .then((rows) => rows.map((r) => ({ id: Number(r.id), name: String(r.name), domain: String(r.domain) })))
    .catch((e) => {
      vocab = null;
      throw e;
    });
  return vocab;
}

/** OMOP row counts per site do not depend on the question: computed once, for every site. */
let inventory: Promise<{ table: string; label: string; rows: Record<string, unknown>[] }[]> | null = null;
export function siteInventory() {
  inventory ??= (async () => {
    const tables: [string, string][] = [
      ["person", "People"],
      ["condition_occurrence", "Diagnoses"],
      ["measurement", "Lab and biomarker results"],
      ["drug_exposure", "Drug exposures"],
      ["procedure_occurrence", "Procedures"],
      ["death", "Deaths"],
    ];
    const out = [];
    for (const [table, label] of tables) {
      const sql =
        table === "person"
          ? "SELECT care_site_id AS id, count(*) AS n FROM person GROUP BY 1"
          : `SELECT p.care_site_id AS id, count(*) AS n FROM ${table} x JOIN person p USING (person_id) GROUP BY 1`;
      out.push({ table, label, rows: await querySynthetic(sql) });
    }
    return out;
  })().catch((e) => {
    inventory = null;
    throw e;
  });
  return inventory;
}
const MODEL_MONTHS = 24;

export async function evidenceFor(input: SimulatorRequestInput): Promise<Evidence> {
  const key = JSON.stringify(input);
  const hit = cache.get(key);
  if (hit) return hit;

  const result = await runFeasibility(input);
  const { req, cfg, ind, countries, all, steps } = buildCohort(input);

  const known = result.bySite
    .filter((s) => s.count.value !== null && s.count.value >= SMALL_CELL)
    .sort((a, b) => b.count.value! - a.count.value!)
    .slice(0, 4);
  const smallSite = result.bySite.find((s) => s.count.value === null);
  const ids = known.map((s) => s.id);
  const idList = ids.length ? ids.join(", ") : "-1";

  // ---- Inside each data holder: OMOP tables for people with a record at the site ----
  const inv = await siteInventory();

  // ---- Federated analysis: per-site aggregates ----
  const txRows = await querySynthetic(
    `SELECT care_site_id AS id, treatment, count(*) AS n FROM feasibility_cohort WHERE ${all} AND care_site_id IN (${idList}) GROUP BY ALL`,
  );
  const tName = (id: string) => ind.treatments.find((t) => t.id === id)?.name ?? id;
  const kmRows = ind.survival
    ? await querySynthetic(
        `SELECT care_site_id AS id, treatment AS g, followup_months AS t, died AS e FROM feasibility_cohort
         WHERE ${all} AND care_site_id IN (${idList}) AND has_outcomes AND died IS NOT NULL`,
      )
    : [];
  const covRows = await querySynthetic(
    `SELECT care_site_id AS id, count(*) AS n, ${cfg.data_types.map((d) => `avg(has_${col(d.id)}::INT) AS "r_${d.id}"`).join(", ")}
     FROM feasibility_cohort WHERE ${all} AND care_site_id IN (${idList}) GROUP BY 1`,
  );

  // ---- Federated learning: grouped data for a small logistic regression ----
  const fixedStages = req.stages.length === 1;
  const lastStage = ind.stages ? Object.keys(ind.stages).at(-1)! : null;
  // The most common biomarker the question does not fix, so each data holder has enough patients on both sides.
  const freeBm = ind.biomarkers
    .filter((b) => !req.biomarkers.some((x) => x.id === b.id && x.status !== "tested"))
    .sort((a, b) => (b.positive.default ?? 0) - (a.positive.default ?? 0))[0];
  const fallback = ind.treatments.at(-1)!;
  const featureDefs = [
    { label: "Aged 65+ at diagnosis", sql: "age_at_dx >= 65" },
    ...(lastStage && !fixedStages ? [{ label: `Stage ${lastStage}`, sql: `stage = ${quote(lastStage)}` }] : []),
    ...(freeBm ? [{ label: biomarkerResult(freeBm, true), sql: `coalesce(bm_${col(freeBm.id)}_tested AND bm_${col(freeBm.id)}_pos, false)` }] : []),
    ...(req.treatment ? [] : [{ label: `First line: ${fallback.name}`, sql: `treatment = ${quote(fallback.id)}` }]),
  ];
  const modelRows = ind.survival
    ? await querySynthetic(
        `SELECT care_site_id AS id, ${featureDefs.map((f, i) => `(${f.sql})::INT AS f${i}`).join(", ")},
           count(*) AS n, count(*) FILTER (WHERE died AND followup_months <= ${MODEL_MONTHS}) AS y
         FROM feasibility_cohort
         WHERE ${all} AND care_site_id IN (${idList}) AND has_outcomes AND died IS NOT NULL
           AND (died OR followup_months >= ${MODEL_MONTHS})
         GROUP BY ALL`,
      )
    : [];
  // Keep only inputs that vary in this cohort (e.g. no stage input when the question fixes one stage).
  const levelN = (rows: Record<string, unknown>[], i: number, v: number) =>
    rows.filter((r) => Number(r[`f${i}`]) === v).reduce((a, r) => a + Number(r.n), 0);
  const totalModelN = modelRows.reduce((a, r) => a + Number(r.n), 0);
  const active = featureDefs
    .map((_, i) => i)
    .filter((i) => [0, 1].every((v) => levelN(modelRows, i, v) >= Math.max(30, 0.05 * totalModelN)));
  const groupsOf = (rows: Record<string, unknown>[]) =>
    rows.map((r) => ({ x: active.map((i) => Number(r[`f${i}`])), n: Number(r.n), y: Number(r.y) }));

  const sites: EvidenceSite[] = known.map((s) => {
    const mineTx = txRows.filter((r) => Number(r.id) === s.id);
    const treatments = ind.treatments
      .map((t) => ({ name: t.name, n: count(Number(mineTx.find((r) => r.treatment === t.id)?.n ?? 0)) }))
      .filter((t) => t.n.display !== "0");
    let survival: EvidenceSite["aggregates"]["survival"] = null;
    if (ind.survival) {
      const byG = new Map<string, { time: number; event: boolean }[]>();
      for (const r of kmRows.filter((x) => Number(x.id) === s.id)) {
        const g = String(r.g);
        if (!byG.has(g)) byG.set(g, []);
        byG.get(g)!.push({ time: Number(r.t), event: Boolean(r.e) });
      }
      survival = [...byG.entries()]
        .sort((a, b) => b[1].length - a[1].length)
        .map(([g, v]) => {
          const km = kaplanMeier(v);
          const small = v.length < SMALL_CELL;
          return {
            group: tName(g),
            n: count(v.length),
            events: count(km.events),
            median: small ? "withheld" : km.medianMonths === null ? "not reached" : `${km.medianMonths} months`,
          };
        });
    }
    const cov = covRows.find((r) => Number(r.id) === s.id);
    const siteRows = modelRows.filter((r) => Number(r.id) === s.id);
    const groups = groupsOf(siteRows);
    const n = groups.reduce((a, g) => a + g.n, 0);
    const y = groups.reduce((a, g) => a + g.y, 0);
    // Train only with enough patients and events, and enough patients on both sides of every input.
    const enough = n >= 50 && y >= SMALL_CELL && n - y >= SMALL_CELL && active.every((i) => [0, 1].every((v) => levelN(siteRows, i, v) >= 20));
    const fit = enough ? fitLogistic(groups, active.length) : null;
    const beta = fit && fit.slice(1).every((b) => Math.abs(b) <= 5) ? fit : null;
    return {
      id: s.id,
      name: s.name,
      country: countries.find((c) => c.code === s.country)?.name ?? s.country,
      n: s.count,
      inventory: inv.map((t) => ({
        table: t.table,
        label: t.label,
        rows: Number(t.rows.find((r) => Number(r.id) === s.id)?.n ?? 0).toLocaleString("en-GB"),
      })),
      coverage: cov && Number(cov.n) >= SMALL_CELL ? cfg.data_types.map((d) => ({ name: d.name, rate: Number(cov[`r_${d.id}`]) })) : null,
      aggregates: { treatments, survival },
      model: beta ? { n: count(n), events: count(y), oddsRatios: beta.slice(1).map(Math.exp) } : null,
    };
  });

  // ---- Combined results ----
  // Federated analysis: each data holder returns a monthly life table per treatment (patients at
  // risk and deaths, month by month); the workspace adds the tables up. No patient rows are used.
  // Centralised TRE: the same curves computed inside the TRE from the pooled records.
  const combine = (idSet: Set<number>) => {
    const treatments = ind.treatments
      .map((t) => ({
        name: t.name,
        n: count(txRows.filter((r) => idSet.has(Number(r.id)) && r.treatment === t.id).reduce((a, r) => a + Number(r.n), 0)),
      }))
      .filter((t) => t.n.display !== "0");
    let fromLifeTables: SimulatorResult["survival"] = null;
    let fromRows: SimulatorResult["survival"] = null;
    if (ind.survival) {
      const perSite = new Map<string, LifeTable[]>();
      const rowsByG = new Map<string, { time: number; event: boolean }[]>();
      for (const id of idSet) {
        const byG = new Map<string, { time: number; event: boolean }[]>();
        for (const r of kmRows.filter((x) => Number(x.id) === id)) {
          const g = String(r.g);
          if (!byG.has(g)) byG.set(g, []);
          byG.get(g)!.push({ time: Number(r.t), event: Boolean(r.e) });
        }
        for (const [g, v] of byG) {
          // Release rule: a treatment group's life table leaves a site only if the group has at
          // least SMALL_CELL patients with mortality follow-up. Pooled records (TRE) are all used.
          if (v.length >= SMALL_CELL) {
            if (!perSite.has(g)) perSite.set(g, []);
            perSite.get(g)!.push(lifeTable(v));
          }
          rowsByG.set(g, [...(rowsByG.get(g) ?? []), ...v]);
        }
      }
      const top = [...rowsByG.entries()]
        .filter(([k, v]) => v.length >= 20 && (perSite.get(k)?.length ?? 0) > 0)
        .sort((a, b) => b[1].length - a[1].length)
        .slice(0, 3)
        .map(([k]) => k);
      fromLifeTables = {
        by: "treatment",
        title: "Overall survival by first-line treatment, combined from the returned life tables",
        groups: top.map((k) => ({ key: k, label: tName(k), ...curveFromLifeTable(addLifeTables(perSite.get(k)!)) })),
      };
      fromRows = {
        by: "treatment",
        title: "Overall survival by first-line treatment, computed inside the TRE",
        groups: top.map((k) => ({ key: k, label: tName(k), ...kaplanMeier(rowsByG.get(k)!) })),
      };
    }
    return { treatments, fromLifeTables, fromRows };
  };
  const analysis = new Set(ids.slice(0, 3));
  const three = combine(analysis);
  // Federated TRE (hybrid): all four sites; every site contributes the same aggregates (life tables).
  const four = combine(new Set(ids.slice(0, 4)));
  const combinedTx = three.treatments;
  const combinedSurvival = three.fromLifeTables;
  const pooledSurvival = three.fromRows;

  // ---- Federated average and pooled fit ----
  let model: Evidence["model"] = null;
  const trained = sites.slice(0, 3).filter((s) => s.model);
  if (ind.survival && active.length && trained.length >= 2) {
    const weights = trained.map((s) => s.model!.n.value ?? 0);
    const total = weights.reduce((a, b) => a + b, 0);
    const federated = active.map((_, j) =>
      Math.exp(trained.reduce((a, s, k) => a + (weights[k] / total) * Math.log(s.model!.oddsRatios[j]), 0)),
    );
    const pooledGroups = groupsOf(modelRows.filter((r) => trained.some((s) => s.id === Number(r.id))));
    const pooledBeta = fitLogistic(pooledGroups, active.length);
    model = {
      outcome: `Death within ${MODEL_MONTHS} months of diagnosis`,
      months: MODEL_MONTHS,
      features: active.map((i) => featureDefs[i].label),
      federated,
      pooled: pooledBeta ? pooledBeta.slice(1).map(Math.exp) : [],
    };
  }

  // ---- Centralised TRE: what pooling moves ----
  const bmCols = ind.biomarkers.slice(0, 2);
  const sample = await querySynthetic(
    `SELECT person_id, care_site_id, sex, age_at_dx, stage, subtype, treatment, followup_months, died,
       ${bmCols.map((b) => `bm_${col(b.id)}_tested AS "t_${b.id}", bm_${col(b.id)}_pos AS "p_${b.id}"`).join(", ") || "NULL AS none"}
     FROM feasibility_cohort WHERE ${all} AND care_site_id IN (${[...analysis].join(", ") || "-1"})
     ORDER BY hash(person_id) LIMIT 6`,
  );
  const siteName = (id: number) => (known.find((s) => s.id === id)?.name ?? String(id)).replace("Synthetic site ", "");
  const bmCell = (r: Record<string, unknown>, id: string) => {
    const b = ind.biomarkers.find((x) => x.id === id)!;
    return !r[`t_${id}`] ? "not tested" : r[`p_${id}`] ? b.labels.positive : b.labels.negative;
  };
  const pooled = {
    columns: [
      "Synthetic ID",
      "Site",
      "Sex",
      "Age at diagnosis",
      ...(ind.stages ? ["Stage"] : []),
      ...(ind.subtypes ? [ind.subtypes.name] : []),
      ...bmCols.map((b) => b.name),
      "First-line treatment",
      "Follow-up (months)",
      ...(ind.survival ? ["Died"] : []),
    ],
    rows: sample.map((r) => [
      `SYN-${r.person_id}`,
      siteName(Number(r.care_site_id)),
      String(r.sex),
      String(r.age_at_dx),
      ...(ind.stages ? [String(r.stage ?? "")] : []),
      ...(ind.subtypes ? [String(r.subtype ?? "")] : []),
      ...bmCols.map((b) => bmCell(r, b.id)),
      tName(String(r.treatment)),
      Number(r.followup_months).toFixed(1),
      ...(ind.survival ? [r.died === null ? "unknown" : r.died ? "yes" : "no"] : []),
    ]),
    perSite: sites.slice(0, 3).map((s) => ({ name: s.name, rows: s.n })),
  };

  // ---- One synthetic patient-level record, as the data holder holds it ----
  let record: Evidence["record"] = null;
  if (known[0]) {
    const [p] = await querySynthetic(
      `SELECT * FROM feasibility_cohort WHERE ${all} AND care_site_id = ${known[0].id} ORDER BY person_id LIMIT 1`,
    );
    if (p) {
      const pid = Number(p.person_id);
      const ev = await querySynthetic(`
        SELECT 'condition_occurrence' AS tbl, condition_start_date::VARCHAR AS d, c.concept_name AS what, '' AS v
          FROM condition_occurrence x JOIN concept c ON c.concept_id = x.condition_concept_id WHERE person_id = ${pid}
        UNION ALL
        SELECT 'measurement', measurement_date::VARCHAR, c.concept_name, coalesce(v.concept_name, '')
          FROM measurement x JOIN concept c ON c.concept_id = x.measurement_concept_id
          LEFT JOIN concept v ON v.concept_id = x.value_as_concept_id WHERE person_id = ${pid}
        UNION ALL
        SELECT 'drug_exposure', drug_exposure_start_date::VARCHAR, c.concept_name, ''
          FROM drug_exposure x JOIN concept c ON c.concept_id = x.drug_concept_id WHERE person_id = ${pid}
        UNION ALL
        SELECT 'procedure_occurrence', procedure_date::VARCHAR, c.concept_name, ''
          FROM procedure_occurrence x JOIN concept c ON c.concept_id = x.procedure_concept_id WHERE person_id = ${pid}
        UNION ALL
        SELECT 'death', death_date::VARCHAR, 'Death', '' FROM death WHERE person_id = ${pid}
        ORDER BY 2, 1`);
      record = {
        id: `SYN-${pid}`,
        summary: [
          { label: "Site", value: known[0].name },
          { label: "Sex", value: String(p.sex) },
          { label: "Age at diagnosis", value: String(p.age_at_dx) },
          { label: "Diagnosis date", value: p.dx_date instanceof Date ? p.dx_date.toISOString().slice(0, 10) : String(p.dx_date).slice(0, 10) },
          ...(ind.stages ? [{ label: "Stage", value: String(p.stage) }] : []),
          ...(ind.subtypes ? [{ label: ind.subtypes.name, value: String(p.subtype) }] : []),
          { label: "First-line treatment", value: tName(String(p.treatment)) },
          { label: "Follow-up", value: `${Number(p.followup_months).toFixed(1)} months` },
          {
            label: "Vital status",
            value: p.died === null ? "Unknown (no linked mortality data)" : p.died ? "Died (see death record)" : "Alive at last follow-up",
          },
        ],
        events: ev.map((e) => ({ table: String(e.tbl), date: String(e.d).slice(0, 10), what: String(e.what), value: String(e.v) })),
      };
    }
  }

  // ---- The cohort definition, as it travels to each data holder ----
  // Concept ids come from the synthetic vocabulary (local ids, not standard OMOP vocabularies).
  const conceptRows = await synthConcepts();
  const conceptId = (name: string, domain: string) => conceptRows.find((c) => c.name === name && c.domain === domain)?.id;
  const concept = (name: string, domain: string) => {
    const id = conceptId(name, domain);
    return id ? `${name} (synthetic concept ${id})` : name;
  };
  const allCountries = countries.length === cfg.countries.length;
  const definition: Evidence["definition"] = [
    { criterion: ind.name, domain: "Condition occurrence", concept: concept(ind.name, "Condition") },
    {
      criterion: allCountries ? "Treated at a synthetic site in any country of the extract" : `Treated at a site in: ${countries.map((c) => c.name).join(", ")}`,
      domain: "Care site",
      concept: "country of the person's care site",
    },
    {
      criterion: `Aged ${req.minAge}${req.maxAge < 120 ? `-${req.maxAge}` : "+"} at diagnosis`,
      domain: "Person, condition occurrence",
      concept: "year of birth and diagnosis date",
    },
    ...(req.stages.length
      ? [{ criterion: `Stage ${req.stages.join(" or ")}`, domain: "Measurement", concept: `${concept("Tumour stage", "Measurement")}, value ${req.stages.map((x) => `Stage ${x}`).join(" or ")}` }]
      : []),
    ...(req.subtypes.length
      ? [
          {
            criterion: `${ind.subtypes!.name}: ${req.subtypes.join(" or ")}`,
            domain: "Measurement",
            concept: `${concept(ind.subtypes!.name, "Measurement")}, value ${req.subtypes.join(" or ")}`,
          },
        ]
      : []),
    ...req.biomarkers.map((b) => {
      const def = ind.biomarkers.find((x) => x.id === b.id)!;
      const value = b.status === "tested" ? "any result" : `value ${valueConceptName(b.status === "positive" ? def.labels.positive : def.labels.negative)}`;
      return {
        criterion: b.status === "tested" ? `${def.name} tested` : biomarkerResult(def, b.status === "positive"),
        domain: "Measurement",
        concept: `${concept(def.name, "Measurement")}, ${value}`,
      };
    }),
    ...(req.treatment
      ? (() => {
          const t = ind.treatments.find((x) => x.id === req.treatment)!;
          const dom = conceptRows.find((c) => c.id === t.concept_id)?.domain ?? "Drug";
          return [{ criterion: `First line: ${t.name}`, domain: dom === "Procedure" ? "Procedure occurrence" : "Drug exposure", concept: concept(t.name, dom) }];
        })()
      : []),
    ...req.dataTypes.map((d) => ({ criterion: `With ${cfg.data_types.find((x) => x.id === d)!.name.toLowerCase()}`, domain: "Data availability at the site", concept: d })),
    ...(req.minFollowUp
      ? [{ criterion: `At least ${req.minFollowUp} months of follow-up`, domain: "Observation period", concept: "observation period end, or death" }]
      : []),
  ];

  // ---- Federated queries: each data holder returns a count per step; counts under SMALL_CELL
  // are suppressed at the site, so the portal can only add up released counts. ----
  const stepSql = steps.map((st, i) => `count(*) FILTER (WHERE ${steps.slice(0, i + 1).map((x) => `(${x.where})`).join(" AND ")}) AS s${i}`).join(", ");
  const perSiteSteps = await querySynthetic(
    `SELECT care_site_id AS id, ${stepSql} FROM feasibility_cohort WHERE indication = ${quote(ind.id)} GROUP BY 1`,
  );
  const federatedQuery = {
    steps: steps.map((st, i) => {
      const vals = perSiteSteps.map((r) => Number(r[`s${i}`])).filter((v) => v > 0);
      const released = vals.filter((v) => v >= SMALL_CELL).reduce((a, v) => a + v, 0);
      return { label: st.label, released, small: vals.filter((v) => v < SMALL_CELL).length, sites: vals.length };
    }),
  };

  const evidence: Evidence = {
    federatedQuery,
    question: result.criteria,
    indication: result.indication,
    definition,
    totalSites: result.bySite.filter((s) => s.count.display !== "0").length,
    sites,
    small: smallSite
      ? {
          name: smallSite.name,
          display: smallSite.count.display,
          inventory: inv.map((t) => ({
            table: t.table,
            label: t.label,
            rows: Number(t.rows.find((r) => Number(r.id) === smallSite.id)?.n ?? 0).toLocaleString("en-GB"),
          })),
        }
      : null,
    record,
    combined: { survival: combinedSurvival, treatments: combinedTx },
    pooledSurvival,
    hybridCombined: { survival: four.fromLifeTables, treatments: four.treatments },
    model,
    pooled,
    result,
  };
  if (cache.size > 50) cache.clear();
  cache.set(key, evidence);
  return evidence;
}
