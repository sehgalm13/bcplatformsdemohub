import Link from "next/link";
import { workflowTimeline } from "@demo-hub/content";
import { SyntheticLabel } from "@/components/charts/common";
import { RegRefs } from "@/components/ehds/RegRef";
import { Gloss } from "@/components/primary-use/Gloss";
import { NotesToggle } from "@/components/secondary-use/NotesToggle";
import { DeadlineClock, RequestStepPanel, stepsFor, type Lens, type Route } from "@/components/secondary-use/RequestPanels";
import { SuNav } from "@/components/secondary-use/SuNav";
import { excerptMap, getEhds } from "@/lib/ehds";
import { catalogueFor, getSecondaryUse, requestFor, ROLE_NAME, suGlossary } from "@/lib/secondary-use";
import { buildLabel, fmtCount } from "@/lib/secondary-use-model";
import { requirePresenter } from "@/lib/session";
import { SimulatorError } from "@/lib/simulator";

export const dynamic = "force-dynamic";

/**
 * Request to result (Secondary use, roadmap): one synthetic study from the catalogue entry to the
 * published result, step by step, through the hospital's or the researcher's eyes, on the data
 * permit or the statistics-only route. Dates are the legal maxima only.
 */
export default async function RequestPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requirePresenter();
  const q = await searchParams;
  const route: Route = q.route === "statistics" ? "statistics" : "permit";
  const lens: Lens = q.lens === "researcher" ? "researcher" : "hospital";
  const c = getSecondaryUse();
  const steps = stepsFor(c, route);
  const i = Math.max(0, steps.findIndex((s) => s.id === q.step));
  const step = steps[i];
  const refs = excerptMap(getEhds());
  const g = suGlossary(c, refs);
  let cat, r;
  try {
    [cat, r] = await Promise.all([catalogueFor(), requestFor()]);
  } catch (e) {
    if (e instanceof SimulatorError) return <p className="issue-error">The synthetic extract is missing. Run: pnpm data:generate</p>;
    throw e;
  }
  const ds = c.catalogue.datasets.find((d) => d.id === c.request.dataset)!;
  const facts = cat.facts[ds.id];
  const label = buildLabel(c, ds, facts, cat.maturity);
  const timeline = workflowTimeline(c, route);
  const href = (extra: Record<string, string>) => {
    const p = new URLSearchParams({ step: step.id, route, lens, ...extra });
    return `/ehds/secondary-use/request?${p.toString()}`;
  };
  const notes = c.request.notes[step.id];

  return (
    <div className="eh pu su su-request" data-testid="su-request" data-step={step.id} data-route={route} data-lens={lens}>
      <SuNav />
      <div className="su-head">
        <h1>Request to result</h1>
        <div className="su-controls">
          <NotesToggle />
          <nav className="su-switch" aria-label="Route">
            <Link href={href({ route: "permit" })} aria-current={route === "permit" ? "page" : undefined} data-testid="route-permit">
              Data permit
            </Link>
            <Link href={href({ route: "statistics" })} aria-current={route === "statistics" ? "page" : undefined} data-testid="route-statistics">
              Statistics only
            </Link>
          </nav>
          <nav className="su-switch" aria-label="View">
            <Link href={href({ lens: "hospital" })} aria-current={lens === "hospital" ? "page" : undefined} data-testid="lens-hospital">
              Hospital
            </Link>
            <Link href={href({ lens: "researcher" })} aria-current={lens === "researcher" ? "page" : undefined} data-testid="lens-researcher">
              Researcher
            </Link>
          </nav>
        </div>
      </div>
      <div className="small muted su-framing" data-testid="su-request-framing">
        Illustrative, on synthetic data: {c.catalogue.hospital} (synthetic site {r.site.name.replace("Synthetic site ", "")}, {r.site.countryName}) and {c.request.researcher}. The application,
        permit and dates are examples, not the official templates. <RegRefs ids={["ehds-a70"]} map={refs} />
      </div>

      <div className="uf-glance card" data-testid="su-glance">
        <div className="uf-glance-side">
          <span className="uf-glance-label">The study</span>
          <span>
            <strong>{route === "statistics" ? c.request.statistics.title : c.request.title}</strong>
          </span>
        </div>
        <span className="uf-glance-arrow" aria-hidden="true">
          →
        </span>
        <div className="uf-glance-side">
          <span className="uf-glance-label">{route === "permit" ? "Data permit" : "Statistics only"}</span>
          <span>
            <strong>{fmtCount(r.model.funnel.delivered)}</strong> patients prepared from <strong>{ds.name.toLowerCase()}</strong> ·{" "}
            {route === "permit" ? "pseudonymised, in a secure processing environment" : "anonymised statistics only"}
          </span>
        </div>
        <SyntheticLabel />
      </div>

      <DeadlineClock timeline={timeline} step={step.id} route={route} refs={refs} />

      <ol className="uf-pipe su-pipe" aria-label="Steps">
        {steps.map((s, k) => (
          <li key={s.id} className={k === i ? "active" : k < i ? "done" : ""}>
            <Link href={href({ step: s.id })} aria-current={k === i ? "step" : undefined} data-testid={`su-go-${s.id}`}>
              <span className="uf-n">{k < i ? "✓" : k + 1}</span> {s.title}
            </Link>
          </li>
        ))}
      </ol>

      <div className="uf-grid">
        <aside className="card uf-stage" aria-live="polite">
          <p className="uf-stage-n">
            Step {i + 1} of {steps.length}
          </p>
          <h2>{step.title}</h2>
          <span className="su-who">
            {step.who.map((w) => (
              <span key={w} className={`su-role su-role-${w}`}>
                {ROLE_NAME[w]}
              </span>
            ))}
          </span>
          <p className="su-lens-text" data-testid="su-lens-text">
            <strong>{lens === "hospital" ? "For the hospital: " : "For the researcher: "}</strong>
            <Gloss text={lens === "hospital" ? step.hospital : step.researcher} g={g} />
          </p>
          <p className="small muted">
            {lens === "hospital" ? "For the researcher: " : "For the hospital: "}
            <Gloss text={lens === "hospital" ? step.researcher : step.hospital} g={g} />
          </p>
          {step.limit && (
            <p className="su-limit">
              Within {step.limit.months} months of {step.limit.from}
              {step.limit.extend ? `, extendable by ${step.limit.extend}` : ""}
            </p>
          )}
          <RegRefs ids={step.refs} map={refs} />
          {notes && (
            <div className="ps-notes su-notes" data-testid="su-notes">
              <p className="ps-notes-h">Say</p>
              <p>&ldquo;{notes.say}&rdquo;</p>
              <p className="ps-notes-h">Point at</p>
              <ul>
                {notes.point.map((x) => (
                  <li key={x}>{x}</li>
                ))}
              </ul>
            </div>
          )}
          <div className="pattern-controls">
            {i > 0 ? (
              <Link className="btn secondary" href={href({ step: steps[i - 1].id })}>
                ‹ Back
              </Link>
            ) : (
              <span />
            )}
            {i < steps.length - 1 && (
              <Link className="btn" href={href({ step: steps[i + 1].id })} data-testid="su-next">
                Next ›
              </Link>
            )}
          </div>
          {i === steps.length - 1 && (
            <div className="pu-next" data-testid="su-what-next">
              <p className="uf-q">What next?</p>
              {route === "permit" ? (
                <Link href={href({ route: "statistics", step: "ask" })}>The same question as a statistics-only request →</Link>
              ) : (
                <Link href={href({ route: "permit", step: "ask" })}>The same question under a data permit →</Link>
              )}
              <Link href="/ehds/secondary-use?tab=work">How we would work with a hospital →</Link>
              <Link href="/patterns">Data access patterns: what travels and what comes back →</Link>
            </div>
          )}
        </aside>
        <section className="card uf-panel" aria-label={step.title}>
          <RequestStepPanel step={step.id} route={route} lens={lens} c={c} r={r} refs={refs} g={g} label={label} facts={facts} timeline={timeline} />
        </section>
      </div>
    </div>
  );
}
