import "server-only";
import { readFile } from "node:fs/promises";
import { loadSiteAliases } from "@demo-hub/content";
import { db } from "./db";
import { readJsonGz, writeJsonGz, RETRY_SMALL_MS } from "./snapshot-io";
import { rorCandidates, retryNoMatches, ROR_RULES } from "./ror";
import { aliasRorForHolder } from "./rwd-model";
import {
  acceptRorForErn,
  compactErnCentres,
  compactErnNetworks,
  ernByRor,
  ernCountries,
  ernNetworkCounts,
  ernRows,
  type ErnBadgeInfo,
  type ErnHospital,
  type ErnNetwork,
  type ErnQuery,
  type ErnRow,
} from "./ern-model";
import type { RorMatch } from "./site-intel-model";
import { shared } from "./shared";

/**
 * European Reference Networks (ERNs) in Site Intelligence's real-world data mode: the member hospitals
 * of the 24 networks for rare and complex diseases, from the European Commission's public ERN search tool
 * (webgate.ec.europa.eu/ernsd; its backend's public `get_networks` and `get_clinicalcentres`, no key).
 * Read once a week (two requests; the very first search waits for them), compacted by
 * `compactErnCentres` / `compactErnNetworks` (organisations only: no coordinators, no emails) and stored
 * in Postgres (`RegistrySnapshot`, source "ern"). Hospitals are matched to the alias list, then ROR, in the
 * background. Commission content: CC BY 4.0, credited with the date read. With CTGOV_FIXTURE set, the
 * fixture's `ern` part is used and nothing is read.
 */

const SOURCE = "ern";
const API = "https://webgate.ec.europa.eu/ernsd/backend/api/";
const REFRESH_MS = 7 * 24 * 60 * 60 * 1000;
const UA = "site-intelligence-tool/1.0 (internal research tool)";

interface ErnState {
  /** The ROR matching rules its "no match" answers were made under (`ROR_RULES`). */
  rorRules?: number;
  networks: ErnNetwork[];
  hospitals: ErnHospital[];
  ror: Record<string, RorMatch | null>;
  readAt: string;
}

export interface ErnFetch {
  rows: ErnRow[];
  networks: (ErnNetwork & { n: number })[];
  countries: { v: string; n: number }[];
  read: number;
  readAt?: string;
  error?: string;
  fixture: boolean;
}

/** Kept once per server (see shared.ts). */
const mem = shared("ern", () => ({
  state: null as ErnState | null,
  refreshing: null as Promise<void> | null,
  lastError: null as string | null,
  failedAt: 0,
}));

async function fromDatabase(): Promise<ErnState | null> {
  const row = await db.registrySnapshot.findUnique({ where: { source: SOURCE } });
  const s = row ? await readJsonGz<ErnState>(row.data) : null;
  if (s && retryNoMatches(s, s.ror)) void matchHospitals(s).catch((e) => console.error("ERN: ROR matching stopped:", e));
  return s;
}

async function save(s: ErnState) {
  const data = await writeJsonGz(s);
  const at = new Date(s.readAt);
  await db.registrySnapshot.upsert({
    where: { source: SOURCE },
    create: { source: SOURCE, fetchedAt: at, records: s.hospitals.length, data },
    update: { fetchedAt: at, records: s.hospitals.length, data },
  });
}

async function getData(path: string): Promise<unknown[]> {
  const res = await fetch(API + path, { headers: { "user-agent": UA, accept: "application/json" }, signal: AbortSignal.timeout(60_000) });
  if (!res.ok) throw new Error(`the ERN search tool answered ${res.status}`);
  const body = (await res.json()) as { data?: unknown };
  if (!Array.isArray(body.data)) throw new Error("the ERN search tool's answer had no list");
  return body.data;
}

/** ROR for hospitals: the alias list first, then ROR's matching within its rate guard. */
async function matchHospitals(s: ErnState) {
  const defs = loadSiteAliases(undefined, process.env.SITE_ALIASES_FILE || undefined).institutions;
  for (const h of s.hospitals) {
    if (s.ror[h.id] !== undefined) continue;
    const a = aliasRorForHolder(defs, h.name, [h.country]);
    if (a) s.ror[h.id] = a;
  }
  for (const h of s.hospitals.filter((x) => s.ror[x.id] === undefined)) {
    try {
      const items = await rorCandidates(`${h.name.replace(/\(.*?\)/g, " ")}${h.city ? `, ${h.city}` : ""}, ${h.country}`);
      if (!items) break;
      s.ror[h.id] = acceptRorForErn(h, items);
    } catch {
      // Left undefined: tried again after the next read.
    }
  }
  await save(s);
}

