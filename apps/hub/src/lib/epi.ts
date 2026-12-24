import "server-only";
import { getDefaultAutoSelectFamilyAttemptTimeout, setDefaultAutoSelectFamilyAttemptTimeout } from "node:net";
import { readFile } from "node:fs/promises";
import { loadSiteEpidemiology, type EpiCondition } from "@demo-hub/content";
import { RETRY_SMALL_MS } from "./snapshot-io";
import { oecdCopy } from "./oecd-copy";
import {
  EPI_SOURCES,
  eurostatGeo,
  foldText,
  fromEurostat,
  fromGho,
  fromOrpha,
  ISO3,
  oecdCompact,
  oecdFigures,
  type OecdFlow,
  matchCondition,
  orphaCodeOf,
  type EpiFigure,
  type EpiQuery,
  type EpiSource,
  type GhoRow,
  type JsonStat,
  type OrphaRecord,
  type OrphaRow,
} from "./epi-model";

/**
 * Disease epidemiology: three open public APIs asked live (no key) and OECD tables uploaded by an admin.
 *  - Eurostat (ec.europa.eu, dissemination API, JSON-stat): standardised death rates and deaths by cause,
 *    and self-reported chronic conditions from the European Health Interview Survey.
 *  - OECD Health Statistics: deaths by cause and cancer incidence, from the two tables an admin uploads on
 *    Admin uploads (OECD answers 500 to every request from the hub's Render address, so it is never called).
 *  - WHO Global Health Observatory (ghoapi.azureedge.net, OData): the indicators the mapping names.
 *  - Orphadata (api.orphadata.com, CC BY 4.0): Orphanet's prevalence and incidence of a rare disease.
 * Answers are kept in memory for a day; after a failure a source is not asked again for 30 minutes.
 * With CTGOV_FIXTURE set, the fixture's `epi` part (fictional figures) answers and nothing leaves the server.
 */

const UA = "site-intelligence-tool/1.0 (internal research tool)";
const KEEP_MS = 24 * 60 * 60 * 1000;
const TIMEOUT_MS = 25_000;

// Node gives each of a host's addresses 250 ms to connect before trying the next, and fails with ETIMEDOUT when
// none made it: on the free instance's small CPU share, Eurostat and Orphadata failed so (December 2026). Two
// seconds per address is still well inside the request's own timeout.
if (getDefaultAutoSelectFamilyAttemptTimeout() < 2000) setDefaultAutoSelectFamilyAttemptTimeout(2000);

export function epiConditions(): EpiCondition[] {
  return loadSiteEpidemiology(undefined, process.env.SITE_EPI_FILE || undefined).conditions;
}

// ---------- fetching ----------

const cache = new Map<string, { at: number; data: unknown }>();
const failed = new Map<EpiSource, { at: number; message: string; wait: number }>();
/** After a server error a source is asked again sooner than after a timeout (which would slow every page). */
const RETRY_SERVER_ERROR_MS = 5 * 60 * 1000;

class NotFound extends Error {}

async function getJson<T>(source: EpiSource, url: string, accept = "application/json", text = false): Promise<T> {
  const hit = cache.get(url);
  if (hit && Date.now() - hit.at < KEEP_MS) return hit.data as T;
  const f = failed.get(source);
  if (f && Date.now() - f.at < f.wait) throw new Error(`${f.message} (not asked again until ${new Date(f.at + f.wait).toISOString().slice(11, 16)} UTC)`);
  try {
    const ask = () => fetch(url, { headers: { "user-agent": UA, accept }, signal: AbortSignal.timeout(TIMEOUT_MS) });
    let res = await ask();
    // One more try after a short pause when the source has a passing server error.
    if (res.status >= 500) {
      await new Promise((r) => setTimeout(r, 2500));
      res = await ask();
    }
    if (res.status === 404) throw new NotFound("not found");
    if (res.status === 429) throw new Error("the source's request limit is reached for now");
    if (!res.ok) {
      const h = ["retry-after", "server", "cf-ray", "x-server-node", "content-type"].map((k) => `${k}=${res.headers.get(k) ?? ""}`).join(" ");
      console.warn(`[epi] ${source} answered ${res.status} for ${new URL(url).pathname.slice(0, 120)} (${h}): ${(await res.text().catch(() => "")).slice(0, 160).replace(/\s+/g, " ")}`);
      throw new Error(`the source answered ${res.status}`);
    }
    const data = (text ? await res.text() : await res.json()) as T;
    cache.set(url, { at: Date.now(), data });
    // Keep memory in check: old answers go first.
    if (cache.size > 400) for (const k of [...cache.keys()].slice(0, 100)) cache.delete(k);
    return data;
  } catch (e) {
    if (e instanceof NotFound) throw e;
    // Node's fetch says only "fetch failed"; the reason (DNS, connection, TLS) is in its cause.
    const cause = e instanceof Error && e.cause instanceof Error ? ((e.cause as { code?: string }).code ?? e.cause.message) : "";
    const message = e instanceof Error ? (e.name === "TimeoutError" ? "the source did not answer in time" : e.message + (cause ? ` (${cause})` : "")) : String(e);
    if (!/answered/.test(message)) console.warn(`[epi] ${source}: ${message}`);
    failed.set(source, { at: Date.now(), message, wait: /answered 5\d\d/.test(message) ? RETRY_SERVER_ERROR_MS : RETRY_SMALL_MS });
    throw new Error(message);
  }
}

