import "server-only";
import { db } from "./db";
import { logStudy } from "./feasibility";
import { toInstitution } from "./feasibility-public";
import type { CandidateData } from "./feasibility-public-model";
import type { HospitalRank } from "./hospital-questions-model";
import { rankHospitals } from "./ranking";
import { questionOf } from "./ranking-model";
import { runSiteSearch, sourceLines } from "./site-intel";
import type { Site, SiteQuery } from "./site-intel-model";
import { joined, keepSite, type Keep } from "./study-search-model";

/** Keeping institutions and data sources with a study: from ticks in its search, or the first of its ranking. */

/** Stores what was kept; an institution known already gains its evidence, its ratings and notes stay. */
export async function storeKept(id: string, keep: Keep[], by: string): Promise<{ added: number; known: number; total: number }> {
  const run = await db.feasibilityPublicRun.findFirst({ where: { studyId: id }, orderBy: { ranAt: "desc" }, select: { id: true } });
  const there = new Map((await db.feasibilityCandidate.findMany({ where: { studyId: id, key: { in: keep.map((k) => k.key) } }, select: { id: true, key: true, data: true } })).map((c) => [c.key, c]));
  const writes = keep.map((k) => () => {
    const old = there.get(k.key);
    if (old) return db.feasibilityCandidate.update({ where: { id: old.id }, data: { data: joined(old.data as unknown as CandidateData, k.data) as object } });
    return db.feasibilityCandidate.create({ data: { studyId: id, runId: run?.id ?? null, key: k.key, name: k.name.slice(0, 300), source: k.source, country: k.country, data: k.data as object, addedBy: by } });
  });
  for (let i = 0; i < writes.length; i += 10) await Promise.all(writes.slice(i, i + 10).map((w) => w()));
  const added = keep.length - there.size;
  if (added) await logStudy(id, by, "candidates kept", keep.filter((k) => !there.has(k.key)).map((k) => k.name).join("; "));
  return { added, known: there.size, total: await db.feasibilityCandidate.count({ where: { studyId: id } }) };
}

/** What the study's hospitals are ranked by, and for whom; null when its protocol was not read. */
async function rankedBy(id: string) {
  const s = await db.feasibilityStudy.findUnique({ where: { id }, select: { title: true, condition: true, reading: true, account: { select: { name: true } }, items: { orderBy: { order: "asc" }, select: { kind: true, wording: true } } } });
  if (!s) return null;
  // As the search itself does (`enterStudy`), so that the same comparison is found in memory.
  const waiting = ((s.reading as { proposals?: { status: string; kind: string; wording: string }[] } | null)?.proposals ?? []).filter((p) => p.status === "pending");
  const question = questionOf(s, [...s.items, ...waiting]);
  return question ? { question, customer: s.account.name } : null;
}

const today = () => new Date().toISOString().slice(0, 10);
export const withRank = (k: Keep, rank: HospitalRank | null): Keep => (rank ? { ...k, data: { ...k.data, rank } } : k);
/** The rank of each hospital of a search for the study. Without a comparison nothing has one: keeping never waits for it to work. */
export async function ranksOf(id: string, q: SiteQuery, sites: Site[]): Promise<(s: Site) => HospitalRank | null> {
  const by = await rankedBy(id);
  const r = by ? await rankHospitals(q, sites, by).catch(() => null) : null;
  return (s) => {
    const x = r?.by.get(s.key);
    return r && x ? { place: x.place, tied: x.tied, of: r.by.size, on: today(), at: x.at } : null;
  };
}

/** The first hospitals of the study's own search in its ranking, ready to keep, and how many more share the last one's rank. */
export async function firstRanked(id: string, q: SiteQuery, n: number): Promise<{ keep: Keep[]; sharing: number }> {
  const by = await rankedBy(id);
  if (!by) throw new Error("Read the protocol first: the hospitals are ranked by its criteria.");
  const found = await runSiteSearch(q);
  const r = await rankHospitals(q, found.result.sites, by);
  const order = [...found.result.sites].sort((a, b) => r.by.get(a.key)!.at - r.by.get(b.key)!.at);
  const lines = sourceLines(found.fetched);
  const rank = (s: Site) => r.by.get(s.key)!;
  const first = order.slice(0, n);
  const last = first.at(-1);
  return {
    keep: first.map((s) => withRank(keepSite(toInstitution(s, found), lines), { place: rank(s).place, tied: rank(s).tied, of: r.by.size, on: today(), at: rank(s).at })),
    sharing: last ? order.slice(n).filter((s) => rank(s).place === rank(last).place).length : 0,
  };
}
