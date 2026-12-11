import Link from "next/link";
import { PuNav } from "@/components/primary-use/PuNav";
import { RegRef, RegRefs } from "@/components/ehds/RegRef";
import { fmtDate } from "@/components/ehds/RoadmapBoard";
import { roadmapSummary, sampleSystems } from "@demo-hub/content";
import { CapabilityBoard } from "@/components/primary-use/CapabilityBoard";
import { RoadmapSummaryBox } from "@/components/primary-use/RoadmapSummary";
import {
  CoverageMatrix,
  LevelCell,
} from "@/components/primary-use/CoverageMatrix";
import { PuTimeline } from "@/components/primary-use/Timeline";
import { excerptMap, getEhds } from "@/lib/ehds";
import {
  annexDescription,
  getPrimaryUse,
  glossaryFor,
  sampleView,
} from "@/lib/primary-use";
import { Gloss } from "@/components/primary-use/Gloss";
import { requirePresenter } from "@/lib/session";

export const dynamic = "force-dynamic";

const TABS = [
  { id: "overview", label: "At a glance" },
  { id: "needs", label: "What hospitals will need" },
  { id: "work", label: "How we would work" },
  { id: "presenters", label: "For presenters" },
] as const;

/** EHDS Primary use: a roadmap offering, with BC Platforms as systems integrator for hospitals. */
export default async function PrimaryUsePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string>>;
}) {
  await requirePresenter();
  const q = await searchParams;
  const tab = TABS.find((t) => t.id === q.tab)?.id ?? "overview";
  const c = getPrimaryUse();
  const ehds = getEhds();
  const refs = excerptMap(ehds);
  const v = sampleView(c);
  const offering = ehds.programme.offerings.find(
    (o) => o.id === "primary-use",
  )!;
  const readiness = ehds.model.domains.find((d) => d.id === "primary-use");
  const kindName = new Map(c.kinds.map((k) => [k.id, k.name]));
  const owners = Object.fromEntries(c.owners.map((o) => [o.id, o.name]));
  const today = new Date().toISOString().slice(0, 10);
  const g = glossaryFor(c, refs);

  return (
    <div className="eh pu" data-testid="primary-use">
      <PuNav />
      <h1>{offering.name}</h1>
      <p className="eh-draft">
        Planned offering (roadmap): nothing on this page is available today.
      </p>
      <nav
        className="ct-tabs pu-offering-tabs"
        aria-label="Primary use offering"
      >
        {TABS.map((t) => (
          <Link
            key={t.id}
            href={
              t.id === "overview"
                ? "/ehds/primary-use"
                : `/ehds/primary-use?tab=${t.id}`
            }
            aria-current={t.id === tab ? "page" : undefined}
            data-testid={`offering-tab-${t.id}`}
          >
            {t.label}
          </Link>
        ))}
      </nav>

      {tab === "overview" && (
        <>
          <section
            className="pu-brief"
            data-testid="pu-brief"
            aria-label="In 30 seconds"
          >
            <p className="pu-summary-kicker">In 30 seconds</p>
            <dl>
              {c.offering.in_brief.map((b) => (
                <div key={b.title}>
                  <dt>{b.title}</dt>
                  <dd>
                    <Gloss text={b.text} g={g} />
                  </dd>
                </div>
              ))}
            </dl>
          </section>
          <div className="small">
            What primary use means: <RegRef e={refs["ehds-def-primary-use"]} />{" "}
            · The six priority categories: <RegRef e={refs["ehds-a14-1"]} />
          </div>

          <div className="eh-paths pu-paths" data-testid="primary-use-demos">
            <Link
              className="eh-mode-card eh-mode-client eh-path"
              href="/ehds/primary-use/sample"
              data-testid="demo-roadmap"
            >
              <span className="eh-mode-kicker">Integration roadmap</span>
              <strong>
                Where each category and capability stands, and the work to 2029
                and 2031
              </strong>
              <span className="small">
                Open the fictional example hospital&apos;s roadmap, or start one
                with a client.
              </span>
            </Link>
            <Link
              className="eh-mode-card eh-mode-client eh-path"
              href="/ehds/primary-use/patient-summary"
              data-testid="demo-patient-summary"
            >
              <span className="eh-mode-kicker">Patient summary service</span>
              <strong>
                One synthetic patient&apos;s records, assembled into a patient
                summary
              </strong>
              <span className="small">
                From a hospital&apos;s systems to the 18 sections of Annex I,
                checked and reviewed. Illustrative.
              </span>
            </Link>
            <Link
              className="eh-mode-card eh-mode-client eh-path"
              href={`/ehds/primary-use/categories/${c.categories[1].id}`}
              data-testid="demo-categories"
            >
              <span className="eh-mode-kicker">The other five categories</span>
              <strong>
                Prescriptions, dispensations, imaging, test results and
                discharge reports
              </strong>
              <span className="small">
                What each holds, where it sits in a hospital and the work to
                make it exchangeable.
              </span>
            </Link>
          </div>

          <section id="timeline" className="pu-section">
            <h2 className="eh-h2">Timeline</h2>
            <p className="muted">
              The dates that shape a hospital&apos;s plan. Each date opens the
              text it comes from.
            </p>
            <PuTimeline items={c.timeline} refs={refs} today={today} g={g} />
          </section>

          <section id="categories" className="pu-section">
            <h2 className="eh-h2">The six priority categories</h2>
            <p className="muted">
              Annex I sets out what each category contains; Article 105 sets the
              dates. Where each one usually sits in a hospital, and where the
              fictional example hospital stands today.
            </p>
            <div className="pu-cats" data-testid="primary-use-categories">
              {c.categories.map((x) => {
                const cov = v.coverage.find((k) => k.id === x.id)!;
                return (
                  <article
                    key={x.id}
                    className="pu-cat"
                    data-testid={`category-${x.id}`}
                  >
                    <header>
                      <h3 title={x.name}>{x.short}</h3>
                      <span className="pu-due-chip">from {fmtDate(x.due)}</span>
                    </header>
                    <blockquote className="pu-annex">
                      {annexDescription(refs[x.annex]?.text ?? "")}
                    </blockquote>
                    <RegRefs ids={[x.annex]} map={refs} />
                    <p className="small">
                      <span className="muted">Usually held in:</span>{" "}
                      {x.systems.map((k) => kindName.get(k)).join(", ")}
                    </p>
                    <p className="small pu-cat-status">
                      <span className="muted">Example hospital:</span>{" "}
                      <LevelCell level={cov.status} levels={c.levels} />
                    </p>
                    <Link
                      className="pu-cat-open"
                      href={`/ehds/primary-use/categories/${x.id}`}
                    >
                      Open{" "}
                      {x.short.toLowerCase().startsWith("e-")
                        ? x.short
                        : x.short.toLowerCase()}{" "}
                      →
                    </Link>
                  </article>
                );
              })}
            </div>
          </section>

          <section id="coverage" className="eh-sample pu-section">
            <div className="eh-fig-head">
              <h2 className="eh-h2">Sample coverage</h2>
              <span className="eh-sample-label">{c.sample.account}</span>
            </div>
            <RoadmapSummaryBox
              summary={roadmapSummary(c, v, sampleSystems(c))}
              compact
            />
            <CoverageMatrix
              coverage={v.coverage}
              systems={c.sample.systems.map((s) => ({
                key: s.key,
                name: s.name,
              }))}
              levels={c.levels}
              compact
            />
            <p className="small">
              {v.counts.packages} work packages, {v.counts.capabilities.yes} of{" "}
              {v.counts.capabilities.total} capabilities in place.{" "}
              <Link href="/ehds/primary-use/sample">
                Open the full roadmap →
              </Link>
            </p>
          </section>
        </>
      )}

      {tab === "needs" && (
        <section id="capabilities" className="pu-section">
          <h2 className="eh-h2">
            What the hospital&apos;s systems will need to support
          </h2>
          <p className="muted">
            Beyond the six categories, the primary-use articles give patients
            and health professionals rights that a hospital&apos;s systems take
            part in. Each question describes practice; open the citation for the
            text itself.
          </p>
          <CapabilityBoard
            items={v.capabilities}
            groups={c.capability_groups}
            owners={owners}
            refs={refs}
          />
        </section>
      )}

      {tab === "work" && (
        <>
          <p className="eh-lead">
            <Gloss text={c.offering.summary} g={g} />
          </p>
          <section id="engagement" className="pu-section">
            <h2 className="eh-h2">How we would work (planned)</h2>
            <p className="muted">
              BC Platforms as systems integrator, phase by phase. Effort and
              timelines are agreed per hospital.
            </p>
            <ol className="pu-phases" data-testid="pu-phases">
              {c.phases.map((p, i) => (
                <li
                  key={p.id}
                  className="pu-phase"
                  data-testid={`phase-${p.id}`}
                >
                  <header>
                    <span className="pu-phase-n">{i + 1}</span>
                    <div>
                      <h3>{p.title}</h3>
                      <p>
                      <Gloss text={p.text} g={g} />
                    </p>
                    </div>
                  </header>
                  <div className="pu-phase-body">
                    <div>
                      <h4>Activities</h4>
                      <ul>
                        {p.activities.map((a) => (
                          <li key={a}>{a}</li>
                        ))}
                      </ul>
                    </div>
                    <div>
                      <h4>Deliverables</h4>
                      <ul>
                        {p.deliverables.map((a) => (
                          <li key={a}>{a}</li>
                        ))}
                      </ul>
                    </div>
                    <dl className="pu-phase-roles">
                      <dt>BC Platforms</dt>
                      <dd>{p.roles.bc}</dd>
                      <dt>Hospital</dt>
                      <dd>{p.roles.client}</dd>
                      <dt>Supplier</dt>
                      <dd>{p.roles.supplier}</dd>
                    </dl>
                  </div>
                  <p className="small pu-phase-done">
                    <strong>Done when:</strong> {p.done_when}
                  </p>
                </li>
              ))}
            </ol>
            <h3 className="eh-h3">Planned packages</h3>
            <ol className="pu-role">
              {c.offering.packages.map((r) => (
                <li key={r.title}>
                  <strong>{r.title}.</strong> {r.text}
                </li>
              ))}
            </ol>
          </section>

          <section id="start" className="pu-section">
            <h2 className="eh-h2">Where to start</h2>
            <div className="eh-two">
              <div>
                <h3 className="eh-h3">
                  From the EHDS Readiness Assessment (available today)
                </h3>
                <p>
                  The assessment&apos;s {readiness?.name ?? "primary-use"}{" "}
                  domain asks these questions. Its answers are the starting
                  point for an integration roadmap.
                </p>
                <ul data-testid="pu-readiness-questions">
                  {readiness?.questions.map((q) => (
                    <li key={q.id}>{q.text}</li>
                  ))}
                </ul>
                <p className="small">
                  <Link href="/ehds/readiness">
                    See the EHDS Readiness Assessment →
                  </Link>
                </p>
              </div>
              <div>
                <h3 className="eh-h3">Straight to an integration roadmap</h3>
                <p>
                  Start a roadmap for a hospital: its systems, where each
                  category and capability stands, and the work to the dates.
                </p>
                <p className="small">
                  <Link href="/ehds/primary-use/roadmaps#new">
                    Start a client roadmap →
                  </Link>
                </p>
              </div>
            </div>
          </section>
        </>
      )}

      {tab === "presenters" && (
        <>
          <section id="questions" className="pu-section">
            <h2 className="eh-h2">Questions presenters are asked</h2>
            <dl className="pu-faq" data-testid="pu-faq">
              {c.faq.map((f) => (
                <div key={f.q}>
                  <dt>{f.q}</dt>
                  <dd>
                    {f.a} <RegRefs ids={f.refs} map={refs} />
                  </dd>
                </div>
              ))}
            </dl>
          </section>

          <section className="pu-section" data-testid="pu-glossary">
            <h2 className="eh-h2">Terms used here</h2>
            <p className="muted">
              The same explanations appear on hover wherever a term is
              underlined with dots. Terms from the Regulation are quoted
              verbatim.
            </p>
            <dl className="pu-faq">
              {c.glossary.map((t) => (
                <div key={t.term}>
                  <dt>{t.term}</dt>
                  <dd>
                    {t.quote ? <>&ldquo;{t.quote}&rdquo; </> : t.text}{" "}
                    {t.ref && <RegRef e={refs[t.ref]} />}
                  </dd>
                </div>
              ))}
            </dl>
          </section>

          <section className="eh-limits pu-section">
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
        </>
      )}
    </div>
  );
}
