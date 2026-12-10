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
  const sample = engagements.find((e) => e.demoKey);
  const clients = engagements.filter((e) => !e.demoKey);
  const scored = (e: (typeof engagements)[number]) => e.answers.filter((a) => a.validated).length;
  return (
    <div className="eh" data-testid="ehds-engagements">
      <p className="eyebrow-hub">
        <Link href="/ehds">EHDS</Link> · <Link href="/ehds/readiness">Readiness Assessment</Link>
      </p>
      <h1>Readiness engagements</h1>
      <p className="muted">Show the prefilled sample in a sales meeting, or run a real five-week engagement with a client.</p>
      {error && <p className="issue-error">Please check the form: every field is required.</p>}

      {sample && (
        <section className="eh-mode-card eh-mode-sample" id="sample" data-testid="sample-engagement">
          <div>
            <p className="eh-mode-kicker">Sample engagement · for demos and training</p>
            <h2>{sample.account.name}</h2>
            <p>
              A fictional hospital, prefilled at {STATUS_LABEL[sample.status as EngagementStatus] ?? sample.status.toLowerCase()}: {scored(sample)} of {total}{" "}
              questions scored, pre-assessment answers, report and roadmap. Use it to show what a client receives. It is not a real organisation&apos;s
              results.
            </p>
            <p className="small muted">Changes made here are seen by every presenter. An admin can reset it to the original.</p>
          </div>
          <Link className="btn" href={`/ehds/engagements/${sample.id}`} data-testid="open-sample">
            Open the sample engagement
          </Link>
        </section>
      )}

      <section className="eh-mode-card eh-mode-client" data-testid="client-engagements">
        <div className="eh-mode-row">
          <div>
            <p className="eh-mode-kicker">Client engagements · real client work</p>
            <h2>Client engagements</h2>
            <p className="small muted">
              Real answers, evidence and notes, visible to signed-in BC Platforms staff only. Nothing reaches the client unless it is published.
            </p>
          </div>
          <a className="btn" href="#new">
            Start a client engagement
          </a>
        </div>
        {c.model.status === "draft" && <p className="eh-draft">Draft model: client engagements cannot send client links or publish results until it is reviewed.</p>}
        {clients.length ? (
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
              {clients.map((e) => (
                <tr key={e.id} data-testid="engagement-row">
                  <td>{e.account.name}</td>
                  <td>
                    <Link href={`/ehds/engagements/${e.id}`}>{e.title}</Link>
                  </td>
                  <td>{STATUS_LABEL[e.status as EngagementStatus] ?? e.status}</td>
                  <td>{e.startDate.toISOString().slice(0, 10)}</td>
                  <td>{e.leadExpert}</td>
                  <td>
                    {scored(e)} of {total}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="muted" data-testid="no-client-engagements">
            No client engagements yet. Start one below when a client signs up for the assessment.
          </p>
        )}
      </section>

      <section className="card eh-new" id="new">
        <h2>Start a client engagement</h2>
        <p className="small muted">
          A new engagement starts empty: every activity of the five weeks is to do and no question is scored. For demos, use the sample engagement above
          instead.
        </p>
        <form action={createEngagement} className="eh-form">
          <label>
            Client account
            <select name="accountId" defaultValue="">
              <option value="">New account (enter its name below)</option>
              {accounts
                .filter((a) => a.id !== sample?.accountId)
                .map((a) => (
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
          <button type="submit">Create client engagement</button>
        </form>
      </section>
    </div>
  );
}
