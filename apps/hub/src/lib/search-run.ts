import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { db } from "./db";
import { OverviewQueryError } from "./rwd-overview-model";
import { cleanQuery, shortened, type SearchSnapshot } from "./saved-search-model";
import { SnapshotError, takeSnapshot } from "./search-snapshot";
import { firstMissing, resultsQuery, runKey, scopeOf, STEPS, stepQuery, stepsOf, type Scope, type SearchStep, type StepId } from "./search-steps";
import { shared } from "./shared";
import { SiteQueryError } from "./site-intel-model";

/**
 * A search on its way through the pages (`search-steps.ts`): what was searched so far, who may go on to which page, and what each
 * page found, kept for the Results page. The search is known by the person, the disease and the countries, so no address has to
 * carry a number, and two searches can be under way in two windows.
 */
type Params = Record<string, string | string[] | undefined>;

export interface Run {
  id: string;
  scope: Scope;
  key: string;
  /** The address of each page searched. */
  done: Partial<Record<StepId, string>>;
  /** Settings a page starts with: those of the saved search this one runs again. */
  hints: Partial<Record<StepId, string>>;
  fromId: string | null;
  studyId: string | null;
  savedId: string | null;
}
/** The search the page being made belongs to, for its frame and its forms. */
const holder = cache((): { run: Run | null } => ({ run: null }));
export const openRun = () => holder().run;

const LAST = 10;
const WEEKS_KEPT_MS = 14 * 24 * 60 * 60 * 1000;
/** What a page found is taken again when it is opened later than this: its own answers are as old by then. */
const FRESH_MS = 12 * 60 * 60 * 1000;
/** With something missing, already when it is opened again after this: the page shows more by then. */
const GAPS_MS = 60 * 1000;
const STEP = { step: true, query: true, took: true, takenAt: true } as const;
const one = (v: string | string[] | undefined) => (typeof v === "string" && /^[a-z0-9]{10,40}$/.test(v) ? v : null);

async function load(username: string, scope: Scope): Promise<(Run & { steps: { step: string; query: string; took: string; takenAt: Date | null }[] }) | null> {
  const r = await db.searchRun.findUnique({ where: { username_key: { username, key: runKey(scope) } }, include: { steps: { select: STEP } } });
  if (!r) return null;
  const from = r.fromId && (await db.savedSearchVersion.findFirst({ where: { searchId: r.fromId }, orderBy: { number: "desc" }, select: { query: true, steps: true } }));
  return {
    id: r.id,
    scope: { condition: r.condition, countries: r.countries },
    key: r.key,
    done: Object.fromEntries(r.steps.map((s) => [s.step, s.query])),
    hints: Object.fromEntries(((from && stepsOf(from)) || []).map((s) => [s.step, stepQuery(s.step, scope, s.query)])),
    fromId: r.fromId,
    studyId: r.studyId,
    savedId: r.savedId,
    steps: r.steps,
  };
}

/** Something could not be read when the page's results were taken (a source down, or read for the first time). */
const hasGaps = async (runId: string, step: StepId) =>
  (await db.$queryRaw<{ n: number | null }[]>`SELECT jsonb_array_length("snapshot"->'gaps') AS n FROM "SearchRunStep" WHERE "runId" = ${runId} AND "step" = ${step}`).some((r) => !!r.n);

/** Notes that a page was searched, with its settings: another setting takes the place of the one before. */
async function visited(run: NonNullable<Awaited<ReturnType<typeof load>>>, step: StepId, query: string, again: boolean) {
  const old = run.steps.find((s) => s.step === step);
  const age = old?.takenAt ? Date.now() - old.takenAt.getTime() : 0;
  const stale = again || age > FRESH_MS || (age > GAPS_MS && (await hasGaps(run.id, step)));
  if (old?.query === query && !stale) return;
  await db.searchRunStep.upsert({ where: { runId_step: { runId: run.id, step } }, create: { runId: run.id, step, query }, update: { query, took: "", error: "" } });
  await db.searchRun.update({ where: { id: run.id }, data: { updatedAt: new Date(), ...(old && old.query !== query ? { savedId: null } : {}) } });
  run.done[step] = query;
  if (old && old.query !== query) run.savedId = null;
}

