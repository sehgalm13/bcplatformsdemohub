import Link from "next/link";
import { db } from "@/lib/db";
import { getEhds } from "@/lib/ehds";
import { STATUS_LABEL, ensureDemoEngagement, type EngagementStatus } from "@/lib/readiness";
import { requirePresenter } from "@/lib/session";
import { createEngagement } from "./actions";

export const dynamic = "force-dynamic";

/** All EHDS readiness engagements, the sample first, and a form to start a new one. */
export default async function EngagementsPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  await requirePresenter();
  const { error } = await searchParams;
  await ensureDemoEngagement();
  const c = getEhds();
  const [engagements, accounts] = await Promise.all([
    db.readinessEngagement.findMany({
      orderBy: [{ demoKey: { sort: "asc", nulls: "last" } }, { startDate: "desc" }],
      include: { account: { select: { name: true } }, answers: { select: { validated: true } } },
    }),
    db.account.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }),
  ]);
  const total = c.model.domains.reduce((n, d) => n + d.questions.length, 0);
  const today = new Date().toISOString().slice(0, 10);
  return (
    <div className="eh" data-testid="ehds-engagements">
      <p className="eyebrow-hub">
        <Link href="/ehds">EHDS</Link> · <Link href="/ehds/readiness">Readiness Assessment</Link>
      </p>
      <h1>Readiness engagements</h1>
      <p className="muted">
        Each engagement follows the 5-week plan. Real engagements hold real client answers: they are visible to signed-in BC Platforms staff only, and
        nothing reaches the client unless it is published.
      </p>
      {c.model.status === "draft" && <p className="eh-draft">Draft model: real engagements cannot send client links or publish results until it is reviewed.</p>}
      {error && <p className="issue-error">Please check the form: every field is required.</p>}
      <table className="ev-table eh-list">
        <thead>
          <tr>
            <th scope="col">Client</th>
            <th scope="col">Engagement</th>
            <th scope="col">Status</th>
            <th scope="col">Start</th>
            <th scope="col">Lead</th>
            <th scope="col">Scored</th>
          </tr>
        </thead>
        <tbody>
          {engagements.map((e) => (
            <tr key={e.id} data-testid="engagement-row">
              <td>
                {e.account.name} {e.demoKey && <span className="eh-sample-label">Sample (fictional)</span>}
              </td>
              <td>
                <Link href={`/ehds/engagements/${e.id}`}>{e.title}</Link>
              </td>
              <td>{STATUS_LABEL[e.status as EngagementStatus] ?? e.status}</td>
              <td>{e.startDate.toISOString().slice(0, 10)}</td>
              <td>{e.leadExpert}</td>
              <td>
                {e.answers.filter((a) => a.validated).length} of {total}
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <section className="card eh-new">
        <h2>Start an engagement</h2>
        <form action={createEngagement} className="eh-form">
          <label>
            Client account
            <select name="accountId" defaultValue="">
              <option value="">New account (enter its name below)</option>
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            New account name
            <input name="newAccount" maxLength={120} placeholder="Only if the client has no account yet" />
          </label>
          <label>
            Engagement title
            <input name="title" required maxLength={160} defaultValue="EHDS Readiness Assessment" />
          </label>
          <label>
            Start date (week 1)
            <input name="startDate" type="date" required defaultValue={today} />
          </label>
          <label>
            Engagement lead
            <input name="leadExpert" required maxLength={120} />
          </label>
          <button type="submit">Create engagement</button>
        </form>
      </section>
    </div>
  );
}
