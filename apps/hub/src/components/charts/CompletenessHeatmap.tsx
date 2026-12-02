"use client";

import type { SimulatorResult } from "@/lib/simulator-query";
import { TableView, TipRow, pct, useTooltip, useWidth } from "./common";

const STEPS = [100, 200, 300, 400, 500, 600, 700];
/** Sequential, one hue: light = little data, dark = most patients have it. */
const fill = (v: number) => `var(--bc-chart-seq-${STEPS[Math.min(STEPS.length - 1, Math.floor(v * STEPS.length))]})`;
const inkOn = (v: number) => (v >= 3 / 7 ? "var(--bc-chart-on-fill-light)" : "var(--bc-color-ink)");

const CELL_H = 30;
const LABEL_W = 150;
const GAP = 2;

/** Share of the cohort with each data type, per site. Shows what each site can and cannot answer. */
export function CompletenessHeatmap({ result, level = "site" }: { result: SimulatorResult; level?: "site" | "country" }) {
  const tip = useTooltip();
  const width = useWidth(tip.ref);
  const { dataTypes } = result.completeness;
  const rows = level === "country" ? byCountry(result) : result.completeness.rows;
  const CELL_W = Math.max(56, (width - LABEL_W) / dataTypes.length);
  const shown = rows.filter((r) => r.rates);
  const hidden = rows.length - shown.length;
  const W = LABEL_W + dataTypes.length * CELL_W;
  const H = 34 + shown.length * CELL_H;

  return (
    <div className="chart" ref={tip.ref}>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Data completeness by site">
        {dataTypes.map((d, j) => (
          <text key={d.id} x={LABEL_W + j * CELL_W + CELL_W / 2} y={18} textAnchor="middle" className="ink">
            {CELL_W < 100 ? d.short : d.name}
          </text>
        ))}
        {shown.map((r, i) => (
          <g key={r.siteId}>
            <text x={LABEL_W - 10} y={34 + i * CELL_H + CELL_H / 2} textAnchor="end" dominantBaseline="middle" className="ink">
              {r.site.replace("Synthetic site ", "Site ")} <tspan dx={4}>n={r.n.display}</tspan>
            </text>
            {dataTypes.map((d, j) => {
              const v = r.rates![d.id];
              const cx = LABEL_W + j * CELL_W;
              const cy = 34 + i * CELL_H;
              return (
                <g key={d.id} className="mark" {...tip.handlers(<TipRow value={pct(v)} label={`${d.name} · ${r.site}`} />)}>
                  <rect x={cx + GAP / 2} y={cy + GAP / 2} width={CELL_W - GAP} height={CELL_H - GAP} rx={4} fill={fill(v)} />
                  <text x={cx + CELL_W / 2} y={cy + CELL_H / 2} textAnchor="middle" dominantBaseline="middle" style={{ fill: inkOn(v), fontWeight: 600 }}>
                    {pct(v)}
                  </text>
                </g>
              );
            })}
          </g>
        ))}
      </svg>
      {tip.node}
      {hidden > 0 && (
        <p className="muted small">
          {hidden} site{hidden > 1 ? "s" : ""} with fewer than 10 patients not shown.
        </p>
      )}
      <TableView
        caption="Share of patients with each data type, by site"
        head={["Site", "Patients", ...dataTypes.map((d) => d.name)]}
        rows={rows.map((r) => [r.site, r.n.display, ...dataTypes.map((d) => (r.rates ? pct(r.rates[d.id]) : "-"))])}
      />
    </div>
  );
}

/** Country rows: patient-weighted average of the site rates (suppressed sites left out). */
function byCountry(result: SimulatorResult): SimulatorResult["completeness"]["rows"] {
  const { dataTypes, rows } = result.completeness;
  return result.byCountry.map((c, i) => {
    const sites = rows.filter((r) => r.country === c.code && r.rates && r.n.value);
    const n = sites.reduce((s, r) => s + (r.n.value ?? 0), 0);
    return {
      siteId: -1 - i,
      site: c.name,
      country: c.code,
      n: c.count,
      rates: n ? Object.fromEntries(dataTypes.map((d) => [d.id, sites.reduce((s, r) => s + r.rates![d.id] * (r.n.value ?? 0), 0) / n])) : null,
    };
  });
}
