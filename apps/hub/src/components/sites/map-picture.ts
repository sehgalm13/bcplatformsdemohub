import { geoNaturalEarth1, geoPath } from "d3-geo";
import type { FeatureCollection, Geometry } from "geojson";
import { feature } from "topojson-client";
import type { GeometryCollection, Topology } from "topojson-specification";
import { numberIn, onPartnerList } from "@/lib/dashboard-model";
import { countryKey } from "@/lib/partner-match-model";
import { cellText, PARTNER_COLUMN, type SnapTable } from "@/lib/saved-search-model";
import { cityNorm } from "@/lib/site-intel-model";
import { dotSizes, fitLabels, placeApart, radiusFor } from "@/lib/site-map-model";

/** The countries' outlines, read once per window. */
let countries: Promise<FeatureCollection<Geometry>> | null = null;
export const outlines = () =>
  (countries ??= import("world-atlas/countries-50m.json").then((m) => {
    const topo = (m.default ?? m) as unknown as Topology<{ countries: GeometryCollection }>;
    const fc = feature(topo, topo.objects.countries) as FeatureCollection<Geometry>;
    return { ...fc, features: fc.features.filter((f) => (f.properties as { name?: string })?.name !== "Antarctica") };
  }));

const W = 718;
const H = 400;
/** Drawn at twice its size, so that it is sharp on every screen. */
const SCALE = 2;
const EDGE = 34;
/** With so few institutions each has its own name, else the cities have theirs. */
const NAMED = 12;

/**
 * The institutions of a saved search as a picture for its email, with the map's own dots, colours and labels (`SiteMap`): mail apps
 * show neither drawings nor scripts. Drawn in the sender's browser; null when the list has no places or it cannot be drawn.
 */
