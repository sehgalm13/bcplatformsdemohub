import Link from "next/link";
import { db } from "@/lib/db";
import { ensureSampleRoadmap, getPrimaryUse, roadmapView } from "@/lib/primary-use";
import { requirePresenter } from "@/lib/session";
import { createRoadmap } from "./actions";

export const dynamic = "force-dynamic";

/** Client integration roadmaps, a pointer to the sample, and a three-field start form. */
export default async function RoadmapsPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  await requirePresenter();
  const { error } = await searchParams;
  await ensureSampleRoadmap();
  const c = getPrimaryUse();
  const [roadmaps, accounts] = await Promise.all([
    db.integrationRoadmap.findMany({
      where: { demoKey: null },
      orderBy: { updatedAt: "desc" },
      include: { account: { select: { id: true, name: true } }, systems: { orderBy: { sort: "asc" } } },
    }),
    db.account.findMany({ orderBy: { name: "asc" }, select: { name: true } }),
  ]);
  return (
    <div className="eh pu" data-testid="roadmaps">
      <p className="eyebrow-hub">
        <Link href="/ehds">EHDS</Link> · <Link href="/ehds/primary-use">Primary use</Link> · Roadmap
      </p>
      <h1>Integration roadmaps</h1>
      <p className="eh-mode-strip eh-mode-sample" data-testid="sample-roadmap">
        <span>For a sales meeting, use the prefilled sample roadmap.</span>
        <Link href="/ehds/primary-use/sample" data-testid="open-sample-roadmap">
          Open the sample roadmap →
        </Link>
      </p>
      {error && <p className="issue-error">Please check the form: every field is required, and the sample&apos;s fictional account cannot be used.</p>}
      <section className="eh-mode-card eh-mode-client" data-testid="client-roadmaps">
        <p className="small muted">Client roadmaps, visible to signed-in BC Platforms staff only. Primary use is a roadmap offering.</p>
        {roadmaps.length ? (
          <table className="ev-table eh-list">
            <thead>
              <tr>
                <th scope="col">Client</th>
                <th scope="col">Setting</th>
                <th scope="col">Connected</th>
                <th scope="col">Packages</th>
                <th scope="col">Lead</th>
              </tr>
            </thead>
            <tbody>
              {roadmaps.map((r) => {
                const v = roadmapView(c, r);
                return (
                  <tr key={r.id} data-testid="roadmap-row">
                    <td>
                      <Link href={`/ehds/primary-use/roadmaps/${r.id}`}>{r.account.name}</Link>
                    </td>
                    <td>{c.settings.find((s) => s.id === r.setting)?.name}</td>
                    <td>
                      {v.counts.connected} of {v.counts.applicable}
                    </td>
                    <td>
                      {v.counts.packages}
                      {v.counts.done ? ` (${v.counts.done} done)` : ""}
                    </td>
                    <td>{r.lead}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : (
          <p className="muted">No client roadmaps yet.</p>
        )}
        <h2 className="eh-h2" id="new">
          Start a client roadmap
        </h2>
        <form action={createRoadmap} className="eh-form">
          <label>
            Client
            <input name="client" required maxLength={120} list="pu-accounts" placeholder="Existing account or a new name" />
            <datalist id="pu-accounts">
              {accounts
                .filter((a) => a.name !== c.sample.account)
                .map((a) => (
                  <option key={a.name} value={a.name} />
                ))}
            </datalist>
          </label>
          <label>
            Setting
            <select name="setting" defaultValue="hospital">
              {c.settings.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Lead
            <input name="lead" required maxLength={120} />
          </label>
          <button type="submit">Create roadmap</button>
        </form>
        <p className="small muted">The systems list starts from the setting&apos;s typical systems, every category not assessed yet. Edit it with the client.</p>
      </section>
    </div>
  );
}
