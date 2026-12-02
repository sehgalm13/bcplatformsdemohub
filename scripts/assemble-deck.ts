/**
 * Usage: pnpm deck:assemble [storyline-id]
 * Writes decks/<id>.md from content/storylines/<id>.yaml. Omit the id to rebuild all.
 */
import { writeFileSync } from "node:fs";
import path from "node:path";
import { assembleDeck, loadContent, loadStorylines, loadSyntheticConfig } from "@demo-hub/content";

const { root, claims, capabilities } = loadContent();
const { countries } = loadSyntheticConfig(root);
const only = process.argv[2];
const storylines = loadStorylines(root).filter((s) => !only || s.id === only);
if (only && storylines.length === 0) {
  console.error(`No storyline with id "${only}"`);
  process.exit(1);
}
for (const s of storylines) {
  const out = path.join(root, "decks", `${s.id}.md`);
  writeFileSync(out, assembleDeck(s, { root, claims, capabilities, countries }));
  console.log(`deck: wrote ${path.relative(root, out)}`);
}
