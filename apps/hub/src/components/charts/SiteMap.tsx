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
  const radius = (v: number | null) => (v === null ? 3 : v === 0 ? 0 : Math.max(4, Math.sqrt(v / max) * MAX_R));
  const legendValues = [max, Math.round(max / 4)].filter((v) => v >= 10);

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
        {/* Country totals beside each cluster */}
        {result.byCountry.map((c) => {
          const mine = sites.filter((s) => s.country === c.code);
          const pts = mine.map((s) => project(s.lon, s.lat)).filter(Boolean) as [number, number][];
          if (!pts.length) return null;
          const right = Math.max(...pts.map((p) => p[0]));
          const left = Math.min(...pts.map((p) => p[0]));
          // Label to the right of the cluster, or to the left when it would run off the edge.
          const flip = right + 140 > W;
          const x = flip ? left - 34 : right + 16;
          const y = pts.reduce((n, p) => n + p[1], 0) / pts.length;
          return (
            <text
              key={c.code}
              x={x}
              y={y}
              textAnchor={flip ? "end" : "start"}
              dominantBaseline="middle"
              style={{ paintOrder: "stroke", stroke: "var(--bc-chart-surface)", strokeWidth: 4 }}
            >
              <tspan className="strong">{c.count.display}</tspan>
              <tspan dx={5}>{c.name}</tspan>
            </text>
          );
        })}
      </svg>
      {/* Size legend, outside the map so it never covers a site */}
      <svg viewBox={`0 0 ${W} ${MAX_R * 2 + 22}`} style={{ marginTop: 8 }} aria-hidden="true">
        <g transform={`translate(0, ${MAX_R * 2 + 4})`}>
          <text x={0} y={-MAX_R} dominantBaseline="middle">
            Patients per site
          </text>
          {legendValues.map((v, i) => (
            <g key={v} transform={`translate(${120 + i * 90}, 0)`}>
              <circle cx={MAX_R} cy={-radius(v)} r={radius(v)} fill="none" stroke="var(--bc-chart-axis)" />
              <text x={MAX_R} y={14} textAnchor="middle">
                {v.toLocaleString("en-GB")}
              </text>
            </g>
          ))}
          <g transform={`translate(${120 + legendValues.length * 90}, 0)`}>
            <circle cx={6} cy={-MAX_R} r={3} fill="var(--bc-chart-surface)" stroke="var(--bc-chart-series-1)" strokeWidth={2} />
            <text x={16} y={-MAX_R} dominantBaseline="middle">
              fewer than 10
            </text>
          </g>
        </g>
      </svg>
      {tip.node}
      <TableView
        caption="Patients by synthetic site"
        head={["Site", "Country", "Patients"]}
        rows={sites.map((s) => [s.name, s.country, s.count.display])}
      />
    </div>
  );
}
