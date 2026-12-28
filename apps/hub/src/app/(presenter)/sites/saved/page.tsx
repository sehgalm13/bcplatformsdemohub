import type { Metadata } from "next";
import Link from "next/link";
import { SiShell } from "../SiShell";
import { AutoRefresh } from "@/components/feasibility/AutoRefresh";
import { kindOf, paramsOf, versionStatus, whereOf } from "@/lib/saved-search-model";
import { searchesOf } from "@/lib/saved-search";
import { requirePresenter } from "@/lib/session";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Saved searches · BC Platforms Demo Hub" };

/** The searches this person saved, and those shared with them. */
export default async function SavedSearchesPage({ searchParams }: { searchParams: Promise<{ deleted?: string }> }) {
  const me = await requirePresenter();
  const { deleted } = await searchParams;
  const list = await searchesOf(me);
  const running = list.some((s) => s.versions[0] && ["results", "summary"].includes(versionStatus(s.versions[0])));
  return (
    <SiShell
      mode="saved"
      name="Saved searches"
      testid="ss-band"
      intro={
        <p>
          Searches you saved, and those your teammates shared with you. Each keeps its settings, its results as they were that day, a summary written by Claude and the comments.
        </p>
      }
    >
      {running && <AutoRefresh />}
      {deleted && <p className="card ok">Saved search deleted.</p>}
      <section className="card">
        {list.length === 0 ? (
          <p data-testid="ss-empty">
            Nothing saved yet. Run a search in <Link href="/sites">Studies and sites</Link> or <Link href="/sites?mode=rwd&cat=all">Real-world data sources</Link>, then choose &quot;Save search&quot; beside it.
          </p>
        ) : (
          <div className="table-scroll">
            <table data-testid="ss-list">
              <thead>
                <tr>
                  <th scope="col">Search</th>
                  <th scope="col">Customer</th>
                  <th scope="col">Searched</th>
                  <th scope="col">Versions</th>
                  <th scope="col">Comments</th>
                  <th scope="col">Saved by</th>
                  <th scope="col">Last change</th>
                </tr>
              </thead>
              <tbody>
                {list.map((s) => {
                  const v = s.versions[0];
                  return (
                    <tr key={s.id} data-testid="ss-row">
                      <th scope="row">
                        <Link href={`/sites/saved/${s.id}`}>{s.title}</Link> {s.fresh && <span className="status status-in_progress">New</span>}
                      </th>
                      <td>{s.customer}</td>
                      <td>{v && whereOf(kindOf(paramsOf(v.query)))}</td>
                      <td>{v?.number ?? 0}</td>
                      <td>{s._count.comments}</td>
                      <td>{s.createdBy === me ? "You" : s.createdBy}</td>
                      <td className="si-nowrap">
                        {s.updatedAt.toISOString().slice(0, 10)}, {s.updatedBy === me ? "you" : s.updatedBy}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </SiShell>
  );
}
