import type { RegStudy, Site, SiteResult, SiteStudy } from "./site-intel-model";

/**
 * A search's institutions as a list of small parts, to be kept (`search-store.ts`), and back. A study stands once, although every
 * hospital lists it: a hospital keeps its studies as [place in the list, its own status, scope, recruiting]. Pure; unit-tested.
 */
export interface Packable {
  fetched: { studies: RegStudy[] };
  result: SiteResult;
}
type Kept = [number, string, SiteStudy["scope"], 0 | 1];

export function* packSites<T extends Packable>(g: T): Generator<object> {
  const { fetched, result, ...rest } = g;
  yield { head: { ...rest, fetched: { ...fetched, studies: undefined }, result: { ...result, sites: undefined } } };
  const at = new Map<string, number>();
  for (const [i, s] of fetched.studies.entries()) {
    at.set(s.key, i);
    yield { study: s };
  }
  for (const s of result.sites) yield { site: { ...s, studies: s.studies.map((x): Kept => [at.get(x.key)!, x.siteStatus, x.scope, x.recruitingHere ? 1 : 0]) } };
}

export function unpackSites<T extends Packable>(items: unknown[]): T | null {
  const head = (items[0] as { head?: T } | undefined)?.head;
  if (!head) return null;
  // Every text and place once, as when it was read: names and sponsors repeat thousands of times.
  const texts = new Map<string, string>();
  const text = (s: string) => texts.get(s) ?? (texts.set(s, s), s);
  const places = new Map<string, { lat: number; lon: number }>();
  const studies: RegStudy[] = [];
  const bare: Omit<RegStudy, "sites">[] = [];
  const sites: Site[] = [];
  for (const x of items.slice(1) as ({ study: RegStudy } | { site: Omit<Site, "studies"> & { studies: Kept[] } })[])
    if ("study" in x) {
      const s = x.study;
      s.sponsor = text(s.sponsor);
      for (const l of s.sites) {
        if (l.name) l.name = text(l.name);
        if (l.city) l.city = text(l.city);
        if (l.country) l.country = text(l.country);
        if (l.geo) {
          const k = `${l.geo.lat},${l.geo.lon}`;
          l.geo = places.get(k) ?? (places.set(k, l.geo), l.geo);
        }
      }
      studies.push(s);
      const { sites: _, ...base } = s;
      bare.push(base);
    } else {
      const s = x.site;
      sites.push({ ...s, country: text(s.country), city: text(s.city), sponsors: s.sponsors.map((p) => ({ ...p, name: text(p.name) })), studies: s.studies.map(([i, siteStatus, scope, here]) => ({ ...bare[i], siteStatus: text(siteStatus), scope, recruitingHere: here === 1 })) });
    }
  return { ...head, fetched: { ...head.fetched, studies }, result: { ...head.result, sites } };
}
