import "server-only";
import { existsSync } from "node:fs";
import { DuckDBInstance } from "@duckdb/node-api";
import { SIMULATOR_LABEL, duckdbPath, findRepoRoot, loadSyntheticConfig } from "@demo-hub/content";
import { z } from "zod";

/** Counts below this are shown as "<10", as a real feasibility tool would. */
export const SMALL_CELL = 10;

export const SimulatorRequest = z.object({
  indication: z.string(),
  countries: z.array(z.string()).min(1),
  biomarker: z.string().optional(),
  minAge: z.number().int().min(0).max(120).default(18),
  maxAge: z.number().int().min(0).max(120).default(120),
});
export type SimulatorRequest = z.input<typeof SimulatorRequest>;

export interface SimulatorRow {
  country: string;
  code: string;
  count: number | null;
  display: string;
}

export interface SimulatorResult {
  label: typeof SIMULATOR_LABEL;
  indication: string;
  biomarker: string | null;
  rows: SimulatorRow[];
  total: string;
}

export class SimulatorError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

let instance: Promise<DuckDBInstance> | null = null;
function getDb(path: string) {
  instance ??= DuckDBInstance.create(path, { access_mode: "READ_ONLY" });
  return instance;
}

export async function runFeasibility(input: SimulatorRequest): Promise<SimulatorResult> {
  const req = SimulatorRequest.parse(input);
  const root = findRepoRoot();
  const cfg = loadSyntheticConfig(root);

  // Only values found in the config reach the SQL text; everything else is rejected.
  const indication = cfg.indications.find((i) => i.id === req.indication);
  if (!indication) throw new SimulatorError(`Unknown indication "${req.indication}"`, 400);
  const biomarker = req.biomarker ? indication.biomarkers.find((b) => b.id === req.biomarker) : undefined;
  if (req.biomarker && !biomarker) throw new SimulatorError(`Unknown biomarker "${req.biomarker}"`, 400);
  const countries = cfg.countries.filter((c) => req.countries.includes(c.code));
  if (countries.length !== new Set(req.countries).size) throw new SimulatorError("Unknown country", 400);
  if (req.minAge > req.maxAge) throw new SimulatorError("minAge is above maxAge", 400);

  const file = duckdbPath(root);
  if (!existsSync(file)) throw new SimulatorError("Synthetic extract missing. Run: pnpm data:generate", 503);

  const codes = countries.map((c) => `'${c.code}'`).join(", ");
  const biomarkerJoin = biomarker
    ? `JOIN measurement m ON m.person_id = p.person_id
         AND m.measurement_concept_id = ${biomarker.concept_id}
         AND m.value_as_concept_id = ${cfg.value_concepts.detected}`
    : "";
  const sql = `
    SELECT l.country_code AS code, COUNT(DISTINCT p.person_id) AS n
    FROM person p
    JOIN location l ON l.location_id = p.location_id
    JOIN condition_occurrence co ON co.person_id = p.person_id
      AND co.condition_concept_id = ${indication.concept_id}
    ${biomarkerJoin}
    WHERE l.country_code IN (${codes})
      AND year(co.condition_start_date) - p.year_of_birth BETWEEN ${req.minAge} AND ${req.maxAge}
    GROUP BY l.country_code`;

  const conn = await (await getDb(file)).connect();
  try {
    const reader = await conn.runAndReadAll(sql);
    const counts = new Map(
      reader.getRowObjects().map((r) => [String(r.code), Number(r.n as bigint)]),
    );
    const rows = countries.map((c) => {
      const n = counts.get(c.code) ?? 0;
      const suppressed = n < SMALL_CELL;
      return {
        country: c.name,
        code: c.code,
        count: suppressed ? null : n,
        display: suppressed ? `<${SMALL_CELL}` : n.toLocaleString("en-GB"),
      };
    });
    const visible = rows.reduce((t, r) => t + (r.count ?? 0), 0);
    const anySuppressed = rows.some((r) => r.count === null);
    return {
      label: SIMULATOR_LABEL,
      indication: indication.name,
      biomarker: biomarker?.name ?? null,
      rows,
      total: `${visible.toLocaleString("en-GB")}${anySuppressed ? " + suppressed cells" : ""}`,
    };
  } finally {
    conn.closeSync();
  }
}
