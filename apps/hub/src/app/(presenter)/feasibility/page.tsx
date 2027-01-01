import type { Metadata } from "next";
import { Flash } from "@/components/feasibility/Flash";
import Link from "next/link";
import { SiShell } from "../sites/SiShell";
import { db } from "@/lib/db";
import { loadStudy } from "@/lib/feasibility";
import { ensureSampleStudy } from "@/lib/feasibility-sample";
import { requirePresenter } from "@/lib/session";
import { redirect } from "next/navigation";
import { agoWords, daysSince } from "@/lib/saved-search-model";
import { searchesOf } from "@/lib/saved-search";
import { plannedFrom } from "@/lib/study-search-model";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Feasibility studies · BC Platforms Demo Hub" };

/** The feasibility studies, in Site Intelligence beside the saved searches: the list (stage reached, next step) and how one starts: from a saved search. */
export default async function FeasibilityPage({ searchParams }: { searchParams: Promise<{ error?: string; msg?: string; from?: string }> }) {
  const me = await requirePresenter();
  const { error, msg, from } = await searchParams;
  // Chosen here, planned on the search's own page, which says how old it is.
  if (from && /^[a-z0-9]{10,40}$/.test(from)) redirect(`/sites/saved/${from}?plan=1`);
  await ensureSampleStudy();
  const [studies, searches] = await Promise.all([
    db.feasibilityStudy.findMany({ orderBy: [{ sample: "desc" }, { updatedAt: "desc" }], select: { id: true } }),
    searchesOf(me).then((l) => l.filter((x) => x.versions[0] && plannedFrom(x.versions[0].query))),
  ]);
  const loaded = (await Promise.all(studies.map((s) => loadStudy(s.id)))).filter((x) => !!x);
  const sample = loaded.find((l) => l.study.sample);
  const real = loaded.filter((l) => !l.study.sample);
  return (
    <SiShell
      mode="feasibility"
      name="Feasibility studies"
      testid="fz-list-about"
      intro={
        <>
          <p>
            From a customer&apos;s protocol to a feasibility report. A study starts from a <Link href="/sites/saved">saved search</Link>: its hospitals are ranked by the protocol, asked the same questions and queries whether they are our data partners or not, and their answers go into the report.
          </p>
          <p>Customer protocols are confidential: studies are internal and visible to signed-in BC Platforms presenters only.</p>
        </>
      }
    >
      <div className="fs-app" data-testid="feasibility-list">
        {error && <p className="issue-error" data-testid="fz-error">{error}</p>}
        {msg && <Flash kind="ok">{msg}</Flash>}
        <div className="fs-list-head" data-testid="fz-band">
        <details className="sx-panel fs-new" id="new" open={!real.length || !!error} data-testid="fz-new">
          <summary className="btn" data-testid="fz-start-link">
            Start a study
          </summary>
          {searches.length ? (
            <form className="fs-start-form fs-from">
              <label>
                From which saved search?
                <select name="from" required defaultValue="" data-testid="fz-from">
                  <option value="" disabled>
                    Choose…
                  </option>
                  {searches.map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.title}, {x.customer}: run {agoWords(daysSince(x.versions[0].createdAt))}
                    </option>
                  ))}
                </select>
              </label>
              <button type="submit" data-testid="fz-create">
                Continue
              </button>
            </form>
          ) : (
            <p data-testid="fz-no-search">
              A study starts from a saved search. Run one in <Link href="/sites">Studies and sites</Link>, save it, then plan the study from it.
            </p>
          )}
        </details>
          {sample && (
            <Link href={`/feasibility/${sample.study.id}`} className="fs-sample-link" data-testid="fz-sample-strip">
              See a finished sample
            </Link>
          )}
        </div>
        <section className="card" data-testid="fz-studies" aria-label="Studies">
          {real.length ? (
            <div className="table-scroll">
              <table className="si-table fs-studies">
                <thead>
                  <tr>
                    <th scope="col">Study</th>
                    <th scope="col">Stage</th>
                    <th scope="col">Next step</th>
                    <th scope="col">Asked</th>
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
                      <td className="si-nowrap">{!s.hospitals.length ? "–" : s.hospitals.every((h) => h.status === "not_sent") ? `${s.hospitals.length} chosen` : `${s.hospitals.filter((h) => h.status === "answered").length} of ${s.hospitals.length} answered`}</td>
                      <td>{s.lead}</td>
                      <td className="si-nowrap">{s.updatedAt.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="muted" data-testid="fz-none">
              No studies yet.
            </p>
          )}
        </section>
      </div>
    </SiShell>
  );
}
