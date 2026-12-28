import "server-only";
import { db } from "./db";
import { hospitalList } from "./hospital-index";
import { RETRY_SMALL_MS } from "./snapshot-io";
import { shared } from "./shared";
import { rorShort } from "./site-intel-model";

/**
 * Country and place of ROR organisations by their identifier, never by name: from ROR's list of hospitals where they are on
 * it, else (universities, companies, institutes) from OpenAlex, whose institutions are ROR's organisations (data CC0), a
 * hundred per request. Answers are kept in Postgres (`RegistrySnapshot`, source "ror-places"), so each organisation is asked
 * for once. The matches stored with some catalogue copies date from before places were kept with them: without this,
 * organisations with a ROR identifier were missing from the real-world data map (December 2026).
 */

export interface OrgPlace {
  cc: string;
  city: string;
  lat?: number;
  lon?: number;
}

const SOURCE = "ror-places";
const PER_REQUEST = 100;
const mem = shared("ror-places", () => ({ known: null as Map<string, OrgPlace | null> | null, failedAt: 0 }));

interface Row {
  ror: string | null;
  country_code: string | null;
  geo?: { city?: string | null; latitude?: number | null; longitude?: number | null } | null;
}

async function ask(ids: string[]): Promise<Row[]> {
  const key = process.env.OPENALEX_API_KEY;
  const res = await fetch(`https://api.openalex.org/institutions?filter=${encodeURIComponent(`ror:${ids.join("|")}`)}&per_page=${PER_REQUEST}&select=ror,country_code,geo`, {
    headers: { accept: "application/json", ...(key ? { authorization: `Bearer ${key}` } : {}) },
    signal: AbortSignal.timeout(10_000),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`OpenAlex answered ${res.status}`);
  return ((await res.json()) as { results: Row[] }).results;
}

/** Places by short ROR identifier; one that is not known (or cannot be asked for now) is left out. */
export async function rorPlaces(rorIds: string[]): Promise<Map<string, OrgPlace>> {
  const out = new Map<string, OrgPlace>();
  const ids = [...new Set(rorIds.map(rorShort))];
  const hospitals = await hospitalList().catch(() => null);
  const missing: string[] = [];
  if (!mem.known) {
    const row = await db.registrySnapshot.findUnique({ where: { source: SOURCE } }).catch(() => null);
    mem.known = new Map(row ? (JSON.parse(Buffer.from(row.data).toString("utf8")) as [string, OrgPlace | null][]) : []);
  }
  for (const id of ids) {
    const h = hospitals?.ids.get(id);
    const p = h ?? mem.known.get(id);
    if (p) out.set(id, { cc: p.cc, city: p.city, ...(p.lat !== undefined && p.lon !== undefined ? { lat: p.lat, lon: p.lon } : {}) });
    else if (!mem.known.has(id) && /^0[a-z0-9]{8}$/i.test(id)) missing.push(id);
  }
  if (!missing.length || process.env.CTGOV_FIXTURE || (mem.failedAt && Date.now() - mem.failedAt < RETRY_SMALL_MS)) return out;
  try {
    for (let i = 0; i < missing.length; i += PER_REQUEST) {
      const part = missing.slice(i, i + PER_REQUEST);
      const found = new Map((await ask(part)).flatMap((r) => (r.ror && r.country_code ? [[rorShort(r.ror), r] as const] : [])));
      for (const id of part) {
        const r = found.get(id);
        const { city, latitude, longitude } = r?.geo ?? {};
        const p = r ? { cc: r.country_code!, city: city ?? "", ...(typeof latitude === "number" && typeof longitude === "number" ? { lat: latitude, lon: longitude } : {}) } : null;
        mem.known.set(id, p);
        if (p) out.set(id, p);
      }
    }
  } catch (e) {
    mem.failedAt = Date.now();
    console.error("Places of ROR organisations could not be read:", e instanceof Error ? e.message : e);
  }
  const data = Buffer.from(JSON.stringify([...mem.known]), "utf8");
  await db.registrySnapshot
    .upsert({ where: { source: SOURCE }, create: { source: SOURCE, fetchedAt: new Date(), records: mem.known.size, data }, update: { fetchedAt: new Date(), records: mem.known.size, data } })
    .catch((e: unknown) => console.error("Places of ROR organisations could not be kept:", e instanceof Error ? e.message : e));
  return out;
}
