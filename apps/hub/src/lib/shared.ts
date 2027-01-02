/**
 * One value per server process, whatever part of the hub asks for it. Next.js bundles pages and route handlers apart,
 * so a module's own variables exist twice in production: until December 2026 the registry and catalogue copies were
 * held in memory twice (once for the page, once for the lists behind its counts and the CSVs), which took the server
 * over its 512 MB. Everything large, or shared between a page and its routes, is kept here.
 */
export function shared<T>(name: string, first: () => T): T {
  const store = ((globalThis as { __hubShared?: Map<string, unknown> }).__hubShared ??= new Map());
  if (!store.has(name)) store.set(name, first());
  return store.get(name) as T;
}

/**
 * A content file read once: checking one takes 10 to 50 ms, twenty times that on the live server, and a search asked for the
 * disease names a dozen times. Content ships with the hub, so only in development is it read again, at most once a minute.
 */
export function readOnce<T>(name: string, read: () => T): T {
  const kept = shared(`content.${name}`, () => ({ at: 0, value: undefined as T | undefined }));
  if (kept.value === undefined || (process.env.NODE_ENV !== "production" && Date.now() - kept.at > 60_000)) Object.assign(kept, { at: Date.now(), value: locked(read()) });
  return kept.value as T;
}

/** Everybody gets the same copy, so nobody may change it (sort a copy instead). Outside production a change fails at once. */
function locked<T>(value: T): T {
  if (process.env.NODE_ENV === "production" || value === null || typeof value !== "object" || Object.isFrozen(value)) return value;
  Object.freeze(value);
  for (const v of value instanceof Map ? value.values() : Object.values(value)) locked(v);
  return value;
}

/** Lets the server answer others during long work: call it as often as you like, it pauses every 15 ms. */
export function breather(): () => Promise<void> {
  let turn = Date.now();
  return async () => {
    if (Date.now() - turn < 15) return;
    await new Promise((r) => setImmediate(r));
    turn = Date.now();
  };
}

/** Drops the oldest entries of a cache until what is left weighs at most `max` (the newest always stays). */
export function trimCache<T>(cache: Map<string, T>, weigh: (value: T) => number, max: number) {
  let total = 0;
  for (const v of cache.values()) total += weigh(v);
  for (const [k, v] of cache) {
    if (total <= max || cache.size <= 1) return;
    total -= weigh(v);
    cache.delete(k);
  }
}

/** The catalogue copies of the real-world data pages: about 60 MB in memory, read again from the database when next needed. */
const COPIES = ["ema-rwd", "ema-studies", "hdruk", "bbmri", "erdri", "hri"];
const used = () => shared("copies.used", () => ({ at: 0 }));
export const usingCopies = () => void (used().at = Date.now());
/** The overviews of a moment ago (`rwd-overview.ts`), let go when their sources changed. */
export const forgetOverviews = () => shared("rwd-overview.recent", () => new Map()).clear();
/** From here on a large registry search needs their room: the server's heap ends at 300 MB. */
const TIGHT = 170 * 1024 * 1024;
const IDLE_MS = 15_000;
/** Lets go of the copies when memory is short and nobody is using them; one still being read or matched stays. */
export function releaseCopies(heap = process.memoryUsage().heapUsed): boolean {
  if (heap < TIGHT || Date.now() - used().at < IDLE_MS) return false;
  // Looked up, never made here: a copy no page has asked for yet is made by its own module.
  const store = (globalThis as { __hubShared?: Map<string, unknown> }).__hubShared;
  for (const name of COPIES) {
    const m = store?.get(name) as { state?: unknown; matching?: unknown; refreshing?: unknown } | undefined;
    if (m?.state && !m.matching && !m.refreshing) m.state = null;
  }
  forgetOverviews();
  return true;
}

/** Copies that only a search of the registries needs, each let go by its own module: DRKS's (24 MB) and CTIS's trial records (21 MB). */
type Registry = "drks" | "ctis";
const registries = () => shared("copies.registries", () => ({ searching: 0, drop: new Map<Registry, () => void>() }));
export const droppable = (id: Registry, drop: () => void) => void registries().drop.set(id, drop);
/** Marks a search of the registries as under way: nothing it needs is let go meanwhile. */
export function searching<T>(work: Promise<T>): Promise<T> {
  registries().searching++;
  return work.finally(() => void registries().searching--);
}
/**
 * What earlier large searches left behind, let go before another search is read: two of them together are more than the server
 * has. Whoever goes back to one reads it again (its Results page is kept in the database).
 */
const leftovers = () => shared("large.leftovers", () => new Map<string, () => void>());
export const onLargeSearch = (name: string, forget: () => void) => void leftovers().set(name, forget);
export function forgetLargeSearches(): void {
  if (process.memoryUsage().heapUsed > TIGHT) for (const forget of leftovers().values()) forget();
}
/** What was read for a large search and is not needed once its institutions are put together and kept: each registry's own answer. */
export const forgetReads = (names: string[]) => names.forEach((n) => leftovers().get(n)?.());
/** From so many papers on, a search's papers and their people need the room of CTIS's records; one too large to be read in full also DRKS's. */
export const MANY_PAPERS = 2500;
export function roomForPapers(papers: number, all: boolean): void {
  releaseCopies();
  const r = registries();
  if (r.searching || papers <= MANY_PAPERS) return;
  r.drop.get("ctis")?.();
  if (!all) r.drop.get("drks")?.();
}
/** Waits while somebody searches the real-world data sources and memory is short, then lets their copies go; at most this long in all. */
export function quietRoom(atMostMs: number, waiting: () => void): () => Promise<void> {
  let waited = 0;
  return async () => {
    while (waited < atMostMs && process.memoryUsage().heapUsed > TIGHT && Date.now() - used().at < IDLE_MS) {
      waiting();
      waited += 1000;
      await new Promise((r) => setTimeout(r, 1000));
    }
    releaseCopies();
  };
}

/** How many papers the remembered searches may have together (about 25 MB): two of the largest, or many usual ones. */
const KEEP_PAPERS = 12_000;
/** For a store of answers still on their way: each is weighed once it is there. */
export function trimByPapers<V extends { value: Promise<unknown> }>(name: string, kept: Map<string, V>): (value: Promise<unknown>, papers: number) => void {
  const papers = shared(`${name}.papers`, () => new WeakMap<Promise<unknown>, number>());
  onLargeSearch(name, () => kept.forEach((v, k) => (papers.get(v.value) ?? 0) > MANY_PAPERS && kept.delete(k)));
  return (value, n) => {
    papers.set(value, n);
    trimCache(kept, (v) => papers.get(v.value) ?? 0, KEEP_PAPERS);
  };
}

/** How much one registry's stored searches may weigh: site records plus ten per study (about 25 MB). */
export const KEEP_WEIGHT = 60_000;
