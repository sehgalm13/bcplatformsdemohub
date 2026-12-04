/** Writes JSON Schemas (for editor validation) from the zod schemas in packages/content. */
import { writeFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import {
  CapabilitiesFileSchema,
  ClaimsFileSchema,
  PatternsFileSchema,
  PersonaFrontmatterSchema,
  StorylineSchema,
  findRepoRoot,
} from "@demo-hub/content";

const root = findRepoRoot();
const schemas = {
  "claims.schema.json": ClaimsFileSchema,
  "capabilities.schema.json": CapabilitiesFileSchema,
  "storyline.schema.json": StorylineSchema,
  "persona.schema.json": PersonaFrontmatterSchema,
  "patterns.schema.json": PatternsFileSchema,
};
for (const [file, schema] of Object.entries(schemas)) {
  const json = z.toJSONSchema(schema, { io: "input" });
  writeFileSync(path.join(root, "content/schemas", file), JSON.stringify(json, null, 2) + "\n");
  console.log(`schema: content/schemas/${file}`);
}
