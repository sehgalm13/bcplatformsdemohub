import { Flash } from "@/components/feasibility/Flash";
import Link from "next/link";
import { Info } from "@/components/sites/Info";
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
    <div className="si-app si-atlas fs-app" data-testid="feasibility-list">
      <div className="sx-doc">
        <div className="fs-page-head" data-testid="fz-band">
          <h1>Feasibility studies</h1>
          <Info title="About feasibility studies" testid="fz-list-about">
            <p>From a customer&apos;s protocol to a feasibility report. A study can use public registries and catalogues only, or add counts from our data partners.</p>
            <p>Customer protocols are confidential: studies are internal and visible to signed-in BC Platforms presenters only.</p>
          </Info>
          {sample && (
            <Link href={`/feasibility/${sample.study.id}`} className="fs-sample-link" data-testid="fz-sample-strip">
              See a finished sample
            </Link>
          )}
        </div>
        {error && <p className="issue-error" data-testid="fz-error">{error}</p>}
        {msg && <Flash kind="ok">{msg}</Flash>}
        <details className="sx-panel fs-new" id="new" open={!real.length || !!error} data-testid="fz-new">
          <summary className="btn" data-testid="fz-start-link">
            Start a study
          </summary>
          <form action={createStudy} className="fs-start-form">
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
              Lead
              <input name="lead" required maxLength={120} placeholder="Who at BC Platforms runs it" />
            </label>
            <button type="submit" data-testid="fz-create">
              Start with the protocol
            </button>
          </form>
        </details>
        <section className="card" data-testid="fz-studies" aria-label="Studies">
          {real.length ? (
            <div className="table-scroll">
              <table className="si-table fs-studies">
                <thead>
                  <tr>
                    <th scope="col">Study</th>
                    <th scope="col">Stage</th>
                    <th scope="col">Next step</th>
                    <th scope="col">Data</th>
                    <th scope="col">Lead</th>
                    <th scope="col">Changed</th>
                  </tr>
                </thead>
                <tbody>
                  {real.map(({ study: s, next }) => (
                    <tr key={s.id} data-testid="fz-row">
                      <td className="si-name">
                        <Link href={`/feasibility/${s.id}`}>{s.title}</Link>
                        <span className="si-place">{[s.account.name, s.protocolRef].filter(Boolean).join(" · ")}</span>
                      </td>
                      <td>{next.status}</td>
                      <td>{next.text}</td>
                      <td className="si-nowrap">{s.withPartners ? "Public and partners" : "Public"}</td>
                      <td>{s.lead}</td>
                      <td className="si-nowrap">{s.updatedAt.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="muted" data-testid="fz-none">
              No studies yet. Start one with a customer&apos;s protocol.
            </p>
          )}
        </section>
      </div>
    </div>
  );
}
