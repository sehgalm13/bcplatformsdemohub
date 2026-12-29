"use client";

import { useState } from "react";
import type { Place } from "@/lib/dashboard-model";
import { STATUS_WORDS, type NeedStatus } from "@/lib/project-background-model";
import { Linked } from "./Mention";

export interface ShownNeed {
  need: string;
  /** The comment's own words. */
  quote: string;
  status: NeedStatus;
  found: { text: string; to?: Place }[][];
  open: string;
}

/** Every point the customer wants, a row each that opens in place: what the research shows, and beside it what stays open. On paper all are open. */
export function Needs({ needs }: { needs: ShownNeed[] }) {
  const [open, setOpen] = useState<number[]>([0]);
  return (
    <div className="nd" data-testid="pb-needs">
      {needs.map((n, i) => {
        // One point alone has nothing to choose from: it simply stands there.
        const alone = needs.length === 1;
        const on = alone || open.includes(i);
        const head = (
          <>
            {!alone && <span className="nd-n">{i + 1}</span>}
            <span className="nd-need" title={`From the comments: “${n.quote}”`}>
              {n.need}
            </span>
            <Status s={n.status} />
          </>
        );
        return (
          <section key={n.need} className="nd-row" data-on={on || undefined} data-testid="nd-row">
            <h4>
              {alone ? (
                <div className="nd-head">{head}</div>
              ) : (
                <button type="button" className="nd-head" aria-expanded={on} aria-controls={`nd-p${i}`} onClick={() => setOpen(on ? open.filter((x) => x !== i) : [...open, i])}>
                {head}
                <svg className="nd-turn" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
                  <path d="m4 6 4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </button>
              )}
            </h4>
            <div className="nd-panel" id={`nd-p${i}`} data-wide={!n.open || !n.found.length || undefined}>
              {n.found.length > 0 && (
                <ul className="nd-found">
                  {n.found.map((t, k) => (
                    <li key={k}>
                      <Linked parts={t} />
                    </li>
                  ))}
                </ul>
              )}
              {n.open && (
                <aside className="nd-open">
                  <strong>What stays open</strong>
                  <p>{n.open}</p>
                </aside>
              )}
            </div>
          </section>
        );
      })}
    </div>
  );
}
/** A sign and a word, never a colour alone. */
const Status = ({ s }: { s: NeedStatus }) => (
  <span className={`nd-status nd-${s}`}>
    <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
      <circle cx="8" cy="8" r="6.5" fill={s === "answered" ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.5" />
      {s === "answered" && <path d="m5 8.2 2.1 2.1L11 6.2" fill="none" stroke="var(--bc-color-paper)" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />}
      {s === "partly" && <path d="M8 1.5a6.5 6.5 0 0 1 0 13Z" fill="currentColor" />}
    </svg>
    {STATUS_WORDS[s]}
  </span>
);
