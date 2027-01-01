import type { ReactNode } from "react";

/**
 * Where a waiting screen shows the steps of what it waits for: `SearchProgress` (in the layout, so it runs while the page is
 * still on its way) finds this place and fills it; until then, and for a page that is no search, `children` show.
 */
export function ProgressSlot({ part, query, title, children }: { part: "search" | "papers" | "kols"; query?: string; title: string; children: ReactNode }) {
  return (
    <>
      <div className="sx-progress" data-progress={part} data-query={query} data-title={title} role="status" aria-live="off" />
      <div className="sx-progress-wait">{children}</div>
    </>
  );
}
