"use client";

import { useCallback, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react";

export const LABEL = "Illustrative (synthetic data)";

/** Categorical slots in validated order; an entity keeps its slot whatever is filtered. */
export const SERIES = [1, 2, 3, 4, 5, 6, 7].map((n) => `var(--bc-chart-series-${n})`);
export const seriesColor = (index: number) => SERIES[index % SERIES.length];

export function SyntheticLabel() {
  return (
    <span className="label-synthetic" data-testid="synthetic-label">
      {LABEL}
    </span>
  );
}

export const pct = (v: number, digits = 0) => `${(v * 100).toFixed(digits)}%`;

/** Draw at the container's real width so text stays at its true size. */
export function useWidth(ref: RefObject<HTMLElement | null>, fallback = 960, min = 300) {
  const [w, setW] = useState(fallback);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(min, Math.round(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref, min]);
  return w;
}

/** The height of an element that a layout stretches, as `useWidth` for its width. */
export function useHeight(ref: RefObject<HTMLElement | null>, fallback = 640, min = 300) {
  const [h, setH] = useState(fallback);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setH(Math.max(min, Math.round(e.contentRect.height))));
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref, min]);
  return h;
}

interface TipState {
  x: number;
  y: number;
  content: ReactNode;
}

/** One tooltip per chart. Values lead, labels follow; shown on hover and keyboard focus. */
export function useTooltip() {
  const ref = useRef<HTMLDivElement>(null);
  const [tip, setTip] = useState<TipState | null>(null);

  const place = useCallback((clientX: number, clientY: number, content: ReactNode) => {
    const box = ref.current?.getBoundingClientRect();
    if (!box) return;
    setTip({ x: clientX - box.left, y: clientY - box.top, content });
  }, []);

  const handlers = useCallback(
    (content: ReactNode) => ({
      onPointerMove: (e: React.PointerEvent) => place(e.clientX, e.clientY, content),
      onPointerLeave: () => setTip(null),
      onFocus: (e: React.FocusEvent<Element>) => {
        const r = e.currentTarget.getBoundingClientRect();
        place(r.left + r.width / 2, r.top, content);
      },
      onBlur: () => setTip(null),
      tabIndex: 0,
    }),
    [place],
  );

  const node = tip ? (
    <div className="chart-tip" role="status" style={{ left: tip.x + 12, top: tip.y + 12 }}>
      {tip.content}
    </div>
  ) : null;

  return { ref, handlers, place, hide: () => setTip(null), node };
}

export function TipRow({ value, label, color }: { value: ReactNode; label: ReactNode; color?: string }) {
  return (
    <div className="chart-tip-row">
      {color && <span className="chart-tip-key" style={{ background: color }} />}
      <strong>{value}</strong>
      <span>{label}</span>
    </div>
  );
}

/** Every chart's values are reachable without hovering. */
export function TableView({ caption, head, rows }: { caption: string; head: string[]; rows: ReactNode[][] }) {
  return (
    <details className="chart-table">
      <summary>Table</summary>
      <table>
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr>
            {head.map((h) => (
              <th key={h}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>
              {r.map((c, j) => (
                <td key={j}>{c}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </details>
  );
}

export function Legend({ items, kind = "rect" }: { items: { label: string; color: string }[]; kind?: "rect" | "line" }) {
  return (
    <ul className="chart-legend">
      {items.map((i) => (
        <li key={i.label}>
          <span className={kind === "line" ? "chart-key-line" : "chart-key-rect"} style={{ background: i.color }} />
          {i.label}
        </li>
      ))}
    </ul>
  );
}