export async function mapPicture(t: SnapTable): Promise<{ png: string; placed: number; unit: string } | null> {
  const col = (...names: string[]) => t.columns.findIndex((c) => names.includes(c.label));
  const [city, country, partner, size] = [col("City"), col("Country", "Countries"), col(PARTNER_COLUMN), col("Studies", "Records")];
  const at = (r: SnapTable["rows"][number], i: number) => (i >= 0 ? cellText(r[i] ?? "") : "");
  const points = t.rows.flatMap((r, i) => {
    const g = t.geo?.[i];
    return g ? [{ name: at(r, 0), city: at(r, city), country: at(r, country), lonlat: [g[1], g[0]] as [number, number], n: size >= 0 ? (numberIn(at(r, size)) ?? 1) : 1, ours: onPartnerList(at(r, partner)) }] : [];
  });
  if (!points.length) return null;
  const world = await outlines();
  await document.fonts?.ready;

  // Framed on the institutions; the outermost 2% do not decide, so one odd place does not shrink the map.
  const q = (v: number[], f: number) => [...v].sort((a, b) => a - b)[Math.round((v.length - 1) * f)];
  const out = points.length >= 20 ? 0.02 : 0;
  const span = (k: 0 | 1, least: number): [number, number] => {
    const v = points.map((p) => p.lonlat[k]);
    const [a, b] = [q(v, out), q(v, 1 - out)];
    const pad = Math.max((b - a) * 0.06, (least - (b - a)) / 2, 0);
    return [a - pad, b + pad];
  };
  const [x0, x1] = span(0, 9);
  const [y0, y1] = span(1, 6);
  const clamp = (v: number, m: number) => Math.min(m, Math.max(-m, v));
  const frame = [x0, (x0 + x1) / 2, x1].flatMap((x) => [y0, (y0 + y1) / 2, y1].map((y) => [clamp(x, 179), clamp(y, 84)]));
  const projection = geoNaturalEarth1()
    .rotate([-(x0 + x1) / 2, 0])
    .fitExtent([[EDGE, EDGE], [W - EDGE, H - EDGE]], { type: "MultiPoint", coordinates: frame })
    .clipExtent([[-2, -2], [W + 2, H + 2]]);

  const canvas = document.createElement("canvas");
  canvas.width = W * SCALE;
  canvas.height = H * SCALE;
  const c = canvas.getContext("2d");
  if (!c) return null;
  c.scale(SCALE, SCALE);
  const token = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(`--bc-color-${name}`).trim();
  const [brand, paper, ink, magenta] = ["brand", "paper", "ink", "partner"].map(token);
  const wash = (share: number, color: string) => {
    c.globalAlpha = 1;
    c.fillStyle = paper;
    c.fillRect(0, 0, W, H);
    c.globalAlpha = share;
    c.fillStyle = color;
    c.fillRect(0, 0, W, H);
    c.globalAlpha = 1;
  };
  wash(0.12, brand);
  const path = geoPath(projection, c);
  const searched = new Set(points.flatMap((p) => p.country.split(", ").map(countryKey)));
  const has = (f: (typeof world.features)[number]) => searched.has(countryKey((f.properties as { name?: string })?.name ?? ""));
  for (const front of [false, true]) {
    for (const f of world.features.filter((x) => has(x) === front)) {
      c.beginPath();
      path(f);
      c.fillStyle = paper;
      c.globalAlpha = front ? 1 : 0.72;
      c.fill();
      c.strokeStyle = brand;
      c.globalAlpha = front ? 0.5 : 0.2;
      c.lineWidth = front ? 1 : 0.7;
      c.stroke();
    }
  }
  c.globalAlpha = 1;

  const [min, max] = dotSizes(points.length, 2);
  const most = Math.max(12, ...points.map((p) => p.n));
  const radii = points.map((p) => Math.max(p.ours ? 5 : 0, radiusFor(p.n, most, min, max)));
  const xy = points.map((p) => projection(p.lonlat) ?? ([-99, -99] as [number, number]));
  const apart = placeApart(xy, radii);
  const dots = points.map((p, i) => ({ ...p, r: radii[i], x: xy[i][0] + apart[i][0], y: xy[i][1] + apart[i][1] })).filter((d) => d.x > 0 && d.y > 0 && d.x < W && d.y < H);
  for (const d of [...dots].sort((a, b) => Number(a.ours) - Number(b.ours) || b.r - a.r)) {
    c.beginPath();
    c.arc(d.x, d.y, d.r, 0, 2 * Math.PI);
    c.fillStyle = d.ours ? magenta : brand;
    c.fill();
    c.strokeStyle = paper;
    c.lineWidth = 1.3;
    c.stroke();
  }

  const short = (s: string) => (s.length > 30 ? `${s.slice(0, 29).trimEnd()}…` : s);
  const towns = new Map<string, typeof dots>();
  for (const d of dots) {
    const key = dots.length <= NAMED ? d.name : `${cityNorm(d.city)}|${d.country}`;
    towns.set(key, [...(towns.get(key) ?? []), d]);
  }
  const spots = [...towns.values()]
    .map((l) => {
      const x = (Math.min(...l.map((d) => d.x - d.r)) + Math.max(...l.map((d) => d.x + d.r))) / 2;
      const y = (Math.min(...l.map((d) => d.y - d.r)) + Math.max(...l.map((d) => d.y + d.r))) / 2;
      const r = Math.max(...l.map((d) => Math.hypot(d.x - x, d.y - y) + d.r));
      return { x, y, r, n: l.length, text: dots.length <= NAMED ? short(l[0].name) : r < 60 ? l[0].city : "" };
    })
    .sort((a, b) => b.n - a.n || b.r - a.r);
  c.font = `600 12px ${getComputedStyle(document.body).fontFamily}`;
  c.textBaseline = "middle";
  c.lineJoin = "round";
  for (const { i, side } of fitLabels(spots, 14)) {
    const s = spots[i];
    const wide = c.measureText(s.text).width;
    const x = side === "right" ? s.x + s.r + 5 : s.x - s.r - 5 - wide;
    if (x < 4 || x + wide > W - 4) continue;
    c.strokeStyle = paper;
    c.lineWidth = 3.5;
    c.strokeText(s.text, x, s.y);
    c.fillStyle = ink;
    c.fillText(s.text, x, s.y);
  }
  return { png: canvas.toDataURL("image/png"), placed: points.length, unit: size >= 0 && t.columns[size].label === "Records" ? "records" : "studies" };
}
