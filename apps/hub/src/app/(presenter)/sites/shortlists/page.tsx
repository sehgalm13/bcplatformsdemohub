import Link from "next/link";
import { PageBand } from "@/components/brand/PageBand";
import { db } from "@/lib/db";
import { requirePresenter } from "@/lib/session";
import { SHORTLIST_STATUS, type ShortlistStatus } from "@/lib/site-intel-model";
import { createShortlist } from "./actions";
import { STATUS_CLASS } from "./status";

export const dynamic = "force-dynamic";

export default async function ShortlistsPage({ searchParams }: { searchParams: Promise<{ error?: string; deleted?: string }> }) {
  await requirePresenter();
  const sp = await searchParams;
  const lists = await db.siteShortlist.findMany({
    orderBy: { updatedAt: "desc" },
    include: { account: { select: { name: true } }, entries: { select: { status: true } } },
  });

  return (
    <>
      <PageBand
        eyebrow="Prepare"
        icon="sites"
        title="Site shortlists"
        crumb={<Link href="/sites">Site Intelligence</Link>}
        testid="sl-band"
      >
        <p>
          Candidate sites the team picked for a study or an account, with a status and internal notes for each. Internal records built from public
          registry data: never shown on account pages or slides. Add sites from a Site Intelligence search.
        </p>
      </PageBand>
      {sp.error && <p className="card issue-error">{sp.error}</p>}
      {sp.deleted && <p className="card ok">Shortlist deleted.</p>}

      <section className="card">
        {lists.length === 0 ? (
          <p data-testid="sl-empty">
            No shortlists yet. Run a search in <Link href="/sites">Site Intelligence</Link>, tick institutions and add them to a new shortlist.
          </p>
        ) : (
          <div className="table-scroll">
            <table data-testid="sl-table">
              <thead>
                <tr>
                  <th scope="col">Shortlist</th>
                  <th scope="col">For</th>
                  <th scope="col">Sites</th>
                  <th scope="col">Status</th>
                  <th scope="col">By</th>
                  <th scope="col">Updated</th>
                </tr>
              </thead>
              <tbody>
                {lists.map((l) => (
                  <tr key={l.id} data-testid="sl-row">
                    <th scope="row">
                      <Link href={`/sites/shortlists/${l.id}`}>{l.name}</Link>
                    </th>
                    <td>
                      {l.purpose}
                      {l.account && <span className="muted small"> · {l.account.name}</span>}
                    </td>
                    <td>{l.entries.length}</td>
                    <td>
                      {(Object.keys(SHORTLIST_STATUS) as ShortlistStatus[])
                        .map((k) => [k, l.entries.filter((e) => e.status === k).length] as const)
                        .filter(([, n]) => n > 0)
                        .map(([k, n]) => (
                          <span key={k} className={STATUS_CLASS[k]} style={{ marginRight: 4 }}>
                            {n} {SHORTLIST_STATUS[k].toLowerCase()}
                          </span>
                        ))}
                    </td>
                    <td>{l.createdBy}</td>
                    <td className="si-nowrap">{l.updatedAt.toISOString().slice(0, 10)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="card">
        <h2>New empty shortlist</h2>
        <form action={createShortlist} className="si-row" style={{ gridTemplateColumns: "2fr 3fr auto" }}>
          <label>
            Name
            <input name="name" required maxLength={120} placeholder="e.g. NSCLC RWE study, Germany" />
          </label>
          <label>
            For <span className="muted small">(optional)</span>
            <input name="purpose" maxLength={300} placeholder="study, question or account" />
          </label>
          <button type="submit" className="secondary">
            Create
          </button>
        </form>
      </section>
    </>
  );
}
