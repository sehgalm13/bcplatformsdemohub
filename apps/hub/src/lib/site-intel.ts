import "server-only";
import { CtgovError, searchStudies, type CtFetch } from "./ctgov";
import { CtisError, searchCtis, type CtisFetch } from "./ctis";
import { DrksError, DrksLoading, searchDrks, type DrksFetch } from "./drks";
import { IsrctnError, searchIsrctn, type IsrctnFetch } from "./isrctn";
import { withPapers, type PapersInfo } from "./openalex";
import { withRor, type RorInfo } from "./ror";
import { withWikidata, type WikidataInfo } from "./wikidata";
import { loadSiteAliases, loadSiteTopics } from "@demo-hub/content";
import { aggregateSites, aliasIndex, type AliasLookup, SiteQueryError, topicMatcher, type TopicDef, COUNTRY_GROUPS, fromCtgov, mergeStudies, REGISTRIES, type RegStudy, type Registry, type SiteQuery, type SiteResult } from "./site-intel-model";
import { shared } from "./shared";

/** EU and EEA countries: the only ones CTIS covers. */
const EEA = new Set(COUNTRY_GROUPS[0].countries);

export interface RegistriesFetch {
  studies: RegStudy[];
  ctgov?: CtFetch;
  ctis?: CtisFetch;
  isrctn?: IsrctnFetch;
  drks?: DrksFetch;
  /** Why a chosen registry was not searched, or why it failed. */
  notes: { registry: Registry; kind: "skipped" | "error" | "partial"; message: string }[];
  /** Studies found in more than one registry (matched by a registry number one of them records). */
  inSeveral: number;
  retrievedAt: string;
}

/** Searches the chosen registries in parallel; one failing does not hide the others' results. */
export async function searchRegistries(q: SiteQuery, opts: { refresh?: boolean } = {}): Promise<RegistriesFetch> {
  const notes: RegistriesFetch["notes"] = [];
  let useCtis = q.registries.includes("ctis");
  if (useCtis && q.types.length === 1 && q.types[0] === "OBSERVATIONAL") {
    useCtis = false;
    notes.push({ registry: "ctis", kind: "skipped", message: "CTIS was not searched: it holds interventional trials of medicines only, and only observational studies were asked for." });
  } else if (useCtis && q.countries.length && !q.countries.some((c) => EEA.has(c))) {
    useCtis = false;
    notes.push({ registry: "ctis", kind: "skipped", message: "CTIS was not searched: it covers trials in the EU and EEA, and none of the selected countries is there." });
  }
  const [ctgov, ctis, isrctn, drks] = await Promise.allSettled([
    q.registries.includes("ctgov") ? searchStudies(q, opts) : Promise.resolve(undefined),
    useCtis ? searchCtis(q, opts) : Promise.resolve(undefined),
    q.registries.includes("isrctn") ? searchIsrctn(q, opts) : Promise.resolve(undefined),
    q.registries.includes("drks") ? searchDrks(q, opts) : Promise.resolve(undefined),
  ]);
  const fail = (registry: Registry, r: PromiseRejectedResult) => {
    if (r.reason instanceof DrksLoading) notes.push({ registry, kind: "partial", message: r.reason.message });
    else if (r.reason instanceof CtgovError || r.reason instanceof CtisError || r.reason instanceof IsrctnError || r.reason instanceof DrksError)
      notes.push({ registry, kind: "error", message: r.reason.message });
    else throw r.reason;
  };
  if (ctgov.status === "rejected") fail("ctgov", ctgov);
  if (ctis.status === "rejected") fail("ctis", ctis);
  if (isrctn.status === "rejected") fail("isrctn", isrctn);
  if (drks.status === "rejected") fail("drks", drks);
  const g = ctgov.status === "fulfilled" ? ctgov.value : undefined;
  const c = ctis.status === "fulfilled" ? ctis.value : undefined;
  const i = isrctn.status === "fulfilled" ? isrctn.value : undefined;
  const d = drks.status === "fulfilled" ? drks.value : undefined;
  if (c?.failed) {
    const n = c.failed + c.read;
    notes.push({
      registry: "ctis",
      kind: "partial",
      message: `${c.failed} of ${n} CTIS trial records could not be read yet, so some counts are too low. ${c.readyIn ? `CTIS limits how fast it can be read; the rest are read in the background. Search again in about ${c.readyIn} minutes.` : "Search again in five minutes: only the missing ones are read then."}`,
    });
  }
  if (i?.down) notes.push({ registry: "isrctn", kind: "partial", message: `${i.down} Its results below are from the last time this search was read, on ${i.retrievedAt.slice(0, 10)}.` });
  const merged = mergeStudies((g?.studies ?? []).map(fromCtgov), c?.studies ?? [], i?.studies ?? [], d?.studies ?? []);
  return {
    studies: merged,
    ctgov: g,
    ctis: c,
    isrctn: i,
    drks: d,
    notes,
    inSeveral: merged.filter((s) => s.registries.length > 1).length,
    retrievedAt: new Date().toISOString(),
  };
}

/** Why a result is not complete: a registry that failed or was not fully read. Nothing may be reported as gone from such a result. */
export function incompleteReads(f: RegistriesFetch): string[] {
  return f.notes.filter((n) => n.kind !== "skipped").map((n) => (n.kind === "error" ? `${REGISTRIES[n.registry].label}: ${n.message}` : n.message));
}