async function refresh() {
  const [nets, centres] = [await getData("get_networks"), await getData("get_clinicalcentres")];
  const networks = compactErnNetworks(nets);
  const hospitals = compactErnCentres(centres);
  if (hospitals.length < 200 || networks.length < 20) throw new Error(`only ${hospitals.length} hospitals in ${networks.length} networks were read; the previous copy is kept`);
  const prev = mem.state ?? (await fromDatabase());
  const ror: Record<string, RorMatch | null> = {};
  for (const h of hospitals) if (prev?.ror[h.id] !== undefined) ror[h.id] = prev.ror[h.id];
  const next: ErnState = { rorRules: ROR_RULES, networks, hospitals, ror, readAt: new Date().toISOString() };
  mem.state = next;
  mem.lastError = null;
  await save(next);
  void matchHospitals(next).catch((e) => console.error("ERN: ROR matching stopped:", e));
}

/** In the background, never twice at once; after a failure, not again for a while (said on the page). */
function startRefresh(): Promise<void> {
  if (mem.failedAt && Date.now() - mem.failedAt < RETRY_SMALL_MS) return mem.refreshing ?? Promise.resolve();
  mem.refreshing ??= refresh()
    .catch((e) => {
      mem.failedAt = Date.now();
      mem.lastError = e instanceof Error ? e.message : String(e);
      console.error("ERN read failed:", mem.lastError);
    })
    .finally(() => {
      mem.refreshing = null;
    });
  return mem.refreshing;
}

async function fixture(): Promise<ErnState | null> {
  if (!process.env.CTGOV_FIXTURE) return null;
  const data = JSON.parse(await readFile(process.env.CTGOV_FIXTURE, "utf8")) as {
    ern?: { readAt?: string; networks?: unknown[]; centres?: unknown[]; ror?: Record<string, RorMatch | null> };
  };
  return {
    networks: compactErnNetworks(data.ern?.networks ?? []),
    hospitals: compactErnCentres(data.ern?.centres ?? []),
    ror: data.ern?.ror ?? {},
    readAt: data.ern?.readAt ?? "2026-01-01T00:00:00.000Z",
  };
}

async function current(read: boolean): Promise<{ s: ErnState | null; fixture: boolean }> {
  const fx = await fixture();
  if (fx) return { s: fx, fixture: true };
  mem.state ??= await fromDatabase();
  if (read) {
    if (!mem.state) await startRefresh();
    else if (Date.now() - new Date(mem.state.readAt).getTime() > REFRESH_MS) void startRefresh();
  }
  return { s: mem.state, fixture: false };
}

export async function searchErn(q: ErnQuery): Promise<ErnFetch> {
  const { s, fixture } = await current(true);
  if (!s) return { rows: [], networks: [], countries: [], read: 0, fixture, error: `The ERN member list could not be read (${mem.lastError ?? "unknown error"}). It is tried again on the next search.` };
  const counts = ernNetworkCounts(s.hospitals);
  return {
    rows: ernRows(s.hospitals, s.ror, q),
    networks: s.networks.map((n) => ({ ...n, n: counts.get(n.code) ?? 0 })),
    countries: ernCountries(s.hospitals),
    read: s.hospitals.length,
    readAt: s.readAt,
    fixture,
  };
}

/** ERN memberships per ROR organisation, for the badge in the other views (never starts a read). */
export async function ernMembersByRor(): Promise<Map<string, ErnBadgeInfo>> {
  const { s } = await current(false);
  return s ? ernByRor(s.hospitals, s.ror) : new Map();
}

export const ERN_SOURCE_LINE = (readAt: string | undefined, fixture: boolean) =>
  `European Commission, European Reference Networks search tool (webgate.ec.europa.eu/ernsd), © European Union, CC BY 4.0; member hospitals and their networks as listed, regrouped by hospital (changes made). Read on ${
    readAt ? new Date(readAt).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }) : "(not yet read)"
  }${fixture ? " (test fixture, not live data)" : ""}.`;

/** The network codes in the hub's copy (never starts a read), so ERDRI can name networks the same way. */
export async function ernNetworkCodes(): Promise<string[]> {
  const { s } = await current(false);
  return s ? s.networks.map((n) => n.code) : [];
}
