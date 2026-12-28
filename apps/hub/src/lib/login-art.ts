import { geoDistance, geoInterpolate, geoOrthographic } from "d3-geo";

/**
 * The picture behind the sign-in page: the upper part of a globe rising from the bottom edge, with points joined by arcs and
 * the kinds of real-world data. Decoration only: the points are not the partner network and stand at no partner's place.
 * The land dots are a file made by `scripts/login-globe.ts` (`public/login-globe.svg`); the arcs and labels are drawn here on
 * the same projection.
 */
export const ART = { width: 1600, height: 800, cx: 690, cy: 1170, r: 760 };
const CENTRE: [number, number] = [34, 9];

export const artProjection = () => geoOrthographic().scale(ART.r).translate([ART.cx, ART.cy]).rotate([-CENTRE[0], -CENTRE[1]]).clipAngle(90).precision(0.3);

type LonLat = [number, number];
/** Scattered over land for the look of it. */
const POINTS: LonLat[] = [
  [-8, 53], [-5, 40], [3, 47], [10, 61], [13, 51], [26, 64], [20, 45], [33, 40], [32, 55], [46, 42], [50, 56], [63, 42], [66, 61], [77, 46], [82, 56], [96, 53], [106, 48], [-18, 65],
];
const LINKS: [number, number][] = [
  [0, 4], [1, 2], [2, 4], [3, 8], [4, 8], [4, 6], [6, 7], [1, 6], [8, 10], [7, 9], [9, 11], [10, 14], [6, 10], [5, 12], [11, 13], [13, 16], [14, 16], [17, 3], [0, 3], [2, 7], [12, 15], [8, 9],
];
/** What bcplatforms.com lists as its data, on points with room around them. */
const KINDS: { at: number; label: string; dy: number }[] = [
  { at: 0, label: "Clinical and EMR", dy: -40 },
  { at: 3, label: "Genomics", dy: -46 },
  { at: 6, label: "Lab and diagnostics", dy: 44 },
  { at: 10, label: "Registries", dy: -52 },
  { at: 9, label: "Imaging", dy: -42 },
];

const f = (n: number) => Number(n.toFixed(1));

function build() {
  const project = artProjection();
  const points = POINTS.map((p) => project(p)!.map(f) as [number, number]);
  // An arc leaves the surface: the longer the way, the higher it rises.
  const arcs = LINKS.map(([a, b]) => {
    const [from, to] = [POINTS[a], POINTS[b]];
    const way = geoInterpolate(from, to);
    const rise = Math.min(0.13, geoDistance(from, to) * 0.22);
    const line = Array.from({ length: 25 }, (_, i) => {
      const t = i / 24;
      const [x, y] = project(way(t))!;
      const k = 1 + rise * Math.sin(Math.PI * t);
      return `${f(ART.cx + (x - ART.cx) * k)},${f(ART.cy + (y - ART.cy) * k)}`;
    });
    return `M${line.join("L")}`;
  });
  const kinds = KINDS.map((k) => ({ label: k.label, x: points[k.at][0], y: points[k.at][1], dy: k.dy }));
  return { points, arcs, kinds };
}

export const loginArt = build();
