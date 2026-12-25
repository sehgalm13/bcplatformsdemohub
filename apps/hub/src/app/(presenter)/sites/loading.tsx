import { ModeTabs } from "./SiShell";

/**
 * Shown while a Site Intelligence page loads after a link (tabs, source cards, holder links): the same frame as the pages,
 * with placeholders, so the screen does not jump.
 */
export default function Loading() {
  return (
    <div className="si-app si-atlas" data-layout="page">
      <div className="sx-doc">
        <div className="sx-topline" aria-hidden="true">
          <ModeTabs mode="registries" />
        </div>
        <section className="card si-loading" role="status" aria-live="polite" data-testid="si-loading">
          <strong>Loading Site Intelligence…</strong>
          <span className="small muted">The first search of a source can take a few seconds while its copy is loaded.</span>
          <div className="bar" style={{ width: "70%" }} />
          <div className="bar" style={{ width: "90%" }} />
          <div className="bar" style={{ width: "55%" }} />
        </section>
      </div>
    </div>
  );
}
