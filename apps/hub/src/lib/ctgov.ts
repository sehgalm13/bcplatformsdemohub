import "server-only";
import { readFile } from "node:fs/promises";
import { nf, say } from "./progress";
import { ctgovNames, ctgovOwnWords, ctgovParams, fromCtgov, namesOf, type CtStudy, type RegStudy, type SiteQuery } from "./site-intel-model";
import { isGathered } from "./learned-names";
import { KEEP_WEIGHT, onLargeSearch, shared, trimCache } from "./shared";

/**
 * ClinicalTrials.gov API v2 client for Site Intelligence. Public registry, no key. Results are cached
 * in memory for 12 hours (the registry refreshes daily); a refresh bypasses the cache. With
 * CTGOV_FIXTURE set (a JSON file with `version` and `studies`), no request leaves the server: the
 * end-to-end tests use it.
 */

const API = "https://clinicaltrials.gov/api/v2";
/** Studies per request: a page of 1,000 with all their sites is tens of megabytes at once. */
const PAGE_SIZE = 250;
/** The same when only the numbers are asked for. */
const NUMBERS_PAGE = 1000;
/** At most this many studies are read for one search; the page says when a search is cut. */
export const STUDY_CAP = 5000;
const TTL_MS = 12 * 60 * 60 * 1000;
const TIMEOUT_MS = 30_000;

export interface CtFetch {
  /** In the hub's own shape, cut as each page is read. */
  studies: RegStudy[];
  /** Studies the registry's search found that are not about the disease in their own words (left out). */
  setAside: number;
  total: number;
  capped: boolean;
  /** When ClinicalTrials.gov processed the data (from /version). */
  dataTimestamp: string;
  apiVersion: string;
  retrievedAt: string;
  fixture: boolean;
}

export class CtgovError extends Error {}

const cache = shared("ctgov.cache", () => new Map<string, { at: number; value: CtFetch }>());
onLargeSearch("ctgov", () => cache.forEach((c, k) => c.value.studies.reduce((n, s) => n + 10 + s.sites.length, 0) > KEEP_WEIGHT / 3 && cache.delete(k)));

async function getJson(url: string): Promise<unknown> {
  let res: Response;
  try {
    res = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS), headers: { accept: "application/json" }, cache: "no-store" });
  } catch (e) {
    throw new CtgovError(e instanceof Error && e.name === "TimeoutError" ? "ClinicalTrials.gov did not answer within 30 seconds." : "ClinicalTrials.gov could not be reached.");
  }
  if (!res.ok) {
    const text = (await res.text().catch(() => "")).slice(0, 200);
    throw new CtgovError(`ClinicalTrials.gov answered ${res.status}${text ? `: ${text}` : ""}`);
  }
  return res.json();
}

async function fromFixture(path: string): Promise<CtFetch> {
  const data = JSON.parse(await readFile(path, "utf8")) as { version: { apiVersion: string; dataTimestamp: string }; studies: CtStudy[] };
  return {
    studies: data.studies.map(fromCtgov),
    setAside: 0,
    total: data.studies.length,
    capped: false,
    dataTimestamp: data.version.dataTimestamp,
    apiVersion: data.version.apiVersion,
    retrievedAt: new Date().toISOString(),
    fixture: true,
  };
}

/** Keeps a study's sites in the chosen countries only: a trial can list hundreds elsewhere, which no view uses. */
function inCountries(s: CtStudy, countries: string[]): CtStudy {
  const l = s.protocolSection.contactsLocationsModule;
  if (countries.length && l?.locations) l.locations = l.locations.filter((x) => !!x.country && countries.includes(x.country));
  return s;
}

/**
 * One copy of every text and place that comes back again and again (a hospital's name, its city, its coordinates stand in
 * each of its trials): a search of the United States holds eighty thousand site records.
 */
