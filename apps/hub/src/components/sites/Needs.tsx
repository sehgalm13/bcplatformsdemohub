"use client";

import { useRef, useState, type KeyboardEvent } from "react";
import { STATUS_WORDS, type Need } from "@/lib/project-background-model";

/** Every point the customer wants on the left, what the research shows about the chosen one beside it. On paper all of them. */
export function Needs({ needs }: { needs: Need[] }) {
  const [at, setAt] = useState(0);
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const move = (e: KeyboardEvent) => {
    const d = ["ArrowDown", "ArrowRight"].includes(e.key) ? 1 : ["ArrowUp", "ArrowLeft"].includes(e.key) ? -1 : 0;
    if (!d) return;
    e.preventDefault();
    const n = (at + d + needs.length) % needs.length;
    setAt(n);
    tabs.current[n]?.focus();
  };
  return (
    <div className="nd" data-testid="pb-needs">
      <div className="nd-list" role="tablist" aria-label="What is wanted" aria-orientation="vertical" onKeyDown={move}>
        {needs.map((n, i) => (
          <button
            key={n.need}
            ref={(el) => {
              tabs.current[i] = el;
            }}
            type="button"
            role="tab"
            id={`nd-t${i}`}
            aria-controls={`nd-p${i}`}
            aria-selected={i === at}
            tabIndex={i === at ? 0 : -1}
            onClick={() => setAt(i)}
          >
            <span className="nd-n">{i + 1}</span>
            <span className="nd-need">{n.need}</span>
            <Status s={n.status} />
          </button>
        ))}
      </div>
      {needs.map((n, i) => (
        <div key={n.need} className="nd-panel" role="tabpanel" id={`nd-p${i}`} aria-labelledby={`nd-t${i}`} data-on={i === at || undefined}>
          <h4 className="nd-print">
            {i + 1}. {n.need} ({STATUS_WORDS[n.status].toLowerCase()})
          </h4>
          {n.found.length > 0 && (
            <ul className="nd-found">
              {n.found.map((t) => (
                <li key={t}>{t}</li>
              ))}
            </ul>
          )}
          {n.open && (
            <div className="nd-open">
              <strong>What stays open</strong>
              <p>{n.open}</p>
            </div>
          )}
          <p className="nd-quote">
            From the comments: “{n.quote}”
          </p>
        </div>
      ))}
    </div>
  );
}
/** A sign and a word, never a colour alone. */
const Status = ({ s }: { s: Need["status"] }) => (
  <span className={`nd-status nd-${s}`}>
    <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
      <circle cx="8" cy="8" r="6.5" fill={s === "answered" ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.5" />
      {s === "answered" && <path d="m5 8.2 2.1 2.1L11 6.2" fill="none" stroke="var(--bc-color-paper)" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />}
      {s === "partly" && <path d="M8 1.5a6.5 6.5 0 0 1 0 13Z" fill="currentColor" />}
    </svg>
    {STATUS_WORDS[s]}
  </span>
);
