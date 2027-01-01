import Link from "next/link";
import type { ReactNode } from "react";
import { ConfirmButton } from "@/components/feasibility/ConfirmButton";
import { FoldRow } from "@/components/feasibility/FoldRow";
import { T } from "@/components/feasibility/Term";
import { InfoTip } from "@/components/sites/Info";
import { PartnerBadges } from "@/components/partners/PartnerBadges";
import type { StudyItem } from "@/lib/feasibility-model";
import { FIT_HELP, FIT_ITEMS, FIT_RATINGS, coverageMatrix, fitHints, fixLink, type CandidateData } from "@/lib/feasibility-public-model";
import { partnerMarks, sortMarks, type PartnerIndex } from "@/lib/partner-match-model";
import { rateCandidate, removeCandidate } from "../actions";

const STATE_TEXT = { declared: "Declared", "declared-no": "Declared as not", "not-stated": "Not stated", "not-checkable": "Not checkable" } as const;
const RATING_TEXT = { yes: "Yes", partly: "Partly", no: "No", unknown: "Unknown" } as const;
type Rating = keyof typeof RATING_TEXT;

export interface Candidate {
  id: string;
  name: string;
  source: string;
  country: string;
  data: CandidateData;
  fit: Record<string, string>;
  notes: string;
  /** A hospital that answered the study's questions. */
  answered?: boolean;
}

