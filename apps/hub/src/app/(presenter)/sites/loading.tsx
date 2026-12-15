/** Shown while a Site Intelligence page loads after a link (tabs, source cards, holder links). */
export default function Loading() {
  return (
    <section className="card si-loading" role="status" aria-live="polite" data-testid="si-loading">
      <strong>Loading Site Intelligence…</strong>
      <span className="small muted">The first search of a source can take a few seconds while its copy is loaded.</span>
      <div className="bar" style={{ width: "70%" }} />
      <div className="bar" style={{ width: "90%" }} />
      <div className="bar" style={{ width: "55%" }} />
    </section>
  );
}
