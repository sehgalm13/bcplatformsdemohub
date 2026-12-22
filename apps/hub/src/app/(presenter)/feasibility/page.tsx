import { Flash } from "@/components/feasibility/Flash";
import Link from "next/link";
import { PageBand } from "@/components/brand/PageBand";
import { db } from "@/lib/db";
import { loadStudy } from "@/lib/feasibility";
import { ensureSampleStudy } from "@/lib/feasibility-sample";
import { requirePresenter } from "@/lib/session";
import { createStudy } from "./actions";

export const dynamic = "force-dynamic";

/** Feasibility studies: the list (stage reached, next step) and a three-field start form. */
export default async function FeasibilityPage({ searchParams }: { searchParams: Promise<{ error?: string; msg?: string }> }) {
  await requirePresenter();
  const { error, msg } = await searchParams;
  await ensureSampleStudy();
  const [studies, accounts] = await Promise.all([
    db.feasibilityStudy.findMany({ orderBy: [{ sample: "desc" }, { updatedAt: "desc" }], select: { id: true } }),
    db.account.findMany({ orderBy: { name: "asc" }, select: { name: true } }),
  ]);
  const loaded = (await Promise.all(studies.map((s) => loadStudy(s.id)))).filter((x) => !!x);
  const sample = loaded.find((l) => l.study.sample);
  const real = loaded.filter((l) => !l.study.sample);
  return (
    <div className="fz" data-testid="feasibility-list">
      <PageBand
        eyebrow="Prepare"
        icon="data"
        title="Feasibility"
        testid="fz-band"
        actions={
          <a className="btn" href="#new" data-testid="fz-start-link">
            Start a study
          </a>
        }
      >
        <p>From a customer&apos;s protocol to a feasibility report. Version 1 uses public registries and catalogues; Version 2 adds counts from our data partners.</p>
      </PageBand>
      {sample && (
        <p className="eh-mode-strip eh-mode-sample" data-testid="fz-sample-strip">
          <span>To see a finished study, open the sample: {sample.study.title}.</span>
          <Link href={`/feasibility/${sample.study.id}`}>Open it →</Link>
        </p>
      )}
      {error && <p className="issue-error">{error}</p>}
      {msg && <Flash kind="ok">{msg}</Flash>}
      <section className="card" data-testid="fz-studies">
        <h2>Studies</h2>
        {real.length ? (
          <div className="table-scroll">
            <table className="fz-studies">
              <thead>
                <tr>
                  <th scope="col">Study</th>
                  <th scope="col">Customer</th>
                  <th scope="col">Version</th>
                  <th scope="col">Stage</th>
                  <th scope="col">Next step</th>
                  <th scope="col">Lead</th>
                  <th scope="col">Changed</th>
                </tr>
              </thead>
              <tbody>
                {real.map(({ study: s, next }) => (
                  <tr key={s.id} data-testid="fz-row">
                    <td>
                      <Link href={`/feasibility/${s.id}`}>{s.title}</Link>
                      {s.protocolRef && <span className="small muted"> · {s.protocolRef}</span>}
                    </td>
                    <td>{s.account.name}</td>
                    <td>
                      <span className={`fz-ver ${s.withPartners ? "fz-ver-2" : ""}`}>{s.withPartners ? "V2 Public + partners" : "V1 Public data"}</span>
                    </td>
                    <td>{next.status}</td>
                    <td className="small">{next.text}</td>
                    <td>{s.lead}</td>
                    <td className="small fz-nowrap">{s.updatedAt.toISOString().slice(0, 10)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="muted" data-testid="fz-none">
            No studies yet. Start one below.
          </p>
        )}
      </section>
      <section className="card" id="new">
        <h2>Start a study</h2>
        <form action={createStudy} className="fz-start">
          <label>
            Customer
            <input name="customer" required maxLength={120} list="fz-accounts" placeholder="Existing account or a new name" />
            <datalist id="fz-accounts">
              {accounts.map((a) => (
                <option key={a.name} value={a.name} />
              ))}
            </datalist>
          </label>
          <label>
            Study title
            <input name="title" required minLength={3} maxLength={200} placeholder="e.g. EGFR-mutated NSCLC external comparator" />
          </label>
          <label>
            Lead <span className="muted small">who at BC Platforms runs the study, e.g. your name</span>
            <input name="lead" required maxLength={120} />
          </label>
          <button type="submit" data-testid="fz-create">
            Start the study
          </button>
        </form>
        <p className="small muted">Customer protocols are confidential: studies are internal and visible to signed-in BC Platforms presenters only.</p>
      </section>
    </div>
  );
}
