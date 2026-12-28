"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { tickedLabel } from "@/lib/tick-model";

/**
 * A long tick group (countries, source types, materials) as one field: it says what is ticked, and opens the boxes over the
 * form. The boxes are part of the form whether it is open or not; with nothing ticked the search button opens it and says so
 * (`SubmitButton`). "Done", a click elsewhere or Escape closes it.
 */
export function TickMenu({ legend, need, noun, none, ticked, total, testid, children }: { legend: ReactNode; /** "country" in "Tick at least one country." */ need?: string; /** Said when nothing is ticked, in a group where that is allowed. */ none?: string; /** "countries" in "All 42 countries". */ noun: string; /** What the server drew ticked. */ ticked: string[]; total: number; testid?: string; children: ReactNode }) {
  const ref = useRef<HTMLDetailsElement>(null);
  const [now, setNow] = useState(ticked);
  useEffect(() => {
    const menu = ref.current!;
    const form = menu.closest("form");
    const count = () => setNow([...menu.querySelectorAll<HTMLInputElement>("input:checked")].map((b) => b.dataset.name ?? b.value));
    const outside = (e: Event) => {
      if (menu.open && !menu.contains(e.target as Node)) menu.open = false;
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || !menu.open) return;
      e.stopPropagation(); // the search form this stands in stays open
      menu.open = false;
      menu.querySelector("summary")?.focus();
    };
    // The browser may have kept ticks from before (back button).
    count();
    form?.addEventListener("change", count);
    document.addEventListener("pointerdown", outside);
    menu.addEventListener("keydown", escape);
    return () => {
      form?.removeEventListener("change", count);
      document.removeEventListener("pointerdown", outside);
      menu.removeEventListener("keydown", escape);
    };
  }, []);
  return (
    <fieldset className="sx-menu" data-testid={testid} data-need={need}>
      <legend>{legend}</legend>
      <details ref={ref}>
        <summary data-testid={testid && `${testid}-menu`}>
          <span>{none && now.length === 0 ? none : tickedLabel(now, total, noun)}</span>
        </summary>
        <div className="sx-menu-box">
          {children}
          <button type="button" className="sx-menu-done secondary" onClick={() => (ref.current!.open = false)}>
            Done
          </button>
        </div>
      </details>
    </fieldset>
  );
}
