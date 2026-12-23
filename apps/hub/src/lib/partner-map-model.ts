/**
 * The partner map's data, pure and unit-tested: one item per direct data partner, per named network member, and per
 * data network with no named members, each placed by country only (the Unify exports give no town or coordinates).
 * Internal: real partner data, never on slides, decks, account pages, the home page or the customer report.
 */
import { networkGroups, type DirectoryPartner } from "./partner-directory-model";
import { countriesOf, countryKey, type NetworkMember } from "./partner-match-model";

export type MapKind = "direct" | "member" | "network";

export interface MapItem {
  /** Stable across uploads (name based), so a hidden item stays hidden after a new upload. */
  id: string;
  name: string;
  kind: MapKind;
  /** Country as shown, and its key (`countryKey`); "" when the files give none (such items are not plotted). */
  country: string;
  ckey: string;
  /** The network a member belongs to, or the network itself. */
  network: string;
  town: string;
  /** Setting (direct partners) or kind (members), as the files give it. */
  detail: string;
}

/** Small countries the 1:50m map draws too small to find, and their approximate centre (lon, lat). */
export const COUNTRY_POINT_FIX: Record<string, [number, number]> = {
  singapore: [103.82, 1.35],
  monaco: [7.42, 43.74],
  luxembourg: [6.13, 49.81],
  malta: [14.4, 35.92],
  "hong kong": [114.17, 22.32],
  bahrain: [50.56, 26.07],
  liechtenstein: [9.55, 47.16],
  andorra: [1.52, 42.51],
  "san marino": [12.46, 43.94],
};

const first = (c: string) => countriesOf(c)[0] ?? "";

/** Every partner the lists hold, as map items. Partners only in studies (not in the lists) are left out. */
export function mapItems(partners: DirectoryPartner[], members: NetworkMember[], spell: (key: string) => string = (k) => k): MapItem[] {
  const out: MapItem[] = [];
  for (const p of partners.filter((x) => x.list === "direct")) {
    const ckey = first(p.country);
    out.push({ id: `d:${p.name}`, name: p.name, kind: "direct", country: ckey ? spell(ckey) : "", ckey, network: "", town: "", detail: p.setting });
  }
  const groups = networkGroups(
    partners.filter((x) => x.list === "network"),
    members,
  );
  for (const g of groups) {
    if (g.members.length) {
      const seen = new Set<string>();
      for (const m of g.members) {
        const id = `m:${g.name}|${m.name}|${m.town}`;
        if (seen.has(id)) continue;
        seen.add(id);
        const ckey = first(m.country);
        out.push({ id, name: m.name, kind: "member", country: ckey ? spell(ckey) : "", ckey, network: g.name, town: m.town, detail: m.kind });
      }
    } else {
      const ckey = first(g.partner?.country ?? g.notes[0]?.country ?? "");
      out.push({ id: `n:${g.name}`, name: g.name, kind: "network", country: ckey ? spell(ckey) : "", ckey, network: g.name, town: "", detail: "Data network, members not published" });
    }
  }
  return out;
}

/** The map key of a world-atlas feature name ("United States of America", "Czechia") in `countryKey` terms. */
export const featureKey = (name: string) => countryKey(name);

/** Sunflower offsets for n dots `gap` pixels apart: the first at the centre, each next one further out. */
export function sunflower(n: number, gap: number): [number, number][] {
  const golden = Math.PI * (3 - Math.sqrt(5));
  return Array.from({ length: n }, (_, i) => {
    const r = gap * Math.sqrt(i) * 0.62;
    return [r * Math.cos(i * golden), r * Math.sin(i * golden)] as [number, number];
  });
}

/** Items by country, direct partners first, then members by network, then networks; each list by name. */
export function byMapCountry(items: MapItem[]): Map<string, MapItem[]> {
  const order: Record<MapKind, number> = { direct: 0, member: 1, network: 2 };
  const m = new Map<string, MapItem[]>();
  for (const it of items) {
    if (!it.ckey) continue;
    const list = m.get(it.ckey) ?? [];
    list.push(it);
    m.set(it.ckey, list);
  }
  for (const list of m.values()) list.sort((a, b) => order[a.kind] - order[b.kind] || a.network.localeCompare(b.network) || a.name.localeCompare(b.name));
  return m;
}

/** Network names in a stable order (most members first), so each keeps its colour whatever is hidden. */
export function networkOrder(items: MapItem[]): string[] {
  const n = new Map<string, number>();
  for (const it of items) if (it.kind !== "direct") n.set(it.network, (n.get(it.network) ?? 0) + 1);
  return [...n].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([k]) => k);
}

/**
 * Moves overlapping circles apart (screen pixels), each pulled back towards its anchor, so countries close together
 * (Germany, Belgium, the Netherlands) stay readable. Returns the new centres in the given order.
 */
export function relax(circles: { x: number; y: number; r: number }[], gap = 3, rounds = 140): [number, number][] {
  const p = circles.map((c) => [c.x, c.y] as [number, number]);
  for (let round = 0; round < rounds; round++) {
    let moved = false;
    for (let i = 0; i < p.length; i++)
      for (let j = i + 1; j < p.length; j++) {
        const dx = p[j][0] - p[i][0];
        const dy = p[j][1] - p[i][1];
        const d = Math.hypot(dx, dy) || 0.01;
        const need = circles[i].r + circles[j].r + gap;
        if (d >= need) continue;
        moved = true;
        const push = (need - d) / 2;
        // The larger circle moves less, so big countries stay on their place.
        const wi = circles[j].r / (circles[i].r + circles[j].r);
        const ux = dx / d || 1;
        const uy = dy / d;
        p[i][0] -= ux * push * 2 * wi;
        p[i][1] -= uy * push * 2 * wi;
        p[j][0] += ux * push * 2 * (1 - wi);
        p[j][1] += uy * push * 2 * (1 - wi);
      }
    for (let i = 0; i < p.length; i++) {
      p[i][0] += (circles[i].x - p[i][0]) * 0.02;
      p[i][1] += (circles[i].y - p[i][1]) * 0.02;
    }
    if (!moved) break;
  }
  return p;
}

export type Region = "europe" | "americas" | "apac";
/**
 * The region a country belongs to on the map's region buttons, from its centre (lon, lat). "" for the rest (the Middle
 * East and Africa, Russia), which only the world view shows.
 */
export function regionOf([lon, lat]: [number, number]): Region | "" {
  if (lon < -25) return "americas";
  if (lon <= 45 && lat >= 34) return "europe";
  if (lon >= 60 && lat <= 55) return "apac";
  return "";
}
