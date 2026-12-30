import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CompletenessHeatmap } from "@/components/charts/CompletenessHeatmap";
import { Funnel } from "@/components/charts/Funnel";
import { HeroNumber } from "@/components/charts/HeroNumber";
import { SiteMap } from "@/components/charts/SiteMap";
import { SurvivalCurves } from "@/components/charts/SurvivalCurves";
import { TreatmentBars } from "@/components/charts/TreatmentBars";
import { SyntheticLabel } from "@/components/charts/common";
import { ReadinessEmbed } from "@/components/ehds/ReadinessEmbed";
import { PatientSummaryWalkthrough } from "@/components/primary-use/PatientSummaryWalkthrough";
import { PrimaryUseEmbed } from "@/components/primary-use/PrimaryUseEmbed";
import { SecondaryUseEmbed } from "@/components/secondary-use/SecondaryUseEmbed";
import { CategoryExample } from "@/components/primary-use/CategoryExample";
import { getPrimaryUse } from "@/lib/primary-use";
import { excerptMap, getEhds } from "@/lib/ehds";
import { detailedPatient } from "@/lib/detailed-patients";
import { categoryFor, patientSummaryFor, patientSummaryForDetailed } from "@/lib/patient-summary";
import { EvidencePanel, InsideCompact } from "@/components/patterns/EvidencePanel";
import { PatternExplorer } from "@/components/patterns/PatternExplorer";
import { UnifyWalkthrough } from "@/components/unify/UnifyWalkthrough";
import { BiomarkerPanel, ComposerResult, Icd10Panel, PromptAnswer } from "@/components/catalyst/CatalystPanels";
import { catalystContent } from "@/lib/catalyst";
import { catalystTool } from "@/lib/catalyst-view";
import { unifyFor, unifyForDetailed } from "@/lib/unify";
import { patternsProps } from "@/lib/patterns";
import { requirePresenter } from "@/lib/session";
import { SimulatorError, runFeasibility } from "@/lib/simulator";
import { fromSearchParams } from "@/lib/simulator-query";
import { KeyForwarder } from "./KeyForwarder";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { robots: { index: false, follow: false } };

const CHARTS = ["payoff", "hero", "map", "funnel", "treatments", "survival", "completeness", "patterns", "evidence", "unify", "catalyst", "readiness", "primary-use", "patient-summary", "category", "secondary-use"] as const;
type Chart = (typeof CHARTS)[number];

/**
 * One live chart, no chrome, for slides. Same-origin framing only (see next.config.ts).
 * Signed-in presenters only, like the rest of the hub.
 */
