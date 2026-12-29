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
/** At its sides the picture fades into the sea, the colour of the cell around it in the email. */
const FADE = 56;
/** No institution stands in the fading part, and one beside it has room for its name. */
const SIDE = 96;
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
    .fitExtent([[SIDE, EDGE], [W - SIDE, H - EDGE]], { type: "MultiPoint", coordinates: frame })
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

  // Column by column in the one colour: a gradient to "transparent" runs through a darker grey.
  c.fillStyle = `color-mix(in srgb, ${brand} 12%, ${paper})`;
  for (let x = 0; x < FADE; x++) {
    c.globalAlpha = 1 - x / FADE;
    c.fillRect(x, 0, 1, H);
    c.fillRect(W - 1 - x, 0, 1, H);
  }
  c.globalAlpha = 1;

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
    if (x < FADE / 2 || x + wide > W - FADE / 2) continue;
    c.strokeStyle = paper;
    c.lineWidth = 3.5;
    c.strokeText(s.text, x, s.y);
    c.fillStyle = ink;
    c.fillText(s.text, x, s.y);
  }
  return { png: canvas.toDataURL("image/png"), placed: points.length, unit: size >= 0 && t.columns[size].label === "Records" ? "records" : "studies" };
}

/** The widest a title may be (pixels), so that it fits a narrow message. */
const TITLE_W = 620;
/**
 * The head of the email as a picture, white on the brand's teal: Outlook for Windows turns the text of a pasted email black, which
 * nobody can read there. As narrow as its words, on the exact colour of the cell around it. Its words are its alternative text too.
 */
export async function titlePicture(title: string, under: string): Promise<{ png: string; w: number } | null> {
  await document.fonts?.ready;
  const canvas = document.createElement("canvas");
  const c = canvas.getContext("2d");
  if (!c) return null;
  const family = getComputedStyle(document.body).fontFamily;
  const lines = (text: string, font: string) => {
    c.font = font;
    const out: string[] = [];
    for (const word of text.split(/\s+/)) {
      const longer = out.length ? `${out[out.length - 1]} ${word}` : word;
      if (out.length && c.measureText(longer).width <= TITLE_W) out[out.length - 1] = longer;
      else out.push(word);
    }
    return out.map((t) => ({ t, w: c.measureText(t).width }));
  };
  const [big, small] = [`700 26px ${family}`, `400 14px ${family}`];
  const head = lines(title, big);
  const below = lines(under, small);
  const w = Math.ceil(Math.max(...[...head, ...below].map((l) => l.w))) + 2;
  const h = head.length * 33 + below.length * 21 + 2;
  canvas.width = w * SCALE;
  canvas.height = h * SCALE;
  c.scale(SCALE, SCALE);
  const token = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(`--bc-color-${name}`).trim();
  c.fillStyle = token("brand");
  c.fillRect(0, 0, w, h);
  c.textBaseline = "alphabetic";
  c.font = big;
  c.fillStyle = token("brand-ink");
  head.forEach((l, i) => c.fillText(l.t, 0, 25 + i * 33));
  c.font = small;
  c.fillStyle = token("brand-100");
  below.forEach((l, i) => c.fillText(l.t, 0, head.length * 33 + 16 + i * 21));
  return { png: canvas.toDataURL("image/png"), w };
}