/** The source lines for the page and the CSV: one per registry that answered. */
export function sourceLines(f: RegistriesFetch): string[] {
  const fmt = (iso: string) => (iso ? iso.replace("T", " ").slice(0, 16) + " UTC" : "not given");
  return [
    ...(f.ctgov
      ? [
          `ClinicalTrials.gov, a database of the U.S. National Library of Medicine. Data processed by ClinicalTrials.gov: ${fmt(f.ctgov.dataTimestamp)}. Read: ${fmt(f.ctgov.retrievedAt)}${f.ctgov.fixture ? " (test fixture, not live data)" : ""}.`,
        ]
      : []),
    ...(f.ctis
      ? [
          `EU Clinical Trials Information System (CTIS), euclinicaltrials.eu, maintained by the European Medicines Agency (EMA). © EMA; EMA is acknowledged as the source. Read: ${fmt(f.ctis.retrievedAt)}${f.ctis.fixture ? " (test fixture, not live data)" : ""}.`,
        ]
      : []),
    ...(f.isrctn
      ? [
          `ISRCTN registry, www.isrctn.com (study metadata). Obtained from the ISRCTN registry: ${fmt(f.isrctn.retrievedAt)}${f.isrctn.fixture ? " (test fixture, not live data)" : ""}.`,
        ]
      : []),
    ...(f.drks
      ? [
          `DRKS, the German Clinical Trials Register (drks.de, run by BfArM). Data obtained from DRKS: ${fmt(f.drks.retrievedAt)}${f.drks.fixture ? " (test fixture, not live data)" : ""}. Entries registered or updated from 2025 are licensed CC BY 4.0; titles of older entries are not shown (they may be subject to copyright).`,
        ]
      : []),
  ];
}

/** The whole search as the page shows it: registries, grouping, ROR matching, OpenAlex paper counts. */
export async function runSiteSearch(
  q: SiteQuery,
  opts: { refresh?: boolean } = {},
): Promise<{
  fetched: RegistriesFetch;
  result: SiteResult;
  ror: RorInfo;
  papers: PapersInfo;
  wikidata: WikidataInfo;
  recentFrom: number;
  toYear: number;
  topic: { def: TopicDef; before: number } | null;
}> {
  const toYear = new Date().getUTCFullYear();
  const recentFrom = toYear - 4;
  let topic: { def: TopicDef; before: number } | null = null;
  let match: ((title: string) => string[]) | null = null;
  if (q.topic) {
    const def = siteTopicList().find((t) => t.id === q.topic);
    if (!def) throw new SiteQueryError("Unknown topic.");
    match = topicMatcher([def]);
    topic = { def, before: 0 };
  }
  const all = await searchRegistries(q, opts);
  // A topic keeps the studies whose title is about it; the registries' own results stay cached as they are.
  const fetched = match ? { ...all, studies: all.studies.filter((st) => match(st.title).length > 0) } : all;
  if (topic) topic.before = all.studies.length;
  const { result: grouped, ror } = await withRor(aggregateSites(fetched.studies, q.countries, recentFrom, siteAliases()), recentFrom);
  const [{ result: withP, papers }, { result: withW, wikidata }] = await Promise.all([withPapers(grouped, q.condition, recentFrom, toYear), withWikidata(grouped)]);
  // Both add to the same rows: take paper counts from one and Wikidata facts from the other.
  const facts = new Map(withW.sites.map((s) => [s.key, s.wikidata]));
  const result = { ...withP, sites: withP.sites.map((s) => (facts.get(s.key) ? { ...s, wikidata: facts.get(s.key) } : s)) };
  return { fetched, result, ror, papers, wikidata, recentFrom, toYear, topic };
}

/**
 * The search's rows as `runSiteSearch` groups them (same registries, topic, grouping and ROR merges, so the same row
 * keys and counts) without paper counts and Wikidata facts, which a study list does not need: opening a count's
 * studies then waits only for cached answers.
 */
export async function runSiteStudies(q: SiteQuery): Promise<{ fetched: RegistriesFetch; result: SiteResult; recentFrom: number }> {
  const recentFrom = new Date().getUTCFullYear() - 4;
  const match = q.topic ? topicMatcher(siteTopicList().filter((t) => t.id === q.topic)) : null;
  if (q.topic && !siteTopicList().some((t) => t.id === q.topic)) throw new SiteQueryError("Unknown topic.");
  const all = await searchRegistries(q, {});
  const fetched = match ? { ...all, studies: all.studies.filter((st) => match(st.title).length > 0) } : all;
  const { result } = await withRor(aggregateSites(fetched.studies, q.countries, recentFrom, siteAliases()), recentFrom);
  return { fetched, result, recentFrom };
}

/** Kept once per server (see shared.ts). */
const mem = shared("site-intel", () => ({
  aliasCache: null as { at: number; lookup: AliasLookup } | null,
}));
/** The alias list (content/sites/aliases.yaml), read again at most once a minute so edits show without a restart in development. */
export function siteAliases(): AliasLookup {
  if (!mem.aliasCache || Date.now() - mem.aliasCache.at > 60_000) mem.aliasCache = { at: Date.now(), lookup: aliasIndex(loadSiteAliases(undefined, process.env.SITE_ALIASES_FILE || undefined).institutions) };
  return mem.aliasCache.lookup;
}

/** Every topic from content/sites/topics.yaml, with its group. */
export function siteTopicGroups() {
  return loadSiteTopics().groups;
}
export function siteTopicList(): TopicDef[] {
  return siteTopicGroups().flatMap((g) => g.topics);
}

