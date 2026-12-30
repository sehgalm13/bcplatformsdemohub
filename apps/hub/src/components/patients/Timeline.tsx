"use client";

import { Fragment, useMemo, useState } from "react";
import { useTooltip, useWidth } from "@/components/charts/common";
import type { Lane, LaneRow } from "@/lib/detailed-page-model";

const ROW = 24;
const day = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const RANGES = [["life", "Whole life"], ["10", "Last 10 years"], ["2", "Last 2 years"]] as const;

/** A patient's history on one time axis: diagnoses and medicines as bars, single days as marks. The chosen disease stands out. */
export function Timeline({ lanes, from, to, died, disease }: { lanes: Lane[]; from: string; to: string; died: boolean; disease: string }) {
  const tip = useTooltip();
  const W = useWidth(tip.ref, 1000, 420);
  const [range, setRange] = useState<(typeof RANGES)[number][0]>("life");
  const [open, setOpen] = useState<Set<string>>(() => new Set());
  const label = Math.round(Math.min(320, Math.max(150, W * 0.27)));
  const end = Date.parse(to);
  const start = range === "life" ? Date.parse(from) : Math.max(Date.parse(from), end - Number(range) * 365.25 * 86400000);
  const right = 14;
  const pw = W - label - right;
  const x = (t: number) => label + ((Math.min(end, Math.max(start, t)) - start) / Math.max(1, end - start)) * pw;
  const ticks = useMemo(() => {
    const a = new Date(start).getUTCFullYear();
    const b = new Date(end).getUTCFullYear();
    const step = [1, 2, 5, 10, 20].find((s) => (b - a) / s <= Math.max(4, pw / 80)) ?? 20;
    return Array.from({ length: Math.floor(b / step) - Math.ceil(a / step) + 1 }, (_, i) => (Math.ceil(a / step) + i) * step).filter((y) => Date.UTC(y, 0, 1) >= start && Date.UTC(y, 0, 1) <= end);
  }, [start, end, pw]);

  const inRange = (r: LaneRow) => r.spans.some(([a, b]) => Date.parse(b ?? to) >= start && Date.parse(a) <= end);
  return (
    <div className="chart dp-tl" ref={tip.ref} data-testid="dp-timeline">
      <div className="dp-tl-head">
        <p className="dp-tl-key small">
          {disease && (
            <>
              <span className="dp-key dp-key-own" /> {disease} and its treatment <span className="dp-key" /> everything else
            </>
          )}
        </p>
        <div className="dp-range" role="group" aria-label="Period">
          {RANGES.map(([id, name]) => (
            <button key={id} type="button" aria-pressed={range === id} onClick={() => setRange(id)}>
              {name}
            </button>
          ))}
        </div>
      </div>
      {lanes.map((l) => {
        const seen = l.rows.filter(inRange);
        const all = open.has(l.id);
        const rows = all || seen.length <= l.first + 1 ? seen : seen.slice(0, l.first);
        const H = rows.length * ROW + 6;
        return (
          <Fragment key={l.id}>
            <div className="dp-lane-head">
              <h3>
                {l.title} <span className="muted">{seen.length === l.rows.length ? l.rows.length : `${seen.length} of ${l.rows.length}`}</span>
              </h3>
              {(all || rows.length < seen.length) && (
                <button type="button" className="secondary dp-more" aria-expanded={all} onClick={() => setOpen((o) => { const n = new Set(o); if (all) n.delete(l.id); else n.add(l.id); return n; })}>
                  {all ? "Show fewer" : `Show all ${seen.length}`}
                </button>
              )}
            </div>
            {rows.length ? (
              <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${l.title}: ${rows.map((r) => `${r.name}, ${r.note}`).join("; ")}`}>
                {ticks.map((y) => (
                  <line key={y} className="grid" x1={x(Date.UTC(y, 0, 1))} x2={x(Date.UTC(y, 0, 1))} y1={0} y2={H} />
                ))}
                {rows.map((r, i) => (
                  <Row key={r.key} r={r} y={i * ROW + ROW / 2 + 2} x={x} label={label} start={start} end={end} to={to} handlers={tip.handlers} />
                ))}
              </svg>
            ) : (
              <p className="small muted">Nothing in this period.</p>
            )}
          </Fragment>
        );
      })}
      <svg viewBox={`0 0 ${W} 24`} aria-hidden="true">
        <line className="axis" x1={label} x2={W - right} y1={1} y2={1} />
        {ticks.map((y) => (
          <text key={y} x={x(Date.UTC(y, 0, 1))} y={17} textAnchor="middle">
            {y}
          </text>
        ))}
      </svg>
      {died && <p className="small muted dp-died">The history ends with the patient&apos;s death on {day(to)}.</p>}
      {tip.node}
    </div>
  );
}

function Row({ r, y, x, label, start, end, to, handlers }: { r: LaneRow; y: number; x: (t: number) => number; label: number; start: number; end: number; to: string; handlers: ReturnType<typeof useTooltip>["handlers"] }) {
  const max = Math.floor((label - 14) / 6.6);
  const name = r.name.length > max ? `${r.name.slice(0, max - 1).trimEnd()}…` : r.name;
  const content = (
    <>
      <strong>{r.name}</strong>
      <div>{r.note.charAt(0).toUpperCase() + r.note.slice(1)}</div>
      <div className="muted">{r.spans[0][0] === (r.spans[r.spans.length - 1][1] ?? "") ? day(r.spans[0][0]) : `${day(r.spans[0][0])} to ${r.spans[r.spans.length - 1][1] ? day(r.spans[r.spans.length - 1][1]!) : "now"}`}</div>
    </>
  );
  // Days so close that their marks touch are drawn as one mark: hundreds of dialysis sessions stay quick to draw.
  const marks: { a: number; b: number; open: boolean; point: boolean }[] = [];
  for (const [a, b] of r.spans) {
    const s = Date.parse(a);
    const e = Date.parse(b ?? to);
    if (e < start || s > end) continue;
    const m = { a: x(s), b: x(e), open: b === null, point: a === b };
    const last = marks[marks.length - 1];
    if (last && last.point && m.point && m.a - last.b < 3) last.b = m.b;
    else marks.push(m);
  }
  return (
    <g className={`dp-row ${r.own ? "dp-own" : ""}`} {...handlers(content)} aria-label={`${r.name}: ${r.note}`}>
      <rect className="dp-hit" x={0} y={y - ROW / 2} width={x(end) + 14} height={ROW} />
      <text x={label - 10} y={y} textAnchor="end" dominantBaseline="central">
        {name}
      </text>
      {marks.map((m, i) =>
        m.point && m.b - m.a < 3 ? <circle key={i} cx={(m.a + m.b) / 2} cy={y} r={4.5} /> : <path key={i} d={m.point ? bar(m.a - 4.5, m.b + 4.5, y, 9, false) : bar(m.a, Math.max(m.b, m.a + 5), y, 10, m.open)} />,
      )}
    </g>
  );
}

/** A bar; one that is still going on ends in a point. */
function bar(a: number, b: number, y: number, h: number, open: boolean) {
  const t = y - h / 2;
  const r = Math.min(3, (b - a) / 2);
  return open && b - a > 9 ? `M${a + r},${t} H${b - 5} L${b + 1},${y} L${b - 5},${t + h} H${a + r} Q${a},${t + h} ${a},${t + h - r} V${t + r} Q${a},${t} ${a + r},${t} Z` : `M${a + r},${t} H${b - r} Q${b},${t} ${b},${t + r} V${t + h - r} Q${b},${t + h} ${b - r},${t + h} H${a + r} Q${a},${t + h} ${a},${t + h - r} V${t + r} Q${a},${t} ${a + r},${t} Z`;
}
