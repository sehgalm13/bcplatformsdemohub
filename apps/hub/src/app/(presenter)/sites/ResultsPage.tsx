import Link from "next/link";
import { after } from "next/server";
import { AutoRefresh } from "@/components/feasibility/AutoRefresh";
import { Dashboard } from "@/components/sites/Dashboard";
import { DiseaseOverview } from "@/components/sites/DiseaseOverview";
import { Info } from "@/components/sites/Info";
import { SaveSearch, type Again } from "@/components/sites/SaveSearch";
import { SearchBox, searchSummary } from "@/components/sites/SearchBox";
import { db } from "@/lib/db";
import { longDate } from "@/lib/leave-behind-email";
import { foundOf, goOn, takeFound, type Run } from "@/lib/search-run";
import { stepLabel, STEPS } from "@/lib/search-steps";
import { retryFound } from "./saved/actions";
import { SiShell } from "./SiShell";

/**
 * The last page of a search (the user's decision, January 2027): what every page found, one beside the other, exactly as it was
 * searched, and the place to save it. Nothing is searched here: each page's results were put together when the next one opened.
 */
export async function ResultsPage({ me, sp }: { me: string; sp: Record<string, string | string[] | undefined> }) {
  const run = await goOn(me, sp, "results");
  const found = await foundOf(run.id);
  const working = found.some((f) => f.state === "working");
  if (working) after(() => takeFound(run, STEPS.map((s) => s.id)));
  const failed = found.filter((f) => f.state === "failed");
  const ready = found.flatMap((f) => (f.snapshot ? [f.snapshot] : []));
  // The first page's results are what a saved search and a feasibility study rest on.
  const save = !working && !!found[0]?.snapshot;
  const again = run.fromId ? await runAgainOf(run) : null;
  const button = save && <SaveSearch run={run.id} again={again} />;
  return (
    <SiShell mode="results" name="Results">
      {working && <AutoRefresh seconds={3} />}
      <section className="sx-panel sx-head sp-results-head">
        <SearchBox open={false} summary={searchSummary(run.scope.condition, run.scope.countries)} />
        {button}
      </section>
      {run.savedId && (
        <p className="sp-saved" role="status" data-testid="sp-saved">
          Saved. <Link href={`/sites/saved/${run.savedId}`}>Open the saved search</Link>
        </p>
      )}
      {failed.length > 0 && !working && (
        <div className="issue-warning sp-failed" data-testid="sp-failed">
          {failed.map((f) => (
            <p key={f.step}>
              <strong>{stepLabel(f.step)}</strong>: {f.error}
            </p>
          ))}
          <form action={retryFound}>
            <input type="hidden" name="run" value={run.id} />
            <button type="submit" className="secondary">
              Try again
            </button>
          </form>
        </div>
      )}
      {working ? (
        <section className="card sp-working" role="status" data-testid="sp-working">
          <h2>Putting your results together</h2>
          <ol className="sx-steps">
            {found.map((f) => (
              <li key={f.step} data-state={f.state === "working" ? "running" : f.state === "ready" ? "done" : "failed"}>
                <span className="sx-step-mark" aria-hidden="true">
                  {f.state === "ready" ? "✓" : f.state === "failed" ? "!" : ""}
                </span>
                <span className="sx-step-label">{stepLabel(f.step)}</span>
                <span className="sx-step-note">{f.state === "ready" ? "ready" : f.state === "failed" ? "could not be read" : f.step === "sites" ? "reading the study papers; for a common disease this can take some minutes" : "being put together"}</span>
              </li>
            ))}
          </ol>
        </section>
      ) : (
        ready.length > 0 && (
          <>
            <DiseaseOverview condition={run.scope.condition} countries={run.scope.countries} />
            <section className="sv-results sp-results" aria-labelledby="sp-results-h" data-testid="sp-found">
              <div className="sv-head">
                <h2 id="sp-results-h">Results</h2>
                <span className="muted">of every page, as searched on {longDate(ready[0].at.slice(0, 10))}</span>
                <Info title="About these results" testid="sp-about">
                  <p>Everything here was found on the pages before, with the settings you chose there; to change one, go back to its page. Click a country, a year or another bar to narrow the charts and the list to it; click it again to undo. Click an institution, a study or a source to see all that belongs to it. The pages themselves have every row; here the first of each list are kept.</p>
                  {ready.map((s) => (
                    <div key={s.where}>
                      <h3>{s.where}</h3>
                      <ul>
                        {s.notes.map((n) => (
                          <li key={n}>{n}</li>
                        ))}
                      </ul>
                      <p className="small muted">{s.sources.join(" ")}</p>
                    </div>
                  ))}
                </Info>
              </div>
              <Dashboard key={ready.map((s) => s.at).join()} searches={ready} whole />
            </section>
            {button && <div className="sp-end">{button}</div>}
          </>
        )
      )}
    </SiShell>
  );
}

/** The saved search this one runs again, in the words of the save dialog. */
async function runAgainOf(run: Run): Promise<Again | null> {
  const [s, study] = await Promise.all([
    db.savedSearch.findUnique({ where: { id: run.fromId! }, select: { id: true, title: true, customer: true, versions: { orderBy: { number: "desc" }, take: 1, select: { createdAt: true } } } }),
    run.studyId ? db.feasibilityStudy.findUnique({ where: { id: run.studyId }, select: { id: true, title: true } }) : null,
  ]);
  return s && { id: s.id, title: s.title, customer: s.customer, on: longDate((s.versions[0]?.createdAt ?? new Date()).toISOString().slice(0, 10)), ...(study ? { study } : {}) };
}
