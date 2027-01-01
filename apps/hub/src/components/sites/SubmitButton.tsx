"use client";

import { useEffect, useRef, useState } from "react";

/** The checkboxes of a tick group (`<fieldset data-need="country">`). */
const boxesOf = (g: Element) => [...g.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')];

/**
 * A search button that says the search is running once its form is submitted (a full page load, so the
 * page shows nothing new until the results arrive). It turns back after a page restore (back button).
 *
 * It also guards the form's tick groups (`<fieldset data-need="...">`): what is ticked is what is searched,
 * so a group with nothing ticked stops the search with "Tick at least one <need>." (the browser's own
 * message, on the group's first box). A group with every box ticked is left out of the address, which
 * means all of it to the server, so the address stays short (not a group marked `data-explicit`, whose
 * absence means its default).
 */
export function SubmitButton({ label, busyLabel = "Searching…", hint, testid = "si-submit" }: { label: string; busyLabel?: string; hint?: string; testid?: string }) {
  const ref = useRef<HTMLButtonElement>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const form = ref.current?.form;
    if (!form) return;
    const groups = () => [...form.querySelectorAll<HTMLFieldSetElement>("fieldset[data-need]")];
    const check = () => {
      for (const g of groups()) {
        const boxes = boxesOf(g);
        const none = boxes.length > 0 && !boxes.some((b) => b.checked);
        boxes[0]?.setCustomValidity(none ? `Tick at least one ${g.dataset.need}.` : "");
      }
    };
    const dropped: HTMLInputElement[] = [];
    const onSubmit = () => {
      for (const g of groups()) {
        const boxes = boxesOf(g);
        if (g.dataset.explicit === undefined && boxes.length > 1 && boxes.every((b) => b.checked))
          for (const b of boxes) {
            b.disabled = true;
            dropped.push(b);
          }
      }
      setBusy(true);
    };
    const onShow = () => {
      for (const b of dropped.splice(0)) b.disabled = false;
      setBusy(false);
      check();
    };
    // A box in a closed menu cannot show the message: open it first.
    const onInvalid = (e: Event) => {
      const menu = (e.target as Element).closest("details");
      if (menu) menu.open = true;
    };
    check();
    form.addEventListener("invalid", onInvalid, true);
    form.addEventListener("change", check);
    form.addEventListener("submit", onSubmit);
    window.addEventListener("pageshow", onShow);
    return () => {
      form.removeEventListener("invalid", onInvalid, true);
      form.removeEventListener("change", check);
      form.removeEventListener("submit", onSubmit);
      window.removeEventListener("pageshow", onShow);
    };
  }, []);
  return (
    <>
      <button type="submit" ref={ref} aria-busy={busy} data-testid={testid}>
        {busy ? busyLabel : label}
      </button>
      {busy && hint && (
        <span className="small muted" role="status">
          {hint}
        </span>
      )}
    </>
  );
}
