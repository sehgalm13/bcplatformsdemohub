"use client";

import { useEffect, useRef, useState } from "react";

const BOXES = 'input[type="checkbox"][name="pick"]:not(:disabled)';

/**
 * A tick box that ticks or clears every `name="pick"` box in its group (the closest `[data-pick-group]`),
 * and shows how many are ticked. It follows boxes ticked one by one (partly ticked shows as a dash).
 * `open` is the number of rows still to keep, counted on the server, so the box is ready before the
 * page's scripts run; with none left it says so instead of showing a box that cannot be used.
 */
export function SelectAll({ label, testId, open }: { label: string; testId?: string; open: number }) {
  const ref = useRef<HTMLInputElement>(null);
  const [ticked, setTicked] = useState(0);
  const boxes = () => {
    const group = ref.current?.closest("[data-pick-group]");
    return group ? [...group.querySelectorAll<HTMLInputElement>(BOXES)].filter((b) => b !== ref.current) : [];
  };
  useEffect(() => {
    const group = ref.current?.closest("[data-pick-group]");
    const sync = () => {
      const all = boxes();
      const n = all.filter((b) => b.checked).length;
      setTicked(n);
      if (ref.current) {
        ref.current.checked = all.length > 0 && n === all.length;
        ref.current.indeterminate = n > 0 && n < all.length;
      }
    };
    sync();
    group?.addEventListener("change", sync);
    return () => group?.removeEventListener("change", sync);
  }, []);
  if (open === 0) {
    return (
      <span className="small muted" data-testid={testId ? `${testId}-none` : undefined}>
        all kept
      </span>
    );
  }
  return (
    <label className="fz-selectall" title={`Tick or clear all ${open}`}>
      <input
        ref={ref}
        type="checkbox"
        aria-label={label}
        data-testid={testId}
        onChange={(e) => {
          const on = e.currentTarget.checked;
          for (const b of boxes()) b.checked = on;
          setTicked(on ? boxes().length : 0);
        }}
      />{" "}
      <span className="small">All{ticked ? ` (${ticked})` : ""}</span>
    </label>
  );
}
