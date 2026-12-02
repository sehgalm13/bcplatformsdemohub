import { readFileSync } from "node:fs";
import path from "node:path";
import { stringify } from "yaml";
import { splitFrontmatter } from "./load";
import { storylineQuery } from "./preset";
import { renderRefs } from "./render";
import type { Capability, Claim, Storyline } from "./schemas";

/**
 * Build a Slidev deck from a storyline: modules are inlined in agenda order,
 * claim/capability references are rendered to approved text, and each talk
 * track becomes the slide's speaker notes.
 */
export function assembleDeck(
  s: Storyline,
  opts: { root: string; claims: Claim[]; capabilities: Capability[]; countries: { code: string; name: string }[] },
): string {
  const headmatter = {
    theme: "default",
    title: s.title,
    generated_from: `content/storylines/${s.id}.yaml`,
    prospect: s.audience.prospect,
    situation: s.audience.situation,
    priorities: s.audience.priorities,
    nextStep: s.next_step,
    // The storyline's feasibility question; <HubChart> slides render it live from the hub.
    hubQuery: storylineQuery(s, opts.countries).toString(),
    // No third-party font requests; fonts come from the brand tokens.
    fonts: { provider: "none" },
  };

  const slides = s.agenda
    .filter((item) => item.module)
    .map((item, i) => {
      const src = readFileSync(path.join(opts.root, "decks", item.module!), "utf8");
      const { data, body } = splitFrontmatter(src);
      const fm = { ...(i === 0 ? headmatter : {}), ...(data as object) };
      const rendered = renderRefs(body.trim(), { ...opts, html: true });
      const notes = item.talk_track ? `\n\n<!--\n${item.talk_track.trim()}\n-->` : "";
      return `---\n${stringify(fm, { lineWidth: 0 })}---\n\n${rendered}${notes}\n`;
    });

  return slides.join("\n");
}
