"use client";

import { useState } from "react";
import type { SimulatorResult } from "@/lib/simulator-query";
import { Legend, TableView, TipRow, pct, seriesColor, useTooltip, useWidth } from "./common";

const M = { top: 12, right: 110, bottom: 40, left: 52 };
const HORIZON = 60;

/** Kaplan-Meier curves, up to three groups, on one y-scale (0-100%). */
export function SurvivalCurves({ result, height }: { result: SimulatorResult; height?: number }) {
  const tip = useTooltip();
  const W = useWidth(tip.ref);
  const H = height ?? Math.round(Math.min(380, Math.max(260, W * 0.42)));
  const [cross, setCross] = useState<number | null>(null);
  const surv = result.survival;
  if (!surv || surv.groups.length === 0) {
    return <p className="muted">Not enough patients with mortality follow-up for survival curves (needs 20 per group).</p>;
  }
  const pw = W - M.left - M.right;
  const ph = H - M.top - M.bottom;
  const x = (t: number) => M.left + (t / HORIZON) * pw;
  const y = (s: number) => M.top + (1 - s) * ph;
  const groups = surv.groups.map((g, i) => ({ ...g, color: seriesColor(i) }));
  const stepPath = (pts: { t: number; s: number }[]) =>
    pts.reduce((d, p, i) => (i === 0 ? `M${x(p.t)},${y(p.s)}` : `${d} H${x(p.t)} V${y(p.s)}`), "");

  const onMove = (e: React.PointerEvent<SVGRectElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const t = Math.max(0, Math.min(HORIZON, Math.round(((e.clientX - box.left) / box.width) * HORIZON)));
    setCross(t);
    tip.place(
      e.clientX,
      e.clientY,
      <>
        <div className="small muted">Month {t}</div>
        {groups.map((g) => (
          <TipRow key={g.key} color={g.color} value={pct(g.points[t].s)} label={g.label} />
        ))}
      </>,
    );
  };

  return (
    <div className="chart" ref={tip.ref}>
      <Legend
        kind="line"
        items={groups.map((g) => ({
          label: `${g.label} (n=${g.n.toLocaleString("en-GB")}, median ${g.medianMonths === null ? "not reached" : `${g.medianMonths} mo`})`,
          color: g.color,
        }))}
      />
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={surv.title}>
        {[0, 0.25, 0.5, 0.75, 1].map((s) => (
          <g key={s}>
            <line className="grid" x1={M.left} x2={M.left + pw} y1={y(s)} y2={y(s)} />
            <text x={M.left - 8} y={y(s)} textAnchor="end" dominantBaseline="middle">
              {pct(s)}
            </text>
          </g>
        ))}
        {[0, 12, 24, 36, 48, 60].map((t) => (
          <text key={t} x={x(t)} y={H - M.bottom + 18} textAnchor="middle">
            {t}
          </text>
        ))}
        <text x={M.left + pw / 2} y={H - 4} textAnchor="middle">
          Months from diagnosis
        </text>
        <line className="axis" x1={M.left} x2={M.left + pw} y1={y(0)} y2={y(0)} />
        {groups.map((g) => (
          <path key={g.key} d={stepPath(g.points)} fill="none" stroke={g.color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
        ))}
        {/* End labels: value at the line end, with a leader so close lines stay readable */}
        {placeEndLabels(groups.map((g) => y(g.points[HORIZON].s))).map((ly, i) => {
          const g = groups[i];
          const end = g.points[HORIZON];
          return (
            <g key={g.key}>
              {Math.abs(ly - y(end.s)) > 2 && <line x1={x(HORIZON) + 6} y1={y(end.s)} x2={x(HORIZON) + 18} y2={ly} stroke={g.color} strokeWidth={1} />}
              <circle cx={x(HORIZON)} cy={y(end.s)} r={4} fill={g.color} stroke="var(--bc-chart-surface)" strokeWidth={2} />
              <text x={x(HORIZON) + 24} y={ly} dominantBaseline="middle">
                <tspan className="strong">{pct(end.s)}</tspan>
                <tspan dx={4}>at 5 y</tspan>
              </text>
            </g>
          );
        })}
        {cross !== null && <line className="axis" x1={x(cross)} x2={x(cross)} y1={M.top} y2={y(0)} />}
        <rect
          x={M.left}
          y={M.top}
          width={pw}
          height={ph}
          fill="transparent"
          onPointerMove={onMove}
          onPointerLeave={() => {
            setCross(null);
            tip.hide();
          }}
        />
      </svg>
      {tip.node}
      <TableView
        caption={surv.title}
        head={["Group", "Patients", "Deaths", "Median (months)", "1 y", "2 y", "5 y", "At risk 12 / 24 / 60 mo"]}
        rows={groups.map((g) => [
          g.label,
          g.n.toLocaleString("en-GB"),
          g.events.toLocaleString("en-GB"),
          g.medianMonths ?? "not reached",
          pct(g.points[12].s),
          pct(g.points[24].s),
          pct(g.points[60].s),
          [12, 24, 60].map((t) => g.atRisk.find((a) => a.t === t)?.n ?? 0).join(" / "),
        ])}
      />
    </div>
  );
}


/** Keep end labels beside their lines, nudged apart only as much as needed (min 18px). */
function placeEndLabels(ys: number[], gap = 18): number[] {
  const order = ys.map((y, i) => ({ y, i })).sort((a, b) => a.y - b.y);
  for (let k = 1; k < order.length; k++) {
    if (order[k].y - order[k - 1].y < gap) order[k].y = order[k - 1].y + gap;
  }
  const out = new Array<number>(ys.length);
  for (const o of order) out[o.i] = o.y;
  return out;
}
