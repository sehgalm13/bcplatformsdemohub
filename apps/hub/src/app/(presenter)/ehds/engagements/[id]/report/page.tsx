import Link from "next/link";
import { notFound } from "next/navigation";
import { Logo } from "@/components/brand/Logo";
import { ReadinessProfile } from "@/components/ehds/ReadinessProfile";
import { RoadmapBoard, fmtDate } from "@/components/ehds/RoadmapBoard";
import { excerptMap, getEhds } from "@/lib/ehds";
import { engagementResults, loadEngagement } from "@/lib/readiness";
import { requirePresenter } from "@/lib/session";

export const dynamic = "force-dynamic";

/**
 * The readiness report (print to PDF) and, with ?mode=readout, the same content as full-screen
 * sections for the executive readout. Client-facing content only: no evidence notes, no internal
 * notes, no pre-assessment comments.
 */
export default async function ReportPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ mode?: string }> }) {
  await requirePresenter();
  const { id } = await params;
  const { mode } = await searchParams;
  const e = await loadEngagement(id);
  if (!e) notFound();
  const c = getEhds();
  const refs = excerptMap(c);
  const r = engagementResults(c, e);
  const readout = mode === "readout";
  const group = (g: "ehds" | "ai") => new Set(c.model.domains.filter((d) => d.group === g).map((d) => d.id));
  const ehdsIds = group("ehds");
  const aiIds = group("ai");
  const gapsEhds = r.gaps.filter((g) => ehdsIds.has(g.domainId));
  const gapsAi = r.gaps.filter((g) => aiIds.has(g.domainId));
  const summary = (domainId: string) => e.notes.find((n) => n.domainId === domainId)?.clientSummary ?? "";
  const today = new Date().toISOString().slice(0, 10);
  const nextMilestone = c.programme.timeline.find((m) => m.date > today && !m.ai);
  const citedIds = [...new Set([...r.gaps.flatMap((g) => g.refs), ...c.model.method.limit_refs])].filter((x) => refs[x]);
  const roles = [...new Set(e.responses.map((x) => x.role))];
  const count = (h: string, items: typeof r.gaps) => items.filter((g) => g.horizon === h).length;

  return (
    <div className={`eh rp ${readout ? "rp-readout" : ""}`} data-testid="readiness-report">
      <nav className="rp-tools no-print">
        <Link href={`/ehds/engagements/${e.id}?tab=report`}>‹ Back to the engagement</Link>
        <Link href={`/ehds/engagements/${e.id}/report${readout ? "" : "?mode=readout"}`}>{readout ? "Report view" : "Readout view (full screen sections)"}</Link>
        {!readout && <span className="small muted">Print this page to PDF to send the report.</span>}
      </nav>

      <section className="rp-cover rp-section">
        <div className="rp-band">
          <Logo height={30} />
        </div>
        <p className="eyebrow-hub">EHDS Readiness Assessment</p>
        <h1>Readiness report</h1>
        <p className="rp-org">{e.account.name}</p>
        <p className="muted">
          {fmtDate(e.startDate.toISOString().slice(0, 10))} · five weeks · led by {e.leadExpert}
        </p>
        {e.demoKey && <p className="eh-sample-label">Sample engagement (fictional): not a real organisation&apos;s results</p>}
        {c.model.status === "draft" && <p className="eh-draft no-print-hidden">Draft model: pending BC Platforms EHDS expert review.</p>}
      </section>

      <section className="rp-section" data-testid="report-summary">
        <h2 className="eh-h2">Summary</h2>
        <dl className="eh-facts">
          <div>
            <dt>{r.ehdsScore === null ? "·" : r.ehdsScore.toFixed(1)}</dt>
            <dd>EHDS readiness, average of 5 across {ehdsIds.size} domains</dd>
          </div>
          <div>
            <dt>{count("now", gapsEhds)}</dt>
            <dd>recommendations to start now</dd>
          </div>
          <div>
            <dt>{gapsEhds.length}</dt>
            <dd>recommendations in the roadmap</dd>
          </div>
          <div>
            <dt>{r.aiScore === null ? "·" : r.aiScore.toFixed(1)}</dt>
            <dd>AI readiness (complimentary), average of 5</dd>
          </div>
        </dl>
        {nextMilestone && (
          <p>
            <strong>Next milestone:</strong> {fmtDate(nextMilestone.date)}, {nextMilestone.label.charAt(0).toLowerCase() + nextMilestone.label.slice(1)}.
          </p>
        )}
        <h3 className="eh-h3">Start now</h3>
        <ol className="rp-now">
          {gapsEhds
            .filter((g) => g.horizon === "now")
            .slice(0, 5)
            .map((g) => (
              <li key={g.questionId}>
                <strong>{g.domainName}.</strong> {g.recommendation}
              </li>
            ))}
        </ol>
        <p className="small muted">
          Scores come from evidence reviewed and validated by BC Platforms experts during the engagement
          {e.responses.length > 0 && `, alongside a pre-assessment answered by ${e.responses.length} staff in ${roles.length} roles`}.
        </p>
      </section>

      <section className="rp-section">
        <h2 className="eh-h2">EHDS readiness by domain</h2>
        <div className="eh-profiles">
          <ReadinessProfile domains={r.domains.filter((d) => d.group === "ehds")} label="Expert score against the agreed target" />
        </div>
        <table className="ev-table rp-domains">
          <thead>
            <tr>
              <th scope="col">Domain</th>
              <th scope="col">Score</th>
              <th scope="col">Target</th>
              <th scope="col">What we found</th>
            </tr>
          </thead>
          <tbody>
            {r.domains
              .filter((d) => d.group === "ehds")
              .map((d) => (
                <tr key={d.id}>
                  <td>{d.name}</td>
                  <td>{d.score === null ? "·" : d.score.toFixed(1)}</td>
                  <td>{d.target}</td>
                  <td>{summary(d.id)}</td>
                </tr>
              ))}
          </tbody>
        </table>
      </section>

      <section className="rp-section">
        <h2 className="eh-h2">Phased roadmap</h2>
        <RoadmapBoard items={gapsEhds} model={c.model} refs={refs} />
      </section>

      <section className="rp-section">
        <h2 className="eh-h2">AI readiness (complimentary)</h2>
        <div className="eh-profiles">
          <ReadinessProfile domains={r.domains.filter((d) => d.group === "ai")} label="Expert score against the agreed target" />
        </div>
        <table className="ev-table rp-domains">
          <tbody>
            {r.domains
              .filter((d) => d.group === "ai")
              .map((d) => (
                <tr key={d.id}>
                  <td>{d.name}</td>
                  <td>{summary(d.id)}</td>
                </tr>
              ))}
          </tbody>
        </table>
        <h3 className="eh-h3">AI recommendations</h3>
        <RoadmapBoard items={gapsAi} model={c.model} refs={refs} />
      </section>

      <section className="rp-section">
        <h2 className="eh-h2">Method and limits</h2>
        <p>{c.model.method.summary}</p>
        <ul>
          {c.model.method.limits.map((l) => (
            <li key={l}>{l}</li>
          ))}
        </ul>
      </section>

      {!readout && (
        <section className="rp-section rp-appendix" data-testid="report-citations">
          <h2 className="eh-h2">Appendix: cited regulation text</h2>
          <p className="small muted">Verbatim from {c.regulation.sources.map((s) => `${s.short} (${s.oj})`).join(" and ")}.</p>
          {citedIds.map((x) => (
            <div key={x} className="rp-cite">
              <p className="eh-ref-title">
                {refs[x].source === "aiact" ? "AI Act " : ""}
                {refs[x].ref}: {refs[x].title}
              </p>
              <blockquote>{refs[x].text}</blockquote>
            </div>
          ))}
        </section>
      )}
    </div>
  );
}
