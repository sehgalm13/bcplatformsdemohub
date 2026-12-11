import Link from "next/link";
import { PuNav } from "@/components/primary-use/PuNav";
import { notFound } from "next/navigation";
import { RegRefs } from "@/components/ehds/RegRef";
import { gettingStarted, integrationMap, roadmapSummary, supplierView } from "@demo-hub/content";
import { GettingStarted, RoadmapSummaryBox } from "@/components/primary-use/RoadmapSummary";
import { CapabilityBoard } from "@/components/primary-use/CapabilityBoard";
import { CoverageMatrix } from "@/components/primary-use/CoverageMatrix";
import { IntegrationMap } from "@/components/primary-use/IntegrationMap";
import { SupplierTable } from "@/components/primary-use/SupplierTable";
import { RoadmapLanes, STATUS_LABEL } from "@/components/primary-use/RoadmapLanes";
import { excerptMap, getEhds } from "@/lib/ehds";
import { getPrimaryUse, glossaryFor, loadRoadmap, roadmapSystems, roadmapView } from "@/lib/primary-use";
import { Gloss } from "@/components/primary-use/Gloss";
import { requirePresenter } from "@/lib/session";
import { addSystem, removeSystem, setApplicable, setCapability, setProgress, updateRoadmap, updateSystem } from "../actions";

export const dynamic = "force-dynamic";

const TABS = [
  { id: "systems", label: "Systems" },
  { id: "coverage", label: "Coverage" },
  { id: "capabilities", label: "Capabilities" },
  { id: "map", label: "Integration map" },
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
  const supplierName = new Map(c.supplier_statuses.map((s) => [s.id, s.name]));
  const kindName = new Map(c.kinds.map((k) => [k.id, k.name]));
  const systems = roadmapSystems(r);
  const owners = Object.fromEntries(c.owners.map((o) => [o.id, o.name]));
  const g = glossaryFor(c, refs);

  return (
    <div className={`eh pu ${sample ? "eh-is-sample" : "eh-is-client"}`} data-testid="roadmap" data-mode={sample ? "sample" : "client"}>
      <PuNav />
      {!sample && (
        <div className="eh-mode-banner eh-mode-client" role="note" data-testid="mode-banner">
          <strong>Client roadmap.</strong>
          <span>Use this to plan the work with the client. Internal notes stay internal and are never in the report.</span>
        </div>
      )}
      <div className="eh-eng-head">
        <div>
          <h1 data-testid="roadmap-title">{sample ? "Sample roadmap for demos" : r.account.name}</h1>
          <p className="muted">
            Primary-use integration roadmap for a hospital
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

      <dl className="eh-facts pu-facts" data-testid="roadmap-facts">
        <div>
          <dt>
            {v.counts.connected}/{v.counts.applicable}
          </dt>
          <dd>priority categories connected for exchange</dd>
        </div>
        <div>
          <dt>
            {v.counts.capabilities.yes}/{v.counts.capabilities.total}
          </dt>
          <dd>capabilities in place</dd>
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
          <dt>{v.counts.notAssessed + v.counts.capabilities.notAssessed}</dt>
          <dd>categories and capabilities not assessed yet</dd>
        </div>
      </dl>

      {!sample && !gettingStarted(systems, v).complete && <GettingStarted steps={gettingStarted(systems, v).steps} base={`/ehds/primary-use/roadmaps/${r.id}`} />}
      <RoadmapSummaryBox summary={roadmapSummary(c, v, systems, v.notApplicable)} g={g} />
      {sample && c.sample.note && (
        <p className="pu-sample-note" data-testid="sample-note">
          <span className="pu-cell pu-cell-unknown" aria-hidden="true">
            ?
          </span>{" "}
          <span>
            <Gloss text={c.sample.note} g={g} />
          </span>
        </p>
      )}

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
            <Gloss text="A category is only as ready as the least ready system that holds it: its status is the lowest level. Not held: no system holds it." g={g} /> Dates
            are those in <RefText id={c.due_ref} refs={refs} />.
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

      {tab === "capabilities" && (
        <section data-testid="capabilities-tab">
          <h2 className="eh-h2">What the hospital&apos;s systems support</h2>
          <p className="muted">
            Beyond the six categories: what the systems will need to support for patients, health professionals and exchange. Each question describes
            practice; open the citation for the text. A &ldquo;No&rdquo; or &ldquo;Partly&rdquo; adds a work package to the roadmap.
          </p>
          <p className="pu-capsum" data-testid="capability-summary">
            <span className="pu-capchip pu-capchip-yes">Yes {v.counts.capabilities.yes}</span>
            <span className="pu-capchip pu-capchip-partly">Partly {v.counts.capabilities.partly}</span>
            <span className="pu-capchip pu-capchip-no">No {v.counts.capabilities.no}</span>
            <span className="pu-capchip pu-capchip-unknown">Not assessed {v.counts.capabilities.notAssessed}</span>
          </p>
          <CapabilityBoard
            items={v.capabilities}
            groups={c.capability_groups}
            owners={owners}
            refs={refs}
            showStatus
            g={g}
            control={
              sample
                ? undefined
                : (x) => (
                    <form action={setCapability} className="pu-capform" id={`cap-${x.id}`}>
                      <input type="hidden" name="id" value={r.id} />
                      <input type="hidden" name="capability" value={x.id} />
                      <label>
                        Status
                        <select name="level" defaultValue={x.level ?? ""} data-testid={`caplevel-${x.id}`}>
                          <option value="">Not assessed</option>
                          {c.capability_levels.map((l) => (
                            <option key={l.id} value={l.id}>
                              {l.name}
                            </option>
                          ))}
                        </select>
                      </label>
                      <details className="pu-notes" open={!!v.capabilityNotes[x.id]}>
                        <summary>
                          Internal note <span className="muted small">(never in the report)</span>
                        </summary>
                        <textarea name="note" defaultValue={v.capabilityNotes[x.id] ?? ""} maxLength={2000} rows={2} aria-label={`Internal note: ${x.title}`} />
                      </details>
                      <button type="submit" className="secondary" data-testid={`capsave-${x.id}`}>
                        Save
                      </button>
                    </form>
                  )
            }
          />
        </section>
      )}

      {tab === "map" && (
        <section data-testid="map-tab">
          <h2 className="eh-h2">Integration map</h2>
          <p className="muted">
            <Gloss
              text="How the hospital's systems would reach the national services through one integration layer: the national contact point for digital health, MyHealth@EU and the access service for patients. Dashed links are the work on the roadmap."
              g={g}
            />
          </p>
          <IntegrationMap map={integrationMap(c, systems, v.notApplicable, v.capabilityValues)} content={c} refs={refs} />
        </section>
      )}

      {tab === "roadmap" && (
        <section>
          <h2 className="eh-h2">Integration roadmap</h2>
          <p className="muted">
            <Gloss text="Work packages by due date, in the order the work happens." g={g} /> Owners are suggestions to agree with the client. No effort or cost is estimated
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
          <h3 className="eh-h3">By supplier</h3>
          <SupplierTable rows={supplierView(c, systems, v.notApplicable)} content={c} />
          <h3 className="eh-h3">Each system</h3>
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
