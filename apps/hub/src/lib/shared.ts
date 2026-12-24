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

/** How much one registry's stored searches may weigh: site records plus ten per study (about 25 MB). */
export const KEEP_WEIGHT = 60_000;
