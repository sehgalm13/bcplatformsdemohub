import Link from "next/link";
import { BiomarkerPanel, ComposerResult, Icd10Panel, PromptAnswer, Summary } from "@/components/catalyst/CatalystPanels";
import { CriteriaForm, PromptBox, SegmentPicker, type CriteriaMeta } from "@/components/catalyst/CatalystControls";
import { catalystContent, promptVocabulary } from "@/lib/catalyst";
import { catalystTool } from "@/lib/catalyst-view";
import { getContent } from "@/lib/content";
import { requirePresenter } from "@/lib/session";
import { SimulatorError } from "@/lib/simulator";

export const dynamic = "force-dynamic";

const STATUS = {
  shown: { label: "Live on synthetic data", cls: "uf-badge-ok" },
  illustrative: { label: "Illustrative", cls: "uf-badge-review" },
  not_shown: { label: "Not shown", cls: "" },
} as const;

/** BC Catalyst: exploring the harmonized synthetic data, capability by capability. */
export default async function CatalystPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requirePresenter();
  const q = new URLSearchParams(await searchParams);
  const content = catalystContent();
  const c = getContent();
  let view;
  try {
    view = await catalystTool(q, content.prompts[0]);
  } catch (e) {
    if (e instanceof SimulatorError) return <p className="issue-error">The synthetic extract is missing. Run: pnpm data:generate</p>;
    throw e;
  }
  const cap = content.capabilities.find((x) => x.id === view.tool)!;
  const meta: CriteriaMeta = {
    indications: c.synthetic.indications.map((i) => ({
      id: i.id,
      name: i.name,
      stages: i.stages ? Object.keys(i.stages) : [],
      subtypes: i.subtypes ? { name: i.subtypes.name, values: Object.keys(i.subtypes.values) } : null,
      biomarkers: i.biomarkers.map((b) => ({ id: b.id, name: b.name, labels: b.labels })),
      treatments: i.treatments.map((t) => ({ id: t.id, name: t.name })),
      minAge: i.min_age,
    })),
    countries: c.synthetic.countries.map((x) => ({ code: x.code, name: x.name })),
  };
  const indicationQ = "input" in view && view.input ? `&indication=${view.input.indication}` : "";

  return (
    <div className="ct" data-testid="catalyst">
      <div className="uf-top">
        <div>
          <p className="eyebrow-hub">BC Catalyst</p>
          <h1>From harmonized data to the next research decision</h1>
        </div>
      </div>
      <p className="uf-framing small muted" data-testid="catalyst-framing">
        {content.framing}{" "}
        <a href={content.product.source} target="_blank" rel="noopener noreferrer">
          Source: bcplatforms.com/bc-catalyst
        </a>
      </p>

      <div className="ct-foundation card">
        <div>
          <span className="uf-glance-label">Built on harmonized data</span>
          <p>“{content.product.foundation.trim()}”</p>
        </div>
        <Link className="btn secondary" href={`/unify?stage=ready${indicationQ}`}>
          ‹ Back to the BC Unify walkthrough
        </Link>
      </div>

      <section className="ct-questions" aria-label="Questions that guide your next decision">
        {content.questions.map((x) => (
          <Link key={x.title} href={`/catalyst?tool=${x.capability}${indicationQ}`} className={`ct-question-card ${x.capability === view.tool ? "active" : ""}`}>
            <span className="uf-glance-label">{x.title}</span>
            <span>{x.question}</span>
          </Link>
        ))}
      </section>

      <nav className="ct-tabs" aria-label="BC Catalyst capabilities">
        {content.capabilities.map((x) => (
          <Link key={x.id} href={`/catalyst?tool=${x.id}${indicationQ}`} aria-current={x.id === view.tool ? "page" : undefined} data-testid={`catalyst-tab-${x.id}`}>
            {x.name}
            <span className={`uf-badge ${STATUS[x.status].cls}`}>{STATUS[x.status].label}</span>
          </Link>
        ))}
      </nav>

      <div className="uf-grid">
        <aside className="card uf-stage">
          <h2>{cap.name}</h2>
          <blockquote className="uf-quote" data-testid="catalyst-quote">
            <p>“{cap.text}”</p>
            <footer>
              {content.product.name}, as described on{" "}
              <a href={content.product.source} target="_blank" rel="noopener noreferrer">
                bcplatforms.com
              </a>
            </footer>
          </blockquote>
          <p>
            <span className={`uf-badge ${STATUS[cap.status].cls}`}>{STATUS[cap.status].label}</span>
          </p>
          <p className="small">{cap.note}</p>
          {(view.tool === "composer" || view.tool === "biomarker") && (
            <CriteriaForm key={JSON.stringify(view.input)} meta={meta} value={view.input} segment={view.tool === "composer" ? view.comp.dim : "country"} tool={view.tool} />
          )}
        </aside>
        <section className="card uf-panel" aria-label={cap.name}>
          {view.tool === "catalyst-360" && (
            <>
              <PromptBox vocab={promptVocabulary()} initial={view.prompt} examples={content.prompts} />
              <PromptAnswer reading={view.reading} prompt={view.prompt} comp={view.comp} input={view.input} />
              {view.comp && view.input && <Summary comp={view.comp} input={view.input} />}
            </>
          )}
          {view.tool === "composer" && (
            <>
              <div className="ct-fig-head">
                <h3>{view.comp.result.indication.name}</h3>
                <SegmentPicker dims={view.comp.dims} value={view.comp.dim} />
              </div>
              <ComposerResult comp={view.comp} input={view.input} />
            </>
          )}
          {view.tool === "biomarker" && <BiomarkerPanel view={view.view} />}
          {view.tool === "icd10" && <Icd10Panel data={view.data} />}
          {view.tool === "trials" && (
            <div className="ct-notshown" data-testid="catalyst-trials">
              <h3>Not shown in this walkthrough</h3>
              <p>{cap.note}</p>
              <p className="small muted">The other capabilities here run on synthetic patient data. Trial activity cannot be made up, so it is left out.</p>
            </div>
          )}
        </section>
      </div>

      <section className="ct-benefits" aria-label="Why BC Catalyst">
        <h2 className="uf-h3">Why choose BC Catalyst, as described on bcplatforms.com</h2>
        <div>
          {content.benefits.map((b) => (
            <article key={b.title}>
              <strong>{b.title}</strong>
              <p>“{b.text}”</p>
            </article>
          ))}
        </div>
      </section>
    </div>
  );
}
