"use client";
import { useState, type ReactNode } from "react";

/** A long table with its first rows shown (rows marked `si-extra` wait) and one button for all of them. */
export function MoreRows({ total, shown, what, children }: { total: number; shown: number; what: string; children: ReactNode }) {
  const [all, setAll] = useState(false);
  return (
    <div className={all ? undefined : "si-folded-rows"}>
      {children}
      {total > shown && (
        <button type="button" className="secondary small no-print" aria-expanded={all} onClick={() => setAll(!all)}>
          {all ? `Show the first ${shown} ${what}` : `Show all ${total.toLocaleString("en-GB")} ${what}`}
        </button>
      )}
    </div>
  );
}
