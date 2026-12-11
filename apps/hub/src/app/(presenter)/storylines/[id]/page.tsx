import { existsSync } from "node:fs";
import path from "node:path";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PERSONA_EYEBROW } from "@demo-hub/content";
import { Issues } from "@/components/Issues";
import { getContent, simulatorPreset, storylineIssues } from "@/lib/content";
import { requirePresenter } from "@/lib/session";
import { PrintButton } from "./PrintButton";

export const dynamic = "force-dynamic";

const KIND_LABEL: Record<string, string> = {
  recap: "Recap",
  payoff: "Payoff",
  proof: "Proof",
  trust: "Trust",
  limits: "Limits",
  "next-step": "Next step",
  appendix: "Appendix",
};

/** The presenter's run sheet: everything needed to prepare, run and follow up one demo. */
export default async function StorylinePage({ params }: { params: Promise<{ id: string }> }) {
  await requirePresenter();
  const { id } = await params;
  const c = getContent();
  const s = c.storylines.find((x) => x.id === id);
  if (!s) notFound();

  const personas = new Map(c.personas.map((p) => [p.id, p]));
  const deckBuilt = existsSync(path.join(/*turbopackIgnore: true*/ c.root, "apps/hub/deck-builds", s.id, "index.html"));
  const issues = storylineIssues(s, c);
  const errors = issues.filter((i) => i.level === "error").length;
  const main = s.agenda.filter((i) => i.kind !== "appendix");
  const totalMinutes = main.reduce((n, i) => n + i.minutes, 0);
  const r = (t: string) => t;
  let clock = 0;
  let slide = 0;

  return (
    <div className="runsheet">
      <header className="rs-head band">
        <img className="band-mark" src="/brand/bc-platforms-mark-green.png" alt="" aria-hidden="true" />
        <p className="small no-print band-crumb">
          <Link href="/storylines">Storylines</Link> / {s.id}
        </p>
        <p className="eyebrow-hub">{s.kind === "supply-side" ? "Supply-side storyline" : s.kind === "flagship" ? "Flagship storyline" : "Offering storyline"}</p>
        <h1>{r(s.title)}</h1>
        <p className="muted">
          {[s.audience.prospect, `${s.duration_minutes} min meeting`, `${main.filter((i) => i.module).length} slides`, s.audience.countries.join(", ")]
            .filter(Boolean)
            .join(" · ")}
        </p>
        <div className="rs-actions no-print">
          {deckBuilt && (
            <>
              <a className="btn" href={`/decks/${s.id}/1`} target="_blank" rel="noopener">
                Open slides
              </a>
              <a className="btn secondary" href={`/decks/${s.id}/presenter/1`} target="_blank" rel="noopener">
                Presenter view
              </a>
            </>
          )}
          {s.audience.indication && (
            <Link className="btn secondary" href={`/simulator?${simulatorPreset(s, c)}`}>
              Open simulator
            </Link>
          )}
          <Link className="btn secondary" href="/accounts">
            Create leave-behind
          </Link>
          <PrintButton />
        </div>
        {errors > 0 && <p className="issue-error">This storyline has {errors} content error(s). See Checks at the bottom.</p>}
      </header>

      <section className="rs-grid">
        <div className="card">
          <h2>Their situation</h2>
          <p>{r(s.audience.situation)}</p>
          <h3>Priorities, in their order</h3>
          <ol>
            {s.audience.priorities.map((p) => (
              <li key={p}>{r(p)}</li>
            ))}
          </ol>
        </div>
        <div className="card">
          <h2>Buying group</h2>
          <ul className="rs-personas">
            {s.audience.buying_group.map((pid) => {
              const p = personas.get(pid);
              // This storyline's own proof moment for the persona; the persona's generic one otherwise.
              const proof = s.agenda.find((i) => i.kind === "proof" && i.persona === pid);
              return (
                <li key={pid}>
                  <strong>{p?.title ?? pid}</strong>
                  {proof ? <span className="muted">Proof moment: {r(proof.heading ?? proof.title)}</span> : p && <span className="muted">{p.proof_moment}</span>}
                </li>
              );
            })}
          </ul>
        </div>
      </section>

      <section className="rs-grid">
        <div className="card">
          <h2>Confirm before the meeting</h2>
          <ul className="rs-checklist">
            {s.discovery_questions.map((q) => (
              <li key={q}>{r(q)}</li>
            ))}
          </ul>
        </div>
        <div className="card">
          <h2>Prep checklist</h2>
          <ul className="rs-checklist">
            {s.prep_checklist.map((p) => (
              <li key={p}>{r(p)}</li>
            ))}
          </ul>
        </div>
      </section>

      <section className="card">
        <div className="chart-head">
          <h2>Run of show</h2>
          <span className="muted small">
            {totalMinutes} of {s.duration_minutes} minutes planned
          </span>
        </div>
        <ol className="rs-timeline">
          {s.agenda.map((item) => {
            const at = clock;
            if (item.kind !== "appendix") clock += item.minutes;
            if (item.module) slide += 1;
            const d = item.demo;
            return (
              <li key={item.id} className={`rs-item rs-${item.kind}`}>
                <div className="rs-when">
                  {item.kind === "appendix" ? (
                    <span className="muted">Appendix</span>
                  ) : (
                    <>
                      <strong>{at}&prime;</strong>
                      <span className="muted small">{item.minutes} min</span>
                    </>
                  )}
                  {item.module && <span className="muted small">Slide {slide}</span>}
                </div>
                <div className="rs-body">
                  <div className="rs-title">
                    <span className="tag">{KIND_LABEL[item.kind]}</span>
                    {item.persona && <span className="tag tag-persona">{PERSONA_EYEBROW[item.persona]}</span>}
                    <h3>{r(item.heading ?? item.title)}</h3>
                  </div>
                  {d ? (
                    <div className="rs-notes">
                      <p className="rs-say">&ldquo;{r(d.say)}&rdquo;</p>
                      {d.show.length > 0 && (
                        <div>
                          <span className="rs-label">Show</span>
                          <ol>
                            {d.show.map((x) => (
                              <li key={x}>{r(x)}</li>
                            ))}
                          </ol>
                        </div>
                      )}
                      {d.ask && (
                        <p>
                          <span className="rs-label">Ask</span> {r(d.ask)}
                        </p>
                      )}
                      {d.if_asked.length > 0 && (
                        <details className="rs-qa" open>
                          <summary>
                            <span className="rs-label">If asked</span> {d.if_asked.length} question{d.if_asked.length === 1 ? "" : "s"}
                          </summary>
                          <dl>
                            {d.if_asked.map((x) => (
                              <div key={x.q}>
                                <dt>{r(x.q)}</dt>
                                <dd>{r(x.a)}</dd>
                              </div>
                            ))}
                          </dl>
                        </details>
                      )}
                      {d.transition && (
                        <p className="rs-next">
                          <span className="rs-label">Then</span> {r(d.transition)}
                        </p>
                      )}
                    </div>
                  ) : (
                    item.talk_track && <p className="muted">{r(item.talk_track)}</p>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      </section>

      <section className="rs-grid">
        <div className="card">
          <h2>Next step to agree</h2>
          <p>{r(s.next_step.description)}</p>
          <p>
            <strong>Owners:</strong> {s.next_step.owners.join("; ")}
            <br />
            <strong>Date:</strong> {s.next_step.date}
          </p>
        </div>
        {s.leave_behind && (
          <div className="card">
            <h2>Leave-behind draft</h2>
            <p className="muted small">Prefills the account page when you choose this storyline.</p>
            <p>
              <strong>{r(s.leave_behind.headline)}</strong>
            </p>
            <p>{r(s.leave_behind.summary)}</p>
            <ul>
              {s.leave_behind.next_steps.map((n) => (
                <li key={n.action}>
                  {r(n.action)} <span className="muted">({n.owner}, {n.date})</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      <details className="card no-print">
        <summary>
          <strong>Checks</strong>{" "}
          <span className={errors ? "issue-error" : "ok"}>{errors ? `${errors} error(s)` : "Demo principles pass"}</span>
          {issues.length - errors > 0 && <span className="issue-warning"> · {issues.length - errors} warning(s)</span>}
        </summary>
        <div style={{ marginTop: 12 }}>
          <Issues issues={issues} />
        </div>
      </details>
    </div>
  );
}