interface EpiFixture {
  read?: string;
  gho?: Record<string, GhoRow[]>;
  eurostat?: Record<string, JsonStat>;
  oecd?: Record<string, string>;
  orpha?: { names?: Record<string, { ORPHAcode: number; "Preferred term": string }>; epi?: Record<string, OrphaRecord> };
  /** Sources that fail, per condition (folded), so the tests can show a failure. */
  failFor?: Record<string, EpiSource[]>;
  fail?: EpiSource[];
}
async function fixture(): Promise<EpiFixture | null> {
  if (!process.env.CTGOV_FIXTURE) return null;
  const data = JSON.parse(await readFile(process.env.CTGOV_FIXTURE, "utf8")) as { epi?: EpiFixture };
  return data.epi ?? {};
}

// ---------- per source ----------

export interface EpiSourceResult {
  source: EpiSource;
  status: "ok" | "none" | "failed" | "skipped";
  /** Why nothing is shown (no statistic in the mapping, a failure). */
  message?: string;
  figs: EpiFigure[];
  /** The tables or indicators asked, with a link to each on the source's site. */
  datasets: { name: string; url: string }[];
  /** When the answer was read (the source's own update date where it gives one). */
  read: string;
  /** OECD: when the copy it was read from was uploaded; `upload`: none has been uploaded yet. */
  uploaded?: string;
  upload?: boolean;
  updated?: string;
}

const since = () => String(new Date().getUTCFullYear() - 12);

const EUROSTAT = "https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data";
const eurostatPage = (code: string) => `https://ec.europa.eu/eurostat/databrowser/view/${code}/default/table?lang=en`;
export const EUROSTAT_TABLES = {
  asdr: { code: "hlth_cd_asdr2", name: "Causes of death - standardised death rate (hlth_cd_asdr2)", label: "Deaths per 100 000 inhabitants, standardised (Eurostat)", unit: "per 100 000" },
  deaths: { code: "hlth_cd_aro", name: "Causes of death - deaths by country of residence and occurrence (hlth_cd_aro)", label: "Deaths of residents (number)", unit: "" },
  ehis: { code: "hlth_ehis_cd1e", name: "Persons reporting a chronic disease (hlth_ehis_cd1e)", label: "People aged 15+ reporting the condition (%, self-reported)", unit: "%" },
} as const;

