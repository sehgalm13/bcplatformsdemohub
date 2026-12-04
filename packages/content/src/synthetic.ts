import { readFileSync } from "node:fs";
import path from "node:path";
import { parse } from "yaml";
import { z } from "zod";

const rate = z.number().min(0).max(1);
const id = z.string().regex(/^[a-z0-9-]+$/);
/** A rate with an optional per-country override: { default: 0.2, JP: 0.4 }. */
const countryRate = z.object({ default: rate }).catchall(rate);
/** Named categories with weights, e.g. { I: 0.2, II: 0.1 }. */
const distribution = z.record(z.string(), z.number().positive());

export const SyntheticConfigSchema = z
  .object({
    seed: z.number().int(),
    persons: z.number().int().positive(),
    study_period: z.object({ start: z.string(), end: z.string() }).strict(),
    birth_years: z.object({ min: z.number().int(), max: z.number().int() }).strict(),
    countries: z
      .array(
        z
          .object({
            code: z.string().regex(/^[A-Z]{2}$/),
            name: z.string(),
            weight: z.number().positive(),
            /**
             * One [lat, lon] per synthetic site (city-level, for the map), or [lat, lon, size]
             * to fix a site's relative size (about 1 is a typical hospital).
             */
            sites: z.array(z.union([z.tuple([z.number(), z.number()]), z.tuple([z.number(), z.number(), z.number().positive()])])).min(1),
          })
          .strict(),
      )
      .min(1),
    data_types: z
      .array(z.object({ id, name: z.string(), short: z.string().optional(), base: rate }).strict())
      .min(1)
      .describe("Share of a site's patients with this data; each site varies around the base"),
    value_concepts: z.object({ detected: z.number().int(), not_detected: z.number().int() }).strict(),
    indications: z
      .array(
        z
          .object({
            id,
            name: z.string(),
            /** Therapy area, used to group the data catalog in the hub. */
            area: z.string().default("Other"),
            concept_id: z.number().int(),
            prevalence: rate,
            min_age: z.number().int().default(0),
            /** Restrict to one sex (prevalence then applies within that sex). */
            sex: z.enum(["F", "M"]).optional(),
            country_multiplier: z.record(z.string(), z.number().positive()).default({}),
            stages: distribution.optional(),
            subtypes: z.object({ name: z.string(), values: distribution }).strict().optional(),
            biomarkers: z
              .array(
                z
                  .object({
                    id,
                    name: z.string(),
                    concept_id: z.number().int(),
                    tested: countryRate,
                    positive: countryRate,
                    /** How a result is reported, e.g. { positive: "high", negative: "low" }. */
                    labels: z
                      .object({ positive: z.string(), negative: z.string() })
                      .strict()
                      .default({ positive: "detected", negative: "not detected" }),
                    /** Multiplies the positive rate for a subtype, e.g. { Squamous: 0.1 }. */
                    subtype_factor: z.record(z.string(), z.number().min(0)).default({}),
                  })
                  .strict(),
              )
              .default([]),
            treatments: z
              .array(
                z
                  .object({
                    id,
                    name: z.string(),
                    concept_id: z.number().int(),
                    /** Only for patients positive for this biomarker. */
                    requires: id.optional(),
                    /** Only for these stages. */
                    stages: z.array(z.string()).optional(),
                    /** Probability of this treatment among eligible patients still unassigned; may vary by country. */
                    share: z.union([rate, countryRate]),
                  })
                  .strict(),
              )
              .min(1)
              .describe("First-line treatment rules, checked in order; the last one is the fallback"),
            survival: z
              .object({
                median_months: z.union([z.number().positive(), distribution]),
                hazard_ratio: z.record(z.string(), z.number().positive()).default({}),
                /** Hazard multiplier per year of age at diagnosis above 60 (below 60, the inverse). */
                age_hr_per_year: z.number().positive().default(1.02),
              })
              .strict()
              .optional(),
          })
          .strict(),
      )
      .min(1),
  })
  .strict();

export type SyntheticConfig = z.infer<typeof SyntheticConfigSchema>;
export type SyntheticIndication = SyntheticConfig["indications"][number];

export function loadSyntheticConfig(root: string): SyntheticConfig {
  const file = path.join(root, "data/synthetic/config.yaml");
  return SyntheticConfigSchema.parse(parse(readFileSync(file, "utf8")));
}

export function duckdbPath(root: string): string {
  return process.env.DUCKDB_PATH ?? path.join(root, "data/build/omop.duckdb");
}

/** SQL-safe column name for a config id ("pd-l1" -> "pd_l1"). */
export function col(id: string): string {
  return id.replace(/-/g, "_");
}

export const SITE_NAME = (country: string, n: number) => `Synthetic site ${country}-${n}`;

/** "EGFR mutation detected", "PD-L1 expression high": a biomarker and one of its result labels. */
export function biomarkerResult(b: { name: string; labels: { positive: string; negative: string } }, positive: boolean): string {
  return `${b.name} ${positive ? b.labels.positive : b.labels.negative}`;
}

/** OMOP value concept name for a result label: "not detected" -> "Not detected". */
export function valueConceptName(label: string): string {
  return label.charAt(0).toUpperCase() + label.slice(1);
}
