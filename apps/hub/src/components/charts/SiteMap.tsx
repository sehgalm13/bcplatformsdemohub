"use client";

import { geoNaturalEarth1, geoPath } from "d3-geo";
import type { FeatureCollection, Geometry } from "geojson";
import { useMemo } from "react";
import { feature } from "topojson-client";
import type { GeometryCollection, Topology } from "topojson-specification";
import world from "world-atlas/countries-110m.json";
import type { SimulatorResult } from "@/lib/simulator-query";
import { TableView, TipRow, useTooltip, useWidth } from "./common";

const MAX_R = 30;
const topo = world as unknown as Topology<{ countries: GeometryCollection }>;
const countries = feature(topo, topo.objects.countries) as FeatureCollection<Geometry>;

/** Where the patients are: one circle per synthetic site, area proportional to count. */
export function SiteMap({ result, ratio = 0.5, maxHeight }: { result: SimulatorResult; ratio?: number; maxHeight?: number }) {
  const tip = useTooltip();
  const W = useWidth(tip.ref);
  // On wide pages the map widens rather than growing taller than maxHeight (the fit below uses any shape).
  const height = Math.round(maxHeight ? Math.min(W * ratio, maxHeight) : W * ratio);
  const sites = result.bySite;

  const { path, project } = useMemo(() => {
    // Fit the view to the selected sites, padded so circles and context stay in frame.
    const lons = sites.map((s) => s.lon);
    const lats = sites.map((s) => s.lat);
    const pad = 9;
    // All four corners: on this projection longitudes converge toward the poles, so two
    // corners alone would cut off low-latitude sites at the edges.
    const [x0, x1] = [Math.min(...lons) - pad, Math.max(...lons) + pad];
    const [y0, y1] = [Math.min(...lats) - pad, Math.max(...lats) + pad];
    const frame = { type: "MultiPoint" as const, coordinates: [[x0, y0], [x1, y0], [x0, y1], [x1, y1]] };
    const projection = geoNaturalEarth1().fitExtent([[8, 8], [W - 8, height - 8]], frame);
    return { path: geoPath(projection), project: (lon: number, lat: number) => projection([lon, lat]) };
  }, [sites, height, W]);

  const max = Math.max(1, ...sites.map((s) => s.count.value ?? 0));
  const radius = (v: number | null) => (v === null ? 5 : v === 0 ? 0 : Math.max(6, Math.sqrt(v / max) * MAX_R));
  // Two round example sizes (e.g. 100 and 400), smaller first.
  const nice = (v: number) => {
    const p = 10 ** Math.floor(Math.log10(Math.max(1, v)));
    return Math.max(10, Math.floor(v / p) * p);
  };
  const legendValues = [...new Set([nice(max / 4), nice(max)])].filter((v) => v >= 10 && v <= max).sort((a, b) => a - b);

  return (
    <div className="chart" ref={tip.ref}>
      <svg viewBox={`0 0 ${W} ${height}`} style={{ overflow: "hidden" }} role="img" aria-label="Map of synthetic sites sized by patient count">
        <rect width={W} height={height} fill="var(--bc-chart-surface)" />
        <g>
          {countries.features.map((f, i) => (
            <path key={i} d={path(f) ?? undefined} fill="var(--bc-chart-land)" stroke="var(--bc-chart-land-edge)" strokeWidth={0.6} />
          ))}
        </g>
        <g>
          {[...sites]
            .sort((a, b) => (b.count.value ?? 0) - (a.count.value ?? 0))
            .map((s) => {
              const p = project(s.lon, s.lat);
              if (!p) return null;
              const r = radius(s.count.value);
              if (r === 0) return null;
              return (
                <g key={s.id} className="mark" {...tip.handlers(<TipRow value={s.count.display} label={`patients · ${s.name}`} />)}>
                  <circle cx={p[0]} cy={p[1]} r={Math.max(r, 12)} fill="transparent" />
                  <circle
                    cx={p[0]}
                    cy={p[1]}
                    r={r}
                    fill={s.count.value === null ? "var(--bc-chart-surface)" : "var(--bc-chart-series-1)"}
                    fillOpacity={s.count.value === null ? 1 : 0.78}
                    stroke={s.count.value === null ? "var(--bc-chart-series-1)" : "var(--bc-chart-surface)"}
                    strokeWidth={2}
                  />
                </g>
              );
            })}
        </g>
        {/* Country totals beside each cluster, nudged apart so they never overlap */}
        {placeLabels(
          result.byCountry.flatMap((c) => {
            const pts = sites
              .filter((s) => s.country === c.code)
              .map((s) => {
                const p = project(s.lon, s.lat);
                return p ? ([p[0], p[1], radius(s.count.value)] as [number, number, number]) : null;
              })
              .filter((p): p is [number, number, number] => p !== null);
            if (!pts.length || (c.count.value === 0)) return [];
            return [{ code: c.code, value: c.count.display, name: c.name, pts }];
          }),
          W,
          height,
        ).map((l) => (
          <g key={l.code}>
            {l.moved && <line x1={l.ax} y1={l.ay} x2={l.x + (l.flip ? 4 : -4)} y2={l.y} stroke="var(--bc-chart-axis)" strokeWidth={1} />}
            <text
              x={l.x}
              y={l.y}
              textAnchor={l.flip ? "end" : "start"}
              dominantBaseline="middle"
              style={{ paintOrder: "stroke", stroke: "var(--bc-chart-surface)", strokeWidth: 4 }}
            >
              <tspan className="strong">{l.value}</tspan>
              <tspan dx={5}>{l.name}</tspan>
            </text>
          </g>
        ))}
      </svg>
      {/* Plain-language legend, outside the map so it never covers a site */}
      <div className="map-legend">
        <span>Each blue circle is one synthetic site; bigger means more patients.</span>
        {legendValues.map((v) => (
          <span key={v} className="map-legend-item">
            <svg width={radius(v) * 2 + 4} height={radius(v) * 2 + 4} aria-hidden="true">
              <circle cx={radius(v) + 2} cy={radius(v) + 2} r={radius(v)} fill="var(--bc-chart-series-1)" fillOpacity={0.78} />
            </svg>
            {v.toLocaleString("en-GB")} patients
          </span>
        ))}
        {sites.some((s) => s.count.value === null) && (
          <span className="map-legend-item">
            <svg width={14} height={14} aria-hidden="true">
              <circle cx={7} cy={7} r={5} fill="var(--bc-chart-surface)" stroke="var(--bc-chart-series-1)" strokeWidth={2} />
            </svg>
            1 to 9 patients (exact number hidden to protect privacy)
          </span>
        )}
      </div>
      {tip.node}
      <TableView
        caption="Patients by synthetic site"
        head={["Site", "Country", "Patients"]}
        rows={sites.map((s) => [s.name, s.country, s.count.display])}
      />
    </div>
  );
}