async function eurostat(c: EpiCondition | null, countries: string[], fx: EpiFixture | null): Promise<EpiSourceResult> {
  const read = new Date().toISOString();
  const asks: { t: (typeof EUROSTAT_TABLES)[keyof typeof EUROSTAT_TABLES]; params: string }[] = [];
  const geo = [...countries.map(eurostatGeo).filter((g): g is string => !!g), "EU27_2020"].map((g) => `geo=${g}`).join("&");
  if (c?.eurostat?.cod) {
    asks.push({ t: EUROSTAT_TABLES.asdr, params: `${geo}&icd10=${c.eurostat.cod}&sex=T&age=TOTAL&unit=RT&sinceTimePeriod=${since()}` });
    asks.push({ t: EUROSTAT_TABLES.deaths, params: `${geo}&icd10=${c.eurostat.cod}&sex=T&age=TOTAL&resid=TOT_RESID&unit=NR&sinceTimePeriod=${since()}` });
  }
  if (c?.eurostat?.ehis) asks.push({ t: EUROSTAT_TABLES.ehis, params: `${geo}&hlth_pb=${c.eurostat.ehis}&sex=T&age=TOTAL&isced11=TOTAL&unit=PC` });
  const datasets = asks.map((a) => ({ name: a.t.name, url: eurostatPage(a.t.code) }));
  if (!asks.length) return { source: "eurostat", status: "none", message: "Eurostat publishes no statistic for this condition in the mapping.", figs: [], datasets, read };
  try {
    const answers = await Promise.all(
      asks.map(async (a) => {
        if (fx) {
          if (fx.fail?.includes("eurostat")) throw new Error("the source answered 503");
          return fx.eurostat?.[a.t.code] ?? null;
        }
        return getJson<JsonStat>("eurostat", `${EUROSTAT}/${a.t.code}?${a.params}`).catch((e) => {
          if (e instanceof NotFound) return null;
          throw e;
        });
      }),
    );
    const figs = answers.flatMap((js, i) => (js ? fromEurostat(js, { series: asks[i].t.code, label: asks[i].t.label, unit: asks[i].t.unit }, countries) : []));
    const updated = answers.map((js) => js?.updated).filter((u): u is string => !!u).sort().at(-1);
    return { source: "eurostat", status: figs.length ? "ok" : "none", ...(figs.length ? {} : { message: "Eurostat has no figure for the chosen countries." }), figs, datasets, read: fx?.read ?? read, ...(updated ? { updated } : {}) };
  } catch (e) {
    return { source: "eurostat", status: "failed", message: e instanceof Error ? e.message : String(e), figs: [], datasets, read };
  }
}

const oecdPage = (df: string) => `https://data-explorer.oecd.org/vis?df[ds]=dsDisseminateFinalDMZ&df[id]=DSD_HEALTH_STAT%40${df}&df[ag]=OECD.ELS.HD`;
export const OECD_TABLES: Record<OecdFlow, { name: string; short: string; url: string }> = {
  DF_COM: { name: "Health status: Causes of mortality (DSD_HEALTH_STAT@DF_COM)", short: "Causes of mortality", url: oecdPage("DF_COM") },
  DF_C: { name: "Health status: Cancer (incidence) (DSD_HEALTH_STAT@DF_C)", short: "Cancer incidence", url: oecdPage("DF_C") },
};

/** OECD from the copies an admin uploaded (the hub never calls OECD: it refused the hub's server address). */
async function oecd(c: EpiCondition | null, countries: string[], fx: EpiFixture | null): Promise<EpiSourceResult> {
  const read = new Date().toISOString();
  const asks: { df: OecdFlow; code: string }[] = [];
  if (c?.oecd?.cause) asks.push({ df: "DF_COM", code: c.oecd.cause });
  if (c?.oecd?.cancer_site) asks.push({ df: "DF_C", code: c.oecd.cancer_site });
  const datasets = asks.map((a) => ({ name: OECD_TABLES[a.df].name, url: OECD_TABLES[a.df].url }));
  if (!asks.length) return { source: "oecd", status: "none", message: "OECD Health Statistics has no statistic for this condition in the mapping.", figs: [], datasets, read };
  if (!countries.some((x) => ISO3[x])) return { source: "oecd", status: "none", message: "No chosen country.", figs: [], datasets, read };
  const figs: EpiFigure[] = [];
  const missing: string[] = [];
  const dates: string[] = [];
  for (const a of asks) {
    const copy = fx ? (fx.oecd?.[a.df] ? { rows: oecdCompact(fx.oecd[a.df]).rows, importedAt: fx.read ?? read } : null) : await oecdCopy(a.df);
    if (!copy) {
      missing.push(OECD_TABLES[a.df].short);
      continue;
    }
    dates.push(copy.importedAt);
    figs.push(...oecdFigures(copy.rows, a.code, countries));
  }
  const uploaded = dates.sort()[0];
  if (!uploaded)
    return { source: "oecd", status: "none", upload: true, message: `No OECD file has been uploaded yet (${missing.join(", ")}): an admin uploads it on Admin uploads.`, figs: [], datasets, read };
  const note = missing.length ? ` ${missing.join(", ")}: not uploaded yet.` : "";
  return {
    source: "oecd",
    status: figs.length ? "ok" : "none",
    ...(figs.length ? (note ? { message: note.trim() } : {}) : { message: `OECD has no figure for the chosen countries in the uploaded file.${note}` }),
    figs,
    datasets,
    read: uploaded,
    uploaded,
  };
}

