import { Icon } from "@/components/brand/Icon";

/**
 * Shown while a Site Intelligence page loads after a link (tabs, source cards, holder links): the same
 * frame as the pages (title bar, sidebar, content), with placeholders, so the screen does not jump.
 */
export default function Loading() {
  return (
    <div className="si-app">
      <header className="si-top">
        <div className="si-top-text">
          <p className="si-top-eyebrow">
            <Icon name="sites" size={16} />
            Prepare · Site Intelligence
          </p>
          <h1>Site Intelligence</h1>
        </div>
      </header>
      <div className="si-body">
        <aside className="si-side si-loading" aria-hidden="true">
          <div className="bar" style={{ width: "60%" }} />
          <div className="bar" style={{ width: "80%" }} />
          <div className="bar" style={{ width: "70%" }} />
        </aside>
        <div className="si-main">
          <section className="card si-loading" role="status" aria-live="polite" data-testid="si-loading">
            <strong>Loading Site Intelligence…</strong>
            <span className="small muted">The first search of a source can take a few seconds while its copy is loaded.</span>
            <div className="bar" style={{ width: "70%" }} />
            <div className="bar" style={{ width: "90%" }} />
            <div className="bar" style={{ width: "55%" }} />
          </section>
        </div>
      </div>
    </div>
  );
}
