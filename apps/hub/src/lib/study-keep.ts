import "server-only";
import { createHash } from "node:crypto";
import { db } from "./db";
import { logStudy } from "./feasibility";
import { runPublicSearch, toRanking } from "./feasibility-public";
import type { CandidateData, PublicSnapshot } from "./feasibility-public-model";
import { institutionKey, joined, narrowedBy, queryIn, sameSearch, type Keep } from "./study-search-model";
import { inOneStep, nf, over, plan, sharedWork, step, tracked } from "./progress";
import { RANK_STEP, rankHospitals } from "./ranking";
import { questionOf } from "./ranking-model";
import { shared } from "./shared";
import { findNames, runSiteSearch, siteTopicList } from "./site-intel";
import type { StudyRanking } from "./study-ranking-model";

/**
 * What a study keeps: the ranking of its hospitals with the dated results of its search (read once, in the background, with the
 * settings of the saved search it rests on), and the hospitals and data sources chosen from them.
 */
const DATA_STEP = { id: "data", label: "Reading the catalogues of real-world data", weight: 2 };

/** Stores what was kept; an institution known already gains its evidence, its ratings and notes stay. */
export async function storeKept(id: string, keep: Keep[], by: string): Promise<number> {
  const run = await db.feasibilityPublicRun.findFirst({ where: { studyId: id }, orderBy: { ranAt: "desc" }, select: { id: true } });
  const there = new Map((await db.feasibilityCandidate.findMany({ where: { studyId: id, key: { in: keep.map((k) => k.key) } }, select: { id: true, key: true, data: true } })).map((c) => [c.key, c]));
  for (const k of keep) {
    const old = there.get(k.key);
    if (old) await db.feasibilityCandidate.update({ where: { id: old.id }, data: { data: joined(old.data as unknown as CandidateData, k.data) as object } });
    else await db.feasibilityCandidate.create({ data: { studyId: id, runId: run?.id ?? null, key: k.key, name: k.name.slice(0, 300), source: k.source, country: k.country, data: k.data as object, addedBy: by } });
  }
  return keep.length - there.size;
}

/** What the study's hospitals are ranked by, and for whom; null when its protocol was not read. */
async function rankedBy(id: string) {
  const s = await db.feasibilityStudy.findUnique({ where: { id }, select: { title: true, condition: true, reading: true, account: { select: { name: true } }, items: { orderBy: { order: "asc" }, select: { kind: true, wording: true } } } });
  if (!s) return null;
  const waiting = ((s.reading as { proposals?: { status: string; kind: string; wording: string }[] } | null)?.proposals ?? []).filter((p) => p.status === "pending");
  const question = questionOf(s, [...s.items, ...waiting]);
  return question ? { question, customer: s.account.name, print: createHash("sha1").update(`${s.account.name}|${question}`).digest("hex") } : null;
}

/** Its run in the database: the one of the search it rests on (studies from before searches were fixed take their latest). */
export async function currentRun(study: { id: string; search: string }) {
  const runs = await db.feasibilityPublicRun.findMany({ where: { studyId: study.id }, orderBy: { ranAt: "desc" }, take: 20, select: { id: true, ranAt: true, params: true } });
  return runs.find((r) => !study.search || sameSearch((r.params as unknown as PublicSnapshot["params"]).search ?? "", study.search)) ?? null;
}

export type RankingState =
  | { is: "no-search" | "no-criteria" | "working" | "failed" }
  /** `changed`: the criteria were changed since, and it was not ranked again because somebody was already asked. */
  | { is: "ready"; runId: string; ranking: StudyRanking; changed: boolean };

/** Studies being ranked, and those that could not be (tried again after a while). */
const ranking = shared("feasibility.ranking", () => new Map<string, { failedAt?: number }>());
const TRY_AGAIN_MS = 60_000;

