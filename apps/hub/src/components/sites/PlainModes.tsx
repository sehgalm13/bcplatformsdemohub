"use client";

import { useSearchParams } from "next/navigation";
import type { ReactNode } from "react";

/** The four modes while a page loads; a search made for a study has the study's bar there, so its place is only kept free. */
export function PlainModes({ children }: { children: ReactNode }) {
  return useSearchParams().has("study") ? <div className="fs-top fs-top-wait" /> : children;
}
