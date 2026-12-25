/**
 * The Site Intelligence map's lenses, pure and unit-tested: what each institution on the map carries, the ways to
 * colour it (partners, study design, institution type; recruiting, recent activity and registries were taken out in December 2026; dots
 * are sized by their studies, there is no size choice: the user's review, December 2026), totals per country, and spreading
 * institutions that share one place (registries often give the city's coordinates). Real public registry data, not the
 * partner network; partner marks are internal.
 */
import { regionOf, sunflower, type Region } from "./partner-map-model";
import { shortlistKey, studyDesign, STUDY_DESIGNS, type Site } from "./site-intel-model";

export type { Region };

export interface SiteMapPoint {
  key: string;
  /** Position in the table's order (1 = first). */
  rank: number;
  name: string;
  city: string;
  country: string;
  lat: number;
  lon: number;
  /** "site": the registry's own coordinates; "city": the ROR organisation's city. */
  precision: "site" | "city";
  studies: number;
  recruiting: number;
  observational: number;
  interventional: number;
  recent: number;
  /** Real-world papers (OpenAlex); null when not counted (no ROR match). */
  papers: number | null;
  /** Registry ids the institution's studies come from. */
  registries: string[];
  /** The strongest partner mark ("" when none): direct partner, network, named member, or a name hint. */
  partner: "direct" | "network" | "member" | "hint" | "";
  /** The partner mark's words, as on the table row. */
  partnerText: string;
  /** Wikidata types (generic ones already dropped). */
  types: string[];
}

export type ColourBy = "partners" | "design" | "type" | "none";

/** Categories per colour lens, in legend order. `muted` ones are drawn grey (nothing found, not known). */
export const COLOUR_BY: Record<ColourBy, { label: string; cats: { id: string; label: string; muted?: boolean }[] }> = {
  partners: {
    label: "Our partner lists",
    cats: [
      { id: "direct", label: "BC direct data partner" },
      { id: "network", label: "BC data network" },
      { id: "member", label: "Member of a BC data network" },
      { id: "hint", label: "Name includes a network's name (hint)" },
      { id: "none", label: "Not on our lists", muted: true },
    ],
  },
  design: {
    label: "Study design",
    cats: [
      { id: "observational", label: STUDY_DESIGNS.observational },
      { id: "interventional", label: STUDY_DESIGNS.interventional },
      { id: "both", label: STUDY_DESIGNS.both },
      { id: "unknown", label: "Study type not given", muted: true },
    ],
  },
  type: {
    label: "Institution type (Wikidata)",
    cats: [
      { id: "hospital", label: "Hospital" },
      { id: "university", label: "University" },
      { id: "research", label: "Research institute" },
      { id: "other", label: "Other type" },
      { id: "unknown", label: "Not in Wikidata", muted: true },
    ],
  },
  none: { label: "One colour", cats: [{ id: "all", label: "Institution" }] },
};

/** Wikidata types read as a kind of institution; a university hospital is a hospital. */
export function institutionType(types: string[]): "hospital" | "university" | "research" | "other" | "unknown" {
  if (!types.length) return "unknown";
  const t = types.join(" | ").toLowerCase();
  if (/hospital|clinic|medical cent|health cent|krankenhaus|klinikum|cancer cent/.test(t)) return "hospital";
  if (/universit|college|school/.test(t)) return "university";
  if (/research|institut|laborator/.test(t)) return "research";
  return "other";
}

/** The category of a point under a colour lens (an id from `COLOUR_BY[by].cats`). */
export function categoryOf(p: SiteMapPoint, by: ColourBy): string {
  switch (by) {
    case "partners":
      return p.partner || "none";
    case "design":
      return studyDesign(p);
    case "type":
      return institutionType(p.types);
    default:
      return "all";
  }
}

/** Points counted per category, in legend order (categories with none left out). */
export function categoryCounts(points: SiteMapPoint[], by: ColourBy): { id: string; label: string; muted: boolean; n: number }[] {
  const n = new Map<string, number>();
  for (const p of points) n.set(categoryOf(p, by), (n.get(categoryOf(p, by)) ?? 0) + 1);
  // Every group, with 0 where no institution falls in it, so the legend is the same from search to search.
  return COLOUR_BY[by].cats.map((c) => ({ id: c.id, label: c.label, muted: !!c.muted, n: n.get(c.id) ?? 0 }));
}

/** The map region of a point (Europe, the Americas, Asia-Pacific; "" for the rest), as on the partner map. */
export const pointRegion = (p: Pick<SiteMapPoint, "lat" | "lon">): Region | "" => regionOf([p.lon, p.lat]);

/** The regions of the filter above the map and the table. */
export const REGIONS: Record<Region, string> = { europe: "Europe", americas: "Americas", apac: "Asia-Pacific" };
export const isRegion = (v: unknown): v is Region => typeof v === "string" && Object.hasOwn(REGIONS, v);

/** The region asked for in the address. A country picked outside it goes before it (else nothing would be left). */
export const askedRegion = (region: unknown, country: string, regions: Map<string, Region | "">): Region | "world" =>
  isRegion(region) && (!country || regions.get(country) === region) ? region : "world";

