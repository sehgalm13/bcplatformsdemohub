import Link from "next/link";
import type { ReactNode } from "react";
import { openRun } from "@/lib/search-run";
import { siteHref } from "@/lib/site-href";

/**
 * A search form that folds into one line once a search has run ("Lung cancer · 6 countries · Edit search"), so the results start
 * near the top of the page. Before a search, or with an error, it stays open. Native <details>: no script, keyboard and
 * screen-reader friendly. On the pages after the first the disease and countries are those of the search, so the form only holds
 * the page's own filters, and the way to other ones leads to the first page.
 */
export function SearchBox({ open, summary, children, testid, first }: { open: boolean; summary: ReactNode; children?: ReactNode; testid?: string; /** The page where the disease and countries are entered. */ first?: boolean }) {
  const run = openRun();
  const what = <span className="si-searchbox-what">{typeof summary === "string" ? <Line text={summary} /> : summary}</span>;
  const change = !first && run?.done.sites && (
    <Link href={siteHref(`/sites?${withEdit(run.done.sites)}`)} prefetch={false} className="sp-change" data-testid="sp-change">
      Change disease or countries
    </Link>
  );
  if (!children)
    return (
      <div className="card si-searchbox sp-line" data-testid={testid ?? "si-searchbox"}>
        {what}
        {change}
      </div>
    );
  const box = (
    <details className="card si-searchbox" open={open} data-shut={open ? undefined : ""} data-testid={testid ?? "si-searchbox"}>
      <summary>
        {what}
        <span className="si-searchbox-edit">
          <span className="when-closed">{first ? "Edit search" : "Filters"}</span>
          <span className="when-open">{first ? "Hide search" : "Hide filters"}</span>
        </span>
      </summary>
      {children}
    </details>
  );
  // Beside the line that folds, not in it: one control inside another is announced as neither.
  return change && !open ? (
    <div className="si-searchline">
      {box}
      {change}
    </div>
  ) : (
    box
  );
}
const withEdit = (query: string) => {
  const p = new URLSearchParams(query);
  p.set("edit", "1");
  return p.toString();
};

/** The disease in bold, the rest quieter. */
function Line({ text }: { text: string }) {
  const [first, ...rest] = text.split(" · ");
  return (
    <>
      {first} {rest.length > 0 && <small>{rest.join(" · ")}</small>}
    </>
  );
}

/** "Lung cancer · 6 countries" (or "Any condition · all countries"), with optional extra parts. */
export function searchSummary(condition: string, countries: string[], extra: string[] = []): string {
  const parts = [condition ? condition.charAt(0).toUpperCase() + condition.slice(1) : "Any condition"];
  parts.push(countries.length === 0 ? "all countries" : countries.length <= 3 ? countries.join(", ") : `${countries.length} countries`);
  return [...parts, ...extra.filter(Boolean)].join(" · ");
}
