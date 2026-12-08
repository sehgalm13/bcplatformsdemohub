import type { DomainResult } from "@demo-hub/content";

/**
 * Current maturity against target for each domain (dot plot, 1 to 5). Expert-validated score as a
 * filled dot, the target as an outlined diamond, the self-assessment (if any) as a hollow dot.
 * Numbers are printed so the chart reads without hover; a table view follows for screen readers.
 */
export function ReadinessProfile({ domains, label, showSelf = true }: { domains: DomainResult[]; label: string; showSelf?: boolean }) {
  const W = 760;
  const left = 320;
  const right = 76;
  const rowH = 30;
  const top = 26;
  const H = top + domains.length * rowH + 8;
  const x = (v: number) => left + ((v - 1) / 4) * (W - left - right);
  const hasSelf = showSelf && domains.some((d) => d.selfScore !== null);
  return (
    <figure className="eh-profile" data-testid="readiness-profile">
      <figcaption className="eh-fig-head">
        <span>{label}</span>
        <span className="eh-legend">
          <span>
            <svg width="12" height="12" aria-hidden="true">
              <circle cx="6" cy="6" r="5" fill="var(--bc-chart-series-1)" />
            </svg>{" "}
            Expert score
          </span>
          <span>
            <svg width="12" height="12" aria-hidden="true">
              <path d="M6 1 L11 6 L6 11 L1 6 Z" fill="none" stroke="var(--bc-color-ink)" strokeWidth="1.5" />
            </svg>{" "}
            Target
          </span>
          {hasSelf && (
            <span>
              <svg width="12" height="12" aria-hidden="true">
                <circle cx="6" cy="6" r="4.5" fill="none" stroke="var(--bc-chart-series-2)" strokeWidth="2" />
              </svg>{" "}
              Self-assessed
            </span>
          )}
        </span>
      </figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${label}: expert score against target per domain`}>
        {[1, 2, 3, 4, 5].map((v) => (
          <g key={v}>
            <line x1={x(v)} x2={x(v)} y1={top - 6} y2={H - 6} stroke="var(--bc-chart-grid)" />
            <text x={x(v)} y={top - 12} textAnchor="middle" className="eh-axis">
              {v}
            </text>
          </g>
        ))}
        {domains.map((d, i) => {
          const y = top + i * rowH + rowH / 2;
          return (
            <g key={d.id}>
              <text x={left - 10} y={y + 4} textAnchor="end" className="eh-row-label">
                {d.name}
              </text>
              {d.score !== null && d.score < d.target && (
                <line x1={x(d.score)} x2={x(d.target)} y1={y} y2={y} stroke="var(--bc-chart-series-1)" strokeOpacity="0.35" strokeWidth="6" strokeLinecap="round" />
              )}
              <path d={`M${x(d.target)} ${y - 7} L${x(d.target) + 7} ${y} L${x(d.target)} ${y + 7} L${x(d.target) - 7} ${y} Z`} fill="var(--bc-chart-surface)" stroke="var(--bc-color-ink)" strokeWidth="1.5" />
              {hasSelf && d.selfScore !== null && <circle cx={x(d.selfScore)} cy={y} r="5.5" fill="none" stroke="var(--bc-chart-series-2)" strokeWidth="2.2" />}
              {d.score !== null && <circle cx={x(d.score)} cy={y} r="6.5" fill="var(--bc-chart-series-1)" stroke="var(--bc-chart-surface)" strokeWidth="1.5" />}
              <text x={W - right + 12} y={y + 4} className="eh-row-value">
                {d.score === null ? "not scored" : `${d.score.toFixed(1)} / ${d.target}`}
              </text>
            </g>
          );
        })}
      </svg>
      <details className="eh-table-view">
        <summary>Table</summary>
        <table className="ev-table">
          <thead>
            <tr>
              <th scope="col">Domain</th>
              <th scope="col">Expert score</th>
              <th scope="col">Target</th>
              {hasSelf && <th scope="col">Self-assessed</th>}
              <th scope="col">Questions scored</th>
            </tr>
          </thead>
          <tbody>
            {domains.map((d) => (
              <tr key={d.id}>
                <td>{d.name}</td>
                <td>{d.score === null ? "·" : d.score.toFixed(1)}</td>
                <td>{d.target}</td>
                {hasSelf && <td>{d.selfScore === null ? "·" : d.selfScore.toFixed(1)}</td>}
                <td>
                  {d.validated} of {d.questions}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}
