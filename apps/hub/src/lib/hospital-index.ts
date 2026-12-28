import "server-only";
import { readFile } from "node:fs/promises";
import { db } from "./db";
import { hospitalIndex, type HospitalIndex, type HospitalRecord } from "./hospital-match-model";
import { readJsonGz, writeJsonGz, RETRY_SMALL_MS } from "./snapshot-io";
import { shared } from "./shared";

/**
 * Every healthcare organisation in ROR (about 16,300; names, city, coordinates, parent; data CC0), so that
 * Site Intelligence can recognise a hospital in any row, not only in the rows it asks ROR about. Read from
 * OpenAlex, whose institutions are ROR's organisations with ROR's names (checked December 2026: the names were
 * the same for all 12,677 organisations compared) and whose pages hold 200 records, against ROR's 20. Read once
 * a week in the background (about 85 requests, under 20 s) and kept in Postgres (`RegistrySnapshot`, source
 * "ror-hospitals"); until the first copy is there, searches ask ROR about the largest rows only, and the page
 * says so. With CTGOV_FIXTURE set, the fixture's `hospitals` part is used and nothing is read.
 */

const SOURCE = "ror-hospitals";
const API = "https://api.openalex.org/institutions";
const REFRESH_MS = 7 * 24 * 60 * 60 * 1000;
const PER_PAGE = 200;
const CONCURRENCY = 4;
/** OpenAlex pages reach 10,000 records per filter, so the list is read in parts. */
const LARGE = ["JP", "GB", "CN", "DE", "CA", "IN", "AU", "FR", "ES", "KR", "IT", "NL"];
const PARTS = ["country_code:US", `country_code:${LARGE.join("|")}`, ["US", ...LARGE].map((c) => `country_code:!${c}`).join(",")];
const FIELDS = "id,ror,display_name,display_name_alternatives,display_name_acronyms,geo,country_code,associated_institutions";
/** Fewer than this means the read went wrong; the previous copy is kept. */
const MIN_RECORDS = 12_000;

export interface HospitalList {
  index: HospitalIndex;
  hospitals: number;
  /** Their ROR ids, without the address, with their records. */
  ids: Map<string, HospitalRecord>;
  readAt: string;
}
interface Stored {
  readAt: string;
  hospitals: HospitalRecord[];
}
interface OpenAlexInstitution {
  ror: string | null;
  display_name: string;
  display_name_alternatives?: string[] | null;
  display_name_acronyms?: string[] | null;
  country_code: string | null;
  geo?: { city?: string | null; latitude?: number | null; longitude?: number | null } | null;
  associated_institutions?: { display_name: string; relationship: string }[] | null;
}

/** Kept once per server (see shared.ts). */
const mem = shared("hospital-index", () => ({
  list: null as HospitalList | null,
  loading: null as Promise<void> | null,
  refreshing: null as Promise<void> | null,
  failedAt: 0,
}));

const asList = (s: Stored): HospitalList => ({ index: hospitalIndex(s.hospitals), hospitals: s.hospitals.length, ids: new Map(s.hospitals.map((h) => [h.id, h])), readAt: s.readAt });

function compact(r: OpenAlexInstitution): HospitalRecord | null {
  const id = r.ror?.split("/").pop();
  if (!id || !r.country_code || !r.display_name) return null;
  const names = [...new Set([r.display_name, ...(r.display_name_alternatives ?? []), ...(r.display_name_acronyms ?? [])])];
  const parent = r.associated_institutions?.find((a) => a.relationship === "parent")?.display_name;
  const { city, latitude: lat, longitude: lon } = r.geo ?? {};
  return { id, n: names, city: city ?? "", cc: r.country_code, ...(typeof lat === "number" && typeof lon === "number" ? { lat, lon } : {}), ...(parent ? { parent } : {}) };
}

async function page(filter: string, n: number): Promise<{ count: number; results: OpenAlexInstitution[] }> {
  const key = process.env.OPENALEX_API_KEY;
  const url = `${API}?filter=${encodeURIComponent(`${filter},type:healthcare`)}&sort=display_name&per_page=${PER_PAGE}&page=${n}&select=${FIELDS}`;
  for (let i = 0; ; i++) {
    const res = await fetch(url, { headers: { accept: "application/json", ...(key ? { authorization: `Bearer ${key}` } : {}) }, signal: AbortSignal.timeout(30_000), cache: "no-store" }).catch(() => null);
    if (res?.ok) {
      const j = (await res.json()) as { meta: { count: number }; results: OpenAlexInstitution[] };
      return { count: j.meta.count, results: j.results };
    }
    if (i === 2) throw new Error(`OpenAlex ${res ? `answered ${res.status}` : "did not answer"}`);
    await new Promise((r) => setTimeout(r, 1500 * (i + 1)));
  }
}

async function refresh() {
  const byId = new Map<string, HospitalRecord>();
  let expected = 0;
  for (const part of PARTS) {
    const take = (rs: OpenAlexInstitution[]) => {
      for (const r of rs) {
        const h = compact(r);
        if (h) byId.set(h.id, h);
      }
    };
    const first = await page(part, 1);
    expected += first.count;
    take(first.results);
    let next = 2;
    const pages = Math.ceil(first.count / PER_PAGE);
    await Promise.all(
      Array.from({ length: CONCURRENCY }, async () => {
        while (next <= pages) take((await page(part, next++)).results);
      }),
    );
  }
  if (byId.size < MIN_RECORDS || byId.size < expected * 0.98) throw new Error(`only ${byId.size} of ${expected} hospitals were read; the previous copy is kept`);
  const stored: Stored = { readAt: new Date().toISOString(), hospitals: [...byId.values()] };
  const data = await writeJsonGz(stored);
  const at = new Date(stored.readAt);
  await db.registrySnapshot.upsert({ where: { source: SOURCE }, create: { source: SOURCE, fetchedAt: at, records: byId.size, data }, update: { fetchedAt: at, records: byId.size, data } });
  mem.list = asList(stored);
}

function startRefresh() {
  if (mem.refreshing || (mem.failedAt && Date.now() - mem.failedAt < RETRY_SMALL_MS)) return;
  mem.refreshing = refresh()
    .catch((e) => {
      mem.failedAt = Date.now();
      console.error("ROR hospital list: read failed:", e instanceof Error ? e.message : e);
    })
    .finally(() => {
      mem.refreshing = null;
    });
}

/** The list, or null while the very first copy is being read. Starts a weekly read in the background. */
export async function hospitalList(): Promise<HospitalList | null> {
  if (process.env.CTGOV_FIXTURE) {
    const data = JSON.parse(await readFile(process.env.CTGOV_FIXTURE, "utf8")) as { hospitals?: HospitalRecord[] };
    return asList({ readAt: "2026-12-01T06:00:00.000Z", hospitals: data.hospitals ?? [] });
  }
  if (!mem.list) {
    mem.loading ??= db.registrySnapshot
      .findUnique({ where: { source: SOURCE } })
      .then(async (row) => {
        if (row && !mem.list) mem.list = asList(await readJsonGz<Stored>(row.data));
      })
      .catch((e) => console.error("ROR hospital list: the stored copy could not be read:", e instanceof Error ? e.message : e))
      .finally(() => {
        mem.loading = null;
      });
    await mem.loading;
  }
  if (!mem.list || Date.now() - new Date(mem.list.readAt).getTime() > REFRESH_MS) startRefresh();
  return mem.list;
}
