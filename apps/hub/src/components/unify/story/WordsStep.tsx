"use client";

import type { ReactNode } from "react";
import type { RawStory, WordKind } from "@/lib/raw-story-model";

const NAME: Record<Exclude<WordKind, "">, string> = { substance: "Substance", strength: "Strength", form: "Form", brand: "Brand", size: "Size or hours", what: "What is measured", quantity: "Kind of number", where: "Where", how: "How", stage: "Stage", cause: "Cause", past: "In the past" };
/** One colour per role in a table: the same place in each kind of name. */
const TONE: Record<Exclude<WordKind, "">, number> = { substance: 1, strength: 2, form: 3, brand: 4, size: 5, what: 1, quantity: 2, where: 3, how: 4, stage: 2, cause: 3, past: 4 };

/** Step 2: names taken apart. */
export function WordsStep({ story, embed, note }: { story: RawStory; embed: boolean; note?: ReactNode }) {
  return (
    <div className="us-words" data-testid="us-words">
      {story.words.map((g) => {
        const kinds = [...new Set(g.rows.flatMap((r) => r.words.map((w) => w.k)))].filter((k): k is Exclude<WordKind, ""> => !!k).sort((a, b) => TONE[a] - TONE[b]);
        return (
          <section key={g.title}>
            <h3 className="uf-h3">
              {g.title} <span className="muted us-hint">{g.hint}</span>
            </h3>
            <p className="us-legend">
              {kinds.map((k) => (
                <span key={k}>
                  <i className={`us-w us-w${TONE[k]}`} /> {NAME[k]}
                </span>
              ))}
            </p>
            <ul>
              {g.rows.slice(0, embed ? 2 : 5).map((r, i) => (
                <li key={i}>
                  <span className="us-name">
                    {r.words.map((w, k) =>
                      w.k ? (
                        <span key={k} className={`us-w us-w${TONE[w.k]}`} title={NAME[w.k]}>
                          {w.t.trim()}
                        </span>
                      ) : (
                        <span key={k}>{w.t.trim()}</span>
                      ),
                    )}
                  </span>
                  {!r.own && <span className="small muted">another patient</span>}
                </li>
              ))}
            </ul>
          </section>
        );
      })}
      {!embed && note}
    </div>
  );
}
