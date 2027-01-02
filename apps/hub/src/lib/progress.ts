import "server-only";
import { AsyncLocalStorage } from "node:async_hooks";
import { readFile } from "node:fs/promises";
import { searchKey, type ProgressAnswer, type Stage, type StageState } from "./progress-model";
import { shared } from "./shared";

/**
 * Where a running search is, for the waiting screen (`/sites/progress`, components/sites/SearchProgress.tsx). The page starts a
 * run (`tracked`); the code below it says what it does (`plan`, `step`, `say`) without being handed anything: the run follows
 * the work (AsyncLocalStorage), and outside a run these calls do nothing (CSV exports, shortlists, feasibility). Work that
 * several searches share (`sharedWork`) keeps its own steps, so whoever joins it later sees them too.
 */
export interface Track {
  at: number;
  ended?: number;
  items: (Stage | Track)[];
}
const here = shared("progress.here", () => new AsyncLocalStorage<Track>());
const runs = shared("progress.runs", () => new Map<string, Track>());
const RUNS_MAX = 60;
/** A finished run is still answered while the page is being drawn. */
const AFTER_MS = 60_000;

export const nf = (n: number) => n.toLocaleString("en-GB");
/** "1 study", "4 studies". */
export const some = (n: number, one: string, many: string) => `${nf(n)} ${n === 1 ? one : many}`;
const isTrack = (x: Stage | Track): x is Track => "items" in x;
const flat = (t: Track): Stage[] => t.items.flatMap((x) => (isTrack(x) ? flat(x) : [x]));

/** Runs a page's search under its address, so the browser can ask how far it is. */
export async function tracked<T>(params: Record<string, string | string[] | undefined>, work: () => Promise<T>): Promise<T> {
  const track: Track = { at: Date.now(), items: [] };
  const key = searchKey(params);
  runs.delete(key);
  runs.set(key, track);
  while (runs.size > RUNS_MAX) runs.delete(runs.keys().next().value!);
  try {
    return await here.run(track, work);
  } finally {
    track.ended = Date.now();
  }
}
/**
 * Runs work that belongs to no page outside the page that asked for it: a connection opened by it otherwise holds on to that
 * page, all its rows included, for as long as it stays open (30 to 50 MB after a large search, 2 January 2027). Kept when the
 * server starts (`instrumentation.ts`).
 */
const outside = shared("progress.outside", () => ({ run: null as (<T>(work: () => T) => T) | null }));
export const keepOutside = () => void (outside.run ??= AsyncLocalStorage.snapshot());
/** Work shared by several searches: its steps are kept with it (`joinWork` shows them to one that comes later). */
export function sharedWork<T>(work: () => Promise<T>): { track: Track; value: Promise<T> } {
  const track: Track = { at: Date.now(), items: [] };
  joinWork(track);
  const value = (outside.run ?? ((f) => f()))(() => here.run(track, work));
  const end = () => void (track.ended = Date.now());
  value.then(end, end);
  return { track, value };
}
/** Work whose own steps are not shown: the page says it in one. */
export const inOneStep = <T>(work: () => Promise<T>): Promise<T> => here.run({ at: Date.now(), items: [] }, work);
export function joinWork(track: Track) {
  const t = here.getStore();
  if (t && t !== track) t.items.push(track);
}

export interface Planned {
  id: string;
  label: string;
  weight?: number;
}
export const NAMES_STEP: Planned = { id: "names", label: "Finding every name of the disease" };
/** A data source tab's steps. */
export const tabSteps = (source: string): Planned[] => [NAMES_STEP, { id: "source", label: source, weight: 4 }];
/** The steps a search form's panel shows at the click, before the search has begun (`data-steps`). */
export const stepsAhead = (steps: Planned[]) => JSON.stringify(steps.map((s) => ({ id: s.id, label: s.label, weight: s.weight ?? 1, state: "waiting", note: "" })));

/** The steps to come, in order, so the whole way is seen from the start. */
export function plan(stages: Planned[]) {
  const t = here.getStore();
  if (t) for (const s of stages) t.items.push({ id: s.id, label: s.label, state: "waiting", note: "", weight: s.weight ?? 1 });
}
const find = (id: string) => here.getStore()?.items.find((x): x is Stage => !isTrack(x) && x.id === id);

/** What a running step is doing now, with its count when it has one. */
export function say(id: string, note: string, done?: number, total?: number) {
  const s = find(id);
  if (s) Object.assign(s, { state: "running", note, done, total });
}
/** A step is over. */
export function over(id: string, note: string, state: StageState = "done") {
  const s = find(id);
  if (s) Object.assign(s, { state, note, done: undefined, total: undefined });
}
/** A step from start to end: its result in words, or why it failed (the error goes on as before). */
export async function step<T>(id: string, doing: string, work: () => Promise<T>, found: (v: T) => string | { state: StageState; note: string }): Promise<T> {
  say(id, doing);
  try {
    const v = await work();
    const end = found(v);
    if (typeof end === "string") over(id, end);
    else over(id, end.note, end.state);
    return v;
  } catch (e) {
    over(id, e instanceof Error ? e.message : "It did not answer.", "failed");
    throw e;
  }
}

export function answer(track: Track | undefined): ProgressAnswer {
  if (!track || (track.ended && Date.now() - track.ended > AFTER_MS)) return { run: 0, seconds: 0, finished: false, stages: [] };
  return { run: track.at, seconds: Math.round(((track.ended ?? Date.now()) - track.at) / 1000), finished: !!track.ended, stages: flat(track) };
}
export const runOf = (params: URLSearchParams): Track | undefined => runs.get(searchKey(params));

/** The first step of every search with a condition: the names it looks for. */
export const namesFound = (names: string[]) => (names.length > 1 ? `${names.length} names: ${names.slice(0, 3).join(", ")}${names.length > 3 ? " …" : ""}` : "searched as typed, in every usual spelling");

interface CopyRead {
  rows: unknown[];
  read?: number;
  loading?: string;
  error?: string;
}
/** One real-world data tab's search with its steps; the tab before a search runs it without. */
export async function trackedTab<T extends CopyRead>(params: Record<string, string | string[] | undefined>, searched: boolean, source: string, names: string[], work: () => Promise<T>): Promise<T> {
  if (!searched) return work();
  return tracked(params, async () => {
    plan(tabSteps(source).filter((s) => s.id !== "names" || names.length > 0));
    over("names", namesFound(names));
    return step("source", "opening the hub's copy and comparing every record", work, (f) => (f.loading ?? f.error ? { state: "failed", note: (f.loading ?? f.error)! } : `${nf(f.rows.length)} of ${nf(f.read ?? f.rows.length)} records match`));
  });
}

/** The offline test data can make a condition slow (`slowFor`), so the waiting screen can be tested. */
export async function testPause(condition: string) {
  if (!process.env.CTGOV_FIXTURE) return;
  const ms = (JSON.parse(await readFile(process.env.CTGOV_FIXTURE, "utf8")) as { slowFor?: Record<string, number> }).slowFor?.[condition.toLowerCase()];
  if (ms) await new Promise((r) => setTimeout(r, ms));
}