interface LabelIn {
  code: string;
  value: string;
  name: string;
  /** Projected site circles: x, y, radius. */
  pts: [number, number, number][];
}

/**
 * Place country labels beside their cluster: right of it, else left of it, nudged up or down
 * until the label overlaps no other label and no circle, and stays inside the map.
 */
function placeLabels(items: LabelIn[], W: number, H: number) {
  const LINE = 16;
  const placed: { x0: number; x1: number; y: number }[] = [];
  const circles = items.flatMap((it) => it.pts);
  const fits = (x0: number, x1: number, y: number, avoidCircles: boolean) =>
    y > 10 &&
    y < H - 10 &&
    x0 >= 4 &&
    x1 <= W - 4 &&
    !placed.some((p) => p.x0 < x1 && x0 < p.x1 && Math.abs(p.y - y) < LINE) &&
    !(avoidCircles && circles.some(([cx, cy, r]) => cx + r > x0 - 2 && cx - r < x1 + 2 && Math.abs(cy - y) < r + 7));
  const measured = items.map((it) => ({
    ...it,
    right: Math.max(...it.pts.map((p) => p[0] + p[2])),
    left: Math.min(...it.pts.map((p) => p[0] - p[2])),
    cy: it.pts.reduce((n, p) => n + p[1], 0) / it.pts.length,
    width: (it.value.length + it.name.length + 1) * 6.8 + 6,
  }));
  return measured
    .sort((a, b) => a.cy - b.cy)
    .map((l) => {
      const candidates = [
        { x: l.right + 8, flip: false },
        { x: l.left - 8, flip: true },
      ];
      const span = (c: { x: number; flip: boolean }) => (c.flip ? [c.x - l.width, c.x] : [c.x, c.x + l.width]);
      let choice: { x: number; flip: boolean; y: number } | null = null;
      for (const avoidCircles of [true, false]) {
        for (let k = 0; k <= 12 && !choice; k++) {
          for (const dy of k === 0 ? [0] : [k * LINE, -k * LINE]) {
            const c = candidates.find((c) => fits(span(c)[0], span(c)[1], l.cy + dy, avoidCircles));
            if (c) {
              choice = { ...c, y: l.cy + dy };
              break;
            }
          }
        }
        if (choice) break;
      }
      choice ??= { ...candidates[0], y: Math.min(Math.max(l.cy, 12), H - 12) };
      const [x0, x1] = span(choice);
      placed.push({ x0, x1, y: choice.y });
      // Leader line from the nearest edge of the cluster when the label moved away from it.
      const ax = choice.flip ? l.left : l.right;
      return {
        code: l.code,
        value: l.value,
        name: l.name,
        x: choice.x,
        y: choice.y,
        flip: choice.flip,
        moved: Math.abs(choice.y - l.cy) > 2,
        ax,
        ay: l.cy,
      };
    });
}
