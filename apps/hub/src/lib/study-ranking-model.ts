/**
 * The hospitals of a feasibility study in the order to ask them, as kept with the study on the day they were ranked (pure,
 * unit-tested): the study's own list from then on, so nothing later has to open the search again.
 */
import type { SnapInstitution, SnapStudy } from "./feasibility-public-model";
import { fold } from "./saved-search-model";
import { csvCell } from "./site-intel-model";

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

/** The ranking as a file: internal, every hospital kept. `mark`: on which of our partner lists; `asked`: who is asked. */
export function rankingCsv(r: StudyRanking, about: { title: string; customer: string; search: string }, mark: (h: RankedHospital) => string, asked: (h: RankedHospital) => boolean): string {
  const lines: (string | number)[][] = [
    ...r.sourceLines.map((l) => [`# Source: ${l}`]),
    ["# Real public registry data; not synthetic; not the BC Platforms partner network. Internal use."],
    [`# Hospitals for "${about.title}" (${about.customer}), ranked on ${r.at.slice(0, 10)}. Search: ${about.search}. ${r.rows.length} of ${r.of} hospitals.`],
    [`# Rank: each study registered on ClinicalTrials.gov is compared with the protocol's criteria, treatments and outcomes by the words both use; a hospital's rank comes from the sum over its studies, less with every year since they started and twice for the customer's own. It shows relevant experience, not patient numbers or willingness to take part.`],
    ["Rank", "Hospital", "City", "Country", "ROR ID", "BC partner lists (internal)", "Asked", "Closest studies (words in both)", "Studies for this customer", "Studies", "Observational", "Interventional", "Recruiting now", `Started since ${r.recentFrom}`, "Latest start", "Real-world papers", "Registries", "Lead sponsors", "Also registered as"],
    ...r.rows.map((h) => [
      placeWords(h),
      h.name,
      h.city,
      h.country,
      h.ror ?? "",
      mark(h),
      asked(h) ? "yes" : "",
      h.why.map((w) => `${r.index[w.key]?.links[0]?.label ?? w.key}${w.words?.length ? ` (${w.words.join(", ")})` : ""}`).join("; "),
      h.own,
      h.studies,
      h.observational,
      h.interventional ?? "",
      h.recruiting,
      h.recent,
      h.latestStart,
      h.papers ?? "",
      h.registries.join("; "),
      h.sponsors.join("; "),
      h.names.join("; "),
    ]),
  ];
  return `${lines.map((l) => (l.length === 1 ? String(l[0]) : l.map(csvCell).join(","))).join("\n")}\n`;
}
