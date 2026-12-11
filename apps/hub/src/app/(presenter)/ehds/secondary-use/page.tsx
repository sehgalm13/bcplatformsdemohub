import Link from "next/link";
import { RegRef, RegRefs } from "@/components/ehds/RegRef";
import { Gloss } from "@/components/primary-use/Gloss";
import { PuTimeline } from "@/components/primary-use/Timeline";
import { SuNav } from "@/components/secondary-use/SuNav";
import { WorkflowStrip } from "@/components/secondary-use/Workflow";
import { excerptMap, getEhds } from "@/lib/ehds";
import { getSecondaryUse, suGlossary, unifyDefinition } from "@/lib/secondary-use";
import { requirePresenter } from "@/lib/session";

export const dynamic = "force-dynamic";

const TABS = [
  { id: "overview", label: "At a glance" },
  { id: "needs", label: "What hospitals will need" },
  { id: "work", label: "How we would work" },
  { id: "presenters", label: "For presenters" },
] as const;

/** EHDS Secondary use: a roadmap offering for hospitals as health data holders, with the researcher's view. */
export default async function SecondaryUsePage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requirePresenter();
  const q = await searchParams;
  const tab = TABS.find((t) => t.id === q.tab)?.id ?? "overview";
  const c = getSecondaryUse();
  const ehds = getEhds();
  const refs = excerptMap(ehds);
  const g = suGlossary(c, refs);
  const offering = ehds.programme.offerings.find((o) => o.id === "secondary-use")!;
  const statement = ehds.programme.bc.statements.find((s) => s.id === c.offering.bc_statement);
  const today = new Date().toISOString().slice(0, 10);

  return (
    <div className="eh pu su" data-testid="secondary-use">
      <SuNav />
      <h1>{offering.name}</h1>
      <p className="eh-draft">Planned offering (roadmap): nothing on this page is available today.</p>
      <nav className="ct-tabs pu-offering-tabs" aria-label="Secondary use offering">
        {TABS.map((t) => (
          <Link key={t.id} href={t.id === "overview" ? "/ehds/secondary-use" : `/ehds/secondary-use?tab=${t.id}`} aria-current={t.id === tab ? "page" : undefined} data-testid={`su-tab-${t.id}`}>
            {t.label}
          </Link>
        ))}
      </nav>

      {tab === "overview" && (
        <>
          <section className="pu-brief" data-testid="su-brief" aria-label="In 30 seconds">
            <p className="pu-summary-kicker">In 30 seconds</p>
            <dl>
              {c.offering.in_brief.map((b) => (
                <div key={b.title}>
                  <dt>{b.title}</dt>
                  <dd>
                    <Gloss text={b.text} g={g} />
                  </dd>
                </div>
              ))}
            </dl>
          </section>
          <div className="small">
            What secondary use means: <RegRef e={refs["ehds-def-secondary-use"]} />
          </div>

          <div className="eh-paths su-demos-3" data-testid="su-demos">
            <Link className="eh-mode-card eh-mode-client eh-path" href="/ehds/secondary-use/catalogue" data-testid="demo-catalogue">
              <span className="eh-mode-kicker">Dataset catalogue and label</span>
              <strong>What a hospital&apos;s datasets look like in the national catalogue, with their quality and utility label</strong>
              <span className="small">Computed from a synthetic site. Hospital and researcher views.</span>
            </Link>
            <Link className="eh-mode-card eh-mode-client eh-path" href="/ehds/secondary-use/request" data-testid="demo-request">
              <span className="eh-mode-kicker">Request to result</span>
              <strong>One synthetic study, from the application to the published result</strong>
              <span className="small">Every step with who acts and the time the Regulation allows. Illustrative.</span>
            </Link>
            <Link className="eh-mode-card eh-mode-client eh-path" href="/ehds/secondary-use/opt-out" data-testid="demo-optout">
              <span className="eh-mode-kicker">Opt-out impact</span>
              <strong>What opt-outs would change, for the hospital and for a study</strong>
              <span className="small">Rates and patterns are scenarios you choose, never figures.</span>
            </Link>
          </div>

          <section className="pu-section">
            <h2 className="eh-h2">Who does what</h2>
            <div className="su-roles" data-testid="su-roles">
              {c.offering.roles.map((r) => (
                <article key={r.id} className={`su-role-card su-role-card-${r.id}`}>
                  <h3>{r.name}</h3>
                  <p>
                    <Gloss text={r.text} g={g} />
                  </p>
                  <RegRefs ids={r.refs} map={refs} />
                </article>
              ))}
            </div>
          </section>

          <section className="pu-section">
            <h2 className="eh-h2">From request to result</h2>
            <p className="muted">Eight steps. Where the Regulation sets a time limit, it is shown with the step.</p>
            <WorkflowStrip c={c} refs={refs} g={g} />
            <div className="small muted">
              {c.workflow_note.text} <RegRefs ids={c.workflow_note.refs} map={refs} />
            </div>
          </section>

          <section className="pu-section">
            <h2 className="eh-h2">Timeline</h2>
            <PuTimeline items={c.timeline} refs={refs} today={today} g={g} />
          </section>
        </>
      )}

      {tab === "needs" && (
        <section className="pu-section" data-testid="su-needs">
          <h2 className="eh-h2">What the hospital will need</h2>
          <p className="muted">
            Questions to answer before the first permit, for the two steps where the hospital acts. Each is about practice; open the citation for the text itself.
          </p>
          {c.needs.map((n) => {
            const st = c.workflow.find((w) => w.id === n.step)!;
            return (
              <div key={n.step} className="su-needs-step" data-testid={`su-needs-${n.step}`}>
                <h3>
                  Step {c.workflow.indexOf(st) + 1}: {st.title}
                </h3>
                <p className="small muted">
                  <Gloss text={st.hospital} g={g} />
                </p>
                <ul className="su-needs-list">
                  {n.questions.map((q) => (
                    <li key={q.q}>
                      <span>
                        <Gloss text={q.q} g={g} />
                      </span>
                      <RegRefs ids={q.refs} map={refs} />
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
          <p className="small muted">{c.needs_note}</p>
          <h3 className="eh-h3">The quality and utility label, element by element</h3>
          <ul className="su-label-how">
            {c.catalogue.label.map((l) => (
              <li key={l.point}>
                <strong>
                  ({l.point}) {l.name}.
                </strong>{" "}
                {l.how}
              </li>
            ))}
          </ul>
          <div className="small muted">
            The elements: <RegRef e={refs["ehds-a78-3"]} />
          </div>
        </section>
      )}

      {tab === "work" && (
        <>
          <p className="eh-lead">
            <Gloss text={c.offering.summary} g={g} />
          </p>
          {statement && (
            <blockquote className="eh-bc-quote">
              <p>&ldquo;{statement.text}&rdquo;</p>
              <footer>
                BC Platforms,{" "}
                <a href={ehds.programme.bc.source} target="_blank" rel="noopener noreferrer">
                  bcplatforms.com/ehds-readiness
                </a>
              </footer>
            </blockquote>
          )}
          <section className="pu-section">
            <h2 className="eh-h2">Secondary-use enablement (planned service)</h2>
            <p className="muted">Phase by phase. Effort and timelines are agreed per hospital.</p>
            <ol className="pu-phases" data-testid="su-phases">
              {c.enablement.map((p, i) => (
                <li key={p.id} className="pu-phase" data-testid={`su-phase-${p.id}`}>
                  <header>
                    <span className="pu-phase-n">{i + 1}</span>
                    <div>
                      <h3>{p.title}</h3>
                      <p>{p.text}</p>
                    </div>
                  </header>
                  <div className="pu-phase-body">
                    <div>
                      <h4>Activities</h4>
                      <ul>
                        {p.activities.map((a) => (
                          <li key={a}>
                            <Gloss text={a} g={g} />
                          </li>
                        ))}
                      </ul>
                    </div>
                    <div>
                      <h4>Deliverables</h4>
                      <ul>
                        {p.deliverables.map((a) => (
                          <li key={a}>{a}</li>
                        ))}
                      </ul>
                    </div>
                    <dl className="pu-phase-roles">
                      <dt>BC Platforms</dt>
                      <dd>{p.roles.bc}</dd>
                      <dt>Hospital</dt>
                      <dd>{p.roles.client}</dd>
                    </dl>
                  </div>
                  <p className="small pu-phase-done">
                    <strong>Done when:</strong> {p.done_when}
                  </p>
                </li>
              ))}
            </ol>
          </section>
          <section className="pu-section" data-testid="su-product">
            <h2 className="eh-h2">Product</h2>
            <div className="eh-two">
              <div>
                <h3 className="eh-h3">Available today</h3>
                <ul className="su-today">
                  {c.product.today.map((p) => (
                    <li key={p.name}>
                      <strong>{p.name}.</strong> {p.source === "unify" ? unifyDefinition() : p.text}
                    </li>
                  ))}
                </ul>
                <p className="small muted">In BC Platforms&apos; own words. No claim is made that a product meets any article of the Regulation.</p>
              </div>
              <div>
                <h3 className="eh-h3">Planned (roadmap)</h3>
                <ul className="su-today">
                  {c.product.planned.map((p) => (
                    <li key={p.title}>
                      <strong>{p.title}.</strong> {p.text}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </section>
        </>
      )}

      {tab === "presenters" && (
        <>
          <section className="pu-section">
            <h2 className="eh-h2">Questions presenters are asked</h2>
            <dl className="pu-faq" data-testid="su-faq">
              {c.faq.map((f) => (
                <div key={f.q}>
                  <dt>{f.q}</dt>
                  <dd>
                    {f.a} <RegRefs ids={f.refs} map={refs} />
                  </dd>
                </div>
              ))}
            </dl>
          </section>
          <section className="pu-section" data-testid="su-glossary">
            <h2 className="eh-h2">Terms used here</h2>
            <p className="muted">The same explanations appear on hover wherever a term is underlined with dots. Terms from the Regulation are quoted verbatim.</p>
            <dl className="pu-faq">
              {c.glossary.map((t) => (
                <div key={t.term}>
                  <dt>{t.term}</dt>
                  <dd>
                    {t.quote ? <>&ldquo;{t.quote}&rdquo; </> : t.text} {t.ref && <RegRef e={refs[t.ref]} />}
                  </dd>
                </div>
              ))}
            </dl>
          </section>
          <section className="eh-limits pu-section">
            <h2 className="eh-h2">Not shown here</h2>
            <ul>
              {c.offering.not_shown.map((l) => (
                <li key={l}>{l}</li>
              ))}
            </ul>
          </section>
        </>
      )}
    </div>
  );
}
