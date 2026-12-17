import Link from "next/link";
import { notFound } from "next/navigation";
import { formatNextSteps, NextStepSchema } from "@/lib/account-page";
import { getContent } from "@/lib/content";
import { db } from "@/lib/db";
import { requirePresenter } from "@/lib/session";
import { z } from "zod";
import { addMeetingNote, revokeAccessLink } from "../actions";
import { LinkCreator } from "./LinkCreator";
import { accountPageEmail } from "@/lib/account-email";
import { linkTtlDays } from "@/lib/tokens";
import { PageEditor } from "./PageEditor";

export const dynamic = "force-dynamic";

function linkStatus(t: { expiresAt: Date; revokedAt: Date | null }) {
  if (t.revokedAt) return "Revoked";
  if (t.expiresAt < new Date()) return "Expired";
  return "Active";
}

export default async function AccountPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requirePresenter();
  const { id } = await params;
  const account = await db.account.findUnique({
    where: { id },
    include: {
      notes: { orderBy: { meetingDate: "desc" } },
      pages: {
        orderBy: { createdAt: "asc" },
        include: {
          feasibilityReport: { select: { version: true, studyId: true, study: { select: { title: true } } } },
          tokens: {
            orderBy: { createdAt: "desc" },
            include: {
              _count: { select: { logs: true } },
              logs: { orderBy: { viewedAt: "desc" }, take: 1 },
            },
          },
        },
      },
    },
  });
  if (!account) notFound();

  const content = getContent();
  const { storylines } = content;
  const page = account.pages[0] ?? null;
  const steps = page ? z.array(NextStepSchema).safeParse(page.nextSteps) : null;
  // What the client receives with "Send by email": the button stands for the private link created below.
  const previewExpiry = new Date(
    Date.now() + linkTtlDays() * 24 * 60 * 60 * 1000,
  )
    .toISOString()
    .slice(0, 10);
  const preview = page
    ? await accountPageEmail(page.id, {
        url: "#private-link",
        expiresAt: previewExpiry,
      })
    : null;

  return (
    <>
      <p className="muted small">
        <Link href="/accounts">Account pages</Link> / {account.name}
      </p>
      <h1>{account.name}</h1>

      {/* Wide screens: the page and its email on the left; links and notes beside them. Narrow: one column, same order. */}
      <div className="acct-grid">
        <div className="acct-col">
          <div className="card">
            <h2>Leave-behind page</h2>
            <PageEditor
              accountId={account.id}
              storylines={storylines.map((s) => ({ id: s.id, title: s.title }))}
              templates={Object.fromEntries(
                storylines
                  .filter((s) => s.leave_behind)
                  .map((s) => [
                    s.id,
                    {
                      headline: s.leave_behind!.headline,
                      summary: s.leave_behind!.summary,
                      nextSteps: formatNextSteps(
                        s.leave_behind!.next_steps.map((n) => ({
                          action: n.action,
                          owner: n.owner,
                          date: n.date,
                        })),
                      ),
                    },
                  ]),
              )}
              page={
                page && {
                  id: page.id,
                  storylineId: page.storylineId,
                  headline: page.headline,
                  summary: page.summary,
                  nextSteps: steps?.success ? formatNextSteps(steps.data) : "",
                }
              }
            />
          </div>

          {preview && (
            <div className="card" data-testid="email-preview">
              <h2>Email to the client</h2>
              <p className="muted small">
                This is the email &quot;Send by email&quot; prepares when you
                create a private link below: the saved leave-behind, formatted
                for mail apps, with a button to the private page. Subject:{" "}
                <strong data-testid="email-subject">{preview.subject}</strong>.
                You send it from your own mailbox; the hub sends nothing. Save
                the page first to see changes here.
              </p>
              <details open>
                <summary className="small">Preview</summary>
                <iframe
                  className="email-preview"
                  title="Email preview"
                  sandbox=""
                  srcDoc={preview.html}
                />
              </details>
            </div>
          )}
        </div>

        <div className="acct-col">
          {page?.feasibilityReport && (
        <div className="card" data-testid="published-feasibility">
          <h2>Feasibility report</h2>
          <p className="small">
            Version {page.feasibilityReport.version} of the feasibility report for &quot;{page.feasibilityReport.study.title}&quot; is on this page (its customer version only).{" "}
            <Link href={`/feasibility/${page.feasibilityReport.studyId}?tab=report`}>Open the study</Link> to change or remove it.
          </p>
        </div>
      )}

      {page?.engagementId && (
            <div className="card" data-testid="published-readiness">
              <h2>EHDS readiness results</h2>
              <p className="small">
                The results of an EHDS Readiness Assessment are published on
                this page: scores, client summaries and the roadmap (never
                evidence or internal notes).{" "}
                <Link
                  href={`/ehds/engagements/${page.engagementId}?tab=report`}
                >
                  Open the engagement
                </Link>{" "}
                to unpublish them.
              </p>
            </div>
          )}

          {page && (
            <div className="card">
              <h2>Private links</h2>
              <p className="muted small">
                Links are unguessable and expire. Only a hash is stored. Revoke
                a link to cut access at once.
              </p>
              <LinkCreator pageId={page.id} />
              <table style={{ marginTop: 16 }}>
                <thead>
                  <tr>
                    <th>Created</th>
                    <th>Expires</th>
                    <th>Status</th>
                    <th>Views</th>
                    <th>Last view</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {page.tokens.map((t) => (
                    <tr key={t.id} data-testid="link-row">
                      <td>{t.createdAt.toISOString().slice(0, 10)}</td>
                      <td>{t.expiresAt.toISOString().slice(0, 10)}</td>
                      <td>{linkStatus(t)}</td>
                      <td>{t._count.logs}</td>
                      <td>
                        {t.logs[0]?.viewedAt
                          .toISOString()
                          .slice(0, 16)
                          .replace("T", " ") ?? "-"}
                      </td>
                      <td>
                        {!t.revokedAt && (
                          <form action={revokeAccessLink}>
                            <input type="hidden" name="tokenId" value={t.id} />
                            <button className="secondary" type="submit">
                              Revoke
                            </button>
                          </form>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="card">
            <h2>Meeting notes (internal only)</h2>
            <p className="muted small">Never shown on the prospect page.</p>
            <form action={addMeetingNote} className="stack">
              <input type="hidden" name="accountId" value={account.id} />
              <label>
                Meeting date
                <input type="date" name="meetingDate" required />
              </label>
              <label>
                Notes
                <textarea name="body" required />
              </label>
              <div>
                <button type="submit">Add note</button>
              </div>
            </form>
            {account.notes.map((n) => (
              <div key={n.id} style={{ marginTop: 16 }}>
                <p className="muted small">
                  {n.meetingDate.toISOString().slice(0, 10)} · {n.author}
                </p>
                <p style={{ whiteSpace: "pre-wrap" }}>{n.body}</p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </>
  );
}
