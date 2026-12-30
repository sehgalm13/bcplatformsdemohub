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
import { readOnce } from "./shared";

/** Content is read from the repo on each request so editors see changes without a rebuild. */
function readContent() {
  const content = loadContent();
  return {
    ...content,
    storylines: loadStorylines(content.root),
    personas: loadPersonas(content.root),
    synthetic: loadSyntheticConfig(content.root),
  };
}

export type Content = ReturnType<typeof readContent>;

/** Storylines, personas, rules and the synthetic data's settings, read once per server: it took 80 ms, several times per page. */
export const getContent = (): Content => readOnce("hub", readContent);

/** Structural checks and the demo principles (agenda, timing, modules, demo notes). */
export function storylineIssues(s: Storyline, c: Content): Issue[] {
  return checkStoryline(s, { root: c.root });
}

/** A storyline's feasibility question as a simulator query string (also used by slide embeds). */
export function simulatorPreset(s: Storyline, c: Content): string {
  return storylineQuery(s, c.synthetic.countries).toString();
}
