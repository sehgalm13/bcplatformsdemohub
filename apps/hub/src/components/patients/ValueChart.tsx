"use client";

import { useState } from "react";
import { TableView, TipRow, useTooltip, useWidth } from "@/components/charts/common";
import type { ValuePoint } from "@/lib/detailed-page-model";

const M = { top: 14, right: 64, bottom: 28, left: 56 };
const day = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const show = (v: number) => v.toLocaleString("en-GB", { maximumFractionDigits: 2 });

/** Round steps for an axis: 1, 2 or 5 times a power of ten. */
function steps(lo: number, hi: number, n = 4) {
  const raw = (hi - lo) / n || 1;
  const p = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map((k) => k * p).find((s) => s >= raw)!;
  const out: number[] = [];
  for (let v = Math.floor(lo / step) * step; v <= hi + step * 0.999; v += step) out.push(Number(v.toPrecision(12)));
  return out;
}

/** One test over the years. */
export function ValueChart({ name, unit, points }: { name: string; unit: string; points: ValuePoint[] }) {
  const tip = useTooltip();
  const W = useWidth(tip.ref, 900, 320);
  const [at, setAt] = useState<number | null>(null);
  if (points.length < 2)
    return (
      <p className="muted" data-testid="dp-value-one">
        {points.length ? `Measured once: ${show(points[0].value)}${unit ? ` ${unit}` : ""} on ${day(points[0].date)}.` : "No numbers recorded for this test."}
      </p>
    );
  const H = Math.round(Math.min(280, Math.max(200, W * 0.26)));
  const t0 = Date.parse(points[0].date);
  const t1 = Date.parse(points[points.length - 1].date);
  const ys = steps(Math.min(...points.map((p) => p.value)), Math.max(...points.map((p) => p.value)));
  const [lo, hi] = [ys[0], ys[ys.length - 1]];
  const x = (d: string) => M.left + ((Date.parse(d) - t0) / Math.max(1, t1 - t0)) * (W - M.left - M.right);
  const y = (v: number) => M.top + (1 - (v - lo) / (hi - lo || 1)) * (H - M.top - M.bottom);
  const years = [...new Set(points.map((p) => p.date.slice(0, 4)))];
  const every = Math.ceil(years.length / Math.max(2, Math.floor((W - M.left - M.right) / 60)));
  const last = points[points.length - 1];
  const move = (e: React.PointerEvent<SVGRectElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const px = M.left + ((e.clientX - box.left) / box.width) * (W - M.left - M.right);
    let best = 0;
    points.forEach((p, i) => { if (Math.abs(x(p.date) - px) < Math.abs(x(points[best].date) - px)) best = i; });
    setAt(best);
    tip.place(e.clientX, e.clientY, <TipRow value={`${show(points[best].value)}${unit ? ` ${unit}` : ""}`} label={day(points[best].date)} />);
  };
  return (
    <div className="chart dp-value" ref={tip.ref} data-testid="dp-value">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${name}: ${points.length} values from ${day(points[0].date)} to ${day(last.date)}`}>
        {ys.map((v) => (
          <g key={v}>
            <line className="grid" x1={M.left} x2={W - M.right} y1={y(v)} y2={y(v)} />
            <text x={M.left - 8} y={y(v)} textAnchor="end" dominantBaseline="middle">
              {show(v)}
            </text>
          </g>
        ))}
        {years.filter((_, i) => i % every === 0).map((yr) => {
          const px = x(points.find((p) => p.date.startsWith(yr))!.date);
          return (
            <text key={yr} x={px} y={H - 8} textAnchor="middle">
              {yr}
            </text>
          );
        })}
        <path className="dp-line" d={points.map((p, i) => `${i ? "L" : "M"}${x(p.date).toFixed(1)},${y(p.value).toFixed(1)}`).join(" ")} />
        {points.length <= 60 && points.map((p) => <circle key={p.date} className="dp-dot" cx={x(p.date)} cy={y(p.value)} r={4} />)}
        <text className="dp-last" x={x(last.date) + 9} y={y(last.value)} dominantBaseline="central">
          {show(last.value)}
        </text>
        {at !== null && <circle className="dp-dot dp-at" cx={x(points[at].date)} cy={y(points[at].value)} r={5.5} />}
        <rect className="dp-hit" x={M.left} y={M.top} width={W - M.left - M.right} height={H - M.top - M.bottom} onPointerMove={move} onPointerLeave={() => { setAt(null); tip.hide(); }} />
      </svg>
      <TableView caption={`${name} over time`} head={["Date", `Value${unit ? ` (${unit})` : ""}`]} rows={[...points].reverse().map((p) => [day(p.date), show(p.value)])} />
      {tip.node}
    </div>
  );
}
