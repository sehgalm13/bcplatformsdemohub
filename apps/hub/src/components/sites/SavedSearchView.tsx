import type { ReactNode } from "react";
import { BY_CLAUDE } from "@/lib/saved-search-email";
import type { SearchSnapshot, SearchSummary } from "@/lib/saved-search-model";
import { longDate } from "@/lib/leave-behind-email";
import type { DiseaseOverviewAnswer } from "@/lib/disease-overview";
import type { Background } from "@/lib/project-background-model";
import { DiseasePanel } from "./DiseasePanel";
import { Info } from "./Info";
import { ProjectBackground } from "./ProjectBackground";
import { SnapTables } from "./SnapTables";

export interface ShownComment {
  id: string;
  author: string;
  body: string;
  createdAt: Date;
  version: number;
}

/**
 * One version of a saved search as everyone sees it, in the hub and behind a link: the disease overview, the project background, Claude's summary, the comments, what was
 * searched, then the results as they were. The email holds the same, the overview in short.
 */
export function SavedSearchView({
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
  commentForm,
}: {
  snapshot: SearchSnapshot | null;
  summary: SearchSummary | null;
  /** Shown while there is no summary: it is being written, or why there is none. */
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
  commentForm?: ReactNode;
}) {
  return (
    <>
      {overview ? <DiseasePanel condition="" first={overview} /> : overviewNote}
      <ProjectBackground b={background} customer={customer} note={backgroundNote} />
      <div className="ss-top">
        <section className="card ss-summary" aria-labelledby="ss-summary-h" data-testid="ss-summary">
          <h2 id="ss-summary-h">Summary</h2>
          {summary ? (
            <>
              {summary.headline && <p className="ss-headline">{summary.headline}</p>}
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
        <div className="ss-side">
          {(comments.length > 0 || commentForm) && (
            <section className="card" aria-labelledby="ss-comments-h" data-testid="ss-comments">
              <h2 id="ss-comments-h">Comments</h2>
              {comments.map((c) => (
                <div key={c.id} className="ss-comment">
                  <p>{c.body}</p>
                  <p className="small muted">
                    {c.author}, {longDate(c.createdAt.toISOString().slice(0, 10))}
                    {versions > 1 && `, on version ${c.version}`}
                  </p>
                </div>
              ))}
              {commentForm}
            </section>
          )}
          {snapshot && (
            <section className="card" aria-labelledby="ss-settings-h" data-testid="ss-settings">
              <h2 id="ss-settings-h">What was searched</h2>
              <dl className="ss-pairs">
                {snapshot.settings.map((s) => (
                  <div key={s.label + s.value}>
                    <dt>{s.label}</dt>
                    <dd>{s.value}</dd>
                  </div>
                ))}
              </dl>
            </section>
          )}
        </div>
      </div>
      {snapshot && (
        <section className="ss-results" aria-labelledby="ss-results-h" data-testid="ss-results">
          <div className="chart-head">
            <h2 id="ss-results-h">Results on {longDate(snapshot.at.slice(0, 10))}</h2>
            <Info title="About these results" testid="ss-about">
              <h3>How to read them</h3>
              <ul>
                {snapshot.notes.map((n) => (
                  <li key={n}>{n}</li>
                ))}
              </ul>
              <h3>Sources</h3>
              <ul>
                {snapshot.sources.map((n) => (
                  <li key={n}>{n}</li>
                ))}
              </ul>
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
          <dl className="ss-figures" data-testid="ss-figures">
            {snapshot.figures.map((f) => (
              <div key={f.label}>
                <dt>{f.label}</dt>
                <dd>
                  {f.value.split(" ")[0]}
                  {f.value.includes(" ") && <small> {f.value.slice(f.value.indexOf(" ") + 1)}</small>}
                </dd>
              </div>
            ))}
          </dl>
          <SnapTables key={snapshot.at} tables={snapshot.tables} />
        </section>
      )}
    </>
  );
}
