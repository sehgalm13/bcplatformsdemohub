import "server-only";
import { allNamesOf, learnNames } from "./learned-names";
import { NAMES_STEP, namesFound, nf, over, plan, say, testPause, type Planned } from "./progress";
import type { StageState } from "./progress-model";
import { BBMRI_SOURCE_LINE, searchBbmri } from "./bbmri";
import { CLAIMS_SOURCE_LINE, searchClaims } from "./claims";
import { emaPopulation, KIND_LABEL, parseClaimsQuery } from "./claims-model";
import { parseBbmriQuery } from "./bbmri-model";
import { EHDEN_SOURCE_LINE, ehdenPartnersByRor, searchEhden } from "./ehden";
import { parseEhdenQuery } from "./ehden-model";
import { EMA_SOURCE_LINE, searchRwd } from "./ema-rwd";
import { EMA_STUDIES_SOURCE_LINE, emaStudiesRor, searchEmaStudies } from "./ema-studies";
import { parseStudyQuery } from "./ema-studies-model";
import { ERDRI_SOURCE_LINE, searchErdri } from "./erdri";
import { parseErdriQuery } from "./erdri-model";
import { ERN_SOURCE_LINE, ernMembersByRor, searchErn } from "./ern";
import { parseErnQuery } from "./ern-model";
import { HDH_SOURCE_LINE, searchHdh } from "./hdhfr";
import { parseHdhQuery } from "./hdhfr-model";
import { HDR_SOURCE_LINE, searchHdr } from "./hdruk";
import { parseHdrQuery } from "./hdruk-model";
import { HRI_SOURCE_LINE, searchHri } from "./hri";
import { parseHriQuery } from "./hri-model";
import { parseRwdQuery } from "./rwd-model";
import { hospitalList } from "./hospital-index";
import { cityPlace, prepareCountry, trimIndex } from "./hospital-match-model";
import { rorPlaces } from "./ror-places";
import { countryName } from "./publications-model";
import { breather, shared, usingCopies } from "./shared";
import { countryCode, rorShort } from "./site-intel-model";
import {
  inText,
  fromBbmriRows,
  fromEmaRows,
  fromErdriRows,
  fromHdhRows,
  fromHdrRows,
  fromHriRows,
  fromStudyRows,
  inScope,
  overviewInstitutions,
  OVERVIEW_SOURCES,
  sourceCard,
  sourceDef,
  tabParams,
  type HolderLink,
  type OverviewInstitution,
  type OverviewQuery,
  type OverviewRecord,
  type OverviewSourceId,
  type SourceCard,
  type SourceStatus,
} from "./rwd-overview-model";

/**
 * The "All sources" overview of Site Intelligence's real-world data mode: runs every source's own search
 * with exactly the parameters its tab link carries (so the counts and the links agree), in parallel; a
 * source that fails, is being read or has no upload says so on its card and the others still show. The
 * national catalogues are skipped when their country is not chosen. Reads start as they do on the tabs.
 */

export interface Overview {
  cards: SourceCard[];
  /** Every matching record of every source searched (for shortlist changes). */
  records: OverviewRecord[];
  institutions: OverviewInstitution[];
  sourceLines: string[];
}

/** The tab's query string as the record its parser takes, so the overview parses exactly what the link carries. */
function params(id: OverviewSourceId, q: OverviewQuery): Record<string, string | string[]> {
  const out: Record<string, string | string[]> = {};
  for (const [k, v] of new URLSearchParams(tabParams(id, q))) {
    const prev = out[k];
    out[k] = prev === undefined ? v : Array.isArray(prev) ? [...prev, v] : [prev, v];
  }
  return out;
}

interface Run {
  status: SourceStatus;
  note?: string;
  asOf?: string;
  records?: OverviewRecord[];
  links?: HolderLink[];
  total?: number;
  refs?: SourceCard["refs"];
  line?: string;
}

const fail = (e: unknown): Run => ({ status: "error", note: `This source could not be searched (${e instanceof Error ? e.message : String(e)}).` });

