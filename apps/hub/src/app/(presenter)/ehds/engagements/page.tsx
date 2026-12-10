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
  return (
    <div className="eh" data-testid="ehds-engagements">
      <p className="eyebrow-hub">
        <Link href="/ehds">EHDS</Link> · <Link href="/ehds/readiness">Readiness Assessment</Link>
      </p>
      <h1>Client engagements</h1>
      {sample && (
        <p className="eh-mode-strip eh-mode-sample" data-testid="sample-engagement">
          <span>For a sales meeting, use the prefilled sample: {sample.account.name}.</span>
          <Link href="/ehds/sample" data-testid="open-sample">
            Open the sample engagement →
          </Link>
        </p>
      )}
      {error && <p className="issue-error">Please check the form: every field is required, and the sample&apos;s fictional account cannot be used.</p>}

      <section className="eh-mode-card eh-mode-client" data-testid="client-engagements">
        <p className="small muted">Real client work, visible to signed-in BC Platforms staff only.</p>
        {clients.length ? (
          <table className="ev-table eh-list">
            <thead>
              <tr>
                <th scope="col">Client</th>
                <th scope="col">Status</th>
                <th scope="col">Start</th>
                <th scope="col">Lead</th>
                <th scope="col">Scored</th>
              </tr>
            </thead>
            <tbody>
              {clients.map((e) => (
                <tr key={e.id} data-testid="engagement-row">
                  <td>
                    <Link href={`/ehds/engagements/${e.id}`}>{e.account.name}</Link>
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
        ) : (
          <p className="muted" data-testid="no-client-engagements">
            No client engagements yet.
          </p>
        )}

        <h2 className="eh-h2" id="new">
          Start a client engagement
        </h2>
        <form action={createEngagement} className="eh-form">
          <label>
            Client
            <input name="client" required maxLength={120} list="eh-accounts" placeholder="Existing account or a new name" />
            <datalist id="eh-accounts">
              {accounts
                .filter((a) => a.id !== sample?.accountId)
                .map((a) => (
                  <option key={a.id} value={a.name} />
                ))}
            </datalist>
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
