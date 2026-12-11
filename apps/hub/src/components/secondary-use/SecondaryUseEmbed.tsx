import { workflowTimeline } from "@demo-hub/content";
import { SyntheticLabel } from "@/components/charts/common";
import { fmtDate } from "@/components/ehds/RoadmapBoard";
import { RegRefs } from "@/components/ehds/RegRef";
import { LabelSummary, QualityLabel } from "@/components/secondary-use/Label";
import { DeadlineClock, RequestStepPanel, stepsFor, type Lens, type Route } from "@/components/secondary-use/RequestPanels";
import { WorkflowStrip } from "@/components/secondary-use/Workflow";
import { excerptMap, getEhds } from "@/lib/ehds";
import { catalogueFor, getSecondaryUse, optOutPopulation, requestFor, suGlossary } from "@/lib/secondary-use";
import { optOutImpact, optOutSummary, scenarioRates } from "@/lib/su-optout-model";
import { ScenarioLine, SummaryBox, SurvivalCompareTable } from "@/components/secondary-use/OptOutPanels";
import { buildLabel, fmtCount } from "@/lib/secondary-use-model";

export const SU_VIEWS = ["payoff", "workflow", "catalogue", "label", "step", "timeline", "optout"] as const;

/** Slide views of Secondary use (roadmap), sized for a ~900 x 410 slide frame. */
export async function SecondaryUseEmbed({
  view,
  step,
  route,
  lens,
  optRate = null,
  optPattern = null,
}: {
  view: string;
  step: string | null;
  route: string | null;
  lens: string | null;
  optRate?: string | null;
  optPattern?: string | null;
}) {
  const c = getSecondaryUse();
  const refs = excerptMap(getEhds());
  const g = suGlossary(c, refs);
  const rt: Route = route === "statistics" ? "statistics" : "permit";
  const ln: Lens = lens === "researcher" ? "researcher" : "hospital";
  const foot = <p className="ehe-foot">Planned offering (roadmap). Illustrative: fictional hospital and researcher; not the official templates.</p>;

  if (view === "timeline")
    return (
      <div className="ehe su-embed" data-testid="su-embed-timeline">
        <div className="ehe-head">
          <span className="embed-title">When the secondary-use rules apply</span>
        </div>
        <ol className="su-tl">
          {c.timeline.map((t) => (
            <li key={t.date} className="card">
              <span className="su-clock-date">{fmtDate(t.date)}</span>
              <strong>{t.title}</strong>
              <span className="small">{t.text}</span>
              <RegRefs ids={t.refs} map={refs} />
            </li>
          ))}
        </ol>
        <p className="ehe-foot">Planned offering (roadmap). Dates from Article 105.</p>
      </div>
    );

  if (view === "workflow")
    return (
      <div className="ehe su-embed" data-testid="su-embed-workflow">
        <div className="ehe-head">
          <span className="embed-title">Eight steps from being found to a published result</span>
        </div>
        <WorkflowStrip c={c} refs={refs} g={g} compact />
        {foot}
      </div>
    );

  const cat = await catalogueFor();
  const ds = c.catalogue.datasets.find((d) => d.id === c.request.dataset)!;
  const facts = cat.facts[ds.id];
  const label = buildLabel(c, ds, facts, cat.maturity);

  if (view === "catalogue" || view === "label") {
    const entries = c.catalogue.datasets.map((d) => {
      const els = buildLabel(c, d, cat.facts[d.id], cat.maturity);
      return { d, f: cat.facts[d.id], gaps: els.flatMap((e) => e.items).filter((i) => i.status === "flag").length };
    });
    return (
      <div className="ehe su-embed" data-testid={`su-embed-${view}`}>
        <div className="ehe-head">
          <span className="embed-title">
            {view === "catalogue" ? `${c.catalogue.hospital} in the national catalogue` : `${ds.name}: data quality and utility label`}
          </span>
          <SyntheticLabel />
        </div>
        {view === "catalogue" ? (
          <>
            <div className="su-cards su-cards-compact">
              {entries.map((e) => (
                <div key={e.d.id} className="su-card">
                  <strong>{e.d.name}</strong>
                  <span className="small">
                    {fmtCount(e.f.patients)} patients · {e.d.mapped ? "OMOP" : "local format"}
                  </span>
                  <span className={`small ${e.gaps ? "su-gap" : "su-ok"}`}>{e.gaps ? `! Label: ${e.gaps} gaps` : "✓ Label"}</span>
                </div>
              ))}
              {c.catalogue.not_described.map((n) => (
                <div key={n.name} className="su-card su-card-missing">
                  <strong>{n.name}</strong>
                  <span className="su-gap small">! Not yet described</span>
                </div>
              ))}
            </div>
            <p className="su-embed-sub">
              <strong>{ds.name}</strong>: the label&apos;s six elements
            </p>
            <LabelSummary elements={label} />
          </>
        ) : (
          <QualityLabel elements={label} compact />
        )}
        <p className="ehe-foot">Planned offering (roadmap). Computed from synthetic site {cat.site.name.replace("Synthetic site ", "")}; the label&apos;s layout is set by implementing acts.</p>
      </div>
    );
  }

  const r = await requestFor();
  if (view === "optout") {
    const pop = await optOutPopulation();
    const oo = c.opt_out;
    const rate = oo.rates.find((v) => String(Math.round(v * 1000) / 10) === optRate) ?? oo.default_rate;
    const pattern = oo.patterns.find((p) => p.id === optPattern) ?? oo.patterns[0];
    const rates = scenarioRates(pop.population, rate, pattern);
    const x = optOutImpact(r.rows, r.meta, rates);
    return (
      <div className="ehe su-embed su-embed-optout" data-testid="su-embed-optout">
        <div className="ehe-head">
          <span className="embed-title">What opt-outs would change for this study</span>
          <SyntheticLabel />
        </div>
        <ScenarioLine pattern={pattern} rate={rate} rates={rates} />
        <SummaryBox summary={optOutSummary(x, rate, pattern, oo.shift_note)} compact />
        <SurvivalCompareTable x={x} compact />
        <p className="ehe-foot">Planned offering (roadmap). The rate and pattern are a scenario, not a figure.</p>
      </div>
    );
  }
  const timeline = workflowTimeline(c, rt);
  if (view === "payoff")
    return (
      <div className="ehe su-embed" data-testid="su-embed-payoff">
        <div className="ehe-head">
          <span className="embed-title">
            {c.request.title}: {fmtCount(r.model.funnel.delivered)} patients, from application to published result
          </span>
          <SyntheticLabel />
        </div>
        <DeadlineClock timeline={timeline} step="" route={rt} refs={refs} />
        <WorkflowStrip c={c} refs={refs} g={g} compact />
        {foot}
      </div>
    );

  // One step of the walkthrough.
  const steps = stepsFor(c, rt);
  const s = steps.find((x) => x.id === step) ?? steps.find((x) => x.id === "deliver")!;
  return (
    <div className="ehe su-embed su-embed-step" data-testid="su-embed-step" data-step={s.id} data-route={rt}>
      <div className="ehe-head">
        <span className="embed-title">
          Step {steps.indexOf(s) + 1}: {s.title}
          {rt === "statistics" ? " (statistics only)" : ""}
        </span>
        <SyntheticLabel />
      </div>
      <RequestStepPanel step={s.id} route={rt} lens={ln} c={c} r={r} refs={refs} g={g} label={label} facts={facts} timeline={timeline} compact />
      {foot}
    </div>
  );
}
