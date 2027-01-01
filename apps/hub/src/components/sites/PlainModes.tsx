"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

/** The top of the page while it loads; a page of a search has its steps there, so their place is kept free and nothing jumps. */
export function PlainModes({ children }: { children: ReactNode }) {
  return (
    <>
      {children}
      {usePathname() === "/sites" && <div className="sp-bar sp-wait" />}
    </>
  );
}
