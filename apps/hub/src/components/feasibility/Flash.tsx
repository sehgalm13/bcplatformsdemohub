"use client";

import { useState } from "react";

/**
 * The message a save or a refusal leaves (from `?msg=` or `?error=`). It stays pinned at the top of the
 * window while the page scrolls, so it is seen even when the page opens on a card further down; × hides it.
 */
export function Flash({ kind, children }: { kind: "ok" | "error"; children: React.ReactNode }) {
  const [open, setOpen] = useState(true);
  if (!open) return null;
  return (
    <p
      className={`${kind === "ok" ? "ok-text" : "issue-error"} fz-flash`}
      role={kind === "ok" ? "status" : "alert"}
      data-testid={kind === "ok" ? "fz-msg" : "fz-error"}
    >
      {children}
      <button type="button" className="fz-flash-x" aria-label="Close this message" onClick={() => setOpen(false)} />
    </p>
  );
}
