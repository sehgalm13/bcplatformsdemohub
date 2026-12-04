import { readFileSync } from "node:fs";
import path from "node:path";
import { stringify } from "yaml";
import { loadPatterns, splitFrontmatter } from "./load";
import { storylineQuery } from "./preset";
import { renderRefs } from "./render";
import { PERSONA_EYEBROW, type AgendaItem, type Capability, type Claim, type Storyline } from "./schemas";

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
      const params = renderParams(item.slide, opts);
      const { pattern_clicks, ...moduleFm } = (data ?? {}) as { pattern_clicks?: boolean } & Record<string, unknown>;
      const fm: Record<string, unknown> = {
        ...(i === 0 ? headmatter : {}),
        ...moduleFm,
        heading: item.heading ?? item.title,
        eyebrow: eyebrowFor(item),
        ...(params as object),
      };
      // Stepped pattern slides: one click per step of the chosen data access pattern.
      if (pattern_clicks) {
        const id = (fm.pattern as string | undefined) ?? "federated-query";
        const p = loadPatterns(opts.root).patterns.find((x) => x.id === id);
        if (!p) throw new Error(`Unknown data access pattern "${id}" in ${item.module}`);
        fm.pattern = id;
        fm.clicks = p.steps.length;
      }
      const rendered = renderRefs(body.trim(), { ...opts, html: true });
      const noteText = speakerNotes(item, opts);
      const notes = noteText ? `\n\n<!--\n${noteText}\n-->` : "";
      return `---\n${stringify(fm, { lineWidth: 0 })}---\n\n${rendered}${notes}\n`;
    });

  return slides.join("\n");
}

const KIND_EYEBROW: Record<string, string> = {
  recap: "What we heard",
  payoff: "The answer first",
  trust: "Trust",
  limits: "Honest limits",
  "next-step": "Proposed next step",
  appendix: "Appendix",
};

function eyebrowFor(item: AgendaItem): string {
  return item.persona ? PERSONA_EYEBROW[item.persona] : KIND_EYEBROW[item.kind] ?? "";
}

/** Render [[claim:id]] / [[cap:id]] in every string of a slide's parameters (plain text: Vue escapes it). */
function renderParams(value: unknown, opts: { claims: Claim[]; capabilities: Capability[] }): unknown {
  if (typeof value === "string") return renderRefs(value, { ...opts, html: false });
  if (Array.isArray(value)) return value.map((v) => renderParams(v, opts));
  if (value && typeof value === "object")
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, renderParams(v, opts)]));
  return value;
}

/** Speaker notes: the talk track plus the structured demo notes, as Markdown (Slidev renders it). */
function speakerNotes(item: AgendaItem, opts: { claims: Claim[]; capabilities: Capability[] }): string {
  const r = (t: string) => renderRefs(t.trim(), { ...opts, html: false }).replace(/-->/g, "→");
  const parts: string[] = [];
  const d = item.demo;
  if (d) {
    parts.push(`**Say:** ${r(d.say)}`);
    if (d.show.length) parts.push(`**Show:**\n${d.show.map((x) => `- ${r(x)}`).join("\n")}`);
    if (d.ask) parts.push(`**Ask:** ${r(d.ask)}`);
    if (d.if_asked.length) parts.push(`**If asked:**\n${d.if_asked.map((x) => `- *${r(x.q)}* ${r(x.a)}`).join("\n")}`);
    if (d.transition) parts.push(`**Next:** ${r(d.transition)}`);
  } else if (item.talk_track) {
    parts.push(r(item.talk_track));
  }
  return parts.join("\n\n");
}
