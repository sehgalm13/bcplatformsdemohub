import Link from "next/link";
import { SiShell } from "../SiShell";
import { db } from "@/lib/db";
import { requirePresenter } from "@/lib/session";
import { SHORTLIST_STATUS, type ShortlistStatus } from "@/lib/site-intel-model";
import { checkAllShortlists, createShortlist } from "./actions";
import { STATUS_CLASS } from "./status";

export const dynamic = "force-dynamic";

function ago(d: Date) {
  const h = Math.round((Date.now() - d.getTime()) / 3_600_000);
  if (h < 1) return "less than an hour ago";
  if (h < 48) return `${h} hour${h === 1 ? "" : "s"} ago`;
  return `${Math.round(h / 24)} days ago`;
}

export default async function ShortlistsPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; deleted?: string; checked?: string; failed?: string }>;
}) {
  await requirePresenter();
  const sp = await searchParams;
  const lists = await db.siteShortlist.findMany({
    orderBy: { updatedAt: "desc" },
    include: { account: { select: { name: true } }, entries: { select: { status: true } } },
  });

  return (
    <>
      <SiShell
        mode={null}
        title="Site shortlists"
        crumb={
          <>
            Prepare · <Link href="/sites">Site Intelligence</Link>
          </>
        }
        testid="sl-band"
        intro={
          <p>
            Candidate sites the team picked for a study or an account, with a status and internal notes for each. Internal records built from public
            data: never shown on account pages or slides.
          </p>
        }
      >
      {sp.error && <p className="card issue-error">{sp.error}</p>}
      {sp.deleted && <p className="card ok">Shortlist deleted.</p>}
      {sp.checked && (
        <p className="card ok" data-testid="sl-checked">
          Checked {sp.checked} shortlist{sp.checked === "1" ? "" : "s"} for changes.
          {sp.failed ? ` ${sp.failed} could not be checked (a registry did not answer); try again later.` : ""}
        </p>
      )}

      <section className="card">
        {lists.length > 0 && (
          <div className="chart-head">
            <h2>Shortlists ({lists.length})</h2>
            <form action={checkAllShortlists}>
              <button type="submit" className="secondary" data-testid="sl-check-all">
                Check all for changes
              </button>
            </form>
          </div>
        )}
        {lists.length > 0 && (
          <p className="chart-sub">
            &quot;Check all&quot; re-runs each shortlist&apos;s search and counts the sites with new studies, studies no longer listed, or changes in recruiting or papers.
            It can take a few minutes; open a shortlist to see the changes and record them.
          </p>
        )}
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
                  <th scope="col">Changes</th>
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
                        .map(([k, n]) => (
                          // Every status, with 0 where no site has it, so the columns read the same on every row.
                          <span key={k} className={n === 0 ? "status status-zero" : STATUS_CLASS[k]} style={{ marginRight: 4 }}>
                            {n} {SHORTLIST_STATUS[k].toLowerCase()}
                          </span>
                        ))}
                    </td>
                    <td className="small" data-testid="sl-row-changes">
                      {l.changesCheckedAt === null || l.changeCount === null ? (
                        <span className="muted">Not checked yet</span>
                      ) : l.changeCount > 0 ? (
                        <Link href={`/sites/shortlists/${l.id}?check=1`} className="status status-in_progress">
                          {l.changeCount} site{l.changeCount === 1 ? "" : "s"} changed
                        </Link>
                      ) : (
                        <span>No changes</span>
                      )}
                      {l.changesCheckedAt && <span className="muted"> · {ago(l.changesCheckedAt)}</span>}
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
      </SiShell>
    </>
  );
}
