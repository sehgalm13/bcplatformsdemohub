import type { DomainResult } from "@demo-hub/content";
import type { PublicReadiness } from "@/lib/readiness";
import { ReadinessProfile } from "./ReadinessProfile";

/**
 * Published readiness results on the client's private account page. Renders a PublicReadiness
 * (an allowlist built in lib/readiness.ts) and nothing else: no evidence, no internal notes.
 */
export function PublicReadinessView({ r }: { r: PublicReadiness }) {
  const asProfile = (group: "ehds" | "ai"): DomainResult[] =>
    r.domains
      .filter((d) => d.group === group)
      .map((d) => ({ id: d.name, name: d.name, group, weight: 1, milestone: null, target: d.target, score: d.score, validated: 0, questions: 0, selfScore: null, selfRespondents: 0, gap: null, priority: null, horizon: null }));
  const horizons = [...new Set(r.roadmap.map((x) => x.horizon))];
  const roadmap = (group: "ehds" | "ai") =>
    horizons.map((h) => {
      const items = r.roadmap.filter((x) => x.group === group && x.horizon === h);
      if (!items.length) return null;
      return (
        <div key={h} className="pr-horizon">
          <h4>
            {h} <span className="muted">({items.length})</span>
          </h4>
          <ul>
            {items.map((x, i) => (
              <li key={i}>
                <strong>{x.domain}.</strong> {x.recommendation}
                {x.refs.length > 0 && <span className="muted small"> ({x.refs.join("; ")})</span>}
              </li>
            ))}
          </ul>
        </div>
      );
    });
  return (
    <section className="pr-readiness" data-testid="public-readiness">
      <div className="card">
        <h2>{r.title}</h2>
        <dl className="eh-facts">
          <div>
            <dt>{r.ehdsScore === null ? "·" : r.ehdsScore.toFixed(1)}</dt>
            <dd>EHDS readiness, average of 5</dd>
          </div>
          <div>
            <dt>{r.aiScore === null ? "·" : r.aiScore.toFixed(1)}</dt>
            <dd>AI readiness (complimentary), average of 5</dd>
          </div>
        </dl>
        <ReadinessProfile domains={asProfile("ehds")} label="EHDS readiness: score against the agreed target" showSelf={false} />
      </div>
      <div className="card">
        <h2>What we found</h2>
        <table>
          <thead>
            <tr>
              <th scope="col">Domain</th>
              <th scope="col">Score</th>
              <th scope="col">Target</th>
              <th scope="col">Summary</th>
            </tr>
          </thead>
          <tbody>
            {r.domains
              .filter((d) => d.group === "ehds")
              .map((d) => (
                <tr key={d.name}>
                  <td>{d.name}</td>
                  <td>{d.score === null ? "·" : d.score.toFixed(1)}</td>
                  <td>{d.target}</td>
                  <td>{d.summary}</td>
                </tr>
              ))}
          </tbody>
        </table>
      </div>
      <div className="card">
        <h2>Phased roadmap</h2>
        {roadmap("ehds")}
      </div>
      <div className="card">
        <h2>AI readiness (complimentary)</h2>
        <ReadinessProfile domains={asProfile("ai")} label="AI readiness: score against the agreed target" showSelf={false} />
        <ul>
          {r.domains
            .filter((d) => d.group === "ai" && d.summary)
            .map((d) => (
              <li key={d.name}>
                <strong>{d.name}.</strong> {d.summary}
              </li>
            ))}
        </ul>
        {roadmap("ai")}
      </div>
      <div className="card small">
        <h2>Method and limits</h2>
        <ul>
          {r.limits.map((l) => (
            <li key={l}>{l}</li>
          ))}
        </ul>
        <p className="muted">Regulation references: {r.sources.join("; ")}.</p>
      </div>
    </section>
  );
}
