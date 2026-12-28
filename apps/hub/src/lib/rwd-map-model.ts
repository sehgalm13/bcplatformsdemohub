/**
 * The real-world data institutions on their map and in the table under it, in the same frame as the hospitals of "Studies
 * and sites" (the user's request, 28 December 2026): what a dot carries, the ways to colour it, and the one filter of the map,
 * the table, the CSV and a saved search. Pure; unit-tested. Partner marks are internal.
 */
import { askedRegion, COLOUR_BY, countryRegions, pointRegion, strongestMark, type MapDot, type MapLook, type Region } from "./site-map-model";
import type { PartnerMark } from "./partner-match-model";
import { dataHeld, filterInstitutions, parseTableFilter, sourceDef, studiesConducted, type EvidenceSource, type OverviewInstitution, type OverviewQuery, type TableFilter } from "./rwd-overview-model";

/** The kinds of data an institution can hold, as the bar of its row shows them. */
export const DATA_KINDS = {
  dataset: { label: "data sources and datasets", sources: ["ema", "hdruk", "hdhfr", "hri"] },
  biobank: { label: "sample collections", sources: ["bbmri"] },
  registry: { label: "rare disease registries", sources: ["erdri"] },
} as const satisfies Record<string, { label: string; sources: EvidenceSource[] }>;
export type DataKind = keyof typeof DATA_KINDS;

/** One source's records of an institution. */
export interface HeldIn {
  source: EvidenceSource;
  /** The source's short name. */
  label: string;
  /** What one of its records is ("sample collection", "sample collections"). */
  unit: [string, string];
  /** Counted records, and weaker matches that are not counted. */
  n: number;
  weaker: number;
  /** Each spelling of the holder in the source, opening the source's own list. */
  holders: { name: string; n: number; href: string }[];
}

export interface DataItem extends MapDot {
  placed: boolean;
  /** Records of data it holds, by kind, and the studies it conducted: never added up. */
  held: number;
  kinds: Record<DataKind, number>;
  conducted: number;
  sources: HeldIn[];
  sourceCount: number;
}

/** What each source counts for an institution under the search's own rule. */
export function heldIn(i: OverviewInstitution, weak: boolean): HeldIn[] {
  return i.sources
    .filter((s) => s.strong > 0 || s.weak > 0)
    .map((s) => ({ source: s.source, label: sourceDef(s.source).short, unit: sourceDef(s.source).unit, n: s.strong + (weak ? s.weak : 0), weaker: weak ? 0 : s.weak, holders: s.holders }));
}
export function kindsOf(sources: HeldIn[]): Record<DataKind, number> {
  const of = (k: DataKind) => sources.reduce((a, s) => a + ((DATA_KINDS[k].sources as readonly string[]).includes(s.source) ? s.n : 0), 0);
  return { dataset: of("dataset"), biobank: of("biobank"), registry: of("registry") };
}

/** The region of each institution: by its place, else that of its country; "" when neither is known. */
export function institutionRegions(rows: OverviewInstitution[]): Map<string, Region | ""> {
  const byCountry = countryRegions(rows.flatMap((i) => (i.place && i.countries.length === 1 ? [{ country: i.countries[0], ...i.place }] : [])));
  return new Map(
    rows.map((i) => {
      const own = i.countries.length === 1 ? byCountry.get(i.countries[0]) : undefined;
      return [i.key, own ?? (i.place ? pointRegion({ lat: i.place.lat, lon: i.place.lon }) : "")];
    }),
  );
}

export interface Chosen {
  rows: OverviewInstitution[];
  filter: TableFilter;
  region: Region | "world";
  regions: Map<string, Region | "">;
  /** Anything narrows the list (the order alone does not). */
  filtered: boolean;
}
/** The rows the filter above the map leaves, in the table's order: the same for the page, the CSV and a saved search. */
export function chosenInstitutions(all: OverviewInstitution[], sp: Record<string, string | string[] | undefined>, q: Pick<OverviewQuery, "weak">, marked?: (i: OverviewInstitution) => boolean): Chosen {
  const filter = parseTableFilter(sp);
  const one = (k: string) => (Array.isArray(sp[k]) ? sp[k][0] : sp[k]);
  const regions = institutionRegions(all);
  // A country picked outside the region goes before it.
  const region = askedRegion(one("region"), filter.country, countryRegions(all.flatMap((i) => (i.place && i.countries.length === 1 ? [{ country: i.countries[0], ...i.place }] : []))));
  const partners = one("partners") === "1" && !!marked;
  const rows = filterInstitutions(all, filter, q).filter((i) => (region === "world" || regions.get(i.key) === region) && (!partners || marked(i)));
  return { rows, filter, region, regions, filtered: partners || region !== "world" || !!(filter.find || filter.country || filter.sources.length) };
}

/** The first `limit` institutions, in the table's order, for the map; those without a place are counted. */
export function dataItems(rows: OverviewInstitution[], limit: number, weak: boolean, marks: (i: OverviewInstitution) => PartnerMark[], regions: Map<string, Region | "">): { items: DataItem[]; withoutPlace: number } {
  const items = rows.slice(0, limit).map((i): DataItem => {
    const sources = heldIn(i, weak);
    return {
      key: i.key,
      name: i.name,
      city: i.city,
      country: i.countries.length === 1 ? i.countries[0] : "",
      placed: !!i.place,
      lat: i.place?.lat ?? 0,
      lon: i.place?.lon ?? 0,
      precision: "city",
      region: regions.get(i.key) ?? "",
      ...strongestMark(marks(i)),
      held: dataHeld(i, weak),
      kinds: kindsOf(sources),
      conducted: studiesConducted(i, weak),
      sources,
      sourceCount: i.sourceCount,
    };
  });
  return { items, withoutPlace: items.filter((x) => !x.placed).length };
}

/** The look of the real-world data map. */
export const DATA_LOOK: MapLook<DataItem> = {
  store: "bc-rwd-map-lens-v1",
  aria: "Map of institutions with real-world data from public catalogues",
  lenses: {
    partners: COLOUR_BY.partners,
    evidence: {
      label: "Data and studies",
      cats: [
        { id: "held", label: "Holds data" },
        { id: "conducted", label: "Conducted studies only" },
        { id: "both", label: "Holds data and conducted studies" },
      ],
    },
    kind: {
      label: "Kind of data",
      cats: [
        { id: "dataset", label: "Data sources and datasets" },
        { id: "biobank", label: "Sample collections" },
        { id: "registry", label: "Rare disease registries" },
        { id: "several", label: "More than one kind" },
        { id: "none", label: "Conducted studies only", muted: true },
      ],
    },
    none: COLOUR_BY.none,
  },
  of: (p, by) => {
    if (by === "partners") return p.partner || "none";
    if (by === "evidence") return p.held ? (p.conducted ? "both" : "held") : "conducted";
    if (by === "kind") {
      const has = (Object.keys(DATA_KINDS) as DataKind[]).filter((k) => p.kinds[k] > 0);
      return has.length > 1 ? "several" : (has[0] ?? "none");
    }
    return "all";
  },
  size: (p) => p.held + p.conducted,
  unit: ["record", "records"],
  told: (p) => [
    { n: p.held, label: p.held === 1 ? "record of data it holds" : "records of data it holds" },
    { n: p.conducted, label: p.conducted === 1 ? "study it conducted" : "studies it conducted" },
  ],
  placed: "Placed at the city of the ROR organisation, or the city its catalogue names.",
};
