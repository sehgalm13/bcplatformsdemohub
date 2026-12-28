"use client";

import { useFormStatus } from "react-dom";

/** The form's button: says at once that it is working (the server can take a few seconds) and cannot be sent twice. */
export function AuthSubmit({ label, busy }: { label: string; busy: string }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className="auth-submit" disabled={pending} aria-busy={pending}>
      {pending && <span className="auth-spinner" aria-hidden="true" />}
      {pending ? busy : label}
    </button>
  );
}
