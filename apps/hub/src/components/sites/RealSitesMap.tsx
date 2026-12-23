"use client";

import { geoNaturalEarth1, geoPath } from "d3-geo";
import type { FeatureCollection, Geometry } from "geojson";
import { useMemo } from "react";
import { feature } from "topojson-client";
import type { GeometryCollection, Topology } from "topojson-specification";
import world from "world-atlas/countries-110m.json";
import { TableView, TipRow, useTooltip, useWidth } from "@/components/charts/common";
import type { MapPoint } from "@/lib/site-intel-model";

const MAX_R = 18;
const topo = world as unknown as Topology<{ countries: GeometryCollection }>;
const countries = feature(topo, topo.objects.countries) as FeatureCollection<Geometry>;

/**
 * Candidate sites from public registries: one circle per institution, area proportional to its
 * studies. Real public data, not synthetic and not the BC Platforms partner network.
 */
export function RealSitesMap({ points, withoutPlace, ratio = 0.55 }: { points: MapPoint[]; withoutPlace: number; ratio?: number }) {
  const tip = useTooltip();
  const W = useWidth(tip.ref);
  const height = Math.round(W * ratio);

  const { path, project } = useMemo(() => {
    const lons = points.map((p) => p.lon);
    const lats = points.map((p) => p.lat);
    const pad = 2.5;
    const [x0, x1] = points.length ? [Math.min(...lons) - pad, Math.max(...lons) + pad] : [-20, 40];
    const [y0, y1] = points.length ? [Math.min(...lats) - pad, Math.max(...lats) + pad] : [35, 70];
    const frame = { type: "MultiPoint" as const, coordinates: [[x0, y0], [x1, y0], [x0, y1], [x1, y1]] };
    const projection = geoNaturalEarth1().fitExtent([[8, 8], [W - 8, height - 8]], frame);
    return { path: geoPath(projection), project: (lon: number, lat: number) => projection([lon, lat]) };
  }, [points, height, W]);

  const max = Math.max(1, ...points.map((p) => p.studies));
  const radius = (v: number) => Math.max(3, Math.sqrt(v / max) * MAX_R);
  const nice = (v: number) => {
    const p = 10 ** Math.floor(Math.log10(Math.max(1, v)));
    return Math.max(1, Math.floor(v / p) * p);
  };
  const legendValues = [...new Set([nice(max / 4), nice(max)])].filter((v) => v >= 1 && v <= max).sort((a, b) => a - b);

  return (
    <div className="chart" ref={tip.ref} data-testid="si-map">
      <svg viewBox={`0 0 ${W} ${height}`} style={{ overflow: "hidden" }} role="img" aria-label="Map of candidate sites from public registries, sized by number of studies">
        <rect width={W} height={height} fill="var(--bc-chart-surface)" />
        <g>
          {countries.features.map((f, i) => (
            <path key={i} d={path(f) ?? undefined} fill="var(--bc-chart-land)" stroke="var(--bc-chart-land-edge)" strokeWidth={0.6} />
          ))}
        </g>
        <g>
          {[...points]
            .sort((a, b) => b.studies - a.studies)
            .map((s) => {
              const p = project(s.lon, s.lat);
              if (!p) return null;
              const r = radius(s.studies);
              return (
                <g
                  key={s.key}
                  className="mark"
                  data-testid="si-map-point"
                  {...tip.handlers(
                    <>
                      <TipRow value={s.studies} label={`studies · ${s.name}`} />
                      <TipRow value={s.recruiting} label="recruiting now" />
                      <TipRow value={`${s.city}, ${s.country}`} label={s.precision === "site" ? "" : "(placed at the city)"} />
                      {s.partner && <TipRow value="On our partner lists" label="(internal)" />}
                    </>,
                  )}
                >
                  <circle cx={p[0]} cy={p[1]} r={Math.max(r, 8)} fill="transparent" />
                  {s.partner && <circle cx={p[0]} cy={p[1]} r={r + 3} fill="none" stroke="var(--bc-color-brand)" strokeWidth={2.5} data-testid="si-map-partner" />}
                  <circle
                    cx={p[0]}
                    cy={p[1]}
                    r={r}
                    fill="var(--bc-chart-series-1)"
                    fillOpacity={0.6}
                    stroke="var(--bc-chart-surface)"
                    strokeWidth={1}
                    strokeDasharray={s.precision === "city" ? "2 2" : undefined}
                  />
                </g>
              );
            })}
        </g>
      </svg>
      <div className="map-legend">
        <span>Each circle is one institution; bigger means more studies.</span>
        {legendValues.map((v) => (
          <span key={v} className="map-legend-item">
            <svg width={radius(v) * 2 + 4} height={radius(v) * 2 + 4} aria-hidden="true">
              <circle cx={radius(v) + 2} cy={radius(v) + 2} r={radius(v)} fill="var(--bc-chart-series-1)" fillOpacity={0.6} />
            </svg>
            {v} {v === 1 ? "study" : "studies"}
          </span>
        ))}
        {points.some((p) => p.partner) && (
          <span className="map-legend-item">
            <svg width={16} height={16} aria-hidden="true">
              <circle cx={8} cy={8} r={5.5} fill="var(--bc-chart-series-1)" fillOpacity={0.6} stroke="var(--bc-color-brand)" strokeWidth={2.5} />
            </svg>
            On our partner lists (internal)
          </span>
        )}
        <span>
          Placed by the registry&apos;s coordinates, or at the city of the ROR organisation.
          {withoutPlace > 0 ? ` ${withoutPlace} of these rows have no place and are not on the map.` : ""}
        </span>
      </div>
      {tip.node}
      <TableView
        caption="Institutions on the map"
        head={["Institution", "City", "Country", "Studies", "Recruiting now", ...(points.some((p) => p.partner) ? ["On our partner lists"] : [])]}
        rows={points.map((p) => [p.name, p.city, p.country, p.studies, p.recruiting, ...(points.some((x) => x.partner) ? [p.partner ? "Yes" : ""] : [])])}
      />
    </div>
  );
}
