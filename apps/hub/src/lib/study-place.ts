import "server-only";
import { cache } from "react";
import { db } from "./db";
import { feasibilityTerms, logStudy, studyTypeDefs, toStudyItem } from "./feasibility";
import { nextStep, readyIssues, stepOf, studySteps, type StudyStep, type StudyType } from "./feasibility-model";
import { runPublicSearch } from "./feasibility-public";
import type { PublicSnapshot } from "./feasibility-public-model";
import { questionOf } from "./ranking-model";
import { narrowedBy, queryIn, sameSearch, type ProtocolScope } from "./study-search-model";
import { sharedWork } from "./progress";
import { shared } from "./shared";
import { siteTopicList } from "./site-intel";

/**
 * Site Intelligence working for one feasibility study (`/sites?study=<id>&…`): the same pages and the same search, with the
 * study's steps on top and its candidates to keep. The study is known to every server component of the request, so no link or
 * form has to be handed it: they use `siteHref` and `StudyField`. Without a study nothing on these pages differs.
 */
export interface StudyHere {
  id: string;
  title: string;
  customer: string;
  sample: boolean;
  withPartners: boolean;
  condition: string;
  countries: string[];
  /** The study's own search ("" until the first). */
  search: string;
  /** The settings of the saved search it was planned from, or "". */
  startSearch: string;
  /** The disease and countries Claude read in the protocol. */
  protocol: ProtocolScope;
  /** Its last run: when, and with which search. */
  last: { ranAt: Date; params: PublicSnapshot["params"] } | null;
  /** The study period as the criteria word it, for the form's hint. */
  period: string;
  /** The criteria, treatments and outcomes read from the protocol, in words: what the hospitals are ranked by ("" before there are any). */
  question: string;
  /** Keys of what is kept. */
  kept: Set<string>;
  steps: StudyStep[];
  next: string;
}

const place = cache((): { study: StudyHere | null } => ({ study: null }));
export const studyHere = () => place().study;

/** A Site Intelligence address, for the study of this request when there is one. */
export function siteHref(query: string): string {
  const s = studyHere();
  const q = query.replace(/^(\/sites)?\??/, "");
  if (!s || /(^|&)study=/.test(q)) return q ? `/sites?${q}` : "/sites";
  return `/sites?study=${s.id}${q ? `&${q}` : ""}`;
}

const protocolScope = (reading: unknown): ProtocolScope => {
  const r = reading as Partial<ProtocolScope> | null;
  return { condition: r?.condition ?? "", countries: r?.countries ?? [] };
};

/** Reads the study a page is for (`?study=`) and makes it known to the request. An unknown one leaves the plain search. */
export async function enterStudy(id: string | string[] | undefined): Promise<StudyHere | null> {
  if (typeof id !== "string" || !/^[a-z0-9]{10,40}$/.test(id)) return null;
  const s = await db.feasibilityStudy.findUnique({
    where: { id },
    select: {
      id: true, title: true, sample: true, withPartners: true, condition: true, countries: true, search: true, startSearch: true, protocolSource: true, studyTypes: true, reading: true,
      account: { select: { name: true } },
      items: { orderBy: { order: "asc" } },
      questions: { select: { id: true, question: true, answer: true } },
      partners: { select: { status: true } },
      reports: { select: { kind: true } },
      candidates: { select: { key: true } },
      _count: { select: { runs: true } },
    },
  });
  if (!s) return null;
  const last = await db.feasibilityPublicRun.findFirst({ where: { studyId: id }, orderBy: { ranAt: "desc" }, select: { ranAt: true, params: true } });
  const items = s.items.map(toStudyItem);
  const waiting = ((s.reading as { proposals?: { status: string; kind: string; wording: string }[] } | null)?.proposals ?? []).filter((p) => p.status === "pending");
  const pending = waiting.length;
  const issues = readyIssues({ studyTypes: s.studyTypes as StudyType[], items, types: studyTypeDefs(), biomarkerWords: feasibilityTerms().biomarker_words, pendingProposals: pending, uncovered: 0, questions: s.questions });
  const facts = {
    id,
    sample: s.sample,
    hasProtocol: !!s.protocolSource || items.length > 0,
    pending,
    studyTypes: s.studyTypes.length,
    items: items.length,
    blockers: issues.filter((i) => i.level === "blocker").length,
    runs: s._count.runs || (s.search ? 1 : 0),
    candidates: s.candidates.length,
    withPartners: s.withPartners,
    partners: s.partners,
    issued: s.reports.some((r) => !s.withPartners || r.kind === "partners"),
  };
  const next = nextStep({ ...facts, pendingProposals: pending, publicRuns: facts.runs, publicAssessed: true, reportsIssued: s.reports.length, partners: [], packs: 0, partnerAssessed: false, partnerReportIssued: false });
  return (place().study = {
    id,
    title: s.title,
    customer: s.account.name,
    sample: s.sample,
    withPartners: s.withPartners,
    condition: s.condition,
    countries: s.countries,
    search: s.search,
    startSearch: s.startSearch,
    protocol: protocolScope(s.reading),
    last: last ? { ranAt: last.ranAt, params: last.params as unknown as PublicSnapshot["params"] } : null,
    period: items.find((i) => i.kind === "period")?.wording ?? "",
    question: questionOf(s, [...items, ...waiting]),
    kept: new Set(s.candidates.map((c) => c.key)),
    steps: studySteps(facts),
    next: stepOf(next.tab),
  });
}

