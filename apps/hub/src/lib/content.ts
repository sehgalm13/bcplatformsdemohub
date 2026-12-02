import "server-only";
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

/** Map a storyline's audience to a simulator preset query string. */
export function simulatorPreset(s: Storyline, c: Content, biomarker?: string): string {
  const codes = c.synthetic.countries
    .filter((country) => s.audience.countries.includes(country.name))
    .map((country) => country.code);
  const q = new URLSearchParams();
  if (s.audience.indication) q.set("indication", s.audience.indication);
  if (codes.length) q.set("countries", codes.join(","));
  if (biomarker) q.set("biomarker", biomarker);
  return q.toString();
}
