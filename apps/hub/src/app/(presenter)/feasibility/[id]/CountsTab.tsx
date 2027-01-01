import Link from "next/link";
import { InfoTip } from "@/components/sites/Info";
import { T } from "@/components/feasibility/Term";
import type { StudyType } from "@/lib/feasibility-model";
import { precisionLines, shownRows } from "@/lib/feasibility-partner-model";
import { countLimits, type CountData } from "@/lib/study-counts";
import { saveCounts } from "../hospital-actions";

/** What each group of counts is for, in plain words. */
const GROUP_HELP: Record<string, string> = {
  Attrition: "Patients left after each criterion, in the attrition order of the query pack. Each number should be the same as or smaller than the one before.",
  Cohort: "Patients who meet every criterion: the final cohort.",
  Arms: "The final cohort split into the arms the study compares.",
  "Index year": "The final cohort by the calendar year of the index date.",
  "Age at index": "The final cohort by age band at the index date.",
  "Follow-up": "How long patients are followed after the index date.",
  "Outcome events": "Patients in whom each outcome happened during follow-up. Comparisons depend on the number of events.",
  Completeness: "The share of the cohort with a value for each covariate, as a percentage.",
  Biomarker: "Patients tested for the biomarker, and those meeting the criterion.",
  "Person-time": "Total follow-up time in person-years, for rates.",
};

/** The counts that came back for the queries: side by side and pooled, or (`active`) one place's, to write in. */
export function CountsTab({ studyId, studyTypes, cd, active, readonly }: { studyId: string; studyTypes: StudyType[]; cd: CountData; active?: string; readonly: boolean }) {
  const at = `/feasibility/${studyId}?tab=answers`;
  const row = cd.rows.find((r) => r.h.id === active);
  if (!cd.current || !cd.rows.some((r) => r.h.packVersion || r.counts.size))
    return (
      <section className="sx-panel fs-start" data-testid="fz-no-counts">
        <h2>No counts yet</h2>
        <p>{cd.current ? "Once the queries are sent, the counts that come back are written in here." : "The queries were not sent. They are prepared beside the questions."}</p>
        <Link className="btn" href={`/feasibility/${studyId}?tab=questions`}>
          Questions and queries
        </Link>
      </section>
    );
  if (!row) return <SideBySide studyId={studyId} studyTypes={studyTypes} cd={cd} readonly={readonly} />;
  const groups = [...new Set(cd.metrics.map((m) => m.group))];
  const ids = (
    <>
      <input type="hidden" name="id" value={studyId} />
      <input type="hidden" name="h" value={row.h.id} />
    </>
  );
  return (
      <section className="card" data-testid="fz-counts">
        <p className="small">
          <Link href={`${at}&view=counts`}>‹ All counts</Link>
        </p>
        <h2>{row.h.name}</h2>
        {!readonly && (
          <form action={saveCounts} className="ct-file" data-testid="fz-file-form">
            {ids}
            <label>
              The Excel file it sent back
              <input type="file" name="file" accept=".xlsx" required data-testid="fz-file" />
            </label>
            <button type="submit" data-testid="fz-file-read">
              Read its counts
            </button>
            <span className="muted small">or write them in below</span>
          </form>
        )}
        {row.problems.length > 0 && (
          <ul className="issue-error fz-issues" data-testid="fz-count-problems">
            {row.problems.map((p, i) => (
              <li key={i}>{p}</li>
            ))}
          </ul>
        )}
        {row.missing.length > 0 && (
          <p className="issue-warning small" data-testid="fz-count-missing">
            Still missing ({row.missing.length} required): {row.missing.slice(0, 6).map((m) => m.label).join("; ")}
            {row.missing.length > 6 ? "; …" : ""}
          </p>
        )}
        {row.stale.size > 0 && (
          <p className="issue-warning small" data-testid="fz-stale">
            {row.stale.size} value{row.stale.size === 1 ? "" : "s"} answer an earlier version of the criteria (marked below): they are left out of the pooled results until re-entered.
          </p>
        )}
        <form action={saveCounts} className="fz-form">
          {ids}
          <div className="fz-row">
            <label>
              Where the counts come from <span className="muted small">(internal)</span>
              <input name="countSource" defaultValue={row.h.countSource} maxLength={300} placeholder="e.g. its email of 12 January" disabled={readonly} />
            </label>
            <label>
              Data as of <InfoTip title="Data as of" text="The date its records run to." />
              <input name="dataAsOf" defaultValue={row.h.dataAsOf} maxLength={40} placeholder="e.g. 2026-11-30" disabled={readonly} />
            </label>
          </div>
          {groups.map((g) => (
            <fieldset key={g} className="fz-count-group">
              <legend>
                {g} {GROUP_HELP[g] && <InfoTip title={g} text={GROUP_HELP[g]} />}
                <small className="muted">
                  {cd.metrics.filter((m) => m.group === g && row.counts.has(m.key)).length} of {cd.metrics.filter((m) => m.group === g).length} given
                </small>
              </legend>
              <div className="fz-count-grid">
                {cd.metrics
                  .filter((m) => m.group === g)
                  .map((m) => {
                    const c = row.counts.get(m.key);
                    const v = c ? (c.small ? "<10" : c.value === null ? "" : String(c.value)) : "";
                    return (
                      <label key={m.key} className={row.stale.has(m.key) ? "fz-stale-cell" : ""}>
                        <span>
                          {m.label}
                          {m.required ? "" : <span className="muted small"> (optional)</span>}
                          {row.stale.has(m.key) && <span className="small issue-warning"> earlier criteria</span>}
                        </span>
                        <input name={`m_${m.key}`} defaultValue={v} inputMode="numeric" placeholder={m.kind === "percent" ? "%" : m.kind === "number" ? "number" : "count or <10"} disabled={readonly} aria-label={m.label} />
                      </label>
                    );
                  })}
              </div>
            </fieldset>
          ))}
          {!readonly && (
            <div>
              <button type="submit" data-testid="fz-save-counts">
                Save counts
              </button>
            </div>
          )}
        </form>
        {!readonly && (
          <details className="fz-paste">
            <summary>Paste the rows of its table instead</summary>
            <form action={saveCounts} className="fz-form">
              {ids}
              <label>
                The rows with their keys (key, what to count, count), or only the column of counts, in the order of the file
                <textarea name="paste" rows={6} data-testid="fz-paste" />
              </label>
              <div>
                <button type="submit" data-testid="fz-paste-save">
                  Read the pasted values
                </button>
              </div>
            </form>
          </details>
        )}
        {row.enteredBy.length > 0 && <p className="small muted">Written in by {row.enteredBy.join(", ")}.</p>}
      </section>
  );
}

