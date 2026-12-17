import Link from "next/link";
import { T } from "@/components/feasibility/Term";
import { issueReport, publishReport, unpublishReport } from "../actions";

export function ReportTab({
  studyId,
  accountId,
  blockers,
  reports,
  publishedId,
  readonly,
}: {
  studyId: string;
  accountId: string;
  blockers: string[];
  reports: { id: string; version: number; kind: string; issuedAt: Date; issuedBy: string }[];
  publishedId: string | null;
  readonly: boolean;
}) {
  return (
    <>
      <p className="fz-intro small muted">
        <T>{"Issue a numbered report once nothing blocks it. The customer version shows only what the customer may see (no internal notes, sponsors or count sources); the internal version keeps everything. Issued versions never change."}</T>
      </p>
      <section className={`card fz-ready ${blockers.length ? "" : "fz-ready-ok"}`} data-testid="fz-issue">
        <h2>{blockers.length ? "Before the report can be issued" : "Ready to issue"}</h2>
        {blockers.length > 0 ? (
          <ul className="fz-issues" data-testid="fz-issue-blockers">
            {blockers.map((b, i) => (
              <li key={i}>{b}</li>
            ))}
          </ul>
        ) : (
          <p>Issuing freezes a numbered version: what the customer gets stays as it is, and later changes need a new version.</p>
        )}
        <div className="fz-inline">
          <Link className="btn secondary" href={`/feasibility/${studyId}/report?draft=1`} data-testid="fz-preview">
            Preview the customer report (draft)
          </Link>
          {!readonly && (
            <form action={issueReport}>
              <input type="hidden" name="id" value={studyId} />
              <button type="submit" disabled={blockers.length > 0} data-testid="fz-issue-button">
                Issue report v{(reports[0]?.version ?? 0) + 1}
              </button>
            </form>
          )}
        </div>
      </section>

      <section className="card" data-testid="fz-reports">
        <h2>Issued versions</h2>
        {reports.length ? (
          <table>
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
                  <td>{r.kind === "public" ? "Version 1: public data" : "Version 2: public data + partners"}</td>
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
                <button type="submit" className="secondary">
                  Take it off the account page
                </button>
              </form>
            )}
          </div>
        )}
      </section>
    </>
  );
}