/** Where a site is: the registry's coordinates, else its ROR organisation's, else its city's own place. */
export const siteGeo = (s: Site): { lat: number; lon: number } | null => s.geo ?? (s.ror?.lat !== undefined && s.ror?.lon !== undefined ? { lat: s.ror.lat, lon: s.ror.lon } : (s.cityGeo ?? null));

/**
 * The region of each country in the results: where most of its placed institutions are. So a whole country is in one region
 * (the Canary Islands with Spain), and an institution without a place still follows its country.
 */
export function countryRegions(rows: { country: string; lat: number; lon: number }[]): Map<string, Region | ""> {
  const n = new Map<string, Map<Region | "", number>>();
  for (const p of rows) {
    const m = n.get(p.country) ?? new Map<Region | "", number>();
    const r = pointRegion(p);
    n.set(p.country, m.set(r, (m.get(r) ?? 0) + 1));
  }
  return new Map([...n].map(([c, m]) => [c, [...m].sort((a, b) => b[1] - a[1])[0][0]]));
}

/** The region of each country among the sites of a search (all of them, before any filter). */
export const siteRegions = (sites: Site[]) =>
  countryRegions(
    sites.flatMap((s) => {
      const g = siteGeo(s);
      return g ? [{ country: s.country, ...g }] : [];
    }),
  );

export interface CountryTotal {
  country: string;
  /** Mean position of the country's institutions on the map. */
  lat: number;
  lon: number;
  /** Its institutions (the bubble's size and label). Studies are not added up: one study at two institutions would count twice. */
  institutions: number;
  /** Institutions per category of the colour lens, in legend order. */
  cats: { id: string; n: number }[];
}

/** One total per country: institutions and the colour lens's categories; largest first. */
export function countryTotals(points: SiteMapPoint[], colour: ColourBy): CountryTotal[] {
  const by = new Map<string, SiteMapPoint[]>();
  for (const p of points) by.set(p.country, [...(by.get(p.country) ?? []), p]);
  const order = COLOUR_BY[colour].cats.map((c) => c.id);
  return [...by]
    .map(([country, list]) => {
      const cat = new Map<string, number>();
      for (const p of list) cat.set(categoryOf(p, colour), (cat.get(categoryOf(p, colour)) ?? 0) + 1);
      return {
        country,
        lat: list.reduce((a, p) => a + p.lat, 0) / list.length,
        lon: list.reduce((a, p) => a + p.lon, 0) / list.length,
        institutions: list.length,
        cats: order.filter((id) => cat.get(id)).map((id) => ({ id, n: cat.get(id)! })),
      };
    })
    .sort((a, b) => b.institutions - a.institutions || a.country.localeCompare(b.country));
}

/**
 * Screen offsets for institutions that share one place (same coordinates to about 100 m): a sunflower around it, so
 * fifty hospitals at a city's coordinates show as fifty dots. Returns an offset per point, in the given order.
 */
export function spreadShared(points: Pick<SiteMapPoint, "lat" | "lon">[], radii: number[]): [number, number][] {
  const groups = new Map<string, number[]>();
  points.forEach((p, i) => {
    const k = `${p.lat.toFixed(3)},${p.lon.toFixed(3)}`;
    groups.set(k, [...(groups.get(k) ?? []), i]);
  });
  const out: [number, number][] = points.map(() => [0, 0]);
  for (const idx of groups.values()) {
    if (idx.length < 2) continue;
    // Largest in the middle, so the small ones stay visible around it.
    const sorted = [...idx].sort((a, b) => radii[b] - radii[a]);
    const mean = sorted.reduce((a, i) => a + radii[i], 0) / sorted.length;
    const offs = sunflower(sorted.length, Math.max(4, mean * 2.3));
    sorted.forEach((i, j) => (out[i] = offs[j]));
  }
  return out;
}

/** Radius for a value on a square-root scale (area proportional to the value), between `min` and `max` pixels. */
export function radiusFor(value: number, maxValue: number, min = 3, max = 16): number {
  if (maxValue <= 0) return min;
  return Math.max(min, Math.sqrt(Math.max(0, value) / maxValue) * max);
}

/** What the page knows about a site beyond the registries: its partner mark. */
export interface SiteMapExtra {
  partner: SiteMapPoint["partner"];
  partnerText: string;
}

/** An institution in the list beside the map: a point with what its row and its details need. */
export interface AtlasItem extends SiteMapPoint {
  /** False when neither the registry, ROR nor the hospital list gives a place: in the list, not on the map. */
  placed: boolean;
  /** The region its country is in ("" for the rest), decided once for all results. */
  region: Region | "";
  /** Its key on shortlists. */
  pick: string;
  /** "1,234 beds (2022)", "" when Wikidata has none. */
  beds: string;
  qid: string;
  openalexId: string;
  /** Its other spellings and its ROR name, for the list's search. */
  also: string;
}

