import Link from "next/link";
import { PageBand } from "@/components/brand/PageBand";
import { db } from "@/lib/db";
import { requirePresenter } from "@/lib/session";
import { createAccount } from "./actions";

export const dynamic = "force-dynamic";

export default async function AccountsPage() {
  await requirePresenter();
  const accounts = await db.account.findMany({
    orderBy: { createdAt: "desc" },
    include: { _count: { select: { pages: true, notes: true } } },
  });

  return (
    <>
      <PageBand eyebrow="Prepare" icon="accounts" title="Account pages">
        Private leave-behind pages for prospects, each shared through an unguessable link that expires.
      </PageBand>
      <div className="card">
        <form action={createAccount} className="inline">
          <label>
            Prospect name
            <input name="name" required placeholder="Prospect organisation" />
          </label>
          <button type="submit">Create account</button>
        </form>
      </div>
      <div className="card">
        <table>
          <thead>
            <tr>
              <th>Account</th>
              <th>Pages</th>
              <th>Meeting notes</th>
              <th>Created by</th>
            </tr>
          </thead>
          <tbody>
            {accounts.map((a) => (
              <tr key={a.id}>
                <td>
                  <Link href={`/accounts/${a.id}`}>{a.name}</Link>
                </td>
                <td>{a._count.pages}</td>
                <td>{a._count.notes}</td>
                <td className="muted">{a.createdBy}</td>
              </tr>
            ))}
            {accounts.length === 0 && (
              <tr>
                <td colSpan={4} className="muted">
                  No accounts yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </>
  );
}