const GHO = "https://ghoapi.azureedge.net/api";
export const WHO_PAGE = "https://www.who.int/data/gho";

async function who(c: EpiCondition | null, countries: string[], fx: EpiFixture | null): Promise<EpiSourceResult> {
  const read = new Date().toISOString();
  const inds = c?.who ?? [];
  const datasets = inds.map((i) => ({ name: `${i.name} (${i.code})`, url: WHO_PAGE }));
  if (!inds.length) return { source: "who", status: "none", message: "The WHO Global Health Observatory has no indicator for this condition in the mapping.", figs: [], datasets, read };
  const areas = [...countries.map((x) => ISO3[x]).filter(Boolean), "GLOBAL", "EUR"].map((a) => `'${a}'`).join(",");
  try {
    const answers = await Promise.all(
      inds.map(async (i) => {
        if (fx) {
          if (fx.fail?.includes("who")) throw new Error("the source answered 503");
          return fx.gho?.[i.code] ?? [];
        }
        const url = `${GHO}/${i.code}?$filter=${encodeURIComponent(`SpatialDim in (${areas})`)}&$select=SpatialDimType,SpatialDim,TimeDim,Dim1Type,Dim1,Dim2Type,Dim2,Dim3Type,Dim3,NumericValue,Low,High`;
        const d = await getJson<{ value?: GhoRow[] }>("who", url).catch((e) => {
          if (e instanceof NotFound) return { value: [] };
          throw e;
        });
        return d.value ?? [];
      }),
    );
    const figs = answers.flatMap((rows, k) => fromGho(inds[k], rows, countries));
    return { source: "who", status: figs.length ? "ok" : "none", ...(figs.length ? {} : { message: "WHO has no figure for the chosen countries." }), figs, datasets, read: fx?.read ?? read };
  } catch (e) {
    return { source: "who", status: "failed", message: e instanceof Error ? e.message : String(e), figs: [], datasets, read };
  }
}

const ORPHA = "https://api.orphadata.com";
export interface OrphaResult {
  status: "ok" | "none" | "failed" | "skipped";
  message?: string;
  /** The Orphanet disease the figures are for. */
  disease?: { code: number; term: string; url: string };
  /** Orphanet's closest term when the typed condition is not an Orphanet term: offered, never used. */
  closest?: { code: number; term: string };
  rows: OrphaRow[];
  elsewhere: number;
  /** The date Orphanet gives its record. */
  version?: string;
  read: string;
}

async function orpha(typed: string, c: EpiCondition | null, countries: string[], fx: EpiFixture | null): Promise<OrphaResult> {
  const read = new Date().toISOString();
  try {
    if (fx?.fail?.includes("orpha")) throw new Error("the source answered 503");
    let code: number | null = orphaCodeOf(typed) ?? c?.orpha[0] ?? null;
    let closest: OrphaResult["closest"];
    if (code === null) {
      // Orphanet's name search answers its closest term: used only when it is exactly what was typed.
      const hit = fx
        ? fx.orpha?.names?.[foldText(typed)] ?? null
        : await getJson<{ data?: { results?: { ORPHAcode: number; "Preferred term": string } } }>("orpha", `${ORPHA}/rd-cross-referencing/orphacodes/names/${encodeURIComponent(typed)}?lang=en`)
            .then((d) => d.data?.results ?? null)
            .catch((e) => {
              if (e instanceof NotFound) return null;
              throw e;
            });
      if (hit && foldText(hit["Preferred term"]) === foldText(typed)) code = hit.ORPHAcode;
      else if (hit) closest = { code: hit.ORPHAcode, term: hit["Preferred term"] };
    }
    if (code === null) return { status: "none", message: "Not a rare disease name in Orphanet.", ...(closest ? { closest } : {}), rows: [], elsewhere: 0, read };
    const rec = fx
      ? fx.orpha?.epi?.[String(code)] ?? null
      : await getJson<{ data?: { results?: OrphaRecord & { Date?: string } } }>("orpha", `${ORPHA}/rd-epidemiology/orphacodes/${code}?lang=en`)
          .then((d) => d.data?.results ?? null)
          .catch((e) => {
            if (e instanceof NotFound) return null;
            throw e;
          });
    if (!rec) return { status: "none", message: `Orphanet holds no epidemiological data for ORPHA:${code}.`, rows: [], elsewhere: 0, read };
    const { rows, elsewhere } = fromOrpha(rec, countries);
    const disease = { code: rec.ORPHAcode, term: rec["Preferred term"], url: rec.OrphanetURL || `https://www.orpha.net/en/disease/detail/${rec.ORPHAcode}` };
    const version = (rec as { Date?: string }).Date;
    return { status: rows.length ? "ok" : "none", ...(rows.length ? {} : { message: "Orphanet gives no figure for the chosen countries, Europe or worldwide." }), disease, rows, elsewhere, read: fx?.read ?? read, ...(version ? { version } : {}) };
  } catch (e) {
    return { status: "failed", message: e instanceof Error ? e.message : String(e), rows: [], elsewhere: 0, read };
  }
}

