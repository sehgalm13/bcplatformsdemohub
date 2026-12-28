/**
 * Draws the land dots of the sign-in page's globe: `pnpm --filter hub exec tsx scripts/login-globe.ts` writes
 * public/login-globe.svg. Run it again after changing the globe's place or size in src/lib/login-art.ts. Land: Natural Earth
 * (world-atlas, public domain).
 */
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { geoContains, geoDistance } from "d3-geo";
import { feature } from "topojson-client";
import type { GeometryCollection, Topology } from "topojson-specification";
import { ART, artProjection } from "../src/lib/login-art";

const topo = JSON.parse(readFileSync(createRequire(import.meta.url).resolve("world-atlas/land-110m.json"), "utf8")) as Topology<{ land: GeometryCollection }>;
const land = feature(topo, topo.objects.land);
const project = artProjection();
const centre = project.invert!([ART.cx, ART.cy])!;
const STEP = 0.82;

/** Dots by how far towards the edge they stand: smaller and fainter there, as on a real globe. */
const rings: string[][] = [[], [], [], []];
for (let lat = -20; lat < 84; lat += STEP) {
  const n = Math.round((360 * Math.cos((lat * Math.PI) / 180)) / STEP);
  for (let i = 0; i < n; i++) {
    const p: [number, number] = [(i / n) * 360 - 180, lat];
    const away = geoDistance(p, centre) / (Math.PI / 2);
    if (away > 0.985) continue;
    const [x, y] = project(p)!;
    if (y > ART.height + 6 || !geoContains(land, p)) continue;
    rings[away < 0.55 ? 0 : away < 0.75 ? 1 : away < 0.9 ? 2 : 3].push(`M${Number(x.toFixed(1))} ${Number(y.toFixed(1))}h0`);
  }
}
const LOOK = [
  { w: 3.2, o: 0.66 },
  { w: 3, o: 0.62 },
  { w: 2.5, o: 0.52 },
  { w: 1.8, o: 0.42 },
];
const tokens = JSON.parse(readFileSync(path.join(import.meta.dirname, "../../../packages/tokens/tokens.json"), "utf8")) as { color: Record<string, string> };
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${ART.width} ${ART.height}" preserveAspectRatio="xMidYMax slice" fill="none" stroke="${tokens.color["brand-200"]}" stroke-linecap="round">${rings
  .map((d, i) => `<path stroke-width="${LOOK[i].w}" opacity="${LOOK[i].o}" d="${d.join("")}"/>`)
  .join("")}</svg>\n`;
writeFileSync(path.join(import.meta.dirname, "../public/login-globe.svg"), svg);
console.log(`login-globe.svg: ${rings.flat().length} dots, ${Math.round(svg.length / 1024)} KB`);
