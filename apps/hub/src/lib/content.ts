import "server-only";
import { storylineQuery } from "@demo-hub/content";
import {
  checkStoryline,
  lintText,
  loadContent,
  loadPersonas,
  loadStorylines,
  loadSyntheticConfig,
  renderRefs,
  storylineProse,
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

export function render(text: string, c: Content) {
  return renderRefs(text, { claims: c.claims, capabilities: c.capabilities });
}

export function storylineIssues(s: Storyline, c: Content): Issue[] {
  const structural = checkStoryline(s, { root: c.root });
  const prose = storylineProse(s).flatMap(({ field, text }) =>
    lintText(text, { claims: c.claims, capabilities: c.capabilities, banned: c.banned }).map((i) => ({
      ...i,
      message: `${field}: ${i.message}`,
    })),
  );
  return [...structural, ...prose];
}

/** A storyline's feasibility question as a simulator query string (also used by slide embeds). */
export function simulatorPreset(s: Storyline, c: Content): string {
  return storylineQuery(s, c.synthetic.countries).toString();
}
