import Link from "next/link";
import { notFound } from "next/navigation";
import { Logo } from "@/components/brand/Logo";
import { fmtDate } from "@/components/ehds/RoadmapBoard";
import { integrationMap, roadmapSummary, supplierView } from "@demo-hub/content";
import { RoadmapSummaryBox } from "@/components/primary-use/RoadmapSummary";
import { CapabilityBoard } from "@/components/primary-use/CapabilityBoard";
import { CoverageMatrix } from "@/components/primary-use/CoverageMatrix";
import { IntegrationMap } from "@/components/primary-use/IntegrationMap";
import { SupplierTable } from "@/components/primary-use/SupplierTable";
import { RoadmapLanes } from "@/components/primary-use/RoadmapLanes";
import { excerptMap, getEhds } from "@/lib/ehds";
import { getPrimaryUse, loadRoadmap, roadmapSystems, roadmapView } from "@/lib/primary-use";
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
  const systems = roadmapSystems(r);
  const owners = Object.fromEntries(c.owners.map((o) => [o.id, o.name]));
  const cited = [
    ...new Set([c.due_ref, ...v.packages.flatMap((p) => p.refs), ...v.capabilities.flatMap((x) => x.refs), ...c.categories.map((x) => x.annex), "ehds-a23-2", "ehds-a23-3"]),
  ].filter((x) => refs[x]);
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
        <p className="eyebrow-hub">EHDS Primary use · Planned offering (roadmap)</p>
        <h1>Primary-use integration roadmap</h1>
        <p className="rp-org">{r.account.name}</p>
        <p className="muted">
          For a hospital · prepared with {r.lead} · {fmtDate(new Date().toISOString().slice(0, 10))}
        </p>
      </section>
      <section className="rp-section">
        <h2 className="eh-h2">Summary</h2>
        <dl className="eh-facts pu-facts">
          <div>
            <dt>
              {v.counts.connected}/{v.counts.applicable}
            </dt>
            <dd>priority categories connected for exchange</dd>
          </div>
          <div>
            <dt>
              {v.counts.capabilities.yes}/{v.counts.capabilities.total}
            </dt>
            <dd>capabilities in place</dd>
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
            <dt>{v.counts.notAssessed + v.counts.capabilities.notAssessed}</dt>
            <dd>categories and capabilities still to assess</dd>
          </div>
        </dl>
        <RoadmapSummaryBox summary={roadmapSummary(c, v, systems, v.notApplicable, "client")} />
        <h3 className="eh-h3">Where each priority category stands</h3>
        <CoverageMatrix coverage={v.coverage} systems={r.systems.map((s) => ({ key: s.key, name: s.name }))} levels={c.levels} linkCategories={false} />
      </section>
      <section className="rp-section" data-testid="report-capabilities">
        <h2 className="eh-h2">What the hospital&apos;s systems support</h2>
        <p className="muted">Capabilities for patients, health professionals and exchange. Each question describes practice; the cited text is in the appendix.</p>
        <CapabilityBoard items={v.capabilities} groups={c.capability_groups} owners={owners} refs={refs} showStatus />
      </section>
      <section className="rp-section" data-testid="report-map">
        <h2 className="eh-h2">Integration map</h2>
        <IntegrationMap map={integrationMap(c, systems, v.notApplicable, v.capabilityValues)} content={c} refs={refs} compact />
      </section>
      <section className="rp-section">
        <h2 className="eh-h2">Work packages by due date</h2>
        <RoadmapLanes lanes={v.lanes} content={c} refs={refs} detail />
      </section>
      <section className="rp-section">
        <h2 className="eh-h2">Suppliers and systems</h2>
        <SupplierTable rows={supplierView(c, systems, v.notApplicable)} content={c} />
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
