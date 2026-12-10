import { fmtDate } from "@/components/ehds/RoadmapBoard";
import { excerptMap, getEhds } from "@/lib/ehds";
import { getPrimaryUse, sampleView } from "@/lib/primary-use";
import { CoverageMatrix } from "./CoverageMatrix";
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
      <CoverageMatrix coverage={v.coverage} systems={systems} levels={c.levels} compact />
    </div>
  );
}
