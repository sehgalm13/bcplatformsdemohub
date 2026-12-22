"use client";

import { useEffect, useRef } from "react";

const BOXES = 'input[type="checkbox"][name="pick"]:not(:disabled)';

/** The enabled tick boxes of one group (`data-pick-group="<group>"`) inside the same form. */
export function groupBoxes(from: Element | null, group: string): HTMLInputElement[] {
  const form = from?.closest("form");
  return form ? [...form.querySelectorAll<HTMLInputElement>(`[data-pick-group="${group}"] ${BOXES}`)] : [];
}

/** After ticking boxes from code (no events fire), tell the other controls. */
export function announce(from: Element | null) {
  from?.closest("form")?.dispatchEvent(new Event("pickchange"));
}

/**
 * A tick box in a table's header that ticks or clears every row of its group. It is drawn ticked when every
 * row is a candidate (`allOn`, from the server, so it is right before the page's scripts run) and then
 * follows the rows (partly ticked shows as a dash).
 */
export function SelectAll({ label, testId, group, allOn }: { label: string; testId?: string; group: string; allOn: boolean }) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const form = ref.current?.closest("form");
    const sync = () => {
      const all = groupBoxes(ref.current, group);
      const n = all.filter((b) => b.checked).length;
      if (ref.current) {
        ref.current.checked = all.length > 0 && n === all.length;
        ref.current.indeterminate = n > 0 && n < all.length;
      }
    };
    sync();
    form?.addEventListener("change", sync);
    form?.addEventListener("pickchange", sync);
    return () => {
      form?.removeEventListener("change", sync);
      form?.removeEventListener("pickchange", sync);
    };
  }, [group]);
  return (
    <label className="fz-selectall" title="Tick or clear every row">
      <input
        ref={ref}
        type="checkbox"
        aria-label={label}
        data-testid={testId}
        defaultChecked={allOn}
        onChange={(e) => {
          const on = e.currentTarget.checked;
          for (const b of groupBoxes(e.currentTarget, group)) b.checked = on;
          announce(e.currentTarget);
        }}
      />{" "}
      <span className="small">All</span>
    </label>
  );
}
