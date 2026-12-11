import Link from "next/link";
import { PageBand } from "@/components/brand/PageBand";
import { db } from "@/lib/db";
import { requirePresenter } from "@/lib/session";
import { STATUS_LABEL } from "./status";

export const dynamic = "force-dynamic";


export default async function RequestsPage() {
  const me = await requirePresenter();
  const requests = await db.storylineRequest.findMany({ orderBy: { updatedAt: "desc" } });
  const mine = requests.filter((r) => r.createdBy === me);
  const others = requests.filter((r) => r.createdBy !== me && r.status !== "draft");

  const table = (rows: typeof requests, empty: string) => (
    <table>
      <thead>
        <tr>
          <th>Request</th>
          <th>Status</th>
          <th>By</th>
          <th>Updated</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.id} data-testid="request-row">
            <td>
              <Link href={`/requests/${r.id}`}>{r.title}</Link>
              {r.storylineId && (
                <div className="small">
                  <Link href={`/storylines/${r.storylineId}`}>Open storyline</Link>
                </div>
              )}
            </td>
            <td>
              <span className={`status status-${r.status}`}>{STATUS_LABEL[r.status] ?? r.status}</span>
            </td>
            <td className="muted">{r.createdBy}</td>
            <td className="muted">{r.updatedAt.toISOString().slice(0, 10)}</td>
          </tr>
        ))}
        {rows.length === 0 && (
          <tr>
            <td colSpan={4} className="muted">
              {empty}
            </td>
          </tr>
        )}
      </tbody>
    </table>
  );

  return (
    <>
      <PageBand
        eyebrow="Prepare"
        icon="requests"
        title="Storyline requests"
        actions={
          <Link className="btn" href="/requests/new">
            New storyline request
          </Link>
        }
      >
        The standard form for a new storyline. Fill it in, check the live preview, and submit. The request turns into a
        brief with a storyline skeleton, which becomes the slides, simulator question, run sheet and leave-behind.
      </PageBand>
      <div className="card">
        <h2>Your requests</h2>
        {table(mine, "You have no requests yet.")}
      </div>
      <div className="card">
        <h2>Submitted by others</h2>
        {table(others, "None yet.")}
      </div>
    </>
  );
}
