import Link from "next/link";
import { notFound } from "next/navigation";
import { RegRefs } from "@/components/ehds/RegRef";
import { CoverageMatrix } from "@/components/primary-use/CoverageMatrix";
import { RoadmapLanes, STATUS_LABEL } from "@/components/primary-use/RoadmapLanes";
import { excerptMap, getEhds } from "@/lib/ehds";
import { getPrimaryUse, loadRoadmap, roadmapView } from "@/lib/primary-use";
import { requirePresenter } from "@/lib/session";
import { addSystem, removeSystem, setApplicable, setProgress, updateRoadmap, updateSystem } from "../actions";

export const dynamic = "force-dynamic";

const TABS = [
  { id: "systems", label: "Systems" },
  { id: "coverage", label: "Coverage" },
  { id: "roadmap", label: "Roadmap" },
] as const;

/** One primary-use integration roadmap: the client's systems, where each priority category stands, and the work to the Article 105 dates. */
export default async function RoadmapPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  await requirePresenter();
  const { id } = await params;
  const q = await searchParams;
  const r = await loadRoadmap(id);
  if (!r) notFound();
  const c = getPrimaryUse();
  const refs = excerptMap(getEhds());
  const v = roadmapView(c, r);
  const sample = !!r.demoKey;
  const tab = TABS.find((t) => t.id === q.tab)?.id ?? (sample ? "coverage" : "systems");
  const setting = c.settings.find((s) => s.id === r.setting);
  const supplierName = new Map(c.supplier_statuses.map((s) => [s.id, s.name]));
  const kindName = new Map(c.kinds.map((k) => [k.id, k.name]));

  return (
    <div className={`eh pu ${sample ? "eh-is-sample" : "eh-is-client"}`} data-testid="roadmap" data-mode={sample ? "sample" : "client"}>
      <p className="eyebrow-hub">
        <Link href="/ehds">EHDS</Link> · <Link href="/ehds/primary-use">Primary use</Link> · <span className="eh-st-roadmap-text">Roadmap</span>
        {!sample && (
          <>
            {" "}
            · <Link href="/ehds/primary-use/roadmaps">Integration roadmaps</Link>
          </>
        )}
      </p>
      {!sample && (
        <div className="eh-mode-banner eh-mode-client" role="note" data-testid="mode-banner">
          <strong>Client roadmap.</strong>
          <span>Primary use is a roadmap offering: use this to plan the work with the client. Internal notes stay internal and are never in the report.</span>
        </div>
      )}
      <div className="eh-eng-head">
        <div>
          <h1 data-testid="roadmap-title">{sample ? "Sample roadmap for demos" : r.account.name}</h1>
          <p className="muted">
            Primary-use integration roadmap · {setting?.name}
          </p>
        </div>
        <form action={updateRoadmap} className="eh-eng-form">
          <input type="hidden" name="id" value={r.id} />
          <fieldset disabled={sample} className="eh-eng-fields" data-testid="roadmap-header-form">
            <label>
              Lead
              <input name="lead" defaultValue={r.lead} maxLength={120} />
            </label>
            <button type="submit" className="secondary">
              Save
            </button>
          </fieldset>
        </form>
      </div>
      {q.saved && (
        <p className="ok" role="status">
          Saved.
        </p>
      )}
      {q.error && <p className="issue-error">{q.error === "sample" ? "The sample roadmap cannot be changed." : "That change was not saved: please check the values."}</p>}

      <dl className="eh-facts" data-testid="roadmap-facts">
        <div>
          <dt>
            {v.counts.connected}/{v.counts.applicable}
          </dt>
          <dd>priority categories connected for exchange</dd>
        </div>
        <div>
          <dt>{v.counts.packages}</dt>
          <dd>work packages to the Article 105 dates</dd>
        </div>
        <div>
          <dt>{v.counts.ledByBc}</dt>
          <dd>led by BC Platforms as integrator</dd>
        </div>
        <div>
          <dt>{v.counts.notAssessed}</dt>
          <dd>system and category pairs not assessed yet</dd>
        </div>
      </dl>

      <nav className="ct-tabs" aria-label="Roadmap">
        {TABS.map((t) => (
          <Link key={t.id} href={`/ehds/primary-use/roadmaps/${r.id}?tab=${t.id}`} aria-current={t.id === tab ? "page" : undefined} data-testid={`roadmap-tab-${t.id}`}>
            {t.label}
          </Link>
        ))}
        <Link href={`/ehds/primary-use/roadmaps/${r.id}/report`} data-testid="roadmap-tab-report">
          Report
        </Link>
      </nav>

      {tab === "coverage" && (
        <section>
          <h2 className="eh-h2">Where each priority category stands</h2>
          <p className="muted">
            A category is only as ready as the least ready system that holds it. Dates are those in <RefText id={c.due_ref} refs={refs} />.
          </p>
          <CoverageMatrix coverage={v.coverage} systems={r.systems.map((s) => ({ key: s.key, name: s.name }))} levels={c.levels} />
          <h3 className="eh-h3">What the levels mean</h3>
          <ol className="pu-levels" start={0}>
            {c.levels.map((l) => (
              <li key={l.level}>
                <strong>{l.name}.</strong> {l.text}
              </li>
            ))}
          </ol>
        </section>
      )}

      {tab === "roadmap" && (
        <section>
          <h2 className="eh-h2">Integration roadmap</h2>
          <p className="muted">
            Work packages by due date, in the order the work happens. Owners are suggestions to agree with the client. No effort or cost is estimated
            here.
          </p>
          <StepKey content={c} refs={refs} />
          <RoadmapLanes
            lanes={v.lanes}
            content={c}
            refs={refs}
            action={
              sample
                ? undefined
                : (p) => (
                    <form action={setProgress} className="pu-progress">
                      <input type="hidden" name="id" value={r.id} />
                      <input type="hidden" name="key" value={p.key} />
                      {(["todo", "in-progress", "done"] as const).map((s) => (
                        <button key={s} type="submit" name="status" value={s} className="secondary" aria-pressed={p.status === s} data-testid={`progress-${p.key}-${s}`}>
                          {STATUS_LABEL[s]}
                        </button>
                      ))}
                    </form>
                  )
            }
          />
        </section>
      )}

      {tab === "systems" && (
        <section data-testid="systems-tab">
          <h2 className="eh-h2">Systems</h2>
          <p className="muted">
            Each system that holds priority-category data, its supplier and, per category, where it stands. &ldquo;Not assessed&rdquo; until someone has
            checked.
          </p>
          {sample ? (
            <table className="ev-table pu-systems-ro">
              <thead>
                <tr>
                  <th scope="col">System</th>
                  <th scope="col">Supplier</th>
                  <th scope="col">EHDS plans</th>
                  <th scope="col">Categories held</th>
                </tr>
              </thead>
              <tbody>
                {r.systems.map((s) => {
                  const lv = (s.levels ?? {}) as Record<string, number | null>;
                  return (
                    <tr key={s.id}>
                      <td>
                        {s.name}
                        <span className="small muted"> · {kindName.get(s.kind)}</span>
                      </td>
                      <td>{s.supplier}</td>
                      <td>{supplierName.get(s.supplierStatus as never)}</td>
                      <td>
                        {Object.entries(lv)
                          .map(([k, l]) => `${c.categories.find((x) => x.id === k)?.short}: ${l === null ? "not assessed" : l}`)
                          .join(" · ")}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          ) : (
            <>
              <form action={setApplicable} className="pu-applies" data-testid="applies-form">
                <input type="hidden" name="id" value={r.id} />
                <span className="small">Categories that apply to this client:</span>
                {c.categories.map((x) => (
                  <label key={x.id} className="pu-check">
                    <input type="checkbox" name={`applies_${x.id}`} defaultChecked={!v.notApplicable.includes(x.id)} /> {x.short}
                  </label>
                ))}
                <button type="submit" className="secondary">
                  Save
                </button>
              </form>
              <div className="pu-system-list">
                {r.systems.map((s) => {
                  const lv = (s.levels ?? {}) as Record<string, number | null>;
                  return (
                    <article key={s.id} id={`sys-${s.id}`} className="pu-system" data-testid={`system-${s.key}`}>
                      <form action={updateSystem}>
                        <input type="hidden" name="id" value={r.id} />
                        <input type="hidden" name="systemId" value={s.id} />
                        <div className="pu-system-head">
                          <label>
                            System
                            <input name="name" defaultValue={s.name} maxLength={120} required />
                          </label>
                          <label>
                            Supplier
                            <input name="supplier" defaultValue={s.supplier} maxLength={120} />
                          </label>
                          <label>
                            Supplier&apos;s EHDS plans
                            <select name="supplierStatus" defaultValue={s.supplierStatus}>
                              {c.supplier_statuses.map((x) => (
                                <option key={x.id} value={x.id}>
                                  {x.name}
                                </option>
                              ))}
                            </select>
                          </label>
                          {kindName.get(s.kind) !== s.name && <span className="small muted">{kindName.get(s.kind)}</span>}
                        </div>
                        <div className="pu-system-levels">
                          {c.categories.map((x) => (
                            <label key={x.id} className={v.notApplicable.includes(x.id) ? "pu-na" : ""}>
                              {x.short}
                              <select name={`lv_${x.id}`} defaultValue={x.id in lv ? (lv[x.id] === null ? "na" : String(lv[x.id])) : ""} data-testid={`level-${s.key}-${x.id}`}>
                                <option value="">Not held</option>
                                <option value="na">Not assessed</option>
                                {c.levels.map((l) => (
                                  <option key={l.level} value={l.level}>
                                    {l.level} {l.name}
                                  </option>
                                ))}
                              </select>
                            </label>
                          ))}
                        </div>
                        <details className="pu-notes" open={!!s.notes}>
                          <summary>
                            Internal notes <span className="muted small">(never in the report)</span>
                          </summary>
                          <textarea name="notes" defaultValue={s.notes} maxLength={2000} rows={2} aria-label="Internal notes" />
                        </details>
                        <div className="pu-system-actions">
                          <button type="submit" data-testid={`save-${s.key}`}>
                            Save system
                          </button>
                        </div>
                      </form>
                      <form action={removeSystem} className="pu-remove">
                        <input type="hidden" name="id" value={r.id} />
                        <input type="hidden" name="systemId" value={s.id} />
                        <button type="submit" className="secondary">
                          Remove
                        </button>
                      </form>
                    </article>
                  );
                })}
              </div>
              <form action={addSystem} className="pu-add" data-testid="add-system">
                <input type="hidden" name="id" value={r.id} />
                <label>
                  Add a system
                  <select name="kind" defaultValue="other">
                    {c.kinds.map((k) => (
                      <option key={k.id} value={k.id}>
                        {k.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Name <span className="muted small">(optional)</span>
                  <input name="name" maxLength={120} />
                </label>
                <button type="submit" className="secondary">
                  Add system
                </button>
              </form>
            </>
          )}
        </section>
      )}
    </div>
  );
}

function StepKey({ content, refs }: { content: ReturnType<typeof getPrimaryUse>; refs: Parameters<typeof RegRefs>[0]["map"] }) {
  const owner = new Map(content.owners.map((o) => [o.id, o.name]));
  return (
    <details className="pu-key" data-testid="step-key">
      <summary>What each step means, and who leads it</summary>
      <dl>
        {content.steps.map((s) => (
          <div key={s.id} className={`pu-step-${s.id}`}>
            <dt>{s.title}</dt>
            <dd>
              {s.text} <span className="muted">Led by {owner.get(s.owners[0])}, with {s.owners.slice(1).map((o) => owner.get(o)).join(", ")}.</span>{" "}
              <RegRefs ids={s.refs} map={refs} />
            </dd>
          </div>
        ))}
      </dl>
    </details>
  );
}

function RefText({ id, refs }: { id: string; refs: Record<string, { ref: string }> }) {
  return <>{refs[id]?.ref ?? id}</>;
}
