import Link from "next/link";
import { PageBand } from "@/components/brand/PageBand";
import { ReadinessProfile } from "@/components/ehds/ReadinessProfile";
import { RegRef, RegRefs } from "@/components/ehds/RegRef";
import { RoadmapBoard, fmtDate } from "@/components/ehds/RoadmapBoard";
import { demoResults, excerptMap, getEhds } from "@/lib/ehds";
import { requirePresenter } from "@/lib/session";

export const dynamic = "force-dynamic";

/** The EHDS Readiness Assessment offering: the 5 weeks, the model, the AI assessment and sample outputs. */
export default async function ReadinessOfferingPage() {
  await requirePresenter();
  const c = getEhds();
  const refs = excerptMap(c);
  const { model, plan } = c;
  const offering = c.programme.offerings.find((o) => o.id === "readiness")!;
  const sample = demoResults(c);
  const ehdsDomains = model.domains.filter((d) => d.group === "ehds");
  const aiDomains = model.domains.filter((d) => d.group === "ai");
  const count = (ds: typeof model.domains) => ds.reduce((n, d) => n + d.questions.length, 0);
  const bcRole = Object.fromEntries(plan.bc_team.map((r) => [r.id, r.name]));
  const clientRole = Object.fromEntries(plan.client_team.map((r) => [r.id, r.name]));
  const domainName = Object.fromEntries(model.domains.map((d) => [d.id, d.name]));

  return (
    <div className="eh" data-testid="ehds-readiness">
      <PageBand
        crumb={
          <>
            <Link href="/ehds">EHDS</Link> / {offering.name}
          </>
        }
        eyebrow="Demos · EHDS"
        icon="ehds"
        title={offering.name}
        actions={<span className="band-chip band-chip-ok">Available</span>}
      >
        <p className="eh-lead">{plan.summary}</p>
      </PageBand>
      {model.status === "draft" && (
        <p className="eh-draft" data-testid="ehds-draft">
          Draft content: the readiness model and the 5-week plan are pending review by a BC Platforms EHDS expert.
        </p>
      )}
      <div className="eh-paths" data-testid="to-engagements">
        <Link className="eh-mode-card eh-mode-sample eh-path" href="/ehds/sample" data-testid="path-sample">
          <span className="eh-mode-kicker">For a sales meeting</span>
          <strong>Show the sample engagement</strong>
          <span className="small">A completed five-week engagement: scores, staff answers, roadmap and report. Nothing to set up.</span>
        </Link>
        <Link className="eh-mode-card eh-mode-client eh-path" href="/ehds/engagements" data-testid="path-client">
          <span className="eh-mode-kicker">For a signed client</span>
          <strong>Run a client engagement</strong>
          <span className="small">Open a client engagement, or start a new one. It starts empty and follows the five weeks.</span>
        </Link>
      </div>
      <dl className="eh-facts">
        <div>
          <dt>{plan.weeks_total}</dt>
          <dd>weeks, with BC Platforms experts</dd>
        </div>
        <div>
          <dt>{ehdsDomains.length}</dt>
          <dd>EHDS domains, {count(ehdsDomains)} questions</dd>
        </div>
        <div>
          <dt>{aiDomains.length}</dt>
          <dd>AI readiness domains, complimentary</dd>
        </div>
        <div>
          <dt>{plan.outputs.length}</dt>
          <dd>deliverables, ending in an executive readout</dd>
        </div>
      </dl>

      <h2 className="eh-h2">The five weeks</h2>
      <ol className="eh-weeks" data-testid="ehds-weeks">
        {plan.weeks.map((w) => (
          <li key={w.week} className="eh-week">
            <header>
              <span className="eh-week-n">Week {w.week}</span>
              <h3>{w.title}</h3>
              <p className="small">{w.goal}</p>
              {w.domains.length > 0 && <p className="eh-week-domains">{w.domains.map((d) => domainName[d]).join(" · ")}</p>}
            </header>
            <ul className="eh-acts">
              {w.activities.map((a) => (
                <li key={a.id} className={a.ai ? "eh-act-ai" : ""}>
                  <span>{a.title}</span>
                  <span className="eh-act-roles">
                    BC: {a.bc.map((r) => bcRole[r]).join(", ")}
                    {a.client.length > 0 && <> · Client: {a.client.map((r) => clientRole[r]).join(", ")}</>}
                  </span>
                </li>
              ))}
            </ul>
            <p className="eh-deliv">
              <strong>Deliverables:</strong> {w.deliverables.join(", ")}
            </p>
          </li>
        ))}
      </ol>

      <div className="eh-two">
        <section>
          <h2 className="eh-h2">BC Platforms team</h2>
          <ul className="eh-team">
            {plan.bc_team.map((r) => (
              <li key={r.id}>
                <strong>{r.name}</strong> <span className="muted">{r.does}</span>
              </li>
            ))}
          </ul>
        </section>
        <section>
          <h2 className="eh-h2">Client team</h2>
          <ul className="eh-team">
            {plan.client_team.map((r) => (
              <li key={r.id}>
                <strong>{r.name}</strong> <span className="muted">{r.does}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>

      <h2 className="eh-h2">What is assessed</h2>
      <p className="muted">{model.method.summary}</p>
      <div className="eh-domains" data-testid="ehds-domains">
        {ehdsDomains.map((d, i) => (
          <article key={d.id} className="eh-domain">
            <header>
              <span className="eh-domain-n">{i + 1}</span>
              <h3>{d.name}</h3>
            </header>
            <p className="small">{d.summary}</p>
            <p className="small muted">
              {d.questions.length} questions
              {d.milestone && <> · relevant from {fmtDate(d.milestone)}</>}
            </p>
            <RegRefs ids={d.refs} map={refs} />
          </article>
        ))}
      </div>

      <div className="eh-two">
        <section>
          <h2 className="eh-h2">Maturity scale</h2>
          <ol className="eh-scale">
            {model.maturity.map((m) => (
              <li key={m.level}>
                <span className="eh-level">{m.level}</span>
                <strong>{m.name}</strong> <span className="muted">{m.text}</span>
              </li>
            ))}
          </ol>
        </section>
        <section>
          <h2 className="eh-h2">Pre-assessment for client staff</h2>
          <p className="small">
            In week 1, client staff answer {model.domains.flatMap((d) => d.questions).filter((q) => q.pre).length} short questions through a private,
            expiring link. They choose their role (no names are collected) and answer in plain words:
          </p>
          <p className="eh-chips">
            {model.pre_scale.map((p) => (
              <span key={p.id} className="tag">
                {p.label}
              </span>
            ))}
          </p>
          <p className="small muted">Their answers are shown next to the expert scores, never mixed in.</p>
        </section>
      </div>

      <h2 className="eh-h2">Complimentary AI readiness assessment</h2>
      <div className="eh-domains eh-domains-ai">
        {aiDomains.map((d) => (
          <article key={d.id} className="eh-domain">
            <h3>{d.name}</h3>
            <p className="small">{d.summary}</p>
            <RegRefs ids={d.refs} map={refs} />
          </article>
        ))}
      </div>

      <h2 className="eh-h2">What the client receives</h2>
      <ul className="eh-outputs">
        {plan.outputs.map((o) => (
          <li key={o.name}>
            <strong>{o.name}</strong> <span className="muted">{o.text}</span>
          </li>
        ))}
      </ul>

      <section className="eh-sample" data-testid="ehds-sample">
        <div className="eh-fig-head">
          <h2 className="eh-h2">What the outputs look like</h2>
          <span className="eh-sample-label">{c.demo.account}</span>
        </div>
        <div className="eh-profiles">
          <ReadinessProfile domains={sample.domains.filter((d) => d.group === "ehds")} label={`EHDS readiness: ${sample.ehdsScore?.toFixed(1)} of 5 on average`} />
          <ReadinessProfile domains={sample.domains.filter((d) => d.group === "ai")} label={`AI readiness (complimentary): ${sample.aiScore?.toFixed(1)} of 5 on average`} />
        </div>
        <h3 className="eh-h3">Phased roadmap</h3>
        <RoadmapBoard items={sample.gaps.filter((g) => model.domains.find((d) => d.id === g.domainId)?.group === "ehds")} model={model} refs={refs} limit={4} />
      </section>

      <section className="eh-limits">
        <h2 className="eh-h2">Method and limits</h2>
        <ul>
          {model.method.limits.map((l) => (
            <li key={l}>{l}</li>
          ))}
        </ul>
        <div className="small">
          See <RegRef e={refs[model.method.limit_refs[0]]} />
        </div>
      </section>
    </div>
  );
}
