import Link from "next/link";
import { notFound } from "next/navigation";
import { RegRef, RegRefs } from "@/components/ehds/RegRef";
import { fmtDate } from "@/components/ehds/RoadmapBoard";
import { LevelCell } from "@/components/primary-use/CoverageMatrix";
import { RoadmapLanes } from "@/components/primary-use/RoadmapLanes";
import { excerptMap, getEhds } from "@/lib/ehds";
import { getPrimaryUse, sampleView } from "@/lib/primary-use";
import { requirePresenter } from "@/lib/session";

export const dynamic = "force-dynamic";

/** One priority category: the Annex I text, where it sits in a hospital, the work to exchange it, and the example hospital. */
export default async function CategoryPage({ params }: { params: Promise<{ id: string }> }) {
  await requirePresenter();
  const { id } = await params;
  const c = getPrimaryUse();
  const x = c.categories.find((k) => k.id === id);
  if (!x) notFound();
  const refs = excerptMap(getEhds());
  const v = sampleView(c);
  const cov = v.coverage.find((k) => k.id === x.id)!;
  const lanes = v.lanes
    .map((l) => ({ due: l.due, packages: l.packages.filter((p) => p.categories.includes(x.id)) }))
    .filter((l) => l.packages.length);
  const kinds = x.systems.map((k) => c.kinds.find((y) => y.id === k)!);
  const owner = new Map(c.owners.map((o) => [o.id, o.name]));
  const ladder = c.steps.filter((s) => s.from !== undefined);
  const i = c.categories.indexOf(x);
  const prev = c.categories[i - 1];
  const next = c.categories[i + 1];
  const annex = refs[x.annex];

  return (
    <div className="eh pu pu-category" data-testid="pu-category" data-category={x.id}>
      <p className="eyebrow-hub">
        <Link href="/ehds">EHDS</Link> · <Link href="/ehds/primary-use">Primary use</Link> · <span className="eh-st-roadmap-text">Roadmap</span>
      </p>
      <nav className="pu-cat-tabs" aria-label="Priority categories">
        {c.categories.map((k) => (
          <Link key={k.id} href={`/ehds/primary-use/categories/${k.id}`} aria-current={k.id === x.id ? "page" : undefined}>
            {k.short}
          </Link>
        ))}
      </nav>
      <h1 data-testid="category-title">{x.name}</h1>
      <div className="pu-cat-sub">
        <span className="pu-due-chip">from {fmtDate(x.due)}</span> <RegRefs ids={[c.due_ref, "ehds-a14-1"]} map={refs} />
      </div>
      <p className="eh-draft">Primary use is a roadmap offering: nothing on this page is available today.</p>

      <section className="pu-section">
        <h2 className="eh-h2">What Annex I says</h2>
        <blockquote className="pu-annex pu-annex-full" data-testid="category-annex">
          {annex?.text}
        </blockquote>
        <div className="small muted">
          Verbatim from <RegRef e={annex} />. The datasets and codes for exchange are set by implementing acts: <RegRef e={refs["ehds-a15-1"]} />
        </div>
      </section>

      <div className="eh-two pu-section">
        <section>
          <h2 className="eh-h2">Where it usually sits in a hospital</h2>
          <ul className="pu-kinds">
            {kinds.map((k) => (
              <li key={k.id}>
                <strong>{k.name}</strong>
                {k.categories.length > 1 && (
                  <span className="small muted">
                    {" "}
                    · also holds {k.categories.filter((y) => y !== x.id).map((y) => c.categories.find((z) => z.id === y)!.short).join(", ")}
                  </span>
                )}
              </li>
            ))}
          </ul>
        </section>
        <section>
          <h2 className="eh-h2">What it typically carries</h2>
          <ul>
            {x.contents.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ul>
          <p className="small muted">Illustrative: our plain list, not the exchange format&apos;s dataset.</p>
        </section>
      </div>

      <section className="pu-section">
        <h2 className="eh-h2">From local record to exchange</h2>
        <p className="muted">Each system that holds this category moves up the same ladder. What each step delivers, and when it is done:</p>
        <ol className="pu-ladder" data-testid="category-ladder">
          {ladder.map((s) => (
            <li key={s.id} className={`pu-ladder-step pu-step-${s.id}`}>
              <div className="pu-ladder-levels">
                <LevelCell level={s.from!} levels={c.levels} small /> → <LevelCell level={s.from! + 1} levels={c.levels} small />
              </div>
              <div>
                <h3>{s.title}</h3>
                <p>{s.text}</p>
                <div className="small">
                  <strong>Delivers:</strong>
                  <ul className="pu-ladder-deliv">
                    {s.deliverables.map((d) => (
                      <li key={d}>{d}</li>
                    ))}
                  </ul>
                </div>
                <p className="small">
                  <strong>Done when:</strong> {s.done_when}
                </p>
                <div className="small muted">
                  Lead: {owner.get(s.owners[0])}
                  {s.owners.length > 1 ? `, with ${s.owners.slice(1).map((o) => owner.get(o)).join(", ")}` : ""} <RegRefs ids={s.refs} map={refs} />
                </div>
              </div>
            </li>
          ))}
        </ol>
      </section>

      {x.example === "patient-summary" && (
        <section className="pu-section pu-example-callout" data-testid="category-example-link">
          <h2 className="eh-h2">See it on a synthetic patient</h2>
          <p>
            The patient summary walkthrough takes one synthetic patient&apos;s records from a hospital&apos;s systems to the 18 sections of Annex I,
            checked and reviewed.
          </p>
          <p>
            <Link className="btn" href="/ehds/primary-use/patient-summary">
              Open the patient summary walkthrough
            </Link>
          </p>
        </section>
      )}

      <section className="eh-sample pu-section" data-testid="category-sample">
        <div className="eh-fig-head">
          <h2 className="eh-h2">In the example hospital</h2>
          <span className="eh-sample-label">{c.sample.account}</span>
        </div>
        <table className="ev-table pu-cat-holders">
          <thead>
            <tr>
              <th scope="col">System</th>
              <th scope="col">Level</th>
            </tr>
          </thead>
          <tbody>
            {cov.holders.map((h) => (
              <tr key={h.key}>
                <td>{h.name}</td>
                <td>
                  <LevelCell level={h.level} levels={c.levels} />
                </td>
              </tr>
            ))}
            {!cov.holders.length && (
              <tr>
                <td colSpan={2} className="muted">
                  No system holds this category yet.
                </td>
              </tr>
            )}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">Status (lowest)</th>
              <td>
                <LevelCell level={cov.status} levels={c.levels} />
                {cov.notAssessed > 0 && <span className="pu-flag"> · {cov.notAssessed} not assessed</span>}
              </td>
            </tr>
          </tfoot>
        </table>
        <h3 className="eh-h3">Work for this category</h3>
        <RoadmapLanes lanes={lanes} content={c} refs={refs} compact />
        <p className="small">
          <Link href="/ehds/primary-use/sample">Open the full roadmap →</Link>
        </p>
      </section>

      <nav className="pu-prevnext">
        {prev ? <Link href={`/ehds/primary-use/categories/${prev.id}`}>← {prev.short}</Link> : <span />}
        {next ? <Link href={`/ehds/primary-use/categories/${next.id}`}>{next.short} →</Link> : <Link href="/ehds/primary-use">Back to Primary use →</Link>}
      </nav>
    </div>
  );
}
