import { z } from "zod";

/** Criteria for a feasibility question. Shared by the API, the simulator page and slide embeds. */
export const SimulatorRequest = z.object({
  indication: z.string(),
  countries: z.array(z.string()).min(1),
  minAge: z.number().int().min(0).max(120).default(18),
  maxAge: z.number().int().min(0).max(120).default(120),
  stages: z.array(z.string()).default([]),
  subtypes: z.array(z.string()).default([]),
  biomarkers: z.array(z.object({ id: z.string(), status: z.enum(["tested", "positive", "negative"]) })).default([]),
  treatment: z.string().optional(),
  dataTypes: z.array(z.string()).default([]),
  minFollowUp: z.number().min(0).max(240).default(0),
  /** "treatment" or "biomarker:<id>" */
  survivalBy: z.string().default("treatment"),
});
export type SimulatorRequest = z.output<typeof SimulatorRequest>;
export type SimulatorRequestInput = z.input<typeof SimulatorRequest>;

const list = (v: string | null) => (v ? v.split(",").map((s) => s.trim()).filter(Boolean) : []);

/** URL form: ?indication=nsclc&countries=FI,JP&stages=III,IV&biomarkers=egfr:positive&age=18-120 */
export function fromSearchParams(q: URLSearchParams): SimulatorRequestInput {
  const [minAge, maxAge] = (q.get("age") ?? "").split("-").map((n) => Number(n));
  return {
    indication: q.get("indication") ?? "",
    countries: list(q.get("countries")),
    ...(Number.isFinite(minAge) && q.get("age") ? { minAge } : {}),
    ...(Number.isFinite(maxAge) && q.get("age") ? { maxAge } : {}),
    stages: list(q.get("stages")),
    subtypes: list(q.get("subtypes")),
    biomarkers: list(q.get("biomarkers")).map((b) => {
      const [id, status = "positive"] = b.split(":");
      return { id, status: status as "tested" | "positive" | "negative" };
    }),
    treatment: q.get("treatment") || undefined,
    dataTypes: list(q.get("data")),
    minFollowUp: Number(q.get("followup") ?? 0) || 0,
    survivalBy: q.get("survivalBy") ?? "treatment",
  };
}

export function toSearchParams(r: SimulatorRequestInput): URLSearchParams {
  const q = new URLSearchParams();
  q.set("indication", r.indication);
  q.set("countries", r.countries.join(","));
  if (r.minAge !== undefined || r.maxAge !== undefined) q.set("age", `${r.minAge ?? 18}-${r.maxAge ?? 120}`);
  if (r.stages?.length) q.set("stages", r.stages.join(","));
  if (r.subtypes?.length) q.set("subtypes", r.subtypes.join(","));
  if (r.biomarkers?.length) q.set("biomarkers", r.biomarkers.map((b) => `${b.id}:${b.status}`).join(","));
  if (r.treatment) q.set("treatment", r.treatment);
  if (r.dataTypes?.length) q.set("data", r.dataTypes.join(","));
  if (r.minFollowUp) q.set("followup", String(r.minFollowUp));
  if (r.survivalBy && r.survivalBy !== "treatment") q.set("survivalBy", r.survivalBy);
  return q;
}

export const SIMULATOR_LABEL = "Illustrative (synthetic data)";
export const SMALL_CELL = 10;

export interface Count {
  /** null when suppressed (1 to 9). */
  value: number | null;
  display: string;
}

export interface SimulatorResult {
  label: typeof SIMULATOR_LABEL;
  indication: { id: string; name: string };
  criteria: string[];
  total: Count;
  funnel: { label: string; count: Count }[];
  byCountry: { code: string; name: string; count: Count }[];
  bySite: { id: number; name: string; country: string; lat: number; lon: number; count: Count }[];
  treatments: {
    series: { id: string; name: string }[];
    rows: { code: string; country: string; n: Count; shares: Record<string, number> | null }[];
  };
  survival: {
    by: string;
    title: string;
    groups: {
      key: string;
      label: string;
      n: number;
      events: number;
      medianMonths: number | null;
      points: { t: number; s: number }[];
      atRisk: { t: number; n: number }[];
    }[];
  } | null;
  completeness: {
    dataTypes: { id: string; name: string; short: string }[];
    rows: { siteId: number; site: string; country: string; n: Count; rates: Record<string, number> | null }[];
  };
}

export function count(n: number): Count {
  if (n > 0 && n < SMALL_CELL) return { value: null, display: `<${SMALL_CELL}` };
  return { value: n, display: n.toLocaleString("en-GB") };
}
