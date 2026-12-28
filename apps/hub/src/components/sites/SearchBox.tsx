import type { ReactNode } from "react";

/**
 * A search form that folds into one line once a search has run ("Lung cancer · 6 countries · Edit
 * search"), so the results start near the top of the page. Before a search, or with an error, it stays
 * open. Native <details>: no script, keyboard and screen-reader friendly.
 */
export function SearchBox({ open, summary, children, testid }: { open: boolean; summary: ReactNode; children: ReactNode; testid?: string }) {
  return (
    <details className="card si-searchbox" open={open} data-shut={open ? undefined : ""} data-testid={testid ?? "si-searchbox"}>
      <summary>
        <span className="si-searchbox-what">{summary}</span>
        <span className="si-searchbox-edit">
          <span className="when-closed">Edit search</span>
          <span className="when-open">Hide search</span>
        </span>
      </summary>
      {children}
    </details>
  );
}

/** "Lung cancer · 6 countries" (or "Any condition · all countries"), with optional extra parts. */
export function searchSummary(condition: string, countries: string[], extra: string[] = []): string {
  const parts = [condition ? condition.charAt(0).toUpperCase() + condition.slice(1) : "Any condition"];
  parts.push(countries.length === 0 ? "all countries" : countries.length <= 3 ? countries.join(", ") : `${countries.length} countries`);
  return [...parts, ...extra.filter(Boolean)].join(" · ");
}
