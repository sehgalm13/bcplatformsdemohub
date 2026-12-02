"use client";

import type { SimulatorResult } from "@/lib/simulator-query";
import { Legend, TableView, TipRow, pct, seriesColor, useTooltip, useWidth } from "./common";

const ROW = 40;
const BAR = 24;
const LABEL_W = 120;
const GAP = 2;

/** First-line treatment mix per country: 100% stacked bars, colours fixed by treatment. */
export function TreatmentBars({ result }: { result: SimulatorResult }) {
  const tip = useTooltip();
  const W = useWidth(tip.ref);
  const { series, rows } = result.treatments;
  const color = (id: string) => seriesColor(series.findIndex((s) => s.id === id));
  const used = series.filter((s) => rows.some((r) => (r.shares?.[s.id] ?? 0) > 0));
  const plotW = W - LABEL_W - 70;
  const H = rows.length * ROW;

  return (
    <div className="chart" ref={tip.ref}>
      <Legend items={used.map((s) => ({ label: s.name, color: color(s.id) }))} />
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="First-line treatment by country">
        {rows.map((r, i) => {
          const y = i * ROW + (ROW - BAR) / 2;
          let x = LABEL_W;
          const segs = r.shares ? used.filter((s) => (r.shares![s.id] ?? 0) > 0) : [];
          return (
            <g key={r.code}>
              <clipPath id={`tx-${r.code}`}>
                <path d={`M${LABEL_W},${y} h${plotW - 4} a4,4 0 0 1 4,4 v${BAR - 8} a4,4 0 0 1 -4,4 h${-(plotW - 4)} z`} />
              </clipPath>
              <text x={LABEL_W - 12} y={y + BAR / 2} textAnchor="end" dominantBaseline="middle" className="ink">
                {r.country}
              </text>
              {!r.shares && (
                <text x={LABEL_W} y={y + BAR / 2} dominantBaseline="middle">
                  Fewer than 10 patients
                </text>
              )}
              {segs.map((s, j) => {
                const share = r.shares![s.id];
                const w = Math.max(1, share * plotW - (j < segs.length - 1 ? GAP : 0));
                const sx = x;
                x += share * plotW;
                const fits = w > 40;
                // Label ink inside a fill: near-black on the yellow slot, white elsewhere.
                const dark = series.findIndex((x) => x.id === s.id) % 7 === 3;
                return (
                  <g key={s.id} className="mark" {...tip.handlers(<TipRow value={pct(share)} label={`${s.name} · ${r.country}`} color={color(s.id)} />)}>
                    <rect x={sx} y={y} width={w} height={BAR} fill={color(s.id)} clipPath={`url(#tx-${r.code})`} />
                    {fits && (
                      <text x={sx + 6} y={y + BAR / 2} dominantBaseline="middle" style={{ fill: dark ? "var(--bc-chart-on-fill-dark)" : "var(--bc-chart-on-fill-light)", fontWeight: 600 }}>
                        {pct(share)}
                      </text>
                    )}
                  </g>
                );
              })}
              <text x={LABEL_W + plotW + 10} y={y + BAR / 2} dominantBaseline="middle">
                n={r.n.display}
              </text>
            </g>
          );
        })}
      </svg>
      {tip.node}
      <TableView
        caption="First-line treatment share by country"
        head={["Country", "Patients", ...used.map((s) => s.name)]}
        rows={rows.map((r) => [r.country, r.n.display, ...used.map((s) => (r.shares ? pct(r.shares[s.id] ?? 0) : "-"))])}
      />
    </div>
  );
}
