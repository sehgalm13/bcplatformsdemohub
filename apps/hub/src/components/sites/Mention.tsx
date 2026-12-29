"use client";

import type { ReactNode } from "react";
import type { Place } from "@/lib/dashboard-model";
import { OPEN_LIST, type OpenList } from "./open-list";

const say = (to: OpenList) => window.dispatchEvent(new CustomEvent<OpenList>(OPEN_LIST, { detail: to }));
/** A tile that opens its list in the results. */
export const OpenButton = ({ to, className, children }: { to: OpenList; className?: string; children: ReactNode }) => (
  <button type="button" className={className} onClick={() => say(to)}>
    {children}
  </button>
);
/** A name that opens its row: a link, because the name breaks over lines like the text around it, which a button does not. */
export const Name = ({ open, on, children }: { open: () => void; on?: boolean; children: ReactNode }) => (
  <a
    href="#results"
    className="mn"
    aria-expanded={on}
    onClick={(e) => {
      e.preventDefault();
      open();
    }}
  >
    {children}
  </a>
);
/** A sentence whose institutions, sponsors, data sources and study numbers lead to their row. */
export const Linked = ({ parts }: { parts: { text: string; to?: Place }[] }) => (
  <>
    {parts.map((p, i) =>
      p.to ? (
        <Name key={i} open={() => say(p.to!)}>
          {p.text}
        </Name>
      ) : (
        p.text
      ),
    )}
  </>
);