// ---------- the search ----------

export interface EpiResult {
  q: EpiQuery;
  condition: EpiCondition | null;
  sources: Record<Exclude<EpiSource, "orpha">, EpiSourceResult>;
  orpha: OrphaResult;
  fixture: boolean;
}

const skipped = (source: EpiSource): EpiSourceResult => ({ source, status: "skipped", figs: [], datasets: [], read: new Date().toISOString() });

export async function runEpiSearch(q: EpiQuery): Promise<EpiResult> {
  const fixed = await fixture();
  const fx = fixed ? { ...fixed, fail: fixed.failFor?.[foldText(q.condition)] ?? [] } : null;
  const condition = matchCondition(q.condition, epiConditions());
  const on = (s: EpiSource) => q.sources.includes(s);
  const [e, o, w, r] = await Promise.all([
    on("eurostat") ? eurostat(condition, q.countries, fx) : skipped("eurostat"),
    on("oecd") ? oecd(condition, q.countries, fx) : skipped("oecd"),
    on("who") ? who(condition, q.countries, fx) : skipped("who"),
    on("orpha") ? orpha(q.condition, condition, q.countries, fx) : ({ status: "skipped", rows: [], elsewhere: 0, read: new Date().toISOString() } as OrphaResult),
  ]);
  return { q, condition, sources: { eurostat: e, oecd: o, who: w }, orpha: r, fixture: !!fx };
}

const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

/** The source lines for the page and the CSV: each source credited as its terms ask, with the date read. */
export function epiSourceLines(r: EpiResult): string[] {
  const lines: string[] = [];
  const e = r.sources.eurostat;
  if (e.status === "ok")
    lines.push(
      `Eurostat, ${e.datasets.map((d) => d.name).join("; ")} (ec.europa.eu/eurostat), read ${day(e.read)}${e.updated ? `, updated by Eurostat ${day(e.updated)}` : ""}. Reuse authorised with the source acknowledged; selected figures, regrouped (changes made); Eurostat is not responsible for this use.`,
    );
  const o = r.sources.oecd;
  if (o.status === "ok") lines.push(`OECD Health Statistics, ${o.datasets.map((d) => d.name).join("; ")} (data-explorer.oecd.org), file downloaded from OECD and uploaded to the hub on ${day(o.read)}. CC BY 4.0; selected figures, regrouped (changes made).`);
  const w = r.sources.who;
  if (w.status === "ok") lines.push(`World Health Organization, Global Health Observatory (who.int/data/gho): ${w.datasets.map((d) => d.name).join("; ")}; read ${day(w.read)}. Figures as published by WHO for the countries; selected figures (changes made); no endorsement by WHO implied.`);
  if (r.orpha.status === "ok" && r.orpha.disease)
    lines.push(`Orphadata (orphadata.com), Orphanet epidemiological data for ${r.orpha.disease.term} (ORPHA:${r.orpha.disease.code})${r.orpha.version ? `, record of ${r.orpha.version.slice(0, 10)}` : ""}; read ${day(r.orpha.read)}. CC BY 4.0, © INSERM; selected fields (changes made).`);
  return r.fixture ? lines.map((l) => `${l} (offline test data, fictional figures)`) : lines;
}

export const EPI_ORDER = EPI_SOURCES;
