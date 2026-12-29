import type { ReactNode } from "react";
import { placesOf } from "@/lib/dashboard-model";
import { BY_CLAUDE, CONFIDENTIAL_PAPER } from "@/lib/saved-search-email";
import { sourcesLine } from "@/lib/saved-search-email-html";
import type { SearchSnapshot, SearchSummary } from "@/lib/saved-search-model";
import { longDate } from "@/lib/leave-behind-email";
import type { DiseaseOverviewAnswer } from "@/lib/disease-overview";
import type { Background } from "@/lib/project-background-model";
import { Dashboard } from "./Dashboard";
import { DiseasePanel } from "./DiseasePanel";
import { Info } from "./Info";
import { ProjectBackground } from "./ProjectBackground";
import { PaperCopy, PrintPage } from "./PaperCopy";
import { Figures, PageNav } from "./SavedHead";

export interface ShownComment {
  id: string;
  author: string;
  body: string;
  createdAt: Date;
  version: number;
}

/**
 * One version of a saved search as everyone sees it, in the hub and behind a link (the user's request, 29 December 2026: premium,
 * an interactive dashboard, nothing said twice). The head says for whom, the answer in one sentence and the main figures; then
 * the disease, the project background, the results as a dashboard, and the comments. Claude's summary of the results stands
 * here only while there is no project background: that says the same for the customer's own questions.
 */
