"use client";

import { useState, type ReactNode } from "react";

/** A long list, its first rows shown and the rest on a click: `rows` to draw and the button (nothing for a short list). */
export function useShowAll<T>(list: T[], first: number, what = ""): { rows: T[]; more: ReactNode } {
  const [all, setAll] = useState(false);
  if (list.length <= first + 2) return { rows: list, more: null };
  return {
    rows: all ? list : list.slice(0, first),
    more: (
      <button type="button" className="secondary dp-more" aria-expanded={all} onClick={() => setAll(!all)}>
        {all ? "Show fewer" : `Show all ${list.length.toLocaleString("en-GB")}${what ? ` ${what}` : ""}`}
      </button>
    ),
  };
}