function SideBySide({ studyId, studyTypes, cd, readonly }: { studyId: string; studyTypes: StudyType[]; cd: CountData; readonly: boolean }) {
  const at = `/feasibility/${studyId}?tab=answers&view=counts`;
  const precision = precisionLines(studyTypes, cd.metrics, cd.pooled);
  const open = cd.rows.filter((r) => r.h.status !== "excluded" && r.h.status !== "declined" && (r.h.packVersion || r.counts.size) && !cd.given.includes(r));
  return (
    <>
      <section className="card" data-testid="fz-pooled">
        <h2>
          {cd.given.length ? `Counts from ${cd.given.length} ${cd.given.length === 1 ? "place" : "places"}` : "No counts written in yet"}{" "}
          <InfoTip title="Counts" text={'Run by each place on its own records with the queries it was sent. 1 to 9 shows as <10 and is left out of the pooled totals, which then read "at least". A dash means it did not give the count.'} />
        </h2>
        {open.length > 0 && (
          <p className="ct-open" data-testid="fz-counts-open">
            Not written in:{" "}
            {open.map((r, i) => (
              <span key={r.h.id}>
                {i > 0 && ", "}
                {readonly ? r.h.name : <Link href={`${at}&p=${r.h.id}`}>{r.h.name}</Link>}
              </span>
            ))}
          </p>
        )}
        {cd.given.length > 0 && (
          <div className="table-scroll">
            <table className="si-table fs-counts">
              <thead>
                <tr>
                  <th scope="col">Count</th>
                  {cd.given.map((r) => (
                    <th key={r.h.id} scope="col">
                      {readonly ? r.h.name : <Link href={`${at}&p=${r.h.id}`}>{r.h.name}</Link>}
                    </th>
                  ))}
                  <th scope="col">Pooled</th>
                </tr>
              </thead>
              <tbody>
                {shownRows(cd.pooled).map((p) => (
                  <tr key={p.metric.key} data-testid="fz-pooled-row">
                    <th scope="row" className="small">
                      {p.metric.label}
                    </th>
                    {p.perPartner.map((v, i) => (
                      <td key={i}>{v}</td>
                    ))}
                    <td>
                      <strong>{p.pooled}</strong>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      {precision.length > 0 && (
        <section className="card" data-testid="fz-precision">
          <h2>
            What the pooled counts allow <InfoTip title="What the pooled counts allow" text="Worked out from the counts with the formula shown; it is not a study result." />
          </h2>
          <ul className="fz-precision">
            {precision.map((p, i) => (
              <li key={i}>
                <strong>{p.title}:</strong> <span data-testid="fz-plain">{p.plain}</span>
                <details className="small">
                  <summary>The figures and how they are computed</summary>
                  <p>
                    <T>{p.text}</T>
                  </p>
                  <p className="muted">{p.formula}</p>
                </details>
              </li>
            ))}
          </ul>
        </section>
      )}
      {cd.given.length > 0 && (
        <section className="card" data-testid="fz-partner-limits">
          <h2>What these counts cannot tell</h2>
          <ul>
            {countLimits(cd).map((l) => (
              <li key={l}>{l}</li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
