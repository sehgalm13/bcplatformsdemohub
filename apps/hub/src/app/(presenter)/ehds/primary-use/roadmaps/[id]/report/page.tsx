import Link from "next/link";
import { notFound } from "next/navigation";
import { Logo } from "@/components/brand/Logo";
import { CoverageMatrix } from "@/components/primary-use/CoverageMatrix";
import { RoadmapLanes } from "@/components/primary-use/RoadmapLanes";
import { excerptMap, getEhds } from "@/lib/ehds";
import { getPrimaryUse, loadRoadmap, roadmapView } from "@/lib/primary-use";
import { requirePresenter } from "@/lib/session";

export const dynamic = "force-dynamic";

/** Printable integration roadmap (print to PDF). Client-facing content only: no internal notes. */
export default async function RoadmapReport({ params }: { params: Promise<{ id: string }> }) {
  await requirePresenter();
  const { id } = await params;
  const r = await loadRoadmap(id);
  if (!r) notFound();
  const c = getPrimaryUse();
  const ehds = getEhds();
  const refs = excerptMap(ehds);
  const v = roadmapView(c, r);
  const cited = [...new Set([c.due_ref, ...v.packages.flatMap((p) => p.refs), ...c.categories.map((x) => x.annex)])].filter((x) => refs[x]);
  const supplierName = new Map(c.supplier_statuses.map((s) => [s.id, s.name]));
  return (
    <div className="eh rp pu" data-testid="roadmap-report">
      <nav className="rp-tools no-print">
        <Link href={`/ehds/primary-use/roadmaps/${r.id}?tab=roadmap`}>‹ Back to the roadmap</Link>
        <span className="small muted">Print this page to PDF to send the roadmap.</span>
      </nav>
      <section className="rp-cover rp-section">
        <div className="rp-band">
          <Logo height={30} />
        </div>
        <p className="eyebrow-hub">EHDS Primary use · Roadmap offering</p>
        <h1>Primary-use integration roadmap</h1>
        <p className="rp-org">{r.account.name}</p>
        <p className="muted">
          {c.settings.find((s) => s.id === r.setting)?.name} · prepared with {r.lead} · {new Date().toISOString().slice(0, 10)}
        </p>
      </section>
      <section className="rp-section">
        <h2 className="eh-h2">Summary</h2>
        <dl className="eh-facts">
          <div>
            <dt>
              {v.counts.connected}/{v.counts.applicable}
            </dt>
            <dd>priority categories connected for exchange</dd>
          </div>
          <div>
            <dt>{v.counts.packages}</dt>
            <dd>work packages</dd>
          </div>
          <div>
            <dt>{v.counts.ledByBc}</dt>
            <dd>led by BC Platforms as integrator</dd>
          </div>
          <div>
            <dt>{v.counts.notAssessed}</dt>
            <dd>system and category pairs still to assess</dd>
          </div>
        </dl>
        <h3 className="eh-h3">Where each priority category stands</h3>
        <CoverageMatrix coverage={v.coverage} systems={r.systems.map((s) => ({ key: s.key, name: s.name }))} levels={c.levels} />
      </section>
      <section className="rp-section">
        <h2 className="eh-h2">Work packages by due date</h2>
        <RoadmapLanes lanes={v.lanes} content={c} refs={refs} detail />
      </section>
      <section className="rp-section">
        <h2 className="eh-h2">Systems</h2>
        <table className="ev-table">
          <thead>
            <tr>
              <th scope="col">System</th>
              <th scope="col">Supplier</th>
              <th scope="col">Supplier&apos;s EHDS plans</th>
            </tr>
          </thead>
          <tbody>
            {r.systems.map((s) => (
              <tr key={s.id}>
                <td>{s.name}</td>
                <td>{s.supplier}</td>
                <td>{supplierName.get(s.supplierStatus as never)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <h3 className="eh-h3">Limits</h3>
        <ul>
          <li>Primary use is a roadmap offering from BC Platforms. This roadmap plans the work; it is not legal advice and not a certification.</li>
          {c.offering.not_shown.slice(1).map((l) => (
            <li key={l}>{l}</li>
          ))}
        </ul>
      </section>
      <section className="rp-section rp-appendix" data-testid="roadmap-citations">
        <h2 className="eh-h2">Appendix: cited regulation text</h2>
        <p className="small muted">Verbatim from {ehds.regulation.sources.find((s) => s.id === "ehds")?.short}.</p>
        {cited.map((x) => (
          <div key={x} className="rp-cite">
            <p className="eh-ref-title">
              {refs[x].ref}: {refs[x].title}
            </p>
            <blockquote>{refs[x].text}</blockquote>
          </div>
        ))}
      </section>
    </div>
  );
}