async function run(id: OverviewSourceId, q: OverviewQuery): Promise<Run> {
  const p = params(id, q);
  switch (id) {
    case "ema": {
      const f = await searchRwd(parseRwdQuery(p));
      if (!f.read) return { status: "no-upload", note: "No HMA-EMA data-source export has been uploaded yet (an admin uploads it on Admin uploads)." };
      return { status: "ok", asOf: f.importedAt, ...fromEmaRows(f.rows), line: EMA_SOURCE_LINE(f.importedAt, f.fixture) };
    }
    case "emaStudies": {
      const [f, ror] = await Promise.all([searchEmaStudies(parseStudyQuery(p)), emaStudiesRor()]);
      if (!f.read) return { status: "no-upload", note: "No HMA-EMA study export has been uploaded yet (an admin uploads it on Admin uploads)." };
      return { status: "ok", asOf: f.importedAt, ...fromStudyRows(f.rows, ror), line: EMA_STUDIES_SOURCE_LINE(f.importedAt, f.fixture) };
    }
    case "hdruk": {
      const f = await searchHdr(parseHdrQuery(p));
      if (!f.readAt) return { status: "loading", note: f.loading ?? "Not read yet." };
      return { status: "ok", asOf: f.readAt, ...fromHdrRows(f.rows), line: HDR_SOURCE_LINE(f.readAt, f.fixture) };
    }
    case "hdhfr": {
      const f = await searchHdh(parseHdhQuery(p));
      if (!f.readAt) return { status: "loading", note: f.loading ?? "Not read yet." };
      return { status: "ok", asOf: f.readAt, ...fromHdhRows(f.rows), line: HDH_SOURCE_LINE(f.readAt, f.fixture) };
    }
    case "hri": {
      const f = await searchHri(parseHriQuery(p));
      if (!f.readAt) return { status: "error", note: f.error ?? "Not read yet." };
      return { status: "ok", asOf: f.readAt, ...fromHriRows(f.rows), line: HRI_SOURCE_LINE(f.readAt, f.fixture) };
    }
    case "bbmri": {
      const f = await searchBbmri(parseBbmriQuery(p));
      if (!f.readAt) return { status: "loading", note: f.loading ?? "Not read yet." };
      return { status: "ok", asOf: f.readAt, ...fromBbmriRows(f.rows), line: BBMRI_SOURCE_LINE(f.readAt, f.fixture) };
    }
    case "erdri": {
      const f = await searchErdri(parseErdriQuery(p));
      if (!f.readAt) return { status: "loading", note: f.loading ?? "Not read yet." };
      return { status: "ok", asOf: f.readAt, ...fromErdriRows(f.rows), line: ERDRI_SOURCE_LINE(f.readAt, f.fixture) };
    }
    case "ern": {
      const f = await searchErn(parseErnQuery(p));
      if (!f.readAt) return { status: "error", note: f.error ?? "Not read yet." };
      return { status: "ok", asOf: f.readAt, total: f.rows.length, line: ERN_SOURCE_LINE(f.readAt, f.fixture) };
    }
    case "claims": {
      const f = await searchClaims(parseClaimsQuery(p));
      const refs = f.rows.slice(0, 3).map((r) => ({
        key: r.key,
        title: r.name,
        url: r.url,
        holder: r.holder,
        note: [r.countries.join(", "), r.kind ? KIND_LABEL[r.kind] : "EMA catalogue", r.ema ? emaPopulation(r.ema) : ""].filter(Boolean).join(" · "),
      }));
      return { status: "ok", total: f.rows.length, refs, line: CLAIMS_SOURCE_LINE(f.curatedRead) };
    }
    case "ehden": {
      const f = await searchEhden(parseEhdenQuery(p));
      if (!f.readAt) return { status: "error", note: f.error ?? "Not read yet." };
      return { status: "ok", asOf: f.readAt, total: f.rows.length, line: EHDEN_SOURCE_LINE(f.readAt, f.fixture) };
    }
  }
}

/** The overview's steps, one per source. */
export const OVERVIEW_STEPS: Planned[] = [NAMES_STEP, ...OVERVIEW_SOURCES.map((s) => ({ id: s.id, label: s.label })), { id: "institutions", label: "Combining the institutions across sources" }];

/** What a source's search found, in the words of its card. */
function told(id: OverviewSourceId, q: OverviewQuery, r: Run): { state: StageState; note: string } {
  if (r.status !== "ok") return { state: r.status === "out-of-scope" ? "skipped" : "failed", note: r.note ?? "not available" };
  const c = sourceCard(sourceDef(id), q, r);
  if (c.def.attribute) return { state: "done", note: `${nf(c.total)} in the chosen countries` };
  return { state: "done", note: q.condition ? `${nf(c.strong)} name it${c.weak ? `, ${nf(c.weak)} weaker` : ""}` : `${nf(c.total)} records` };
}

/** The last results, for the lists behind their counts, the filter, the map and the CSV: the same search is not run again for each. */
const recent = shared("rwd-overview.recent", () => new Map<string, { at: number; value: Overview }>());
const RECENT_MS = 5 * 60 * 1000;
/** A search without a condition can hold every record of every source: too much to keep on a small server. */
const RECENT_RECORDS = 5000;

