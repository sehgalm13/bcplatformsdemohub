/** Writes JSON Schemas (for editor validation) from the zod schemas in packages/content. */
import { writeFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import {
  CatalystFileSchema,
  DemoEngagementSchema,
  EhdsProgrammeSchema,
  EhdsRegulationSchema,
  EngagementPlanSchema,
  ReadinessModelSchema,
  HomeFileSchema,
  SiteSponsorsFileSchema,
  SiteTopicsFileSchema,
  SiteAliasesFileSchema,
  SiteClaimsFileSchema,
  SiteEpiFileSchema,
  FeasibilityTermsFileSchema,
  FeasibilityGuidanceFileSchema,
  HospitalQuestionsFileSchema,
  PatternsFileSchema,
  DetailedDiseasesFileSchema,
  UnifyFileSchema,
  RawStoryFileSchema,
  PersonaFrontmatterSchema,
  StorylineSchema,
  findRepoRoot,
  PrimaryUseSchema,
  SecondaryUseSchema,
  PatientSummarySchema,
} from "@demo-hub/content";

const root = findRepoRoot();
const schemas = {
  "storyline.schema.json": StorylineSchema,
  "persona.schema.json": PersonaFrontmatterSchema,
  "patterns.schema.json": PatternsFileSchema,
  "home.schema.json": HomeFileSchema,
  "site-sponsors.schema.json": SiteSponsorsFileSchema,
  "site-topics.schema.json": SiteTopicsFileSchema,
  "site-aliases.schema.json": SiteAliasesFileSchema,
  "site-claims.schema.json": SiteClaimsFileSchema,
  "site-epidemiology.schema.json": SiteEpiFileSchema,
  "feasibility-terms.schema.json": FeasibilityTermsFileSchema,
  "feasibility-guidance.schema.json": FeasibilityGuidanceFileSchema,
  "feasibility-hospital-questions.schema.json": HospitalQuestionsFileSchema,
  "synthea-diseases.schema.json": DetailedDiseasesFileSchema,
  "unify.schema.json": UnifyFileSchema,
  "raw-story.schema.json": RawStoryFileSchema,
  "catalyst.schema.json": CatalystFileSchema,
  "ehds-regulation.schema.json": EhdsRegulationSchema,
  "ehds-primary-use.schema.json": PrimaryUseSchema,
  "ehds-secondary-use.schema.json": SecondaryUseSchema,
  "ehds-patient-summary.schema.json": PatientSummarySchema,
  "ehds-programme.schema.json": EhdsProgrammeSchema,
  "ehds-readiness-model.schema.json": ReadinessModelSchema,
  "ehds-engagement.schema.json": EngagementPlanSchema,
  "ehds-demo-engagement.schema.json": DemoEngagementSchema,
};
for (const [file, schema] of Object.entries(schemas)) {
  const json = z.toJSONSchema(schema, { io: "input" });
  writeFileSync(path.join(root, "content/schemas", file), JSON.stringify(json, null, 2) + "\n");
  console.log(`schema: content/schemas/${file}`);
}
