"use client";

import { useEffect, useState, type CSSProperties } from "react";
import { figureTarget } from "@/lib/dashboard-model";
import type { Pair, SnapTable } from "@/lib/saved-search-model";
import { OPEN_LIST, type OpenList } from "./Dashboard";

/** The main figures of a search; one that has its list in the dashboard opens it there. */
export function Figures({ figures, tables, search = 0, testid }: { figures: Pair[]; tables: SnapTable[]; search?: number; testid?: string }) {
  return (
    // Two full rows rather than one and a rest.
    <ul className="sv-figures" data-many={figures.length > 7 || undefined} style={{ "--cols": figures.length > 7 ? Math.ceil(figures.length / 2) : figures.length } as CSSProperties} data-testid={testid}>
      {figures.map((f) => {
        const to = figureTarget(f, tables);
        const [n, ...more] = f.value.split(" ");
        const inner = (
          <>
            <strong>{n}</strong>
            {more.length > 0 && <small>{more.join(" ")}</small>}
            <span>{f.label}</span>
          </>
        );
        return (
          <li key={f.label} data-zero={n === "0" || undefined}>
            {to && n !== "0" ? (
              <button type="button" onClick={() => window.dispatchEvent(new CustomEvent<OpenList>(OPEN_LIST, { detail: { search, ...to } }))}>
                {inner}
              </button>
            ) : (
              <div>{inner}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** Where one is on the page, and the way to the other parts. */
export function PageNav({ parts }: { parts: { id: string; label: string }[] }) {
  const [at, setAt] = useState(parts[0]?.id);
  const ids = parts.map((p) => p.id).join();
  useEffect(() => {
    const on = () => {
      const line = window.innerHeight * 0.35;
      const seen = ids.split(",").filter((id) => (document.getElementById(id)?.getBoundingClientRect().top ?? Infinity) <= line);
      setAt(seen.at(-1) ?? ids.split(",")[0]);
    };
    on();
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, [ids]);
  return (
    <nav className="sv-nav" aria-label="On this page" data-testid="sv-nav">
      {parts.map((p) => (
        <a key={p.id} href={`#${p.id}`} aria-current={p.id === at ? "true" : undefined}>
          {p.label}
        </a>
      ))}
    </nav>
  );
}
