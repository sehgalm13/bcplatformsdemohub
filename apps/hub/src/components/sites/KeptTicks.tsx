"use client";

import { useEffect, useRef, useState } from "react";

const read = (key: string) => {
  try {
    return new Set<string>(JSON.parse(sessionStorage.getItem(key) ?? "[]") as string[]);
  } catch {
    return new Set<string>();
  }
};

/**
 * "3 ticked", for row boxes (`name`) that stay ticked while the table is paged, filtered, sorted or folded away: kept in this
 * window per search (`scope`). Those not on the page now are sent with the form too. They are let go once they were added.
 */
export function KeptTicks({ name, scope, rows, refused }: { name: string; scope: string; /** Changes with the rows shown. */ rows: string; /** The last sending was refused, so the ticks stay. */ refused: boolean }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [n, setN] = useState(0);
  const [elsewhere, setElsewhere] = useState<string[]>([]);
  const clear = useRef<() => void>(() => {});
  useEffect(() => {
    const form = ref.current?.closest("form");
    if (!form) return;
    const key = `bc-ticks:${scope}`;
    const boxes = () => [...form.querySelectorAll<HTMLInputElement>(`input[type="checkbox"][name="${name}"]`)];
    let ticks = read(key);
    if (sessionStorage.getItem(`${key}:sent`)) {
      sessionStorage.removeItem(`${key}:sent`);
      if (!refused) ticks = new Set();
    }
    const say = () => {
      const here = new Set(boxes().map((b) => b.value));
      try {
        sessionStorage.setItem(key, JSON.stringify([...ticks]));
      } catch {
        // Without storage the ticks last as long as the page.
      }
      setN(ticks.size);
      setElsewhere([...ticks].filter((v) => !here.has(v)));
    };
    const change = () => {
      for (const b of boxes()) if (b.checked) ticks.add(b.value);
        else ticks.delete(b.value);
      say();
    };
    const sent = () => sessionStorage.setItem(`${key}:sent`, "1");
    const draw = () => {
      for (const b of boxes()) b.checked = ticks.has(b.value);
      form.dispatchEvent(new Event("change")); // the header box follows
    };
    clear.current = () => {
      ticks.clear();
      draw();
    };
    // A box ticked before this ran counts too.
    for (const b of boxes()) if (b.checked) ticks.add(b.value);
    form.addEventListener("change", change);
    form.addEventListener("submit", sent);
    draw();
    return () => {
      form.removeEventListener("change", change);
      form.removeEventListener("submit", sent);
    };
  }, [name, scope, rows, refused]);
  return (
    <>
      <span ref={ref} className="si-ticked small" data-n={n} aria-live="polite" data-testid="si-ticked">
        {n} ticked
      </span>
      {n > 0 && (
        <span className="small muted">
          {elsewhere.length > 0 && <span data-testid="si-ticked-elsewhere">{elsewhere.length} of them not on this page </span>}
          <button type="button" className="linklike" onClick={() => clear.current()}>
            Untick all
          </button>
        </span>
      )}
      {elsewhere.map((v) => (
        <input key={v} type="hidden" name={name} value={v} />
      ))}
    </>
  );
}
