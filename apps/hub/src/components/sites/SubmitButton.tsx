"use client";

import { useEffect, useRef, useState } from "react";

/**
 * A search button that says the search is running once its form is submitted (a full page load, so the
 * page shows nothing new until the results arrive). It turns back after a page restore (back button).
 */
export function SubmitButton({ label, busyLabel = "Searching…", hint }: { label: string; busyLabel?: string; hint?: string }) {
  const ref = useRef<HTMLButtonElement>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const form = ref.current?.form;
    if (!form) return;
    const onSubmit = () => setBusy(true);
    const onShow = () => setBusy(false);
    form.addEventListener("submit", onSubmit);
    window.addEventListener("pageshow", onShow);
    return () => {
      form.removeEventListener("submit", onSubmit);
      window.removeEventListener("pageshow", onShow);
    };
  }, []);
  return (
    <>
      <button type="submit" ref={ref} aria-busy={busy} data-testid="si-submit">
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
