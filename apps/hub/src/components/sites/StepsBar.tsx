"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

export interface ShownStep {
  id: string;
  label: string;
  /** Null while the pages before it were not searched. */
  href: string | null;
  done: boolean;
}
/**
 * What this window knows of each search: a page kept by the browser was drawn when less was searched, and would lock the way
 * to pages that are open by now.
 */
const known = new Map<string, Map<string, ShownStep>>();

/** The pages of a search in order, done ones ticked; those not open yet say what comes first. */
export function StepsBar({ search, steps, current }: { search: string; steps: ShownStep[]; current: string }) {
  const [shown, setShown] = useState(steps);
  useEffect(() => {
    const k = known.get(search) ?? new Map<string, ShownStep>();
    for (const s of steps) if (s.href && (s.done || !k.get(s.id)?.done)) k.set(s.id, s);
    known.set(search, k);
    setShown(steps.map((s) => (s.href && s.done ? s : (k.get(s.id) ?? s))));
  }, [search, steps]);
  const first = shown.find((s) => !s.done);
  return (
    <nav className="fs-steps sp-steps" aria-label="Pages of this search" data-testid="sp-steps">
      {shown.map((s, i) => {
        const inner = (
          <>
            <span className="fs-mark" aria-hidden="true">
              {s.done ? "✓" : i + 1}
            </span>
            {s.label}
            {s.done && <span className="sr-only"> (searched)</span>}
          </>
        );
        const now = s.id === current;
        return s.href ? (
          <Link key={s.id} href={s.href} prefetch={false} aria-current={now ? "page" : undefined} data-testid={`sp-${s.id}`} data-done={s.done ? "1" : "0"} data-next={s === first && !now ? "" : undefined}>
            {inner}
          </Link>
        ) : (
          <span key={s.id} className="sp-locked" aria-disabled="true" aria-current={now ? "page" : undefined} title={now ? undefined : `First search ${first?.label ?? ""}`} data-testid={`sp-${s.id}`} data-done="0">
            {inner}
          </span>
        );
      })}
    </nav>
  );
}
