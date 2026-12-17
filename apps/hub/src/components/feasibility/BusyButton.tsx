"use client";

import { useEffect, useRef, useState } from "react";

/** A submit button that says the work is running once its form is sent, with an optional hint (e.g. "can take a minute"). */
export function BusyButton({
  label,
  busyLabel,
  hint,
  testid,
  className,
  disabled,
  name,
  value,
}: {
  label: string;
  busyLabel: string;
  hint?: string;
  testid?: string;
  className?: string;
  disabled?: boolean;
  name?: string;
  value?: string;
}) {
  const ref = useRef<HTMLButtonElement>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const form = ref.current?.form;
    if (!form) return;
    const onSubmit = (e: SubmitEvent) => {
      if (!e.submitter || e.submitter === ref.current) setBusy(true);
    };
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
      <button type="submit" ref={ref} aria-busy={busy} data-testid={testid} className={className} disabled={disabled} name={name} value={value}>
        {busy ? busyLabel : label}
      </button>
      {busy && hint && (
        <span className="small muted" role="status">
          {" "}
          {hint}
        </span>
      )}
    </>
  );
}
