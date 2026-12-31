import Link from "next/link";
import { PuNav } from "@/components/primary-use/PuNav";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { RegRef, RegRefs } from "@/components/ehds/RegRef";
import { fmtDate } from "@/components/ehds/RoadmapBoard";
import { CategoryExample } from "@/components/primary-use/CategoryExample";
import { LevelCell } from "@/components/primary-use/CoverageMatrix";
import { IndicationPicker } from "@/components/primary-use/IndicationPicker";
import { RoadmapLanes } from "@/components/primary-use/RoadmapLanes";
import { excerptMap, getEhds } from "@/lib/ehds";
import { detailedChoices } from "@/lib/detailed-patients";
import { categoryFor, pagePatient } from "@/lib/patient-summary";
import { getPrimaryUse, glossaryFor, sampleView } from "@/lib/primary-use";
import { Gloss } from "@/components/primary-use/Gloss";
import { SimulatorError } from "@/lib/simulator";
import { requirePresenter } from "@/lib/session";

export const dynamic = "force-dynamic";

/** One priority category: the Annex I text, where it sits in a hospital, the work to exchange it, and the example hospital. */
export default async function CategoryPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  await requirePresenter();
  const { id } = await params;
  const q = await searchParams;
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
  const g = glossaryFor(c, refs);
  // The same synthetic patient as the patient summary walkthrough, in this category.
  let example: Awaited<ReturnType<typeof categoryFor>> | null = null;
  const choices = x.example === "patient-summary" ? { areas: [] } : await detailedChoices();
  let missing = false;
  // The patient chosen here goes along to every other category and to the summary.
  const who = q.patient ? `?patient=${encodeURIComponent(q.patient)}` : q.indication ? `?indication=${encodeURIComponent(q.indication)}` : "";
  if (x.example !== "patient-summary") {
    try {
      example = await categoryFor(x.example, c.examples, q.indication ?? null, await pagePatient(q));
    } catch (e) {
      if (!(e instanceof SimulatorError)) throw e;
      missing = true;
    }
  }

  return (
    <div className="eh pu pu-category" data-testid="pu-category" data-category={x.id}>
      <PuNav />
      <nav className="pu-cat-tabs" aria-label="Priority categories">
        {c.categories.map((k) => (
          <Link key={k.id} href={`/ehds/primary-use/categories/${k.id}${who}`} aria-current={k.id === x.id ? "page" : undefined}>
            {k.short}
          </Link>
        ))}
      </nav>
      <h1 data-testid="category-title">{x.name}</h1>
      <div className="pu-cat-sub">
        <span className="pu-due-chip">from {fmtDate(x.due)}</span> <RegRefs ids={[c.due_ref, "ehds-a14-1"]} map={refs} />
      </div>
      <p className="eh-draft">Primary use is a planned offering (roadmap): nothing on this page is available today.</p>

      <section className="pu-section">
        <h2 className="eh-h2">What Annex I says</h2>
        <blockquote className="pu-annex pu-annex-full" data-testid="category-annex">
          {annex?.text}
        </blockquote>
        <div className="small muted">
          Verbatim from <RegRef e={annex} />. The datasets and codes for exchange are set by implementing acts: <RegRef e={refs["ehds-a15-1"]} />
        </div>
      </section>

      {example && (
        <section className="pu-section" data-testid="category-example-section">
          <div className="pu-cx-head">
            <h2 className="eh-h2">On a synthetic patient</h2>
            <Suspense>
              <IndicationPicker value={example.indication.id} options={example.indications} choices={choices} detailed={example.detailed} />
            </Suspense>
          </div>
          <p className="small muted">{c.examples.framing}</p>
          <p className="small">
            {example.x.patient.pseudonym} at {example.x.patient.site}.{" "}
            <Link href={`/ehds/primary-use/patient-summary?${example.detailed ? `patient=${example.detailed.key}` : `indication=${example.indication.id}`}`}>The same patient&apos;s summary →</Link>
          </p>
          <CategoryExample x={example.x} />
        </section>
      )}
      {missing && <p className="issue-error">The synthetic extract is missing. Run: pnpm data:generate</p>}

      {x.example === "patient-summary" && (
        <section className="pu-section pu-example-callout" data-testid="category-example-link">
          <h2 className="eh-h2">See it on a synthetic patient</h2>
          <p>
            The patient summary walkthrough takes one synthetic patient&apos;s records from a hospital&apos;s systems to the 18 sections of Annex I,
            checked and reviewed.
          </p>
          <p>
            <Link className="btn" href={`/ehds/primary-use/patient-summary${who}`}>
              Open the patient summary walkthrough
            </Link>
          </p>
        </section>
      )}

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
                <p>
                  <Gloss text={s.text} g={g} />
                </p>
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
        {prev ? <Link href={`/ehds/primary-use/categories/${prev.id}${who}`}>← {prev.short}</Link> : <span />}
        {next ? <Link href={`/ehds/primary-use/categories/${next.id}${who}`}>{next.short} →</Link> : <Link href="/ehds/primary-use">Back to Primary use →</Link>}
      </nav>
    </div>
  );
}
