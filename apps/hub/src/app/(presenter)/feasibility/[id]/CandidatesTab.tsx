import Link from "next/link";
import type { StudyItem } from "@/lib/feasibility-model";
import { FIT_ITEMS, FIT_RATINGS, coverageMatrix, fitHints, type CandidateData } from "@/lib/feasibility-public-model";
import { rateCandidate, removeCandidate } from "../actions";

const STATE_TEXT = { declared: "Declared", "declared-no": "Declared as not", "not-stated": "Not stated", "not-checkable": "Not checkable" } as const;
const RATING_TEXT = { yes: "Yes", partly: "Partly", no: "No", unknown: "Unknown" } as const;

export function CandidatesTab({
  studyId,
  items,
  countries,
  biomarkerWords,
  candidates,
  readonly,
}: {
  studyId: string;
  items: StudyItem[];
  countries: string[];
  biomarkerWords: string[];
  candidates: { id: string; name: string; source: string; data: CandidateData; fit: Record<string, string>; notes: string }[];
  readonly: boolean;
}) {
  const mx = coverageMatrix(items, candidates.map((c) => ({ id: c.id, title: c.name, data: c.data })), countries, biomarkerWords);
  if (!candidates.length)
    return (
      <p className="card muted" data-testid="fz-no-candidates">
        No candidates yet. On the <Link href={`/feasibility/${studyId}?tab=public`}>Public search</Link> tab, tick the data sources and institutions worth approaching.
      </p>
    );
  return (
    <>
      <section className="card" data-testid="fz-matrix">
        <h2>Coverage of the criteria, as the catalogues declare it</h2>
        <p className="small muted">
          Each cell says what the source&apos;s own catalogue entry states. &quot;Not stated&quot; means the catalogue is silent: it is never read as a yes. Sizes are whole sources, not
          eligible patients.
        </p>
        {mx.rows.length ? (
          <div className="table-scroll">
            <table className="fz-matrix">
              <thead>
                <tr>
                  <th scope="col">Data source</th>
                  {mx.columns.map((c) => (
                    <th key={c.key} scope="col">
                      {c.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {mx.rows.map((r) => (
                  <tr key={r.id} data-testid="fz-matrix-row">
                    <th scope="row">
                      <a href={`#cand-${r.id}`}>{r.title}</a>
                    </th>
                    {r.cells.map((c, i) => (
                      <td key={i} className={`fz-cell fz-cell-${c.state}`} title={STATE_TEXT[c.state]}>
                        <span className="fz-cell-state">{STATE_TEXT[c.state]}</span>
                        {c.state !== "not-stated" && c.state !== "not-checkable" && <span className="fz-cell-text">{c.text}</span>}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="muted small">No data sources among the candidates yet (institutions are rated below).</p>
        )}
        {mx.notCheckable.length > 0 && (
          <p className="small" data-testid="fz-not-checkable">
            <strong>Catalogue metadata cannot check:</strong> {mx.notCheckable.join("; ")}. Only partner counts (Version 2) can.
          </p>
        )}
      </section>

      {candidates.map((c) => {
        const hints = fitHints(c.data, mx, countries);
        return (
          <section key={c.id} id={`cand-${c.id}`} className="card fz-cand" data-testid="fz-candidate">
            <div className="fz-head">
              <h2>
                {c.data.url ? (
                  <a href={c.data.url} target="_blank" rel="noreferrer">
                    {c.name}
                  </a>
                ) : (
                  c.name
                )}
              </h2>
              <span className="fz-kind">{c.data.kind === "source" ? c.data.sourceLabel : "Institution (trial registries)"}</span>
            </div>
            <p className="small muted">
              {[c.data.holder, c.data.size, c.data.matchLabel].filter(Boolean).join(" · ")}
              {c.data.evidence.length > 0 && ` · ${c.data.evidence.join(" · ")}`}
            </p>
            <details className="fz-fitbox" open={!Object.keys(c.fit).length}>
              <summary data-testid="fz-fit-summary">
                Fit for purpose:{" "}
                {Object.keys(c.fit).length
                  ? FIT_ITEMS.map((f) => `${f.label} ${RATING_TEXT[(c.fit[f.id] ?? "unknown") as keyof typeof RATING_TEXT].toLowerCase()}`).join(" · ")
                  : "not rated yet (suggestions from the catalogue below)"}
              </summary>
            <form action={rateCandidate} className="fz-form">
              <input type="hidden" name="id" value={studyId} />
              <input type="hidden" name="candidateId" value={c.id} />
              <div className="table-scroll">
                <table className="fz-fit">
                  <thead>
                    <tr>
                      <th scope="col">Fit for purpose</th>
                      <th scope="col">Rating</th>
                      <th scope="col">From the catalogue</th>
                    </tr>
                  </thead>
                  <tbody>
                    {FIT_ITEMS.map((f) => {
                      const saved = c.fit[f.id];
                      const h = hints[f.id];
                      return (
                        <tr key={f.id}>
                          <td>
                            <span className="small muted">{f.group}:</span> {f.label}
                          </td>
                          <td>
                            <select name={`fit_${f.id}`} defaultValue={saved ?? h.rating} disabled={readonly} aria-label={`${f.label} for ${c.name}`}>
                              {FIT_RATINGS.map((r) => (
                                <option key={r} value={r}>
                                  {RATING_TEXT[r]}
                                </option>
                              ))}
                            </select>
                            {!saved && <span className="small muted"> suggested</span>}
                          </td>
                          <td className="small">{h.why}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <label>
                Notes <span className="muted small">(internal)</span>
                <input name="notes" defaultValue={c.notes} maxLength={2000} disabled={readonly} />
              </label>
              {!readonly && (
                <div className="fz-inline">
                  <button type="submit" data-testid="fz-rate">
                    Save ratings
                  </button>
                </div>
              )}
            </form>
            </details>
            {!readonly && (
              <form action={removeCandidate} className="fz-delete">
                <input type="hidden" name="id" value={studyId} />
                <input type="hidden" name="candidateId" value={c.id} />
                <button type="submit" className="secondary">
                  Remove from candidates
                </button>
              </form>
            )}
            <p className="small muted">Source: {c.data.sourceLine}</p>
          </section>
        );
      })}
    </>
  );
}
