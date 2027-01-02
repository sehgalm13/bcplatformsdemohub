import "server-only";
import { readFile } from "node:fs/promises";
import { parseWikidata, rorShort, wikidataQuery, type SiteResult, type WikidataFacts } from "./site-intel-model";
import { keepAnswers, knownAnswers } from "./search-store";
import { shared } from "./shared";

/**
 * Wikidata (wikidata.org; structured data CC0) facts for rows matched to ROR: institution type, bed
 * count (latest dated, from 2010) and parent organisation, found through Wikidata's ROR id property
 * (P6782). One SPARQL query per 100 institutions; answers (including "nothing found") cached a week.
 * The query service asks automated clients for a descriptive User-Agent; a generic one is sent.
 * With CTGOV_FIXTURE set, facts come from the fixture's `wikidata` part (SPARQL result rows).
 */

const ENDPOINT = "https://query.wikidata.org/sparql";
const TTL_MS = 7 * 24 * 60 * 60 * 1000;
const TIMEOUT_MS = 30_000;

export interface WikidataInfo {
  matched: number;
  error?: string;
  fixture: boolean;
}

const cache = shared("wikidata.cache", () => new Map<string, { at: number; facts: WikidataFacts | null }>());

async function query(rors: string[]): Promise<Map<string, WikidataFacts>> {
  const res = await fetch(ENDPOINT, {
    method: "POST",
    headers: {
      accept: "application/sparql-results+json",
      "content-type": "application/x-www-form-urlencoded",
      "user-agent": "site-intelligence-tool/1.0 (internal research tool)",
    },
    body: new URLSearchParams({ query: wikidataQuery(rors) }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Wikidata answered ${res.status}`);
  const j = (await res.json()) as { results: { bindings: Record<string, { value: string }>[] } };
  return parseWikidata(j.results.bindings);
}

/** Matched institutions looked up per search, those with the most studies first. */
const FACTS_TOP = 400;

export async function withWikidata(r: SiteResult): Promise<{ result: SiteResult; wikidata: WikidataInfo }> {
  const rors = [
    ...new Set(
      r.sites
        .filter((s) => s.ror)
        .sort((a, b) => b.studies.length - a.studies.length || a.key.localeCompare(b.key))
        .slice(0, FACTS_TOP)
        .map((s) => rorShort(s.ror!.id)),
    ),
  ];
  const info: WikidataInfo = { matched: 0, fixture: !!process.env.CTGOV_FIXTURE };
  if (!rors.length) return { result: r, wikidata: info };
  const facts = new Map<string, WikidataFacts | null>();
  try {
    if (process.env.CTGOV_FIXTURE) {
      const data = JSON.parse(await readFile(process.env.CTGOV_FIXTURE, "utf8")) as { wikidata?: Record<string, { value: string }>[] };
      const parsed = parseWikidata(data.wikidata ?? []);
      for (const ror of rors) facts.set(ror, parsed.get(ror) ?? null);
    } else {
      for (const [ror, x] of await knownAnswers<WikidataFacts>("wikidata", rors.filter((r) => Date.now() - (cache.get(r)?.at ?? 0) >= TTL_MS), TTL_MS)) cache.set(ror, { at: x.at, facts: x.v });
      const todo: string[] = [];
      for (const ror of rors) {
        const hit = cache.get(ror);
        if (hit && Date.now() - hit.at < TTL_MS) facts.set(ror, hit.facts);
        else todo.push(ror);
      }
      const batches: string[][] = [];
      for (let i = 0; i < todo.length; i += 100) batches.push(todo.slice(i, i + 100));
      const read = async (batch: string[]) => {
        const found = await query(batch);
        for (const ror of batch) {
          const f = found.get(ror) ?? null;
          cache.set(ror, { at: Date.now(), facts: f });
          facts.set(ror, f);
        }
        void keepAnswers("wikidata", batch.map((ror) => [ror, found.get(ror) ?? null]));
      };
      // Two at a time; Wikidata allows five.
      for (let i = 0; i < batches.length; i += 2) await Promise.all(batches.slice(i, i + 2).map(read));
      if (cache.size > 20_000) for (const k of [...cache.keys()].slice(0, 5_000)) cache.delete(k);
    }
  } catch {
    return { result: r, wikidata: { ...info, error: "Wikidata could not be reached; institution facts are left out this time." } };
  }
  const sites = r.sites.map((s) => {
    const f = s.ror ? facts.get(rorShort(s.ror.id)) : null;
    if (f) info.matched++;
    return f ? { ...s, wikidata: f } : s;
  });
  return { result: { ...r, sites }, wikidata: info };
}
