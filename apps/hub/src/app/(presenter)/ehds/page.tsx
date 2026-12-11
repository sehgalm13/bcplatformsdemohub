import Link from "next/link";
import { PageBand } from "@/components/brand/PageBand";
import { RegRef, RegRefs } from "@/components/ehds/RegRef";
import { fmtDate } from "@/components/ehds/RoadmapBoard";
import { excerptMap, getEhds } from "@/lib/ehds";
import { requirePresenter } from "@/lib/session";

export const dynamic = "force-dynamic";

/** The EHDS offering line: what is available today, what is on the roadmap, and the timeline. */
export default async function EhdsPage() {
  await requirePresenter();
  const c = getEhds();
  const refs = excerptMap(c);
  const bc = Object.fromEntries(c.programme.bc.statements.map((s) => [s.id, s.text]));
  const today = new Date().toISOString().slice(0, 10);
  return (
    <div className="eh" data-testid="ehds-programme">
      <PageBand eyebrow="Demos · EHDS" icon="ehds" title="European Health Data Space">
        <blockquote className="eh-bc-quote band-quote">
          <p>“{bc["bc-understanding"]}”</p>
          <footer>
            BC Platforms,{" "}
            <a href={c.programme.bc.source} target="_blank" rel="noopener noreferrer">
              bcplatforms.com/ehds-readiness
            </a>
          </footer>
        </blockquote>
      </PageBand>

      <h2 className="eh-h2">Offerings</h2>
      <div className="eh-offerings">
        {c.programme.offerings.map((o) => (
          <article key={o.id} className={`card eh-offering eh-st-${o.status}`} data-testid={`ehds-offering-${o.id}`}>
            <header>
              <h3>{o.name}</h3>
              <span className={`uf-badge ${o.status === "available" ? "uf-badge-ok" : "uf-badge-review"}`}>{o.status === "available" ? "Available" : "Roadmap"}</span>
            </header>
            <p>{o.summary}</p>
            <div className="eh-offering-refs">
              <span className="small muted">Regulation context:</span> <RegRefs ids={o.refs} map={refs} />
            </div>
            {o.href && (
              <p className="eh-offering-links">
                <Link className="btn" href={o.href}>
                  See the offering →
                </Link>
                {o.id === "readiness" && (
                  <Link className="btn secondary" href="/ehds/sample" data-testid="programme-sample">
                    Open the sample
                  </Link>
                )}
              </p>
            )}
          </article>
        ))}
      </div>

      <h2 className="eh-h2">Timeline</h2>
      <p className="muted small">Dates come from the cited text. Open a reference to read it.</p>
      <ol className="eh-timeline" data-testid="ehds-timeline">
        {c.programme.timeline.map((m, i) => (
          <li key={i} className={`${m.date <= today ? "past" : ""} ${m.ai ? "ai" : ""}`}>
            <span className="eh-tl-date">{fmtDate(m.date)}</span>
            <span className="eh-tl-label">{m.label}</span>
            <span className="eh-tl-ref">
              {m.ref ? (
                <RegRef e={refs[m.ref]} />
              ) : (
                <span className="small muted" title={bc[m.bc!]}>
                  Source: BC Platforms EHDS page
                </span>
              )}
            </span>
          </li>
        ))}
      </ol>

      <h2 className="eh-h2">The questions health data holders ask</h2>
      <blockquote className="eh-bc-quote">
        <p>“{bc["bc-operating-model"]}”</p>
        <footer>BC Platforms, bcplatforms.com/ehds-readiness</footer>
      </blockquote>
      <p className="small muted">
        Quotes from {c.regulation.sources.map((s) => `${s.short} (${s.oj})`).join(" and ")}. This page is not legal advice.
      </p>
    </div>
  );
}
