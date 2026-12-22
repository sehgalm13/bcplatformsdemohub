"use client";

import { useEffect, useRef, useState } from "react";
import { announce, groupBoxes } from "./SelectAll";

/** "Select all" and "Deselect all" for one list of tick boxes (`data-pick-group`), with how many are ticked. */
export function GroupButtons({ group, testId }: { group: string; testId?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [count, setCount] = useState<{ on: number; total: number } | null>(null);
  useEffect(() => {
    const form = ref.current?.closest("form");
    const sync = () => {
      const boxes = groupBoxes(ref.current, group);
      setCount({ on: boxes.filter((b) => b.checked).length, total: boxes.length });
    };
    sync();
    form?.addEventListener("change", sync);
    form?.addEventListener("pickchange", sync);
    return () => {
      form?.removeEventListener("change", sync);
      form?.removeEventListener("pickchange", sync);
    };
  }, [group]);
  const set = (on: boolean) => {
    for (const b of groupBoxes(ref.current, group)) b.checked = on;
    announce(ref.current);
  };
  return (
    <span ref={ref} className="fz-groupbtns" data-testid={testId}>
      <button type="button" className="secondary small" onClick={() => set(true)} data-testid={testId && `${testId}-select`}>
        Select all
      </button>
      <button type="button" className="secondary small" onClick={() => set(false)} data-testid={testId && `${testId}-deselect`}>
        Deselect all
      </button>
      {count && (
        <span className="small muted" data-testid={testId && `${testId}-count`}>
          {count.on} of {count.total} ticked
        </span>
      )}
    </span>
  );
}
