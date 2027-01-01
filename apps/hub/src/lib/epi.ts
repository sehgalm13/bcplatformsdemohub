import { orphaName } from "./erdri";
import "server-only";
import type { EpiCondition } from "@demo-hub/content";
import { epiFile, epiFixture, getJson, NotFound, type EpiFixture } from "./epi-fetch";
import {
  EPI_SOURCES,
  eurostatGeo,
  foldText,
  fromEurostat,
  fromGho,
  fromOrpha,
  ISO3,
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
 * Disease epidemiology: three open public APIs asked live (no key), for prevalence and incidence only (death
 * figures and OECD were removed in December 2026: they do not help size a study population).
 *  - Eurostat (ec.europa.eu, dissemination API, JSON-stat): self-reported chronic conditions from the European
 *    Health Interview Survey.
 *  - WHO Global Health Observatory (ghoapi.azureedge.net, OData): the indicators the mapping names.
 *  - Orphadata (api.orphadata.com, CC BY 4.0): Orphanet's prevalence and incidence of a rare disease.
 * Answers are kept in memory for a day; after a failure a source is not asked again for 30 minutes.
 * With CTGOV_FIXTURE set, the fixture's `epi` part (fictional figures) answers and nothing leaves the server.
 */

export const epiConditions = (): EpiCondition[] => epiFile().conditions;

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
  updated?: string;
}

const EUROSTAT = "https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data";
const eurostatPage = (code: string) => `https://ec.europa.eu/eurostat/databrowser/view/${code}/default/table?lang=en`;
export const EUROSTAT_TABLES = {
  ehis: { code: "hlth_ehis_cd1e", name: "Persons reporting a chronic disease (hlth_ehis_cd1e)", label: "People aged 15+ reporting the condition (%, self-reported)", unit: "%" },
} as const;

async function eurostat(c: EpiCondition | null, countries: string[], fx: EpiFixture | null): Promise<EpiSourceResult> {
  const read = new Date().toISOString();
  const asks: { t: (typeof EUROSTAT_TABLES)[keyof typeof EUROSTAT_TABLES]; params: string }[] = [];
  const geo = [...countries.map(eurostatGeo).filter((g): g is string => !!g), "EU27_2020"].map((g) => `geo=${g}`).join("&");
  if (c?.eurostat?.ehis) asks.push({ t: EUROSTAT_TABLES.ehis, params: `${geo}&hlth_pb=${c.eurostat.ehis}&sex=T&age=TOTAL&isced11=TOTAL&unit=PC` });
  const datasets = asks.map((a) => ({ name: a.t.name, url: eurostatPage(a.t.code) }));
  if (!asks.length) return { source: "eurostat", status: "none", message: "No question of Eurostat's health survey is mapped to this condition.", figs: [], datasets, read };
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

const GHO = "https://ghoapi.azureedge.net/api";
export const WHO_PAGE = "https://www.who.int/data/gho";

async function who(c: EpiCondition | null, countries: string[], fx: EpiFixture | null): Promise<EpiSourceResult> {
  const read = new Date().toISOString();
  const inds = c?.who ?? [];
  const datasets = inds.map((i) => ({ name: `${i.name} (${i.code})`, url: WHO_PAGE }));
  if (!inds.length) return { source: "who", status: "none", message: "The WHO Global Health Observatory has no prevalence or incidence indicator for this condition in the mapping.", figs: [], datasets, read };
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

/** The disease an Orphacode stands for ("ORPHA:586"), from ERDRI's copy or else Orphanet; "" for anything else. */
export async function diseaseOfCode(condition: string): Promise<string> {
  if (!/^orpha/i.test(condition.trim()) || orphaCodeOf(condition) === null) return "";
  return (await orphaName(condition)) || ((await orpha(condition, null, [], await epiFixture(condition))).disease?.term ?? "");
}

export async function orpha(typed: string, c: EpiCondition | null, countries: string[], fx: EpiFixture | null): Promise<OrphaResult> {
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
  const fx = await epiFixture(q.condition);
  const condition = matchCondition(q.condition, epiConditions());
  const on = (s: EpiSource) => q.sources.includes(s);
  const orphaAsk = on("orpha") ? orpha(q.condition, condition, q.countries, fx) : Promise.resolve({ status: "skipped", rows: [], elsewhere: 0, read: new Date().toISOString() } as OrphaResult);
  const [e, w, r] = await Promise.all([
    on("eurostat") ? eurostat(condition, q.countries, fx) : skipped("eurostat"),
    on("who") ? who(condition, q.countries, fx) : skipped("who"),
    orphaAsk,
  ]);
  return { q, condition, sources: { eurostat: e, who: w }, orpha: r, fixture: !!fx };
}

export const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

/** The source lines for the page and the CSV: each source credited as its terms ask, with the date read. */
export function epiSourceLines(r: EpiResult): string[] {
  const lines: string[] = [];
  const e = r.sources.eurostat;
  if (e.status === "ok")
    lines.push(
      `Eurostat, ${e.datasets.map((d) => d.name).join("; ")} (ec.europa.eu/eurostat), read ${day(e.read)}${e.updated ? `, updated by Eurostat ${day(e.updated)}` : ""}. Reuse authorised with the source acknowledged; selected figures, regrouped (changes made); Eurostat is not responsible for this use.`,
    );
  const w = r.sources.who;
  if (w.status === "ok") lines.push(`World Health Organization, Global Health Observatory (who.int/data/gho): ${w.datasets.map((d) => d.name).join("; ")}; read ${day(w.read)}. Figures as published by WHO for the countries; selected figures (changes made); no endorsement by WHO implied.`);
  if (r.orpha.status === "ok" && r.orpha.disease)
    lines.push(`Orphadata (orphadata.com), Orphanet epidemiological data for ${r.orpha.disease.term} (ORPHA:${r.orpha.disease.code})${r.orpha.version ? `, record of ${r.orpha.version.slice(0, 10)}` : ""}; read ${day(r.orpha.read)}. CC BY 4.0, © INSERM; selected fields (changes made).`);
  return r.fixture ? lines.map((l) => `${l} (offline test data, fictional figures)`) : lines;
}