/** "Studies and sites" was searched: the search begins here, or goes on with other settings. `again` names the saved search it runs again. */
export async function beginRun(username: string, sp: Params): Promise<Run | null> {
  const scope = scopeOf(sp);
  if (!scope) return null;
  const key = runKey(scope);
  const again = one(sp.again);
  // Only one this person may open brings its settings and comments along.
  const from = again && (await db.savedSearch.findFirst({ where: { id: again, OR: [{ createdBy: username }, { members: { some: { username } } }, { studies: { some: {} } }] }, select: { id: true } }));
  const set = from ? { fromId: from.id, studyId: one(sp.for) } : {};
  await db.searchRun.upsert({ where: { username_key: { username, key } }, create: { username, key, condition: scope.condition, countries: scope.countries, ...set }, update: { updatedAt: new Date(), ...set } });
  const run = (await load(username, scope))!;
  await visited(run, "sites", cleanQuery(addressOf(sp)), sp.refresh === "1");
  holder().run = run;
  void tidy().catch((e: unknown) => console.error("[search] old searches", e));
  return run;
}
const addressOf = (sp: Params) => {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(sp)) for (const x of Array.isArray(v) ? v : [v]) if (x) p.append(k, x);
  return p.toString();
};

/**
 * The way to a later page is free only when every page before it was searched for this disease and these countries; otherwise
 * it leads to the first that was not. `own`: the page's whole search is open, not one of its single sources.
 */
export async function goOn(username: string, sp: Params, to: StepId | "results", own = true): Promise<Run> {
  const scope = scopeOf(sp);
  if (!scope) redirect("/sites");
  const run = await load(username, scope);
  const missing = firstMissing(run ? (Object.keys(run.done) as StepId[]) : [], to);
  if (!run || missing) redirect(`/sites?${stepQuery(missing ?? "sites", scope, run?.hints[missing ?? "sites"])}`);
  if (to !== "results") await visited(run, to, own ? cleanQuery(addressOf(sp)) : (run.done[to] ?? run.hints[to] ?? stepQuery(to, scope)), own && sp.refresh === "1");
  holder().run = run;
  return run;
}

// ---------- what each page found ----------

/** One after the other, whoever asks: together they are more than the server's memory. */
const line = shared("search-run.line", () => ({ last: Promise.resolve() as Promise<void> }));
const taking = shared("search-run.taking", () => new Set<string>());

/** Takes what the named pages found, in the background: from the answers still at hand, so what was on the screen is what is kept. */
export function takeFound(run: Run, steps: StepId[]): Promise<void> {
  for (const step of steps) {
    const query = run.done[step];
    const key = `${run.id}|${step}|${query}`;
    if (!query || taking.has(key)) continue;
    taking.add(key);
    line.last = line.last.then(() => takeOne(run.id, step, query)).catch((e: unknown) => console.error("[search] results of a page", e)).finally(() => taking.delete(key));
  }
  return line.last;
}
async function takeOne(runId: string, step: StepId, query: string) {
  const where = { runId, step, query };
  if (!(await db.searchRunStep.count({ where: { ...where, took: "" } }))) return;
  const { snapshot, error } = await found(step, query);
  await db.searchRunStep.updateMany({ where, data: { took: query, takenAt: new Date(), snapshot: snapshot ? JSON.parse(JSON.stringify(snapshot)) : undefined, error } });
}
async function found(step: StepId, query: string): Promise<{ snapshot: SearchSnapshot | null; error: string }> {
  try {
    const s = await takeSnapshot(query);
    return { snapshot: step === "sites" ? s : shortened(s), error: "" };
  } catch (e) {
    const said = e instanceof SnapshotError || e instanceof SiteQueryError || e instanceof OverviewQueryError;
    if (!said) console.error("[search] results of a page", e);
    return { snapshot: null, error: said ? (e as Error).message : "The results could not be put together." };
  }
}
/** The same for a saved search that is run again without opening its pages. */
export async function foundBy(steps: SearchStep[]): Promise<{ step: StepId; snapshot: SearchSnapshot | null; error: string }[]> {
  const out = [];
  for (const s of steps) out.push({ step: s.step, ...(await found(s.step, s.query)) });
  return out;
}

