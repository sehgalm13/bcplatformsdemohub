import { ConfirmButton } from "@/components/feasibility/ConfirmButton";
import Link from "next/link";
import type { StudyItem } from "@/lib/feasibility-model";
import { T } from "@/components/feasibility/Term";
import { FIT_HELP, FIT_ITEMS, FIT_RATINGS, coverageMatrix, fitHints, fixLink, type CandidateData } from "@/lib/feasibility-public-model";
import { rateCandidate, removeCandidate } from "../actions";
import { partnerMarks, sortMarks, type PartnerIndex } from "@/lib/partner-match-model";
import { PartnerBadges } from "@/components/partners/PartnerBadges";

const STATE_TEXT = { declared: "Declared", "declared-no": "Declared as not", "not-stated": "Not stated", "not-checkable": "Not checkable" } as const;
const STATE_HELP = {
  declared: "the catalogue entry says the source has it",
  "declared-no": "the entry says it does not",
  "not-stated": "the entry is silent (never read as a yes)",
  "not-checkable": "catalogues do not describe this; only partner counts can tell",
} as const;
const RATING_TEXT = { yes: "Yes", partly: "Partly", no: "No", unknown: "Unknown" } as const;

export function CandidatesTab({
  studyId,
  items,
  countries,
  biomarkerWords,
  candidates,
  readonly,
  partnerIndex,
}: {
  studyId: string;
  items: StudyItem[];
  countries: string[];
  biomarkerWords: string[];
  candidates: { id: string; name: string; source: string; country: string; data: CandidateData; fit: Record<string, string>; notes: string }[];
  readonly: boolean;
  /** BC Platforms' partner lists, for the internal marks. */
  partnerIndex: PartnerIndex | null;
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
      <p className="fz-intro small muted">
        <T>{"Check what each candidate source declares about the criteria, then rate how fit for purpose it looks. Ratings start from the catalogue and are yours to change."}</T>
      </p>
      <section className="card" data-testid="fz-matrix">
        <h2>Coverage of the criteria, as the catalogues declare it</h2>
        <p className="small muted">Each cell says what the source&apos;s own catalogue entry states. Sizes are whole sources, not eligible patients.</p>
        <ul className="fz-legend" data-testid="fz-legend">
          {(Object.keys(STATE_TEXT) as (keyof typeof STATE_TEXT)[]).map((k) => (
            <li key={k}>
              <span className={`fz-cell-chip fz-cell-${k}`}>{STATE_TEXT[k]}</span> {STATE_HELP[k]}
            </li>
          ))}
        </ul>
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
        const meta = !!c.data.meta;
        return (
          <section key={c.id} id={`cand-${c.id}`} className="card fz-cand" data-testid="fz-candidate">
            <div className="fz-head">
              <h2>
                {c.data.url ? (
                  <a href={fixLink(c.data.url)} target="_blank" rel="noreferrer">
                    {c.name}
                  </a>
                ) : (
                  c.name
                )}
              </h2>
              <span className="fz-kind">{c.data.kind === "source" ? c.data.sourceLabel : "Institution (trial registries)"}</span>
            </div>
            <PartnerBadges
              block
              marks={sortMarks(
                c.data.kind === "source"
                  ? partnerMarks(partnerIndex, { names: [c.name, c.data.holder], countries: c.data.meta?.countries ?? (c.country ? [c.country] : []) })
                  : partnerMarks(partnerIndex, { names: [c.name], city: c.data.holder.includes(",") ? c.data.holder.slice(0, c.data.holder.lastIndexOf(",")).trim() : "", countries: c.country ? [c.country] : [] }),
              )}
            />
            <p className="small muted">
              {[c.data.holder, c.data.size, c.data.matchLabel].filter(Boolean).join(" · ")}
              {c.data.evidence.length > 0 && ` · ${c.data.evidence.join(" · ")}`}
            </p>
            <details className="fz-fitbox" open={!Object.keys(c.fit).length}>
              <summary data-testid="fz-fit-summary">
                <T>Fit for purpose</T>:{" "}
                {Object.keys(c.fit).length
                  ? FIT_ITEMS.map((f) => `${f.label} ${RATING_TEXT[(c.fit[f.id] ?? "unknown") as keyof typeof RATING_TEXT].toLowerCase()}`).join(" · ")
                  : meta
                    ? "not rated yet (suggestions from the catalogue below)"
                    : "not rated yet"}
              </summary>
            <form action={rateCandidate} className="fz-form">
              <input type="hidden" name="id" value={studyId} />
              <input type="hidden" name="candidateId" value={c.id} />
              {!meta && <p className="small muted" data-testid="fz-no-meta">An institution from the trial registries, not a described data source: no catalogue entry to suggest ratings from. Rate from what the team knows, or leave Unknown.</p>}
              <div className="table-scroll">
                <table className="fz-fit">
                  <thead>
                    <tr>
                      <th scope="col">Fit for purpose</th>
                      <th scope="col">Rating</th>
                      {meta && <th scope="col">From the catalogue</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {FIT_ITEMS.map((f) => {
                      const saved = c.fit[f.id];
                      const h = hints[f.id];
                      return (
                        <tr key={f.id}>
                          <td>
                            <span className="small muted">
                              <T>{f.group}</T>:
                            </span>{" "}
                            {f.label}
                            <span className="fz-fit-help small muted">{FIT_HELP[f.id]}</span>
                          </td>
                          <td>
                            <select name={`fit_${f.id}`} defaultValue={saved ?? h.rating} disabled={readonly} aria-label={`${f.label} for ${c.name}`}>
                              {FIT_RATINGS.map((r) => (
                                <option key={r} value={r}>
                                  {RATING_TEXT[r]}
                                </option>
                              ))}
                            </select>
                            {!saved && meta && <span className="small muted"> suggested</span>}
                          </td>
                          {meta && <td className="small">{h.why}</td>}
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
                <ConfirmButton className="secondary" confirm={`Remove "${c.name}" from the candidates? Its ratings and notes are removed with it.`}>
                  Remove from candidates
                </ConfirmButton>
              </form>
            )}
            <p className="small muted">Source: {c.data.sourceLine}</p>
          </section>
        );
      })}
    </>
  );
}
