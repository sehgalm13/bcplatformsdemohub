import "server-only";
import { db } from "./db";
import { logStudy } from "./feasibility";
import { naming } from "./disease-names";
import { allNamesOf } from "./epi-fetch";
import { otherScope, plannedFrom, queryIn } from "./study-search-model";

/**
 * The saved search a feasibility study rests on. It is fixed when the study starts: other settings or a newer reading mean
 * another saved search (a child of the old one), and the study can move to it only while nobody was sent anything.
 */
export async function studyBasis(studyId: string) {
  const s = await db.feasibilityStudy.findUnique({ where: { id: studyId }, select: { sample: true, search: true, savedVersion: true, savedSearch: { select: { id: true, title: true, customer: true, versions: { select: { number: true, createdAt: true } } } }, hospitals: { where: { status: { not: "not_sent" } }, select: { id: true }, take: 1 } } });
  if (!s) return null;
  const v = s.savedSearch?.versions.find((x) => x.number === s.savedVersion);
  return {
    search: s.search,
    /** The saved search it started from; only linked (`on` null) for studies from before searches were fixed. */
    saved: s.savedSearch ? { id: s.savedSearch.id, title: s.savedSearch.title, customer: s.savedSearch.customer, on: v?.createdAt ?? null, version: v?.number ?? 0 } : null,
    /** Another search can still be taken. */
    open: !s.sample && !s.hospitals.length,
  };
}
export type StudyBasis = NonNullable<Awaited<ReturnType<typeof studyBasis>>>;

/** What a study takes over from a version of a saved search: its settings, never a result. Null when it names no disease. */
export function basisFrom(saved: { id: string }, v: { number: number; query: string }) {
  const search = plannedFrom(v.query);
  const q = queryIn(search);
  return q ? { search, condition: q.condition, countries: q.countries, savedSearchId: saved.id, savedVersion: v.number } : null;
}

/** Moves a study to another saved search; its protocol, criteria and chosen hospitals stay. False when it is too late or the search names no disease. */
export async function moveStudy(studyId: string, saved: { id: string; title: string; customer: string }, v: { number: number; query: string }, by: string): Promise<boolean> {
  const [there, next] = [await studyBasis(studyId), basisFrom(saved, v)];
  if (!there?.open || !next) return false;
  await db.feasibilityStudy.update({ where: { id: studyId }, data: next });
  await logStudy(studyId, by, there.search ? "moved to another saved search" : "saved search chosen", `${saved.title}, ${saved.customer}: ${decodeURIComponent(next.search.replace(/\+/g, " "))}`);
  return true;
}

/** By any of its names, and also when one is a form of the other ("severe asthma"): only another disease is worth a word. */
const sameDisease = (a: string, b: string) => [[a, b], [b, a]].some(([x, y]) => naming([x, ...allNamesOf(x)], y) === "named");
/** What the protocol names and the study's search does not, or the other way round; null when they agree. */
export function differsFromProtocol(search: string, reading: unknown) {
  const r = reading as { condition?: string; countries?: string[] } | null;
  return otherScope(search, { condition: r?.condition ?? "", countries: r?.countries ?? [] }, sameDisease);
}
