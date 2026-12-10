import Link from "next/link";
import { RegRef, RegRefs } from "@/components/ehds/RegRef";
import { fmtDate } from "@/components/ehds/RoadmapBoard";
import { CoverageMatrix } from "@/components/primary-use/CoverageMatrix";
import { excerptMap, getEhds } from "@/lib/ehds";
import { getPrimaryUse, sampleView } from "@/lib/primary-use";
import { requirePresenter } from "@/lib/session";

export const dynamic = "force-dynamic";

/** EHDS Primary use: a roadmap offering, with BC Platforms as systems integrator for hospitals and treatment centres. */
export default async function PrimaryUsePage() {
  await requirePresenter();
  const c = getPrimaryUse();
  const ehds = getEhds();
  const refs = excerptMap(ehds);
  const v = sampleView(c);
  const offering = ehds.programme.offerings.find((o) => o.id === "primary-use")!;
  const dates = [...new Set(c.categories.map((x) => x.due))].sort();
  return (
    <div className="eh pu" data-testid="primary-use">
      <p className="eyebrow-hub">
        <Link href="/ehds">EHDS</Link> · Roadmap
      </p>
      <h1>{offering.name}</h1>
      <p className="eh-draft">Roadmap offering: nothing on this page is available today.</p>
      <p className="eh-lead">{c.offering.summary}</p>
      <div className="small">
        What primary use means: <RegRef e={refs["ehds-def-primary-use"]} />
      </div>

      <div className="eh-paths" data-testid="primary-use-demos">
        <Link className="eh-mode-card eh-mode-client eh-path" href="/ehds/primary-use/sample" data-testid="demo-roadmap">
          <span className="eh-mode-kicker">Integration roadmap</span>
          <strong>Where each priority category stands, and the work to 2029 and 2031</strong>
          <span className="small">Open the sample hospital&apos;s roadmap, or start one with a client.</span>
        </Link>
        <Link className="eh-mode-card eh-mode-client eh-path" href="/ehds/primary-use/patient-summary" data-testid="demo-patient-summary">
          <span className="eh-mode-kicker">Patient summary service</span>
          <strong>One synthetic patient&apos;s records, assembled into a patient summary</strong>
          <span className="small">From a hospital&apos;s or a treatment centre&apos;s systems to the 18 sections of Annex I, checked and reviewed. Illustrative.</span>
        </Link>
      </div>
      <p className="small">
        <Link href="/ehds/primary-use/roadmaps">Client roadmaps →</Link>
      </p>

      <h2 className="eh-h2">The six priority categories</h2>
      <div className="muted">
        Annex I sets out what each category contains; Article 105 sets the dates: {dates.map((d) => fmtDate(d)).join(" and ")}.{" "}
        <RegRefs ids={[c.due_ref, "ehds-a14-1"]} map={refs} />
      </div>
      <div className="pu-cats" data-testid="primary-use-categories">
        {c.categories.map((x) => (
          <article key={x.id} className="pu-cat">
            <header>
              <h3 title={x.name}>{x.short}</h3>
              <span className="pu-due-chip">from {fmtDate(x.due)}</span>
            </header>
            <RegRefs ids={[x.annex]} map={refs} />
          </article>
        ))}
      </div>

      <div className="eh-two">
        <section>
          <h2 className="eh-h2">BC Platforms as systems integrator (planned)</h2>
          <ol className="pu-role">
            {c.offering.role.map((r) => (
              <li key={r.title}>
                <strong>{r.title}.</strong> {r.text}
              </li>
            ))}
          </ol>
        </section>
        <section>
          <h2 className="eh-h2">Planned packages</h2>
          <ol className="pu-role">
            {c.offering.packages.map((r) => (
              <li key={r.title}>
                <strong>{r.title}.</strong> {r.text}
              </li>
            ))}
          </ol>
        </section>
      </div>

      <section className="eh-sample">
        <div className="eh-fig-head">
          <h2 className="eh-h2">Sample coverage</h2>
          <span className="eh-sample-label">{c.sample.account}</span>
        </div>
        <CoverageMatrix coverage={v.coverage} systems={c.sample.systems.map((s) => ({ key: s.key, name: s.name }))} levels={c.levels} compact />
        <p className="small">
          <Link href="/ehds/primary-use/sample">Open the full roadmap →</Link>
        </p>
      </section>

      <section className="eh-limits">
        <h2 className="eh-h2">Not shown here</h2>
        <ul>
          {c.offering.not_shown.map((l) => (
            <li key={l}>{l}</li>
          ))}
        </ul>
        <div className="small">
          See <RegRef e={refs["ehds-a15-1"]} />
        </div>
      </section>
    </div>
  );
}
