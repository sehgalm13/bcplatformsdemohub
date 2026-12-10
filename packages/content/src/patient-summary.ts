/**
 * The patient summary walkthrough (EHDS Primary use, roadmap): content schema, loader and checks.
 * Content lives in content/ehds/patient-summary.yaml. The walkthrough model itself is in the hub
 * (apps/hub/src/lib/patient-summary-model.ts).
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { parse } from "yaml";
import { z } from "zod";
import type { EhdsRegulation } from "./ehds";
import type { Issue } from "./lint";

const id = z.string().regex(/^[a-z0-9-]+$/);
const code = z.string().regex(/^[A-Z0-9-]+$/);
const concept = z.number().int().min(2000001000);
const when = z.object({ min_age: z.number().int().optional() }).strict().optional();
const weighted = z.object({ code, concept, name: z.string().min(1), weight: z.number().positive(), when }).strict();

export const PS_STAGES = ["sources", "link", "assemble", "code", "check", "deliver", "patient"] as const;
export const PS_SETTINGS = ["hospital", "treatment-centre"] as const;

export const PatientSummarySchema = z
  .object({
    framing: z.string().min(1),
    annex: id,
    refs: z.array(id).default([]),
    stages: z.array(z.object({ id: z.enum(PS_STAGES), title: z.string().min(1), question: z.string().min(1), explain: z.string().min(1) }).strict()).length(7),
    sections: z
      .array(
        z
          .object({
            n: z.number().int().min(1).max(18),
            id,
            name: z.string().min(1),
            annex_text: z.string().min(1),
            from: z.object({ hospital: z.array(id), "treatment-centre": z.array(id) }).strict(),
          })
          .strict(),
      )
      .length(18),
    settings: z
      .array(
        z
          .object({
            id: z.enum(PS_SETTINGS),
            name: z.string().min(1),
            text: z.string().min(1),
            systems: z
              .array(z.object({ id, name: z.string().min(1), kind: z.enum(["structured", "unstructured"]), id_label: z.string().min(1), prefix: z.string().regex(/^[A-Z]+$/) }).strict())
              .min(1),
          })
          .strict(),
      )
      .length(2),
    supplements: z
      .object({
        allergies: z.array(weighted.extend({ reaction: z.string().optional() })).min(2),
        alerts: z.array(weighted).min(2),
        vaccinations: z.array(z.object({ code, concept, name: z.string().min(1), when, every_months: z.number().int().min(0), last: z.number().int().min(1) }).strict()).min(1),
        devices: z
          .array(z.object({ code, concept, name: z.string().min(1), rule: z.literal("chemotherapy").optional(), weight: z.number().positive().optional(), when }).strict())
          .min(1),
        functional: z.array(weighted).min(2),
        smoking: z.array(weighted.extend({ lung_weight: z.number().positive() })).min(2),
        pregnancy: z.object({ code, concept, name: z.string().min(1) }).strict(),
        questionnaire: z.array(z.object({ code, concept, name: z.string().min(1), area: z.string().min(1) }).strict()).min(1),
        plans: z.array(z.object({ area: z.string().min(1), code, concept, name: z.string().min(1), months: z.number().int().positive() }).strict()).min(1),
        insurance: z.object({ code, concept, name: z.string().min(1) }).strict(),
        contact: z.object({ name: z.string().min(1) }).strict(),
      })
      .strict(),
  })
  .strict();
export type PatientSummaryContent = z.infer<typeof PatientSummarySchema>;
export type PsSettingId = (typeof PS_SETTINGS)[number];
export type PsStageId = (typeof PS_STAGES)[number];

export const loadPatientSummary = (root: string): PatientSummaryContent =>
  PatientSummarySchema.parse(parse(readFileSync(path.join(root, "content", "ehds", "patient-summary.yaml"), "utf8")));

/** Section wording is verbatim from Annex I; systems exist in their setting; codes and concepts are unique. */
export function checkPatientSummary(c: PatientSummaryContent, regulation: EhdsRegulation): Issue[] {
  const issues: Issue[] = [];
  const err = (message: string) => issues.push({ level: "error", rule: "patient-summary", message, file: "content/ehds/patient-summary.yaml" });
  const excerpt = new Map(regulation.excerpts.map((e) => [e.id, e]));
  const annex = excerpt.get(c.annex);
  if (!annex) err(`annex: unknown excerpt ${c.annex}`);
  for (const r of c.refs) if (!excerpt.has(r)) err(`refs: unknown excerpt ${r}`);
  if (c.sections.map((s) => s.n).join() !== Array.from({ length: 18 }, (_, i) => i + 1).join()) err("Sections must be numbered 1 to 18 in order");
  for (const s of c.sections) {
    if (annex && !annex.text.includes(`${s.n}. ${s.annex_text}`)) err(`Section ${s.n}: annex_text is not verbatim from Annex I, point ${s.n}`);
    for (const st of c.settings) for (const sys of s.from[st.id]) if (!st.systems.some((x) => x.id === sys)) err(`Section ${s.n}: unknown system ${sys} in ${st.id}`);
  }
  if (c.stages.map((s) => s.id).join() !== PS_STAGES.join()) err(`Stages must be ${PS_STAGES.join(", ")} in order`);
  const s = c.supplements;
  const entries = [...s.allergies, ...s.alerts, ...s.vaccinations, ...s.devices, ...s.functional, ...s.smoking, s.pregnancy, ...s.questionnaire, ...s.plans, s.insurance];
  const dup = (list: (string | number)[]) => list.filter((x, i) => list.indexOf(x) !== i);
  for (const d of dup(entries.map((e) => e.code))) err(`Duplicate supplement code ${d}`);
  for (const d of dup(entries.map((e) => e.concept))) err(`Duplicate supplement concept ${d}`);
  return issues;
}
