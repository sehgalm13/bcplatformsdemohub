import "server-only";
import { storylineQuery } from "@demo-hub/content";
import {
  checkStoryline,
  loadContent,
  loadPersonas,
  loadStorylines,
  loadSyntheticConfig,
  type Issue,
  type Storyline,
} from "@demo-hub/content";

/** Content is read from the repo on each request so editors see changes without a rebuild. */
export function getContent() {
  const content = loadContent();
  return {
    ...content,
    storylines: loadStorylines(content.root),
    personas: loadPersonas(content.root),
    synthetic: loadSyntheticConfig(content.root),
  };
}

export type Content = ReturnType<typeof getContent>;

/** Structural checks and the demo principles (agenda, timing, modules, demo notes). */
export function storylineIssues(s: Storyline, c: Content): Issue[] {
  return checkStoryline(s, { root: c.root });
}

/** A storyline's feasibility question as a simulator query string (also used by slide embeds). */
export function simulatorPreset(s: Storyline, c: Content): string {
  return storylineQuery(s, c.synthetic.countries).toString();
}
