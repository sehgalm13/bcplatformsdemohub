/**
 * The Site Intelligence map's lenses, pure and unit-tested: what each institution on the map carries, the ways to
 * colour it (partners, study design, institution type; recruiting, recent activity and registries were taken out in December 2026; dots
 * are sized by their studies, there is no size choice: the user's review, December 2026), totals per country, and spreading
 * institutions that share one place (registries often give the city's coordinates). Real public registry data, not the
 * partner network; partner marks are internal. The map itself is one for both searches (studies and sites, real-world data):
 * what differs between them is its `MapLook`.
 */
import { regionOf, type Region } from "./partner-map-model";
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

/** One way to colour the map: its name and its groups, in legend order. */
export interface Lens {
  label: string;
  cats: { id: string; label: string; muted?: boolean }[];
}
/** What the map needs to know of an institution, whichever search found it. */
export interface MapDot {
  key: string;
  name: string;
  city: string;
  country: string;
  lat: number;
  lon: number;
  precision: "site" | "city";
  region: Region | "";
  partner: SiteMapPoint["partner"];
  partnerText: string;
}
/** What differs between the maps of the two searches: how dots are sized and coloured, and the words. */
export interface MapLook<P> {
  /** Where the browser keeps the chosen lens. */
  store: string;
  aria: string;
  lenses: Record<string, Lens>;
  of: (p: P, by: string) => string;
  /** What a dot's size stands for, and its unit. */
  size: (p: P) => number;
  unit: [string, string];
  /** The numbers a dot tells when pointed at, each on its own line: what must not be added up stays apart. Without it, the size. */
  told?: (p: P) => { n: number; label: string }[];
  /** How the institutions got their places, for "About the map". */
  placed: string;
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

/** The look of the map of studies and sites. */
export const TRIAL_LOOK: MapLook<SiteMapPoint> = {
  store: "bc-site-map-lens-v1",
  aria: "Map of candidate institutions from public registries",
  lenses: COLOUR_BY,
  of: (p, by) => categoryOf(p, by as ColourBy),
  size: (p) => p.studies,
  unit: ["study", "studies"],
  placed: "Placed by the registry's coordinates (often the city's), or at the city of the ROR organisation (dashed outline).",
};

/** Points counted per category, in legend order (categories with none left out). */
export function categoryCounts<P>(points: P[], by: string, look: Pick<MapLook<P>, "lenses" | "of">): { id: string; label: string; muted: boolean; n: number }[] {
  const n = new Map<string, number>();
  for (const p of points) n.set(look.of(p, by), (n.get(look.of(p, by)) ?? 0) + 1);
  // Every group, with 0 where no institution falls in it, so the legend is the same from search to search.
  return look.lenses[by].cats.map((c) => ({ id: c.id, label: c.label, muted: !!c.muted, n: n.get(c.id) ?? 0 }));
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
export function countryTotals<P extends { country: string; lat: number; lon: number }>(points: P[], colour: string, look: Pick<MapLook<P>, "lenses" | "of">): CountryTotal[] {
  const by = new Map<string, P[]>();
  // An institution whose country no source gives is in no total.
  for (const p of points) if (p.country) by.set(p.country, [...(by.get(p.country) ?? []), p]);
  const order = look.lenses[colour].cats.map((c) => c.id);
  return [...by]
    .map(([country, list]) => {
      const cat = new Map<string, number>();
      for (const p of list) cat.set(look.of(p, colour), (cat.get(look.of(p, colour)) ?? 0) + 1);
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
 * Every institution as a dot of its own: positions on the screen where none covers another. The largest are placed first
 * and stay where they are; one that would cover a dot goes to the nearest free spot around its own place (a spiral), so
 * fifty hospitals at a city's coordinates stand side by side there. Returns an offset per point, in the given order.
 */
export function placeApart(xy: [number, number][], radii: number[], gap = 1): [number, number][] {
  const out: [number, number][] = xy.map(() => [0, 0]);
  const cell = 2 * Math.max(1, ...radii) + gap;
  /** The dots placed so far by square of the map (x, y and radius, one after the other). */
  const grid = new Map<number, number[]>();
  const square = (a: number, b: number) => (a + 50_000) * 100_000 + b + 50_000;
  const free = (x: number, y: number, r: number) => {
    const a = Math.floor(x / cell);
    const b = Math.floor(y / cell);
    for (let i = a - 1; i <= a + 1; i++)
      for (let j = b - 1; j <= b + 1; j++) {
        const l = grid.get(square(i, j));
        if (!l) continue;
        for (let k = 0; k < l.length; k += 3) {
          const room = l[k + 2] + r + gap - 1e-6;
          const dx = l[k] - x;
          const dy = l[k + 1] - y;
          if (dx * dx + dy * dy < room * room) return false;
        }
      }
    return true;
  };
  const golden = Math.PI * (3 - Math.sqrt(5));
  // How far out the last dot of this neighbourhood and size found room: around a dot a few pixels away the same circle is full,
  // less those few pixels, so the search starts there and not at the crowded middle.
  const NEAR = 4;
  const last = new Map<string, number>();
  const order = xy.map((_, i) => i).sort((a, b) => radii[b] - radii[a] || a - b);
  for (const i of order) {
    const [x, y] = xy[i];
    const r = radii[i];
    const place = `${Math.floor(x / NEAR)},${Math.floor(y / NEAR)},${Math.floor(r)}`;
    const turn = (r + gap / 2) * 0.55;
    const from = Math.max(0, (last.get(place) ?? 0) - NEAR * Math.SQRT2);
    for (let t = Math.floor((from / turn) ** 2); ; t++) {
      const d = turn * Math.sqrt(t);
      const dx = d * Math.cos(t * golden);
      const dy = d * Math.sin(t * golden);
      if (!free(x + dx, y + dy, r)) continue;
      out[i] = [dx, dy];
      last.set(place, d);
      const k = square(Math.floor((x + dx) / cell), Math.floor((y + dy) / cell));
      const l = grid.get(k);
      if (l) l.push(x + dx, y + dy, r);
      else grid.set(k, [x + dx, y + dy, r]);
      break;
    }
  }
  return out;
}

/** The smallest and largest dot (pixels) for so many institutions at a zoom step: small when there are many, larger closer in. */
export function dotSizes(n: number, step: number): [min: number, max: number] {
  const [min, max] = n <= 60 ? [4.4, 12] : n <= 200 ? [3.8, 10] : n <= 500 ? [2.6, 7] : [2, 5.5];
  const f = 1 + 0.25 * Math.max(0, step - 2);
  return [Math.min(5, min * f), Math.min(13, max * f)];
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

export interface LabelBox {
  x: number;
  y: number;
  r: number;
  text: string;
}
/** Which labels fit beside their dots (or groups of dots) without covering another or its label: the given order goes first, at most `max`. */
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
