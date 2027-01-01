/**
 * The hospitals of a feasibility study in the order to ask them, as kept with the study on the day they were ranked (pure,
 * unit-tested): the study's own list from then on, so nothing later has to open the search again.
 */
import type { SnapInstitution, SnapStudy } from "./feasibility-public-model";
import { fold } from "./saved-search-model";

/** So many hospitals are kept, the first with the studies behind their numbers. */
export const RANKED_KEPT = 1000;
export const RANKED_WITH_STUDIES = 150;
export const RANKED_PAGE = 50;

export interface RankedHospital extends SnapInstitution {
  place: number;
  /** How many others share the place: their studies are equally close. */
  tied: number;
  /** How many of its studies were the customer's. */
  own: number;
  /** Other spellings registries use, for our partner lists. */
  names: string[];
  /** The studies that count most for it, with the words they share with the criteria (null: only in another registry, not compared). */
  why: { key: string; words: string[] | null; own: boolean }[];
}
export interface StudyRanking {
  at: string;
  /** What it was ranked by, as a fingerprint: another one means the criteria changed since. */
  by: string;
  /** Hospitals found in all. */
  of: number;
  recruiting: number;
  studies: number;
  /** Studies whose criteria were compared. */
  compared: number;
  recentFrom: number;
  rows: RankedHospital[];
  index: Record<string, SnapStudy>;
  /** What was not read that day, in words. */
  notes: string[];
  sourceLines: string[];
}

export interface RankFilter {
  find: string;
  country: string;
  partners: boolean;
}
type Params = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
export const parseRankFilter = (sp: Params): RankFilter => ({ find: one(sp.find).trim().slice(0, 80), country: one(sp.country), partners: one(sp.partners) === "1" });

export function filterRanking(rows: RankedHospital[], f: RankFilter, ours: (r: RankedHospital) => boolean): RankedHospital[] {
  const words = fold(f.find).split(" ").filter(Boolean);
  return rows.filter((r) => {
    if (f.country && r.country !== f.country) return false;
    if (f.partners && !ours(r)) return false;
    if (!words.length) return true;
    const text = fold([r.name, r.city, ...r.names].join(" "));
    return words.every((w) => text.includes(w));
  });
}
/** The countries of a ranking with their number of hospitals, most first. */
export const rankCountries = (rows: Pick<RankedHospital, "country">[]): [string, number][] =>
  [...rows.reduce((m, r) => m.set(r.country, (m.get(r.country) ?? 0) + 1), new Map<string, number>())].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));

/** "nipocalimab, alloantibodies": the words its closest study shares with the criteria, or "" when none could be compared. */
export const sharedWords = (r: Pick<RankedHospital, "why">): string => (r.why.find((s) => s.words?.length)?.words ?? []).slice(0, 4).join(", ");
/** "3" or "3=", for a place several share. */
export const placeWords = (r: { place: number; tied: number }): string => `${r.place.toLocaleString("en-GB")}${r.tied ? "=" : ""}`;
