import { integrationMap, roadmapSummary, sampleSystems, supplierView } from "@demo-hub/content";
import { RoadmapSummaryBox } from "./RoadmapSummary";
import { fmtDate } from "@/components/ehds/RoadmapBoard";
import { excerptMap, getEhds } from "@/lib/ehds";
import { getPrimaryUse, sampleView } from "@/lib/primary-use";
import { CapabilityBoard } from "./CapabilityBoard";
import { CoverageMatrix } from "./CoverageMatrix";
import { IntegrationMap } from "./IntegrationMap";
import { SupplierTable } from "./SupplierTable";
import { PuTimeline } from "./Timeline";
import { RoadmapLanes } from "./RoadmapLanes";

/** Slide views of the fictional sample roadmap (from YAML), sized for a ~900 x 410 slide frame. */
export function PrimaryUseEmbed({ view }: { view: string }) {
  const c = getPrimaryUse();
  const refs = excerptMap(getEhds());
  const v = sampleView(c);
  const systems = c.sample.systems.map((s) => ({ key: s.key, name: s.name }));
  if (view === "roadmap")
    return (
      <div className="ehe pu-embed" data-testid="primary-use-roadmap">
        <div className="ehe-head">
          <span className="embed-title">
            {v.counts.packages} work packages to the Article 105 dates · {v.counts.ledByBc} led by BC Platforms as integrator
          </span>
          <span className="eh-sample-label">{c.sample.account}</span>
        </div>
        <RoadmapLanes lanes={v.lanes} content={c} refs={refs} compact limit={4} />
      </div>
    );
  if (view === "summary")
    return (
      <div className="ehe pu-embed" data-testid="primary-use-summary">
        <div className="ehe-head">
          <span className="embed-title">The example hospital&apos;s roadmap, in plain words</span>
          <span className="eh-sample-label">{c.sample.account}</span>
        </div>
        <RoadmapSummaryBox summary={roadmapSummary(c, v, sampleSystems(c))} compact />
      </div>
    );
  if (view === "capabilities")
    return (
      <div className="ehe pu-embed" data-testid="primary-use-capabilities">
        <div className="ehe-head">
          <span className="embed-title">
            {v.counts.capabilities.yes} of {v.counts.capabilities.total} capabilities in place · {v.counts.capabilities.no + v.counts.capabilities.partly} on the roadmap
          </span>
          <span className="eh-sample-label">{c.sample.account}</span>
        </div>
        <CapabilityBoard items={v.capabilities} groups={c.capability_groups} owners={Object.fromEntries(c.owners.map((o) => [o.id, o.name]))} refs={refs} showStatus compact />
      </div>
    );
  if (view === "map")
    return (
      <div className="ehe pu-embed" data-testid="primary-use-map">
        <div className="ehe-head">
          <span className="embed-title">Dashed links: the work on the roadmap</span>
          <span className="eh-sample-label">{c.sample.account}</span>
        </div>
        <IntegrationMap map={integrationMap(c, sampleSystems(c), [], v.capabilityValues)} content={c} refs={refs} compact />
      </div>
    );
  if (view === "suppliers")
    return (
      <div className="ehe pu-embed" data-testid="primary-use-suppliers">
        <div className="ehe-head">
          <span className="embed-title">What is at stake with each supplier</span>
          <span className="eh-sample-label">{c.sample.account}</span>
        </div>
        <SupplierTable rows={supplierView(c, sampleSystems(c))} content={c} />
      </div>
    );
  if (view === "timeline")
    return (
      <div className="ehe pu-embed" data-testid="primary-use-timeline">
        <PuTimeline items={c.timeline} refs={refs} today={new Date().toISOString().slice(0, 10)} />
        <p className="ehe-foot">Each date as set in the Regulation; open the hub for the cited text.</p>
      </div>
    );
  if (view === "categories")
    return (
      <div className="ehe pu-embed" data-testid="primary-use-categories-embed">
        <ol className="pu-embed-cats">
          {c.categories.map((x) => (
            <li key={x.id}>
              <span className="ehe-date">{fmtDate(x.due)}</span>
              <span>{x.name}</span>
              <span className="ehe-refs">{refs[x.annex]?.ref}</span>
            </li>
          ))}
        </ol>
        <p className="ehe-foot">Annex I sets out what each category contains; Article 105 sets the dates.</p>
      </div>
    );
  return (
    <div className="ehe pu-embed" data-testid="primary-use-coverage">
      <div className="ehe-head">
        <span className="embed-title">
          {v.counts.connected} of {v.counts.applicable} priority categories connected for exchange
        </span>
        <span className="eh-sample-label">{c.sample.account}</span>
      </div>
      <CoverageMatrix coverage={v.coverage} systems={systems} levels={c.levels} compact linkCategories={false} />
    </div>
  );
}
