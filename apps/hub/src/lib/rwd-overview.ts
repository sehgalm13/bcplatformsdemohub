import "server-only";
import { allNamesOf } from "./epi-fetch";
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

export async function runOverview(q: OverviewQuery): Promise<Overview> {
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
  const institutions = overviewInstitutions(links, q, { ern, ehden });
  over("institutions", `${nf(institutions.length)} institutions`);
  return {
    cards,
    records: runs.flatMap(([, r]) => r.records ?? []),
    institutions,
    sourceLines: runs.map(([, r]) => r.line).filter((l): l is string => !!l),
  };
}
