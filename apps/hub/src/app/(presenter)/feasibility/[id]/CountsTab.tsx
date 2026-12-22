import Link from "next/link";
import type { PartnerData } from "@/lib/feasibility-partners";
import { saveCounts } from "../actions";
import { T } from "@/components/feasibility/Term";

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

export function CountsTab({ studyId, pd, active, readonly }: { studyId: string; pd: PartnerData; active?: string; readonly: boolean }) {
  if (!pd.current)
    return (
      <p className="card muted">
        Create the query pack first (<Link href={`/feasibility/${studyId}?tab=partners`}>Partners</Link>): the counts grid is generated from it.
      </p>
    );
  const asked = pd.rows.filter((r) => r.sp.status !== "not_sent");
  if (!asked.length) return <p className="card muted">No partner has been sent the pack yet. Mark a partner as sent on the Partners tab.</p>;
  const row = asked.find((r) => r.sp.id === active) ?? asked[0];
  const groups = [...new Set(pd.metrics.map((m) => m.group))];
  return (
    <>
      <nav className="ct-tabs fz-partner-tabs" aria-label="Partner">
        {asked.map((r) => (
          <Link key={r.sp.id} href={`/feasibility/${studyId}?tab=counts&p=${r.sp.id}`} aria-current={r.sp.id === row.sp.id ? "page" : undefined}>
            {r.sp.partner.name}
            <span className="small muted"> {r.counts.size}/{pd.metrics.length}</span>
          </Link>
        ))}
      </nav>
      <section className="card" data-testid="fz-counts">
        <h2>
          {row.sp.partner.name} <span className="muted small">pack v{pd.current.version}</span>
        </h2>
        <p className="small muted">
          <T>{"Aggregate counts only. Write <10 for any count from 1 to 9 (an exact 1 to 9 is stored as <10). Leave a box empty when the partner did not give it; boxes marked optional are nice to have."}</T>
        </p>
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
          <input type="hidden" name="id" value={studyId} />
          <input type="hidden" name="spId" value={row.sp.id} />
          <div className="fz-row">
            <label>
              Where the counts come from <span className="muted small">(internal)</span>
              <input name="countSource" defaultValue={row.sp.countSource} maxLength={300} placeholder="e.g. BC Mosaic query, partner email of 12 January" disabled={readonly} />
            </label>
            <label>
              Data as of <span className="muted small">the date the partner&apos;s data runs to</span>
              <input name="dataAsOf" defaultValue={row.sp.dataAsOf} maxLength={40} placeholder="e.g. 2026-11-30" disabled={readonly} />
            </label>
          </div>
          {groups.map((g) => (
            <fieldset key={g} className="fz-count-group">
              <legend>{g}</legend>
              {GROUP_HELP[g] && (
                <p className="small muted fz-group-help">
                  <T>{GROUP_HELP[g]}</T>
                </p>
              )}
              <div className="fz-count-grid">
                {pd.metrics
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
            <summary>Paste the partner&apos;s returned CSV template instead</summary>
            <form action={saveCounts} className="fz-form">
              <input type="hidden" name="id" value={studyId} />
              <input type="hidden" name="spId" value={row.sp.id} />
              <label>
                The template&apos;s rows (metric_key, what to count, value) or just the value column, in the template&apos;s order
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
        <p className="small muted">
          Entered by {row.enteredBy.join(", ") || "nobody yet"}. Status: {row.sp.status}.{row.sp.status !== "received" && " Mark the partner as received on the Partners tab once the grid is complete."}
        </p>
      </section>
    </>
  );
}