/**
 * The first `limit` sites, in the table's order, for the list and the map: placed at the registry's coordinates, else the
 * ROR organisation's city, else the city's own place; rows with none of them stay in the list and are counted.
 */
export function atlasItems(sites: Site[], limit: number, extra: (s: Site) => SiteMapExtra, regions: Map<string, Region | ""> = siteRegions(sites)): { items: AtlasItem[]; withoutPlace: number } {
  const items = sites.slice(0, limit).map((s, i): AtlasItem => {
    const geo = siteGeo(s);
    const beds = s.wikidata?.beds;
    return {
      key: s.key,
      rank: i + 1,
      name: s.name,
      city: s.city,
      country: s.country,
      placed: !!geo,
      lat: geo?.lat ?? 0,
      lon: geo?.lon ?? 0,
      precision: s.geo ? "site" : "city",
      studies: s.studies.length,
      recruiting: s.recruitingHere,
      observational: s.observational,
      interventional: s.interventional,
      recent: s.recentStarts,
      papers: s.papers ?? null,
      registries: [...s.registries],
      types: s.wikidata?.types ?? [],
      region: regions.get(s.country) ?? "",
      pick: shortlistKey(s),
      beds: beds ? `${beds.n.toLocaleString("en-GB")} beds (${beds.year ?? "year not given"})` : "",
      qid: s.wikidata?.qid ?? "",
      openalexId: s.openalexId ?? "",
      also: [...s.variants, s.ror && s.ror.name !== s.name ? s.ror.name : ""].filter(Boolean).join("; "),
      ...extra(s),
    };
  });
  return { items, withoutPlace: items.filter((x) => !x.placed).length };
}

export interface MapCluster {
  /** Positions in the given list, the one with the most studies first. */
  members: number[];
  x: number;
  y: number;
}
/**
 * Institutions closer together than `gap` as one bubble, at the place of the one with the most studies. In the units of
 * `xy`; the order is fixed (most studies first), so panning the map never regroups.
 */
export function clusterPoints(xy: [number, number][], weight: number[], gap: number): MapCluster[] {
  const order = xy.map((_, i) => i).sort((a, b) => weight[b] - weight[a] || a - b);
  const out: MapCluster[] = [];
  // Bubbles filed by a grid of `gap`, so a thousand institutions need no comparison of each with each.
  const grid = new Map<string, MapCluster[]>();
  const cell = (v: number) => Math.floor(v / gap);
  for (const i of order) {
    const [x, y] = xy[i];
    let near: MapCluster | null = null;
    let best = gap;
    for (let a = -1; a <= 1; a++)
      for (let b = -1; b <= 1; b++)
        for (const c of grid.get(`${cell(x) + a},${cell(y) + b}`) ?? []) {
          const d = Math.hypot(c.x - x, c.y - y);
          if (d < best) {
            best = d;
            near = c;
          }
        }
    if (near) near.members.push(i);
    else {
      const c = { members: [i], x, y };
      out.push(c);
      const k = `${cell(x)},${cell(y)}`;
      grid.set(k, [...(grid.get(k) ?? []), c]);
    }
  }
  return out;
}

/** The place name of a bubble: its most frequent city; "" when none is given. */
export function clusterCity(cities: string[]): string {
  const n = new Map<string, number>();
  for (const c of cities) if (c) n.set(c, (n.get(c) ?? 0) + 1);
  return [...n].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0] ?? "";
}

export interface LabelBox {
  x: number;
  y: number;
  r: number;
  text: string;
}
/** Which labels fit beside their bubbles without covering a bubble or another label: the given order goes first, at most `max`. */
export function fitLabels(bubbles: LabelBox[], max: number, charW = 7.2): { i: number; side: "right" | "left" }[] {
  type Box = [number, number, number, number];
  const hits = (a: Box, b: Box) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];
  const taken: Box[] = bubbles.map((b) => [b.x - b.r, b.y - b.r, b.x + b.r, b.y + b.r]);
  const out: { i: number; side: "right" | "left" }[] = [];
  for (let i = 0; i < bubbles.length && out.length < max; i++) {
    const b = bubbles[i];
    if (!b.text) continue;
    const w = b.text.length * charW;
    for (const side of ["right", "left"] as const) {
      const box: Box = side === "right" ? [b.x + b.r + 3, b.y - 8, b.x + b.r + 5 + w, b.y + 8] : [b.x - b.r - 5 - w, b.y - 8, b.x - b.r - 3, b.y + 8];
      if (taken.some((t, j) => j !== i && hits(box, t))) continue;
      taken.push(box);
      out.push({ i, side });
      break;
    }
  }
  return out;
}

/** The strongest of a row's partner marks for the map: a listed partner before a name hint. */
export function strongestMark(marks: { kind: "direct" | "network" | "member" | "named"; short: string }[]): Pick<SiteMapExtra, "partner" | "partnerText"> {
  for (const kind of ["direct", "network", "member", "named"] as const) {
    const m = marks.find((x) => x.kind === kind);
    if (m) return { partner: kind === "named" ? "hint" : kind, partnerText: m.short };
  }
  return { partner: "", partnerText: "" };
}
