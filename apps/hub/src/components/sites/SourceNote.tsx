import type { ReactNode } from "react";

/**
 * Which copy of a source the results come from, folded to one line ("About these results · read on
 * 7 December 2026"); opening it gives the full source sentence, how the rows are ordered and any
 * notes about the data. Keeps result pages short while every statement stays on the page.
 */
export function SourceNote({ testid, stamp, children }: { testid: string; stamp: ReactNode; children: ReactNode }) {
  return (
    <details className="si-about si-srcnote" data-testid={testid}>
      <summary>
        About these results <span className="si-srcnote-stamp">· {stamp}</span>
      </summary>
      <div className="si-srcnote-body small">{children}</div>
    </details>
  );
}

/** What a result table says when nothing matches, with the ways to widen the search. */
export function NoResults({ testid, what, tips }: { testid: string; what: string; tips: ReactNode[] }) {
  return (
    <div className="si-empty" data-testid={testid} role="status">
      <p>
        <strong>No {what} match this search.</strong>
      </p>
      {tips.length > 0 && (
        <ul className="small">
          {tips.map((t, i) => (
            <li key={i}>{t}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** The usual ways to widen a catalogue search, shown when nothing matches. */
export const NO_RESULT_TIPS = [
  "Check the spelling, or try a broader condition (for example lung cancer instead of a subtype).",
  "Tick more countries, or clear the other filters.",
  "Keep the weaker matches (description only) if they were left out.",
];

/** A short explanation behind a small "i", shown on hover or focus (drawn by CSS from data-tip, so nothing is printed or copied). */
export function InfoTip({ text, testid }: { text: string; testid?: string }) {
  return (
    <span className="si-info" tabIndex={0} role="note" aria-label={text} data-tip={text} data-testid={testid}>
      i
    </span>
  );
}