/** One run a day of one search: a later one of the same day takes its place, so looking at the results again does not pile up runs. */
const DAY = 24 * 60 * 60 * 1000;
/** Searches being kept, and those that could not be (tried again after a while). */
const keeping = shared("feasibility.keeping", () => new Map<string, { now: () => void; failedAt?: number }>());
const TRY_AGAIN_MS = 5 * 60_000;
const WAIT_MS = 5 * 60_000;

/**
 * Keeps the study's search in the background, whatever becomes of the page that asked for it. `after`: work of the same search to
 * let finish first, for the server's memory (reading the papers takes minutes on the live server; until 31 December 2026 the
 * study said "nothing searched yet" all that time). A page of the study that needs the run asks without it and gets it at once.
 */
export function keepSearch(studyId: string, search: string, by: string, how: { readAt?: string; after?: Promise<unknown> } = {}): "keeping" | "failed" {
  how.after?.catch(() => {}); // told where it is shown
  const key = `${studyId}|${search}`;
  const there = keeping.get(key);
  if (there?.failedAt && Date.now() - there.failedAt < TRY_AGAIN_MS) return "failed";
  if (there && !there.failedAt) {
    if (!how.after) there.now();
    return "keeping";
  }
  let now = () => {};
  const asked = new Promise<void>((done) => (now = done));
  keeping.set(key, { now });
  const work = async () => {
    if (how.after) {
      const timer = setTimeout(now, WAIT_MS);
      await Promise.race([how.after.catch(() => {}), asked]);
      clearTimeout(timer);
    }
    await keepRun(studyId, search, how.readAt, by);
  };
  sharedWork(work).value.then(
    () => keeping.delete(key),
    (e: unknown) => {
      keeping.set(key, { now: () => {}, failedAt: Date.now() });
      console.error("[feasibility] the search could not be kept", e);
    },
  );
  return "keeping";
}

/** The study's own search is not among its runs yet: it is kept now, and the page says so. Null when the latest run is that search. */
export function runMissing(study: { id: string; sample: boolean; search: string }, latest: PublicSnapshot["params"] | undefined, by: string): "keeping" | "failed" | null {
  if (study.sample || !study.search || (latest?.search && sameSearch(latest.search, study.search))) return null;
  return keepSearch(study.id, study.search, by);
}

/**
 * Writes the study's search as a dated run: what the assessment and the report rest on. `readAt`: when the registries were read;
 * the same reading is not kept twice. The registries' answer is the one the page just showed (shared result), so page,
 * assessment and report agree.
 */
async function keepRun(studyId: string, search: string, readAt: string | undefined, by: string): Promise<void> {
  const q = queryIn(search);
  if (!q) return;
  const s = await db.feasibilityStudy.findUnique({ where: { id: studyId }, select: { sample: true, search: true } });
  if (!s || s.sample || !sameSearch(s.search, search)) return;
  const last = await db.feasibilityPublicRun.findFirst({ where: { studyId }, orderBy: { ranAt: "desc" }, select: { id: true, ranAt: true, params: true } });
  const was = last?.params as unknown as PublicSnapshot["params"] | undefined;
  if (was?.search && sameSearch(was.search, search) && readAt && was.readAt === readAt) return;
  const topics = new Map(siteTopicList().map((t) => [t.id, t.label]));
  const snapshot = await runPublicSearch(q, { search, narrowed: narrowedBy(q, (id) => topics.get(id)) });
  const data = { params: snapshot.params as object, snapshot: snapshot as unknown as object, ranBy: by, ranAt: new Date(snapshot.ranAt) };
  const again = last && was?.search && sameSearch(was.search, search) && Date.now() - last.ranAt.getTime() < DAY;
  if (again) await db.feasibilityPublicRun.update({ where: { id: last.id }, data });
  else await db.feasibilityPublicRun.create({ data: { studyId, ...data } });
  const named = snapshot.rwd.records.filter((r) => r.strong).length;
  if (!again) await logStudy(studyId, by, "public search run", `${named} records naming the condition, ${snapshot.registries.all?.length ?? 0} trial institutions`);
}
