"use client";

import { useEffect, useRef, useState } from "react";

/**
 * A tick box in a table's header that ticks or clears every enabled `name="pick"` box in that table,
 * and shows how many are ticked. It follows boxes ticked one by one (partly ticked shows as a dash).
 */
export function SelectAll({ label, testId }: { label: string; testId?: string }) {
  const ref = useRef<HTMLInputElement>(null);
  const [n, setN] = useState({ ticked: 0, total: 0 });
  const boxes = () => {
    const table = ref.current?.closest("table");
    return table ? [...table.querySelectorAll<HTMLInputElement>('tbody input[type="checkbox"][name="pick"]:not(:disabled)')] : [];
  };
  useEffect(() => {
    const table = ref.current?.closest("table");
    const sync = () => {
      const all = boxes();
      const ticked = all.filter((b) => b.checked).length;
      setN({ ticked, total: all.length });
      if (ref.current) {
        ref.current.checked = all.length > 0 && ticked === all.length;
        ref.current.indeterminate = ticked > 0 && ticked < all.length;
      }
    };
    sync();
    table?.addEventListener("change", sync);
    return () => table?.removeEventListener("change", sync);
  }, []);
  return (
    <label className="fz-selectall" title={`Tick or clear all ${n.total}`}>
      <input
        ref={ref}
        type="checkbox"
        aria-label={label}
        data-testid={testId}
        disabled={n.total === 0}
        onChange={(e) => {
          const on = e.currentTarget.checked;
          for (const b of boxes()) b.checked = on;
          e.currentTarget.closest("table")?.dispatchEvent(new Event("change"));
        }}
      />{" "}
      <span className="small">All{n.ticked ? ` (${n.ticked})` : ""}</span>
    </label>
  );
}
