import { ConfirmButton } from "@/components/feasibility/ConfirmButton";
import Link from "next/link";
import type { IssueBlocker } from "@/lib/feasibility-report-model";
import { issueReport, publishReport, unpublishReport } from "../actions";

/** The step each blocker links to, named as in the step bar. */
const STEP_NAME: Record<IssueBlocker["tab"], string> = {
  criteria: "Criteria",
  ranking: "Ranking",
  assessment: "Your verdict",
};

export function ReportTab({
  studyId,
  accountId,
  blockers,
  reports,
  publishedId,
  unchangedSince,
  waiting,
  late,
  readonly,
}: {
  studyId: string;
  accountId: string;
  blockers: IssueBlocker[];
  reports: { id: string; version: number; kind: string; issuedAt: Date; issuedBy: string }[];
  publishedId: string | null;
  /** The version the draft would repeat word for word, if any */
  unchangedSince: number | null;
  /** Asked, and no answer yet. */
  waiting: number;
  /** Answers came in after the verdict was saved. */
  late: boolean;
  readonly: boolean;
}) {
  return (
    <>
      <section className={`card fz-ready ${blockers.length || unchangedSince ? "" : "fz-ready-ok"}`} data-testid="fz-issue">
        <h2>{blockers.length ? "Before the report can be issued" : unchangedSince ? `Nothing new since v${unchangedSince}` : "Ready to issue"}</h2>
        {blockers.length > 0 ? (
          <ul className="fz-issues" data-testid="fz-issue-blockers">
            {blockers.map((b, i) => (
              <li key={i}>
                {b.text}{" "}
                <Link href={`/feasibility/${studyId}?tab=${b.tab}${b.view ? `&view=${b.view}` : ""}`}>{STEP_NAME[b.tab]} →</Link>
              </li>
            ))}
          </ul>
        ) : unchangedSince ? (
          <p data-testid="fz-unchanged">The customer would get the same report as v{unchangedSince}. A new version is issued only when something changed.</p>
        ) : (
          <p>Nothing blocks it.</p>
        )}
        {waiting > 0 && (
          <p className="small" data-testid="fz-report-waiting">
            {waiting} of those asked {waiting === 1 ? "has" : "have"} not answered yet. The report says so; you can issue a new version when more comes in.
          </p>
        )}
        {late && !blockers.length && (
          <p className="issue-warning small">
            Answers came in after your verdict was saved. <Link href={`/feasibility/${studyId}?tab=assessment`}>Read it once more</Link>
          </p>
        )}
        <div className="fz-inline">
          <Link className="btn secondary" href={`/feasibility/${studyId}/report?draft=1`} data-testid="fz-preview">
            Preview the customer report (draft)
          </Link>
          {!readonly && (
            <form action={issueReport}>
              <input type="hidden" name="id" value={studyId} />
              <button type="submit" disabled={blockers.length > 0 || !!unchangedSince} data-testid="fz-issue-button">
                Issue report v{(reports[0]?.version ?? 0) + 1}
              </button>
            </form>
          )}
        </div>
      </section>

      <section className="card" data-testid="fz-reports">
        <h2>Issued versions</h2>
        {reports.length ? (
          <table className="si-table">
            <thead>
              <tr>
                <th scope="col">Version</th>
                <th scope="col">Data used</th>
                <th scope="col">Issued</th>
                <th scope="col">Open</th>
                <th scope="col">Account page</th>
              </tr>
            </thead>
            <tbody>
              {reports.map((r) => (
                <tr key={r.id} data-testid="fz-report-row">
                  <td>v{r.version}</td>
                  <td>{r.kind === "public" ? "Public data" : "Public data and answers"}</td>
                  <td className="small">
                    {r.issuedAt.toISOString().slice(0, 16).replace("T", " ")} by {r.issuedBy}
                  </td>
                  <td>
                    <Link href={`/feasibility/${studyId}/report?v=${r.version}`}>Customer version</Link> ·{" "}
                    <Link href={`/feasibility/${studyId}/report?v=${r.version}&view=internal`}>Internal</Link>
                  </td>
                  <td>
                    {publishedId === r.id ? (
                      <span className="fz-kept" data-testid="fz-published">
                        On the account page
                      </span>
                    ) : (
                      !readonly && (
                        <form action={publishReport}>
                          <input type="hidden" name="id" value={studyId} />
                          <input type="hidden" name="reportId" value={r.id} />
                          <button type="submit" className="secondary" data-testid="fz-publish">
                            Put on the account page
                          </button>
                        </form>
                      )
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="muted">No report issued yet.</p>
        )}
        {publishedId && (
          <div className="fz-inline">
            <Link href={`/accounts/${accountId}`} data-testid="fz-account-link">
              Open the account page to create or reuse the private link and send the email →
            </Link>
            {!readonly && (
              <form action={unpublishReport}>
                <input type="hidden" name="id" value={studyId} />
                <ConfirmButton className="secondary" confirm="Take the report off the account page? The customer's private link no longer shows it.">
                  Take it off the account page
                </ConfirmButton>
              </form>
            )}
          </div>
        )}
      </section>
    </>
  );
}