/** The ranking of a study, or where it stands: one that is missing or was made for other criteria is made now, in the background. */
export async function rankingOf(study: { id: string; sample: boolean; search: string }, by: string, again = false): Promise<RankingState> {
  const run = await currentRun(study);
  const kept = run && ((await db.feasibilityPublicRun.findUnique({ where: { id: run.id }, select: { ranking: true } }))?.ranking as unknown as StudyRanking | null);
  if (study.sample) return kept ? { is: "ready", runId: run.id, ranking: kept, changed: false } : { is: "failed" };
  if (!study.search) return { is: "no-search" };
  const on = await rankedBy(study.id);
  if (!on) return { is: "no-criteria" };
  const changed = !!kept && kept.by !== on.print;
  const ready = () => ({ is: "ready" as const, runId: run!.id, ranking: kept!, changed });
  const key = `${study.id}|${study.search}|${on.print}`;
  const there = ranking.get(key);
  if (there && !there.failedAt) return { is: "working" };
  if (kept && !again && (!changed || (await db.feasibilityHospital.count({ where: { studyId: study.id, status: { not: "not_sent" } } })))) return ready();
  if (there?.failedAt && !again && Date.now() - there.failedAt < TRY_AGAIN_MS) return kept ? ready() : { is: "failed" };
  ranking.set(key, {});
  sharedWork(() => tracked({ study: study.id }, () => rank(study.id, study.search, on, by))).value.then(
    () => ranking.delete(key),
    (e: unknown) => {
      ranking.set(key, { failedAt: Date.now() });
      console.error("[feasibility] the hospitals could not be ranked", e);
    },
  );
  return { is: "working" };
}

/** Reads the registries with the study's settings, ranks every hospital and keeps both with what the data catalogues hold. */
async function rank(studyId: string, search: string, on: NonNullable<Awaited<ReturnType<typeof rankedBy>>>, by: string): Promise<void> {
  const q = queryIn(search);
  if (!q) throw new Error("The search names no disease.");
  await findNames(q.condition);
  const reading = runSiteSearch(q);
  plan([RANK_STEP, DATA_STEP]);
  const found = await reading;
  const r = await step("rank", "comparing them", () => rankHospitals(q, found.result.sites, on), (x) => `${nf(x.compared)} studies compared`);
  const ranked = toRanking(found, r, on.print);
  const last = await currentRun({ id: studyId, search });
  // The same reading, other criteria: only the order is new.
  if (last && (last.params as unknown as PublicSnapshot["params"]).readAt === found.fetched.retrievedAt) {
    over("data", "read a moment ago", "skipped");
    await db.feasibilityPublicRun.update({ where: { id: last.id }, data: { ranking: ranked as unknown as object } });
  } else {
    const topics = new Map(siteTopicList().map((t) => [t.id, t.label]));
    // After the registries, never beside them: both are the largest things the server holds.
    const snapshot = await step("data", "searching every catalogue", () => inOneStep(() => runPublicSearch(q, { search, narrowed: narrowedBy(q, (id) => topics.get(id)) }, found)), (x) => `${nf(x.rwd.records.filter((y) => y.strong).length)} data sources and studies name the disease`);
    const s = await db.feasibilityStudy.findUnique({ where: { id: studyId }, select: { search: true } });
    if (s?.search !== search) return; // moved to another search meanwhile, or deleted
    await db.feasibilityPublicRun.create({ data: { studyId, params: snapshot.params as object, snapshot: snapshot as unknown as object, ranking: ranked as unknown as object, ranBy: by, ranAt: new Date(snapshot.ranAt) } });
    await logStudy(studyId, by, "hospitals ranked", `${nf(ranked.of)} hospitals and institutions, ${nf(ranked.compared)} studies compared`);
  }
  // Those chosen but not written to yet stand where they stand now.
  const places = new Map(ranked.rows.map((h) => [institutionKey(h.key), h]));
  const chosen = await db.feasibilityCandidate.findMany({ where: { studyId, hospital: { status: "not_sent" }, key: { in: [...places.keys()] } }, select: { id: true, key: true, data: true } });
  for (const c of chosen) await db.feasibilityCandidate.update({ where: { id: c.id }, data: { data: { ...(c.data as object), rank: rankWords(places.get(c.key)!, ranked) } } });
}
/** A hospital's place as it is kept with it. */
export const rankWords = (h: StudyRanking["rows"][number], r: StudyRanking) => ({ place: h.place, tied: h.tied, of: r.of, on: r.at.slice(0, 10), at: r.rows.indexOf(h) });
