import { ProgressSlot } from "@/components/sites/ProgressSlot";
import { ModeTabs } from "./SiShell";

/**
 * Shown while a Site Intelligence page loads after a link (tabs, source cards, holder links): the same frame as the pages,
 * with placeholders, so the screen does not jump. While a search runs, its steps take their place (`SearchProgress`).
 */
export default function Loading() {
  return (
    <div className="si-app si-atlas" data-layout="page">
      <div className="sx-doc">
        <div className="sx-topline" aria-hidden="true">
          <ModeTabs />
        </div>
        <section className="card si-loading" data-testid="si-loading">
          <ProgressSlot part="search" title="Searching">
            <strong>Loading Site Intelligence…</strong>
            <div className="bar" style={{ width: "70%" }} />
            <div className="bar" style={{ width: "90%" }} />
            <div className="bar" style={{ width: "55%" }} />
          </ProgressSlot>
        </section>
      </div>
    </div>
  );
}
