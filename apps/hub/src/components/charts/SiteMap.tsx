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
export function SiteMap({ result, ratio = 0.5 }: { result: SimulatorResult; ratio?: number }) {
  const tip = useTooltip();
  const W = useWidth(tip.ref);
  const height = Math.round(W * ratio);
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
              .map((s) => project(s.lon, s.lat))
              .filter(Boolean) as [number, number][];
            if (!pts.length || (c.count.value === 0)) return [];
            return [{ code: c.code, value: c.count.display, name: c.name, pts }];
          }),
          W,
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
  pts: [number, number][];
}

/** Place country labels right of their cluster (left near the edge); shift down until no overlap. */
function placeLabels(items: LabelIn[], W: number) {
  const LINE = 16;
  const placed: { x0: number; x1: number; y: number }[] = [];
  return items
    .map((it) => {
      const right = Math.max(...it.pts.map((p) => p[0]));
      const left = Math.min(...it.pts.map((p) => p[0]));
      const cy = it.pts.reduce((n, p) => n + p[1], 0) / it.pts.length;
      const width = (it.value.length + it.name.length + 1) * 6.8 + 6;
      const flip = right + width + 40 > W;
      return { ...it, cy, width, flip, left, right };
    })
    // Clusters that sit close together share one label column, right of the whole group.
    .map((l, _i, all) => {
      const group = all.filter((o) => !o.flip && !l.flip && Math.abs(o.right - l.right) < 150 && Math.abs(o.cy - l.cy) < 150);
      const colRight = l.flip ? l.right : Math.max(l.right, ...group.map((o) => o.right));
      const x = l.flip ? l.left - 34 : colRight + 22;
      return { ...l, x, ax: l.flip ? l.left - 6 : l.right + 6 };
    })
    .sort((a, b) => a.cy - b.cy)
    .map((l) => {
      const x0 = l.flip ? l.x - l.width : l.x;
      const x1 = l.flip ? l.x : l.x + l.width;
      let y = l.cy;
      const clash = (yy: number) => placed.some((p) => p.x0 < x1 && x0 < p.x1 && Math.abs(p.y - yy) < LINE);
      for (let k = 0; k < 12 && clash(y); k++) y += LINE;
      placed.push({ x0, x1, y });
      return { code: l.code, value: l.value, name: l.name, x: l.x, y, flip: l.flip, moved: Math.abs(y - l.cy) > 2 || Math.abs(l.x - l.ax) > 24, ax: l.ax, ay: l.cy };
    });
}
