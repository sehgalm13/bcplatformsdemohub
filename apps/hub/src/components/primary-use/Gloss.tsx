import type { ReactNode } from "react";

export interface GlossEntry {
  term: string;
  match: string[];
  /** What the tooltip says: a verbatim quote with its reference, or our plain text. */
  tip: string;
}

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Marks known terms in a text (each term once per text) with a dotted underline; hovering or
 * focusing shows what it means (from data-tip, drawn by CSS, so the page text and copied text stay
 * clean). Terms from the Regulation show a verbatim quote and the article.
 */
export function Gloss({ text, g }: { text: string; g?: GlossEntry[] }): ReactNode {
  if (!g?.length || !text) return text;
  const byMatch = new Map<string, GlossEntry>();
  for (const e of g) for (const m of e.match) byMatch.set(m.toLowerCase(), e);
  const words = [...byMatch.keys()].sort((a, b) => b.length - a.length).map(esc);
  const re = new RegExp(`(?<![\\w@-])(${words.join("|")})(?![\\w-])`, "gi");
  const out: ReactNode[] = [];
  const used = new Set<string>();
  let last = 0;
  for (const m of text.matchAll(re)) {
    const e = byMatch.get(m[0].toLowerCase());
    if (!e || used.has(e.term)) continue;
    used.add(e.term);
    out.push(text.slice(last, m.index));
    out.push(
      <span key={m.index} className="pu-term" tabIndex={0} data-term={e.term} data-tip={e.tip}>
        {m[0]}
      </span>,
    );
    last = m.index! + m[0].length;
  }
  if (!out.length) return text;
  out.push(text.slice(last));
  return <>{out}</>;
}