/** The candidates of a study, one row each: what their catalogue entries declare about the criteria, and how fit they look. A row opens its ratings. */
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
  candidates: Candidate[];
  readonly: boolean;
  /** BC Platforms' partner lists, for the internal marks. */
  partnerIndex: PartnerIndex | null;
}) {
  if (!candidates.length)
    return (
      <section className="sx-panel fs-start" data-testid="fz-no-candidates">
        <h2>Nothing kept yet</h2>
        <p>Search for this study and tick the hospitals and data sources worth approaching. They are compared with the criteria here.</p>
        <Link className="btn" href={`/feasibility/${studyId}?tab=public`}>
          Go to the search
        </Link>
      </section>
    );
  const mx = coverageMatrix(items, candidates.map((c) => ({ id: c.id, title: c.name, data: c.data })), countries, biomarkerWords);
  const cellsOf = new Map(mx.rows.map((r) => [r.id, r.cells]));
  const sources = candidates.filter((c) => c.data.kind === "source");
  const institutions = candidates.filter((c) => c.data.kind !== "source");
  const name = (c: Candidate) => (
    <th scope="row" className="fc-name">
      {c.data.url ? (
        <a href={fixLink(c.data.url)} target="_blank" rel="noreferrer">
          {c.name}
        </a>
      ) : (
        c.name
      )}
      <span className="si-place">{[c.data.holder, c.data.kind === "source" ? c.data.sourceLabel : ""].filter(Boolean).join(" · ")}</span>
      <PartnerBadges
        block
        short
        marks={sortMarks(
          c.data.kind === "source"
            ? partnerMarks(partnerIndex, { names: [c.name, c.data.holder], countries: c.data.meta?.countries ?? (c.country ? [c.country] : []) })
            : partnerMarks(partnerIndex, { names: [c.name], city: c.data.holder.includes(",") ? c.data.holder.slice(0, c.data.holder.lastIndexOf(",")).trim() : "", countries: c.country ? c.country.split(", ") : [] }),
        )}
      />
    </th>
  );
  const row = (c: Candidate, span: number, cells: ReactNode) => (
    <FoldRow
      key={c.id}
      id={`cand-${c.id}`}
      label={c.name}
      span={span}
      testId="fz-candidate"
      cells={
        <>
          {name(c)}
          {cells}
          <td className="fc-fit">
            <Fit fit={c.fit} />
          </td>
        </>
      }
    >
      <Ratings studyId={studyId} c={c} hints={fitHints(c.data, mx, countries)} readonly={readonly} />
    </FoldRow>
  );
  return (
    <>
      <section className="card" data-testid="fz-matrix">
        <h2>
          Data sources ({sources.length}){" "}
          <InfoTip title="Data sources and the criteria" text="What each source's own catalogue entry declares about each criterion. Point at a mark for its words; open a row to rate the source and add notes." />
        </h2>
        {sources.length ? (
          <div className="table-scroll">
            <table className="si-table fc-table">
              <thead>
                <tr>
                  <th aria-label="Open" />
                  <th scope="col">Data source</th>
                  {mx.columns.map((c) => (
                    <th key={c.key} scope="col" title={c.label}>
                      <span className="fc-col">{c.label}</span>
                    </th>
                  ))}
                  <th scope="col">
                    <T>Fit for purpose</T>
                  </th>
                </tr>
              </thead>
              <tbody>
                {sources.map((c) =>
                  row(
                    c,
                    mx.columns.length + 2,
                    mx.columns.map((col, i) => {
                      const cell = cellsOf.get(c.id)?.[i];
                      return (
                        <td key={col.key} className="fc-cell" data-testid="fz-cell" title={cell ? `${STATE_TEXT[cell.state]}${cell.state === "declared" || cell.state === "declared-no" ? `: ${cell.text}` : ""}` : undefined}>
                          {cell && (
                            <>
                              <span className="fc-mark" data-state={cell.state} aria-hidden="true" />
                              <span className={cell.state === "not-stated" ? "muted" : undefined}>{cell.state === "declared" ? cell.text : STATE_TEXT[cell.state]}</span>
                            </>
                          )}
                        </td>
                      );
                    }),
                  ),
                )}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="muted">
            None kept yet. In the study&apos;s search, Real-world data lists every data source that names the disease.
          </p>
        )}
        {mx.notCheckable.length > 0 && (
          <p className="small fc-not" data-testid="fz-not-checkable">
            <strong>No catalogue can show:</strong> {mx.notCheckable.join("; ")}. Only counts from data partners can.
          </p>
        )}
      </section>

      {institutions.length > 0 && (
        <section className="card" data-testid="fz-institution-candidates">
          <h2>Hospitals and institutions ({institutions.length})</h2>
          <div className="table-scroll">
            <table className="si-table fc-table">
              <thead>
                <tr>
                  <th aria-label="Open" />
                  <th scope="col">Institution</th>
                  <th scope="col">What public sources show</th>
                  <th scope="col">
                    <T>Fit for purpose</T>
                  </th>
                </tr>
              </thead>
              <tbody>
                {institutions.map((c) =>
                  row(
                    c,
                    3,
                    <td className="fc-evidence">
                      <ul>
                        {c.data.evidence.map((e) => (
                          <li key={e}>{e}</li>
                        ))}
                      </ul>
                    </td>,
                  ),
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </>
  );
}

/** "5 yes, 1 partly, 1 unknown", or that nobody has rated it. */
function Fit({ fit }: { fit: Record<string, string> }) {
  if (!Object.keys(fit).length)
    return (
      <span className="fc-unrated" data-testid="fz-fit-summary">
        Not rated yet
      </span>
    );
  const of = (r: Rating) => FIT_ITEMS.filter((f) => (fit[f.id] ?? "unknown") === r).length;
  return (
    <span data-testid="fz-fit-summary" title={FIT_ITEMS.map((f) => `${f.label}: ${RATING_TEXT[(fit[f.id] ?? "unknown") as Rating].toLowerCase()}`).join("\n")}>
      {(["yes", "partly", "no", "unknown"] as const)
        .filter((r) => of(r))
        .map((r) => (
          <span key={r} className="fc-rating" data-rating={r}>
            {of(r)} {RATING_TEXT[r].toLowerCase()}
          </span>
        ))}
    </span>
  );
}

function Ratings({ studyId, c, hints, readonly }: { studyId: string; c: Candidate; hints: ReturnType<typeof fitHints>; readonly: boolean }) {
  const meta = !!c.data.meta;
  const rated = Object.keys(c.fit).length > 0;
  return (
    <>
      {(c.data.size || c.data.matchLabel || (meta && c.data.evidence.length > 0)) && (
        <p className="small">{[c.data.size && `Declared size: ${c.data.size}`, c.data.matchLabel, ...(meta ? c.data.evidence : [])].filter(Boolean).join(" · ")}</p>
      )}
      <form action={rateCandidate} className="fz-form fc-ratings">
        <input type="hidden" name="id" value={studyId} />
        <input type="hidden" name="candidateId" value={c.id} />
        <div className="fc-grid">
          {FIT_ITEMS.map((f) => {
            const saved = c.fit[f.id];
            const h = hints[f.id];
            return (
              <label key={f.id}>
                <span>
                  {f.label} <InfoTip title={f.label} text={`${f.group}. ${FIT_HELP[f.id]}`} />
                </span>
                <select name={`fit_${f.id}`} defaultValue={saved ?? h.rating} data-rating={saved ?? undefined} disabled={readonly} aria-label={`${f.label} for ${c.name}`}>
                  {FIT_RATINGS.map((r) => (
                    <option key={r} value={r}>
                      {RATING_TEXT[r]}
                    </option>
                  ))}
                </select>
                {meta && (
                  <small className="muted">
                    {h.why}
                    {!saved && " (suggested)"}
                  </small>
                )}
              </label>
            );
          })}
          <label className="fc-notes">
            <span>
              Notes <span className="muted">(internal)</span>
            </span>
            <input name="notes" defaultValue={c.notes} maxLength={2000} disabled={readonly} />
          </label>
        </div>
        {!meta && (
          <p className="small muted" data-testid="fz-no-meta">
            No catalogue entry to suggest ratings from: rate it from what the team knows.
          </p>
        )}
        {!readonly && (
          <div className="fz-inline">
            <button type="submit" data-testid="fz-rate">
              {rated || !meta ? "Save ratings" : "Save these ratings"}
            </button>
            <ConfirmButton className="linklike fc-remove" formAction={removeCandidate} confirm={`Remove "${c.name}" from the candidates? Its ratings and notes${c.answered ? " and its answers to the questions" : ""} are removed with it.`}>
              Remove from the candidates
            </ConfirmButton>
          </div>
        )}
      </form>
      <p className="small muted fc-source">Source: {c.data.sourceLine}</p>
    </>
  );
}