export default async function EmbedPage({
  params,
  searchParams,
}: {
  params: Promise<{ chart: string }>;
  searchParams: Promise<Record<string, string>>;
}) {
  await requirePresenter();
  const { chart } = await params;
  if (!CHARTS.includes(chart as Chart)) notFound();
  const q = new URLSearchParams(await searchParams);

  // Data access patterns: the deck drives the steps (one click per step).
  if (chart === "patterns") {
    const props = await patternsProps(q);
    return (
      <div className="embed" data-testid="embed-patterns">
        <KeyForwarder />
        <PatternExplorer {...props} initial={q.get("pattern") ?? undefined} embed you={q.get("you") === "1"} />
      </div>
    );
  }

  // EHDS Readiness Assessment: views of the fictional sample engagement.
  if (chart === "readiness") {
    return (
      <div className="embed" data-testid="embed-readiness">
        <KeyForwarder />
        <ReadinessEmbed view={q.get("view") ?? "payoff"} domain={q.get("domain")} question={q.get("question")} />
      </div>
    );
  }

  // EHDS Primary use (roadmap): the sample integration roadmap.
  if (chart === "primary-use")
    return (
      <div className="embed" data-testid="embed-primary-use">
        <KeyForwarder />
        <PrimaryUseEmbed view={q.get("view") ?? "coverage"} />
      </div>
    );

  // EHDS Secondary use (roadmap): catalogue, label and the request-to-result walkthrough.
  if (chart === "secondary-use") {
    try {
      const body = await SecondaryUseEmbed({ view: q.get("view") ?? "payoff", step: q.get("step"), route: q.get("route"), lens: q.get("lens"), optRate: q.get("rate"), optPattern: q.get("pattern") });
      return (
        <div className="embed" data-testid="embed-secondary-use">
          <KeyForwarder />
          {body}
        </div>
      );
    } catch (e) {
      if (e instanceof SimulatorError) return <div className="embed issue-error">Synthetic extract missing.</div>;
      throw e;
    }
  }

  // EHDS Primary use (roadmap): one stage of the patient summary walkthrough.
  if (chart === "patient-summary") {
    try {
      const patient = await detailedPatient(q.get("patient"));
      const view = patient ? await patientSummaryForDetailed(patient) : await patientSummaryFor(q.get("indication"));
      const all = excerptMap(getEhds());
      const refs = Object.fromEntries([view.content.annex, ...view.content.refs].filter((id) => all[id]).map((id) => [id, all[id]]));
      const stage = view.content.stages.find((s) => s.id === q.get("stage"))?.id;
      return (
        <div className="embed" data-testid="embed-patient-summary">
          <KeyForwarder />
          <PatientSummaryWalkthrough view={view} refs={refs} initial={stage} embed />
        </div>
      );
    } catch (e) {
      if (e instanceof SimulatorError) return <div className="embed issue-error">Synthetic extract missing.</div>;
      throw e;
    }
  }

  // EHDS Primary use (roadmap): one category's synthetic example, compact.
  if (chart === "category") {
    try {
      const c = getPrimaryUse();
      const cat = c.categories.find((x) => x.id === q.get("category") && x.example !== "patient-summary") ?? c.categories.find((x) => x.id === "discharge-reports")!;
      const { x: full, detailed } = await categoryFor(cat.example as Exclude<typeof cat.example, "patient-summary">, c.examples, q.get("indication"), await detailedPatient(q.get("patient")));
      // An uploaded patient has more than a slide holds: ten items in all.
      const each = Math.max(3, Math.floor(10 / Math.max(1, full.groups.length)));
      const x = detailed ? { ...full, groups: full.groups.map((g) => ({ ...g, fields: g.fields.slice(0, each) })) } : full;
      return (
        <div className="embed" data-testid="embed-category">
          <KeyForwarder />
          <div className="ehe pu-embed">
            <div className="ehe-head">
              <span className="embed-title">
                {cat.short}: {x.patient.pseudonym}
              </span>
              <SyntheticLabel />
            </div>
            <CategoryExample x={x} compact />
            <p className="ehe-foot">Illustrative: not the European electronic health record exchange format.</p>
          </div>
        </div>
      );
    } catch (e) {
      if (e instanceof SimulatorError) return <div className="embed issue-error">Synthetic extract missing.</div>;
      throw e;
    }
  }

  // BC Catalyst walkthrough: one capability, compact, for a slide.
  if (chart === "catalyst") {
    try {
      const view = await catalystTool(q, catalystContent().prompts[0]);
      return (
        <div className="embed ct-embed" data-testid="embed-catalyst">
          <KeyForwarder />
          {view.tool === "catalyst-360" && <PromptAnswer reading={view.reading} prompt={view.prompt} comp={view.comp} input={view.input} compact />}
          {view.tool === "composer" && <ComposerResult comp={view.comp} input={view.input} compact />}
          {view.tool === "biomarker" && <BiomarkerPanel view={view.view} compact />}
          {view.tool === "icd10" && <Icd10Panel data={view.data} compact />}
          {view.tool === "trials" && <p className="issue-error">Trial Intelligence is not shown in this hub.</p>}
        </div>
      );
    } catch (e) {
      if (e instanceof SimulatorError) return <div className="embed issue-error">Synthetic extract missing.</div>;
      throw e;
    }
  }

  // BC Unify walkthrough: one stage, or the deck stepping through the stages from `stage`.
  if (chart === "unify") {
    try {
      const patient = await detailedPatient(q.get("patient"));
      const view = patient ? await unifyForDetailed(patient) : await unifyFor(q.get("indication"));
      const stage = view.content.stages.find((s) => s.id === q.get("stage"))?.id;
      return (
        <div className="embed" data-testid="embed-unify">
          <KeyForwarder />
          <UnifyWalkthrough view={view} initial={stage} initialPart={q.get("part") === "quality" ? "quality" : undefined} embed />
        </div>
      );
    } catch (e) {
      if (e instanceof SimulatorError) return <div className="embed issue-error">Synthetic extract missing.</div>;
      throw e;
    }
  }

  // What travels out and what comes back, for one data access pattern.
  if (chart === "evidence") {
    const props = await patternsProps(q);
    const pattern = props.patterns.find((p) => p.id === q.get("pattern")) ?? props.patterns[0];
    if (!props.evidence) return <div className="embed issue-error">Synthetic extract missing.</div>;
    if (q.get("view") === "inside")
      return (
        <div className="embed" data-testid="embed-evidence">
          <KeyForwarder />
          <InsideCompact ev={props.evidence} />
        </div>
      );
    return (
      <div className="embed" data-testid="embed-evidence">
        <KeyForwarder />
        <p className="embed-title" style={{ margin: "0 0 8px" }}>
          {pattern.title}: {pattern.tagline.toLowerCase()}
        </p>
        <EvidencePanel pattern={pattern} ev={props.evidence} modes={pattern.nodes.map((n) => n.mode ?? "code")} phase={null} compact you={q.get("you") === "1"} />
      </div>
    );
  }

  let result;
  try {
    result = await runFeasibility(fromSearchParams(q));
  } catch (e) {
    if (e instanceof SimulatorError) return <div className="embed issue-error">{e.message}</div>;
    throw e;
  }
  const title = q.get("title");
  // Height the slide gives the frame, minus the title row and legend.
  const frame = Number(q.get("ch")) || 0;
  const chartHeight = frame > 200 ? frame - 96 : undefined;

  return (
    <div className="embed" data-testid={`embed-${chart}`}>
      <KeyForwarder />
      {chart !== "payoff" && chart !== "hero" && (
        <div className="embed-head">
          <span className="embed-title">{title ?? (chart === "survival" ? result.survival?.title : "")}</span>
          <SyntheticLabel />
        </div>
      )}
      {chart === "payoff" && (
        <div className="embed-payoff">
          <HeroNumber result={result} />
          <SiteMap result={result} ratio={0.36} />
        </div>
      )}
      {chart === "hero" && <HeroNumber result={result} />}
      {chart === "map" && <SiteMap result={result} />}
      {chart === "funnel" && <Funnel result={result} />}
      {chart === "treatments" && <TreatmentBars result={result} />}
      {chart === "survival" && <SurvivalCurves result={result} height={chartHeight} />}
      {chart === "completeness" && <CompletenessHeatmap result={result} level={q.get("level") === "country" ? "country" : "site"} />}
    </div>
  );
}
