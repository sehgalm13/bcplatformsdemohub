"use client";

import { useEffect, useRef, useState } from "react";

const boxes = (from: Element | null, name: string) => [...(from?.closest("form")?.querySelectorAll<HTMLInputElement>(`input[type="checkbox"][name="${name}"]`) ?? [])];

/** A header tick box that ticks or clears every row box (`name`) in the same form; partly ticked shows as a dash. */
export function TickAll({ name, label }: { name: string; label: string }) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const form = ref.current?.closest("form");
    const sync = () => {
      const all = boxes(ref.current, name);
      const n = all.filter((b) => b.checked).length;
      if (ref.current) {
        ref.current.checked = all.length > 0 && n === all.length;
        ref.current.indeterminate = n > 0 && n < all.length;
      }
    };
    sync();
    form?.addEventListener("change", sync);
    return () => form?.removeEventListener("change", sync);
  }, [name]);
  return (
    <input
      ref={ref}
      type="checkbox"
      aria-label={label}
      title={label}
      data-testid="si-tick-all"
      onChange={(e) => {
        for (const b of boxes(ref.current, name)) b.checked = e.currentTarget.checked;
        ref.current?.closest("form")?.dispatchEvent(new Event("change"));
      }}
    />
  );
}

/** "3 ticked": how many row boxes (`name`) of the form are ticked. */
export function TickCount({ name }: { name: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [n, setN] = useState(0);
  useEffect(() => {
    const form = ref.current?.closest("form");
    const sync = () => setN(boxes(ref.current, name).filter((b) => b.checked).length);
    sync();
    form?.addEventListener("change", sync);
    return () => form?.removeEventListener("change", sync);
  }, [name]);
  return (
    <span ref={ref} className="si-ticked small" data-n={n} aria-live="polite" data-testid="si-ticked">
      {n} ticked
    </span>
  );
}
