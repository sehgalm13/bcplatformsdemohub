/**
 * The Site Intelligence map's lenses, pure and unit-tested: what each institution on the map carries, the ways to
 * colour it (partners, recruiting, study design, registries, institution type, real-world data, recent starts) and to
 * size it (studies, recruiting now, observational, recent starts, real-world papers), totals per country, and spreading
 * institutions that share one place (registries often give the city's coordinates). Real public registry data, not the
 * partner network; partner marks are internal.
 */
import { regionOf, sunflower, type Region } from "./partner-map-model";
import type { Site } from "./site-intel-model";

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
  /** Real-world data sources where the institution's ROR organisation appears (short names). */
  rwd: string[];
}

export type SizeBy = "studies" | "recruiting" | "observational" | "recent" | "papers" | "equal";
export type ColourBy = "partners" | "recruiting" | "design" | "activity" | "registries" | "type" | "rwd" | "none";

export const SIZE_BY: Record<SizeBy, { label: string; one: string; many: string }> = {
  studies: { label: "Studies", one: "study", many: "studies" },
  recruiting: { label: "Recruiting now", one: "study recruiting now", many: "studies recruiting now" },
  observational: { label: "Observational studies", one: "observational study", many: "observational studies" },
  recent: { label: "Recent starts (5 years)", one: "recent start", many: "recent starts" },
  papers: { label: "Real-world papers", one: "real-world paper", many: "real-world papers" },
  equal: { label: "Same size for all", one: "institution", many: "institutions" },
};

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
  recruiting: {
    label: "Recruiting now",
    cats: [
      { id: "yes", label: "Recruiting now" },
      { id: "no", label: "Not recruiting now", muted: true },
    ],
  },
  design: {
    label: "Study design",
    cats: [
      { id: "mostly", label: "Mostly observational" },
      { id: "some", label: "Some observational" },
      { id: "none", label: "Interventional only", muted: true },
    ],
  },
  activity: {
    label: "Recent activity",
    cats: [
      { id: "recent", label: "A study started in the last 5 years" },
      { id: "older", label: "No recent start", muted: true },
    ],
  },
  registries: {
    label: "Registries",
    cats: [
      { id: "multi", label: "Two or more registries" },
      { id: "ctgov", label: "ClinicalTrials.gov only" },
      { id: "ctis", label: "EU CTIS only" },
      { id: "isrctn", label: "ISRCTN only" },
      { id: "drks", label: "DRKS only" },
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
  rwd: {
    label: "Real-world data",
    cats: [
      { id: "holds", label: "Holds data in a public catalogue" },
      { id: "studies", label: "Conducted real-world studies (EMA)" },
      { id: "badge", label: "ERN member or EHDEN partner only" },
      { id: "none", label: "None found", muted: true },
    ],
  },
  none: { label: "One colour", cats: [{ id: "all", label: "Institution" }] },
};

/** Sources that describe data an institution holds (as opposed to studies it ran or network badges). */
export const RWD_HOLDING = ["EMA data sources", "HDR UK", "French catalogue", "Health-RI", "BBMRI-ERIC", "ERDRI"];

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
    case "recruiting":
      return p.recruiting > 0 ? "yes" : "no";
    case "design":
      return p.observational <= 0 ? "none" : p.studies > 0 && p.observational * 2 >= p.studies ? "mostly" : "some";
    case "activity":
      return p.recent > 0 ? "recent" : "older";
    case "registries":
      return p.registries.length > 1 ? "multi" : (p.registries[0] ?? "ctgov");
    case "type":
      return institutionType(p.types);
    case "rwd":
      return p.rwd.some((s) => RWD_HOLDING.includes(s)) ? "holds" : p.rwd.includes("EMA studies") ? "studies" : p.rwd.length ? "badge" : "none";
    default:
      return "all";
  }
}

/** The value a point is sized by (0 for missing paper counts; 1 for equal sizes). */
export function sizeOf(p: SiteMapPoint, by: SizeBy): number {
  switch (by) {
    case "studies":
      return p.studies;
    case "recruiting":
      return p.recruiting;
    case "observational":
      return p.observational;
    case "recent":
      return p.recent;
    case "papers":
      return p.papers ?? 0;
    default:
      return 1;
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

export interface CountryTotal {
  country: string;
  /** Mean position of the country's institutions on the map. */
  lat: number;
  lon: number;
  institutions: number;
  /** Sum of the size value over its institutions. */
  value: number;
  /** Institutions per category of the colour lens, in legend order. */
  cats: { id: string; n: number }[];
}

/** One total per country: institutions, the size value summed, and the colour lens's categories; largest first. */
export function countryTotals(points: SiteMapPoint[], size: SizeBy, colour: ColourBy): CountryTotal[] {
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
        value: size === "equal" ? list.length : list.reduce((a, p) => a + sizeOf(p, size), 0),
        cats: order.filter((id) => cat.get(id)).map((id) => ({ id, n: cat.get(id)! })),
      };
    })
    .sort((a, b) => b.value - a.value || b.institutions - a.institutions || a.country.localeCompare(b.country));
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

/** What the page knows about a site beyond the registries: its partner mark and its real-world data sources. */
export interface SiteMapExtra {
  partner: SiteMapPoint["partner"];
  partnerText: string;
  rwd: string[];
}

/**
 * The first `limit` sites (in the table's order) as map points: the registry's coordinates, else the ROR organisation's
 * city; rows with neither are counted, not placed.
 */
export function siteMapPoints(sites: Site[], limit: number, extra: (s: Site) => SiteMapExtra): { points: SiteMapPoint[]; withoutPlace: number } {
  const points: SiteMapPoint[] = [];
  let withoutPlace = 0;
  sites.slice(0, limit).forEach((s, i) => {
    const geo = s.geo ?? (s.ror?.lat !== undefined && s.ror?.lon !== undefined ? { lat: s.ror.lat, lon: s.ror.lon } : null);
    if (!geo) {
      withoutPlace++;
      return;
    }
    points.push({
      key: s.key,
      rank: i + 1,
      name: s.name,
      city: s.city,
      country: s.country,
      lat: geo.lat,
      lon: geo.lon,
      precision: s.geo ? "site" : "city",
      studies: s.studies.length,
      recruiting: s.recruitingHere,
      observational: s.observational,
      recent: s.recentStarts,
      papers: s.papers ?? null,
      registries: [...s.registries],
      types: s.wikidata?.types ?? [],
      ...extra(s),
    });
  });
  return { points, withoutPlace };
}

/** The strongest of a row's partner marks for the map: a listed partner before a name hint. */
export function strongestMark(marks: { kind: "direct" | "network" | "member" | "named"; short: string }[]): Pick<SiteMapExtra, "partner" | "partnerText"> {
  for (const kind of ["direct", "network", "member", "named"] as const) {
    const m = marks.find((x) => x.kind === kind);
    if (m) return { partner: kind === "named" ? "hint" : kind, partnerText: m.short };
  }
  return { partner: "", partnerText: "" };
}