export async function runOverview(q: OverviewQuery): Promise<Overview> {
  await learnNames(q.condition);
  usingCopies();
  const key = JSON.stringify([q.condition.toLowerCase(), [...q.countries].sort(), q.weak, q.holdersOnly]);
  const known = recent.get(key);
  if (known && Date.now() - known.at < RECENT_MS) {
    plan(OVERVIEW_STEPS.filter((s) => s.id !== "names" || !!q.condition));
    if (q.condition) over("names", namesFound(allNamesOf(q.condition)));
    for (const c of known.value.cards) over(c.def.id, "searched a moment ago", c.status === "out-of-scope" ? "skipped" : "done");
    over("institutions", `${nf(known.value.institutions.length)} institutions`);
    return known.value;
  }
  const value = await search(q);
  // A source that failed or is still being read is asked again next time.
  if (value.records.length <= RECENT_RECORDS && value.cards.every((c) => c.status === "ok" || c.status === "out-of-scope" || c.status === "no-upload")) {
    recent.delete(key);
    recent.set(key, { at: Date.now(), value });
    while (recent.size > 2) recent.delete(recent.keys().next().value!);
  }
  return value;
}

/**
 * Where each institution is: at its ROR organisation's city, else at the city its source names (as ROR places that city's
 * hospitals). Its country is that of the ROR organisation. Never guessed: without them it has no place.
 */
async function placed(rows: OverviewInstitution[]): Promise<OverviewInstitution[]> {
  const list = await hospitalList().catch(() => null);
  const byRor = await rorPlaces(rows.flatMap((i) => (i.ror ? [i.ror.id] : [])));
  const rest = breather();
  const out: OverviewInstitution[] = [];
  for (const i of rows) {
    await rest();
    const org = i.ror ? byRor.get(rorShort(i.ror.id)) : undefined;
    // ROR's own country goes first: a catalogue's country is where the data come from, not always where the holder is.
    const countries = org ? [countryName(org.cc)] : i.countries;
    let place = i.ror?.lat !== undefined && i.ror.lon !== undefined ? { lat: i.ror.lat, lon: i.ror.lon } : org?.lat !== undefined && org.lon !== undefined ? { lat: org.lat, lon: org.lon } : null;
    if (!place && list && i.city && countries.length === 1) {
      const code = countryCode(countries[0]);
      if (code && list.index.countries.has(code)) {
        for (const _ of prepareCountry(list.index, code)) await rest();
        place = cityPlace({ name: i.name, city: i.city, country: countries[0] }, list.index);
      }
    }
    const elsewhere = i.countries.filter((c) => !countries.includes(c));
    out.push({ ...i, countries, ...(elsewhere.length ? { dataFrom: i.countries } : {}), ...(place ? { place } : {}) });
  }
  if (list) trimIndex(list.index);
  return out;
}

async function search(q: OverviewQuery): Promise<Overview> {
  plan(OVERVIEW_STEPS.filter((s) => s.id !== "names" || !!q.condition));
  over("names", namesFound(allNamesOf(q.condition)));
  const runs: [OverviewSourceId, Run][] = [];
  // One after the other: they are compared by this one server, so side by side is no faster, and nothing could be told in between.
  for (const def of OVERVIEW_SOURCES) {
    const one = async (): Promise<[OverviewSourceId, Run]> => {
      if (!inScope(def, q)) {
        over(def.id, `covers ${inText(def.country!)} only`, "skipped");
        return [def.id, { status: "out-of-scope", note: `Covers ${inText(def.country!)} only, which is not among the chosen countries.` }];
      }
      usingCopies();
      say(def.id, "comparing every record of the hub's copy");
      if (def.id === "hdruk") await testPause(q.condition);
      const r = await run(def.id, q).catch(fail);
      const t = told(def.id, q, r);
      over(def.id, t.note, t.state);
      return [def.id, r];
    };
    runs.push(await one());
    await new Promise((ok) => setTimeout(ok, 5));
  }
  say("institutions", "matching the holders by their ROR identifier");
  const [ern, ehden] = await Promise.all([ernMembersByRor().catch(() => new Map()), ehdenPartnersByRor().catch(() => new Map())]);
  const cards = runs.map(([id, r]) => sourceCard(sourceDef(id), q, r));
  const links = runs.flatMap(([, r]) => r.links ?? []);
  const institutions = await placed(overviewInstitutions(links, q, { ern, ehden }));
  over("institutions", `${nf(institutions.length)} institutions`);
  return {
    cards,
    records: runs.flatMap(([, r]) => r.records ?? []),
    institutions,
    sourceLines: runs.map(([, r]) => r.line).filter((l): l is string => !!l),
  };
}
