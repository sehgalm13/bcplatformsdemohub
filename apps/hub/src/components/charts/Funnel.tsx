"use client";

import type { SimulatorResult } from "@/lib/simulator-query";
import { TableView, TipRow, pct, useTooltip, useWidth } from "./common";

const ROW = 40;
const BAR = 22;
const VALUE_W = 120;

/** Attrition funnel: how each criterion narrows the cohort. Single series, one hue. */
export function Funnel({ result }: { result: SimulatorResult }) {
  const tip = useTooltip();
  const W = useWidth(tip.ref);
  const LABEL_W = Math.min(340, Math.round(W * 0.38));
  const steps = result.funnel;
  const first = steps[0]?.count.value ?? 0;
  const plotW = W - LABEL_W - VALUE_W;
  const H = steps.length * ROW + 8;
  const width = (v: number | null) => (first > 0 && v !== null ? Math.max(4, (v / first) * plotW) : 4);

  return (
    <div className="chart" ref={tip.ref}>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Attrition funnel">
        <line className="axis" x1={LABEL_W} x2={LABEL_W} y1={0} y2={H - 4} />
        {steps.map((s, i) => {
          const y = i * ROW + (ROW - BAR) / 2;
          const w = width(s.count.value);
          const prev = i > 0 ? steps[i - 1].count.value : null;
          const kept = s.count.value !== null && first > 0 ? s.count.value / first : null;
          return (
            <g
              key={i}
              className="mark"
              {...tip.handlers(
                <>
                  <TipRow value={s.count.display} label={s.label} />
                  {kept !== null && <TipRow value={pct(kept, 1)} label="of starting population" />}
                  {prev && s.count.value !== null && i > 0 && <TipRow value={pct(s.count.value / prev, 1)} label="kept from previous step" />}
                </>,
              )}
            >
              <rect x={0} y={i * ROW} width={W} height={ROW} fill="transparent" />
              <text x={LABEL_W - 12} y={y + BAR / 2} textAnchor="end" dominantBaseline="middle" className={i === steps.length - 1 ? "strong" : "ink"}>
                {fit(s.label, LABEL_W - 16)}
                <title>{s.label}</title>
              </text>
              {/* Square at the baseline, 4px rounded data end */}
              <path
                d={`M${LABEL_W},${y} h${w - 4} a4,4 0 0 1 4,4 v${BAR - 8} a4,4 0 0 1 -4,4 h${-(w - 4)} z`}
                fill={i === steps.length - 1 ? "var(--bc-chart-seq-600)" : "var(--bc-chart-seq-400)"}
              />
              <text x={LABEL_W + w + 8} y={y + BAR / 2} dominantBaseline="middle">
                <tspan className="strong">{s.count.display}</tspan>
                {i > 0 && kept !== null && <tspan dx={6}>{pct(kept, kept < 0.1 ? 1 : 0)}</tspan>}
              </text>
            </g>
          );
        })}
      </svg>
      {tip.node}
      <TableView
        caption="Attrition funnel"
        head={["Step", "Patients", "Of start"]}
        rows={steps.map((s) => [s.label, s.count.display, s.count.value !== null && first ? pct(s.count.value / first, 1) : "-"])}
      />
    </div>
  );
}

/** Shorten a label to fit a width (approx. 6.6px per character at 12px); full text stays in the tooltip and table. */
function fit(label: string, width: number): string {
  const max = Math.floor(width / 6.6);
  return label.length <= max ? label : `${label.slice(0, Math.max(1, max - 1)).trimEnd()}…`;
}