export function SavedSearchView({
  crumb,
  title,
  saved,
  actions,
  under,
  snapshot,
  summary,
  summaryNote,
  overview,
  overviewNote,
  customer,
  background,
  backgroundNote,
  comments,
  versions,
  version,
  commentForm,
  sharing,
}: {
  crumb?: ReactNode;
  title: string;
  /** Who saved it and when. */
  saved?: ReactNode;
  actions?: ReactNode;
  /** The versions, and what changed since the one before. */
  under?: ReactNode;
  snapshot: SearchSnapshot | null;
  summary: SearchSummary | null;
  /** Shown while there is neither a background nor a summary: it is being written, or why there is none. */
  summaryNote?: ReactNode;
  /** The disease as described on the day of the search; null for a list without a disease. */
  overview: DiseaseOverviewAnswer | null;
  /** Shown while there is none: it is being added, or can be. */
  overviewNote?: ReactNode;
  customer: string;
  background: Background | null;
  /** It is being written, or can be (again). */
  backgroundNote?: ReactNode;
  comments: ShownComment[];
  /** How many versions there are: with one, a comment does not say which. */
  versions: number;
  /** The one shown, for the printed copy. */
  version: number;
  commentForm?: ReactNode;
  sharing?: ReactNode;
}) {
  const headline = background?.headline || (!background && summary?.headline) || "";
  const searches = snapshot ? [snapshot, ...(snapshot.beside?.snapshots ?? [])] : [];
  const talk = comments.length > 0 || !!commentForm;
  const parts = [
    ...(overview ? [{ id: "disease", label: "The disease" }] : []),
    ...(background ? [{ id: "background", label: "Project background" }] : summary ? [{ id: "background", label: "Summary" }] : []),
    ...(snapshot ? [{ id: "results", label: "Results" }] : []),
    ...(talk ? [{ id: "comments", label: "Comments" }] : []),
    ...(sharing ? [{ id: "sharing", label: "Sharing" }] : []),
  ];
  return (
    <div className="sv">
      {snapshot && (
        <PaperCopy
          paper={{
            title,
            customer,
            searched: `Searched on ${longDate(snapshot.at.slice(0, 10))}${versions > 1 ? ` | Version ${version}` : ""}`,
            headline,
            searches,
            overview,
            background,
            summary: background ? null : summary,
            comments: comments.map((c) => ({ id: c.id, body: c.body, by: `${c.author}, ${longDate(c.createdAt.toISOString().slice(0, 10))}${versions > 1 ? `, on version ${c.version}` : ""}` })),
            notes: [...new Set(searches.flatMap((s) => s.notes))],
            about: [sourcesLine({ snapshot, overview, background, summary }), CONFIDENTIAL_PAPER],
            file: `${title} for ${customer}, ${longDate(snapshot.at.slice(0, 10))}`,
          }}
        />
      )}
      <header className="sv-hero" data-tiles={!!snapshot || undefined}>
        <div className="sv-hero-top">
          <div>
            {crumb && <p className="sv-crumb">{crumb}</p>}
            <h1>{title}</h1>
            <p className="sv-for" data-testid="ss-for">
              For <strong>{customer}</strong>
              {saved && <span>{saved}</span>}
            </p>
          </div>
          <div className="sx-actions">
            {snapshot && <PrintPage />}
            {actions}
          </div>
        </div>
        {headline && (
          <p className="sv-headline" data-testid="sv-headline">
            {headline}
          </p>
        )}
        {snapshot && (
          <dl className="sv-asked" data-testid="ss-settings">
            {snapshot.settings
              .filter((s) => s.label !== "Condition")
              .map((s) => (
                <div key={s.label + s.value} title={s.value.length > 70 ? `${s.label}: ${s.value}` : undefined}>
                  <dt>{s.label}</dt>
                  <dd>{s.value}</dd>
                </div>
              ))}
          </dl>
        )}
      </header>
      {snapshot && <Figures figures={snapshot.figures} tables={snapshot.tables} testid="ss-figures" />}
      {under}
      {parts.length > 1 && <PageNav parts={parts} />}

      <div id="disease">{overview ? <DiseasePanel condition="" first={overview} /> : overviewNote}</div>
      <div id="background">
        <ProjectBackground b={background} customer={customer} disease={!overview || overview.text.state !== "ready"} places={background ? placesOf(searches) : []} note={backgroundNote} />
        {!background && (summary || summaryNote) && (
          <section className="sv-card ss-summary" aria-labelledby="ss-summary-h" data-testid="ss-summary">
            <h2 id="ss-summary-h">{summary ? "Summary" : "Project background"}</h2>
            {summary ? (
              <>
                {summary.overview && <p>{summary.overview}</p>}
                {summary.sections.map((s) => (
                  <div key={s.heading}>
                    <h3>{s.heading}</h3>
                    <ul>
                      {s.points.map((p) => (
                        <li key={p}>{p}</li>
                      ))}
                    </ul>
                  </div>
                ))}
                <p className="small muted">{BY_CLAUDE}</p>
              </>
            ) : (
              summaryNote
            )}
          </section>
        )}
      </div>
      {snapshot && (
        <section id="results" className="sv-results" aria-labelledby="ss-results-h" data-testid="ss-results">
          <div className="sv-head">
            <h2 id="ss-results-h">Results</h2>
            <span className="muted">as they were on {longDate(snapshot.at.slice(0, 10))}</span>
            <Info title="About these results" testid="ss-about">
              <p>Click a country, a year or another bar to narrow the charts and the list to it; click it again to undo. Click an institution, a study or a source, on the map or in the list, to see all that belongs to it. Everything here was kept when the search was saved.</p>
              {searches.map((s) => (
                <div key={s.where}>
                  <h3>{searches.length > 1 ? s.where : "How to read them"}</h3>
                  <ul>
                    {s.notes.map((n) => (
                      <li key={n}>{n}</li>
                    ))}
                  </ul>
                  {searches.length === 1 && <h3>Sources</h3>}
                  <p className="small muted">{s.sources.join(" ")}</p>
                </div>
              ))}
            </Info>
          </div>
          {snapshot.gaps.length > 0 && (
            <div className="issue-warning ss-gaps" data-testid="ss-gaps">
              Not read in full, so numbers may be too low:
              <ul>
                {snapshot.gaps.map((g) => (
                  <li key={g}>{g}</li>
                ))}
              </ul>
            </div>
          )}
          <Dashboard key={snapshot.at} searches={searches} />
        </section>
      )}
      {(talk || sharing) && (
        <div className="sv-foot">
          {talk && (
            <section id="comments" className="sv-card" aria-labelledby="ss-comments-h" data-testid="ss-comments">
              <h2 id="ss-comments-h">Comments</h2>
              {comments.map((c) => (
                <div key={c.id} className="ss-comment">
                  <span className="sv-who" aria-hidden="true">
                    {c.author.charAt(0).toUpperCase()}
                  </span>
                  <div>
                    <p className="small muted">
                      {c.author}, {longDate(c.createdAt.toISOString().slice(0, 10))}
                      {versions > 1 && `, on version ${c.version}`}
                    </p>
                    <p>{c.body}</p>
                  </div>
                </div>
              ))}
              {commentForm}
            </section>
          )}
          {sharing}
        </div>
      )}
    </div>
  );
}
