import { existsSync } from "node:fs";
import path from "node:path";
import Link from "next/link";
import { PERSONA_EYEBROW } from "@demo-hub/content";
import { getContent, render, simulatorPreset, storylineIssues } from "@/lib/content";
import { requirePresenter } from "@/lib/session";

export const dynamic = "force-dynamic";

const KIND = { flagship: "Flagship", offering: "Offering", "supply-side": "Supply-side" } as const;

export default async function Home({ searchParams }: { searchParams: Promise<{ password?: string }> }) {
  await requirePresenter();
  const { password } = await searchParams;
  const c = getContent();
  const order = { flagship: 0, offering: 1, "supply-side": 2 };
  const storylines = [...c.storylines].sort((a, b) => order[a.kind] - order[b.kind]);

  return (
    <>
      {password === "changed" && <p className="ok">Your password is saved.</p>}
      <div className="chart-head">
        <h1>Storylines</h1>
        <Link className="btn" href="/requests/new">
          Request a new storyline
        </Link>
      </div>
      <p className="muted">
        Pick the storyline closest to your meeting. Open its run sheet to prepare: discovery questions, a
        minute-by-minute script with likely questions, and a leave-behind draft.
      </p>
      <div className="story-grid">
        {storylines.map((s) => {
          const issues = storylineIssues(s, c);
          const errors = issues.filter((i) => i.level === "error").length;
          const pending = issues.filter((i) => i.rule === "todo-claim").length;
          const built = existsSync(path.join(/*turbopackIgnore: true*/ c.root, "apps/hub/deck-builds", s.id, "index.html"));
          const slides = s.agenda.filter((i) => i.kind !== "appendix" && i.module).length;
          return (
            <article key={s.id} className="card story-card" data-testid="story-card">
              <p className="eyebrow-hub">{KIND[s.kind]}</p>
              <h2>
                <Link href={`/storylines/${s.id}`}>{render(s.title, c)}</Link>
              </h2>
              <p className="muted small">
                {s.audience.prospect} · {s.duration_minutes} min · {slides} slides
              </p>
              <div className="chips">
                {s.audience.buying_group.map((p) => (
                  <span key={p} className="tag">
                    {PERSONA_EYEBROW[p].replace(/^For /, "")}
                  </span>
                ))}
              </div>
              <p className="small" style={{ marginTop: 12 }}>
                {errors ? (
                  <span className="issue-error">{errors} content error(s)</span>
                ) : pending ? (
                  <span className="issue-warning">
                    {pending} claim{pending === 1 ? "" : "s"} pending approval: internal use only
                  </span>
                ) : (
                  <span className="ok">Demo principles and claims pass</span>
                )}
              </p>
              <div className="story-actions">
                <Link className="btn" href={`/storylines/${s.id}`}>
                  Run sheet
                </Link>
                {built && (
                  <a className="btn secondary" href={`/decks/${s.id}/1`} target="_blank" rel="noopener">
                    Slides
                  </a>
                )}
                {s.audience.indication && (
                  <Link className="btn secondary" href={`/simulator?${simulatorPreset(s, c)}`}>
                    Simulator
                  </Link>
                )}
              </div>
            </article>
          );
        })}
      </div>
      <p className="muted small">
        Need a storyline that is not here? Check the <Link href="/data">synthetic data catalog</Link> for what the
        demo data already covers, then <Link href="/requests/new">fill in the standard request form</Link>.
      </p>
    </>
  );
}