function onceEach() {
  const texts = new Map<string, string>();
  const text = (s: string) => {
    if (!texts.has(s)) texts.set(s, s);
    return texts.get(s)!;
  };
  const places = new Map<string, { lat: number; lon: number }>();
  return (st: RegStudy): RegStudy => {
    st.sponsor = text(st.sponsor);
    for (const x of st.sites) {
      if (x.name) x.name = text(x.name);
      if (x.city) x.city = text(x.city);
      if (x.country) x.country = text(x.country);
      if (x.geo) {
        const k = `${x.geo.lat},${x.geo.lon}`;
        if (!places.has(k)) places.set(k, x.geo);
        x.geo = places.get(k);
      }
    }
    return st;
  };
}

/** The numbers of the studies whose own words name the disease, or null when the search is written in the registry's own language. */
function ownWords(q: SiteQuery, params: URLSearchParams): Promise<Set<string>> | null {
  const words = ctgovOwnWords(namesOf(q).filter((n) => !isGathered(n)));
  if (!words) return null;
  return (async () => {
    const ids = new Set<string>();
    let token: string | undefined;
    do {
      const p = new URLSearchParams(params);
      p.set("query.cond", words);
      p.set("fields", "NCTId");
      p.set("pageSize", String(NUMBERS_PAGE));
      p.set("format", "json");
      if (token) p.set("pageToken", token);
      const page = (await getJson(`${API}/studies?${p.toString()}`)) as { studies?: CtStudy[]; nextPageToken?: string };
      for (const s of page.studies ?? []) ids.add(s.protocolSection.identificationModule.nctId);
      token = page.nextPageToken;
    } while (token && ids.size < 4 * STUDY_CAP);
    return ids;
  })();
}

export async function searchStudies(q: SiteQuery, opts: { refresh?: boolean } = {}): Promise<CtFetch> {
  if (process.env.CTGOV_FIXTURE) return fromFixture(process.env.CTGOV_FIXTURE);
  const params = ctgovParams(q);
  const key = params.toString();
  const hit = cache.get(key);
  if (hit && !opts.refresh && Date.now() - hit.at < TTL_MS) return hit.value;

  const own = ownWords(q, params);
  own?.catch(() => {});
  const version = (await getJson(`${API}/version`)) as { apiVersion?: string; dataTimestamp?: string };
  const named = await own;
  const lean = onceEach();
  const about: RegStudy[] = [];
  let read = 0;
  let total = 0;
  let token: string | undefined;
  do {
    const p = new URLSearchParams(params);
    p.set("pageSize", String(PAGE_SIZE));
    p.set("format", "json");
    if (token) p.set("pageToken", token);
    else p.set("countTotal", "true");
    const page = (await getJson(`${API}/studies?${p.toString()}`)) as { studies?: CtStudy[]; totalCount?: number; nextPageToken?: string };
    if (!token) total = page.totalCount ?? 0;
    for (const s of (page.studies ?? []).slice(0, STUDY_CAP - read)) {
      read++;
      if (!named || ctgovNames(s, namesOf(q), named.has(s.protocolSection.identificationModule.nctId))) about.push(lean(fromCtgov(inCountries(s, q.countries))));
    }
    token = page.nextPageToken;
    say("ctgov", `${nf(read)} of ${nf(Math.min(total, STUDY_CAP))} trials read`, read, Math.min(total, STUDY_CAP));
  } while (token && read < STUDY_CAP);

  const value: CtFetch = {
    studies: about,
    setAside: read - about.length,
    total: Math.max(total, read),
    capped: !!token,
    dataTimestamp: version.dataTimestamp ?? "",
    apiVersion: version.apiVersion ?? "",
    retrievedAt: new Date().toISOString(),
    fixture: false,
  };
  cache.set(key, { at: Date.now(), value });
  trimCache(cache, (c) => c.value.studies.reduce((n, s) => n + 10 + s.sites.length, 0), KEEP_WEIGHT);
  return value;
}
