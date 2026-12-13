import "server-only";
import { readFile } from "node:fs/promises";
import { ctgovParams, type CtStudy, type SiteQuery } from "./site-intel-model";

/**
 * ClinicalTrials.gov API v2 client for Site Intelligence. Public registry, no key. Results are cached
 * in memory for 12 hours (the registry refreshes daily); a refresh bypasses the cache. With
 * CTGOV_FIXTURE set (a JSON file with `version` and `studies`), no request leaves the server: the
 * end-to-end tests use it.
 */

const API = "https://clinicaltrials.gov/api/v2";
const PAGE_SIZE = 1000;
/** At most this many studies are read for one search; the page says when a search is cut. */
export const STUDY_CAP = 5000;
const TTL_MS = 12 * 60 * 60 * 1000;
const TIMEOUT_MS = 30_000;

export interface CtFetch {
  studies: CtStudy[];
  total: number;
  capped: boolean;
  /** When ClinicalTrials.gov processed the data (from /version). */
  dataTimestamp: string;
  apiVersion: string;
  retrievedAt: string;
  fixture: boolean;
}

export class CtgovError extends Error {}

const cache = new Map<string, { at: number; value: CtFetch }>();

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
    studies: data.studies,
    total: data.studies.length,
    capped: false,
    dataTimestamp: data.version.dataTimestamp,
    apiVersion: data.version.apiVersion,
    retrievedAt: new Date().toISOString(),
    fixture: true,
  };
}

export async function searchStudies(q: SiteQuery, opts: { refresh?: boolean } = {}): Promise<CtFetch> {
  if (process.env.CTGOV_FIXTURE) return fromFixture(process.env.CTGOV_FIXTURE);
  const params = ctgovParams(q);
  const key = params.toString();
  const hit = cache.get(key);
  if (hit && !opts.refresh && Date.now() - hit.at < TTL_MS) return hit.value;

  const version = (await getJson(`${API}/version`)) as { apiVersion?: string; dataTimestamp?: string };
  const studies: CtStudy[] = [];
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
    studies.push(...(page.studies ?? []));
    token = page.nextPageToken;
  } while (token && studies.length < STUDY_CAP);

  const value: CtFetch = {
    studies: studies.slice(0, STUDY_CAP),
    total: Math.max(total, studies.length),
    capped: !!token || studies.length > STUDY_CAP,
    dataTimestamp: version.dataTimestamp ?? "",
    apiVersion: version.apiVersion ?? "",
    retrievedAt: new Date().toISOString(),
    fixture: false,
  };
  cache.set(key, { at: Date.now(), value });
  // Keep the cache small.
  if (cache.size > 50) cache.delete(cache.keys().next().value!);
  return value;
}
