"use client";

import { useEffect, useRef, useState } from "react";
import { announce, groupBoxes } from "./SelectAll";

type Group = { id: string; label: string };
type Count = { on: number; total: number };

/**
 * A bar pinned to the bottom of the window while the public search's results scroll past: per list how many
 * rows are ticked, with All and None, what saving would add and remove, and the one Save button.
 * Without scripts the Save button still submits the form.
 */
export function SelectionBar({ groups, testId }: { groups: Group[]; testId?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [counts, setCounts] = useState<Record<string, Count>>({});
  const [change, setChange] = useState({ add: 0, remove: 0 });
  useEffect(() => {
    const form = ref.current?.closest("form");
    const sync = () => {
      const next: Record<string, Count> = {};
      let add = 0;
      let remove = 0;
      for (const g of groups) {
        const boxes = groupBoxes(ref.current, g.id);
        next[g.id] = { on: boxes.filter((b) => b.checked).length, total: boxes.length };
        for (const b of boxes) {
          if (b.checked && !b.defaultChecked) add++;
          if (!b.checked && b.defaultChecked) remove++;
        }
      }
      setCounts(next);
      setChange({ add, remove });
    };
    sync();
    form?.addEventListener("change", sync);
    form?.addEventListener("pickchange", sync);
    return () => {
      form?.removeEventListener("change", sync);
      form?.removeEventListener("pickchange", sync);
    };
  }, [groups]);
  const setGroup = (id: string, on: boolean) => {
    for (const b of groupBoxes(ref.current, id)) b.checked = on;
    announce(ref.current);
  };
  const changed = change.add + change.remove > 0;
  return (
    <div ref={ref} className="fz-selbar" data-testid={testId}>
      <div className="fz-selbar-groups">
        {groups.map((g) => {
          const c = counts[g.id];
          if (c && c.total === 0) return null;
          return (
            <span key={g.id} className="fz-selbar-group" data-testid={`fz-sel-${g.id}`}>
              <span>
                {g.label}: <strong>{c ? `${c.on} of ${c.total}` : "…"}</strong>
              </span>
              <button type="button" className="secondary small" onClick={() => setGroup(g.id, true)} data-testid={`fz-sel-${g.id}-all`}>
                All
              </button>
              <button type="button" className="secondary small" onClick={() => setGroup(g.id, false)} data-testid={`fz-sel-${g.id}-none`}>
                None
              </button>
            </span>
          );
        })}
      </div>
      <div className="fz-selbar-save">
        <span className="small" data-testid="fz-sel-change">
          {changed
            ? [change.add ? `${change.add} to add` : "", change.remove ? `${change.remove} to remove` : ""].filter(Boolean).join(", ")
            : "Tick rows to make them candidates; untick to remove them."}
        </span>
        <button
          type="submit"
          data-testid="fz-keep"
          onClick={(e) => {
            if (change.remove && !window.confirm(`Remove ${change.remove} candidate${change.remove === 1 ? "" : "s"}? Their fit ratings are deleted too.`)) e.preventDefault();
          }}
        >
          Save selection
        </button>
      </div>
    </div>
  );
}
