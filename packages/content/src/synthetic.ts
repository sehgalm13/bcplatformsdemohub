import { readFileSync } from "node:fs";
import path from "node:path";
import { parse } from "yaml";
import { z } from "zod";

const rate = z.number().min(0).max(1);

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
            sites: z.number().int().positive(),
          })
          .strict(),
      )
      .min(1),
    indications: z
      .array(
        z
          .object({
            id: z.string().regex(/^[a-z0-9-]+$/),
            name: z.string(),
            concept_id: z.number().int(),
            prevalence: rate,
            min_age: z.number().int().default(0),
            country_multiplier: z.record(z.string(), z.number().positive()).default({}),
            biomarkers: z
              .array(
                z
                  .object({
                    id: z.string().regex(/^[a-z0-9-]+$/),
                    name: z.string(),
                    concept_id: z.number().int(),
                    positive_rate: z.object({ default: rate }).catchall(rate),
                  })
                  .strict(),
              )
              .default([]),
          })
          .strict(),
      )
      .min(1),
    value_concepts: z.object({ detected: z.number().int(), not_detected: z.number().int() }).strict(),
  })
  .strict();

export type SyntheticConfig = z.infer<typeof SyntheticConfigSchema>;

export function loadSyntheticConfig(root: string): SyntheticConfig {
  const file = path.join(root, "data/synthetic/config.yaml");
  return SyntheticConfigSchema.parse(parse(readFileSync(file, "utf8")));
}

export function duckdbPath(root: string): string {
  return process.env.DUCKDB_PATH ?? path.join(root, "data/build/omop.duckdb");
}