export interface Found {
  step: StepId;
  query: string;
  state: "working" | "ready" | "failed";
  snapshot: SearchSnapshot | null;
  error: string;
}
/** What every page found, in order; a page still being put together says so. */
export async function foundOf(runId: string): Promise<Found[]> {
  const states = await db.searchRunStep.findMany({ where: { runId }, omit: { snapshot: true } });
  // While a page is still being put together nothing is shown yet, and the page asks every three seconds: the results stay where they are.
  const working = states.some((r) => r.took !== r.query);
  const kept = new Map(working ? [] : (await db.searchRunStep.findMany({ where: { runId }, select: { step: true, snapshot: true } })).map((r) => [r.step, r.snapshot]));
  const rows = states.map((r) => ({ ...r, snapshot: kept.get(r.step) ?? null }));
  return STEPS.flatMap(({ id }) => {
    const r = rows.find((x) => x.step === id);
    if (!r) return [];
    const ready = r.took === r.query;
    return [{ step: id, query: r.query, state: !ready ? "working" : r.error ? "failed" : "ready", snapshot: ready && !r.error ? (r.snapshot as unknown as SearchSnapshot) : null, error: ready ? r.error : "" }];
  });
}
/** Asks a page that failed once more. */
export const askAgain = (runId: string) => db.searchRunStep.updateMany({ where: { runId, error: { not: "" } }, data: { took: "", error: "" } });

/** A person's latest searches, each opening where it was left: its results once every page was searched, else the last page searched. */
export async function lastSearches(username: string): Promise<{ id: string; scope: Scope; at: StepId | "results"; saved: boolean; query: string; when: Date }[]> {
  const rows = await db.searchRun.findMany({ where: { username, steps: { some: { step: STEPS[0].id } } }, orderBy: { updatedAt: "desc" }, take: LAST, include: { steps: { select: { step: true, query: true } } } });
  const there = new Set((await db.savedSearch.findMany({ where: { id: { in: rows.flatMap((r) => r.savedId ?? []) } }, select: { id: true } })).map((s) => s.id));
  return rows.map((r) => {
    const scope = { condition: r.condition, countries: r.countries };
    const missing = firstMissing(r.steps.map((s) => s.step as StepId), "results");
    const last = STEPS[STEPS.findIndex((s) => s.id === missing) - 1];
    return { id: r.id, scope, at: missing ? last.id : "results", saved: !!r.savedId && there.has(r.savedId), query: missing ? r.steps.find((s) => s.step === last.id)!.query : resultsQuery(scope), when: r.updatedAt };
  });
}
/** What the pages found is let go after two weeks (it is found again when such a search is opened); each person's last searches stay listed. */
const tidied = shared("search-run.tidied", () => ({ at: 0 }));
async function tidy() {
  // Once an hour is enough; it ran with every view that was opened.
  if (Date.now() - tidied.at < 60 * 60 * 1000) return;
  tidied.at = Date.now();
  const before = new Date(Date.now() - WEEKS_KEPT_MS);
  await db.$executeRaw`DELETE FROM "SearchRun" WHERE "updatedAt" < ${before} AND "id" NOT IN (SELECT "id" FROM (SELECT "id", row_number() OVER (PARTITION BY "username" ORDER BY "updatedAt" DESC) AS n FROM "SearchRun") r WHERE n <= ${LAST})`;
  await db.$executeRaw`UPDATE "SearchRunStep" s SET "snapshot" = NULL, "took" = '', "takenAt" = NULL, "error" = '' FROM "SearchRun" r WHERE s."runId" = r."id" AND r."updatedAt" < ${before} AND s."took" <> ''`;
}
