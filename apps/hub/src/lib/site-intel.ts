import "server-only";
import { CtgovError, searchStudies, type CtFetch } from "./ctgov";
import { CtisError, searchCtis, type CtisFetch } from "./ctis";
import { allNamesOf, learnNames } from "./learned-names";
import { DrksError, DrksLoading, searchDrks, type DrksFetch } from "./drks";
import { IsrctnError, searchIsrctn, type IsrctnFetch } from "./isrctn";
import { withPapers, type PapersInfo } from "./openalex";
import { withRor, type RorInfo } from "./ror";
import { withWikidata, type WikidataInfo } from "./wikidata";
import { loadSiteAliases, loadSiteTopics } from "@demo-hub/content";
import { aggregateSites, aliasIndex, type AliasLookup, SiteQueryError, topicMatcher, type TopicDef, COUNTRY_GROUPS, mergeStudies, ctgovSyntax, namesOf, REGISTRIES, type RegStudy, type Registry, type SiteQuery, type SiteResult } from "./site-intel-model";
import { joinWork, NAMES_STEP, namesFound, nf, over, plan, say, sharedWork, some, step, testPause, type Planned, type Track } from "./progress";
import { KEPT_MS, keepSearch, keptSearch } from "./search-store";
import { packSites, unpackSites } from "./site-pack";
import { forgetLargeSearches, forgetReads, onLargeSearch, readOnce, searching, shared, trimCache, releaseCopies } from "./shared";

/** EU and EEA countries: the only ones CTIS covers. */
const EEA = new Set(COUNTRY_GROUPS[0].countries);

/** The steps of a search as its waiting screen lists them: what a stored result already has, and what each page adds. */
const REGISTRY_STEPS: Planned[] = [
  { id: "ctgov", label: "ClinicalTrials.gov", weight: 3 },
  { id: "ctis", label: "EU trials (CTIS)", weight: 3 },
  { id: "isrctn", label: "ISRCTN" },
  { id: "drks", label: "German register (DRKS)" },
  { id: "join", label: "Joining the four registries" },
  { id: "sites", label: "Grouping the study sites into institutions" },
  { id: "ror", label: "Recognising the hospitals (ROR)", weight: 3 },
];
const COUNT_STEPS: Planned[] = [
  { id: "papers", label: "Counting each hospital's real-world papers (OpenAlex)", weight: 2 },
  { id: "facts", label: "Looking up hospital types and beds (Wikidata)" },
];
export const PARTNERS_STEP: Planned = { id: "partners", label: "Marking our partners and preparing the page" };
export const SEARCH_STEPS = [NAMES_STEP, ...REGISTRY_STEPS, ...COUNT_STEPS, PARTNERS_STEP];

/** The search with all names of its disease: the team's list (content/sites/epidemiology.yaml), common short forms, and those Claude gathered. */
export const allNames = (q: SiteQuery): SiteQuery => ({ ...q, names: ctgovSyntax(q.condition) ? [q.condition] : allNamesOf(q.condition) });
/** The first step of a search: every name of its disease, asked of Claude when nobody has searched it yet. */
export async function findNames(condition: string) {
  plan([NAMES_STEP]);
  await step("names", "asking Claude for every name of the disease", () => learnNames(condition), () => namesFound(ctgovSyntax(condition) ? [condition] : allNamesOf(condition)));
}

/** What a registry's own reading said, without its studies: they stand in the joined list, each once. */
type Read<T> = Omit<T, "studies"> & { found: number; /** Some titles may not be shown (DRKS). */ hiddenTitles?: true };
const readOf = <T extends { studies: RegStudy[] }>({ studies, ...rest }: T): Read<T> => ({ ...rest, found: studies.length, ...(studies.some((s) => s.titleHidden) ? { hiddenTitles: true as const } : {}) });
export interface RegistriesFetch {
  studies: RegStudy[];
  ctgov?: Read<CtFetch>;
  ctis?: Read<CtisFetch>;
  isrctn?: Read<IsrctnFetch>;
  drks?: Read<DrksFetch>;
  /** Why a registry was not searched, or why it failed. */
  notes: { registry: Registry; kind: "skipped" | "error" | "partial"; message: string }[];
  /** Studies found in more than one registry (matched by a registry number one of them records). */
  inSeveral: number;
  retrievedAt: string;
}

/** Searches the four registries in parallel; one failing does not hide the others' results. */
export async function searchRegistries(q: SiteQuery, opts: { refresh?: boolean } = {}): Promise<RegistriesFetch> {
  const notes: RegistriesFetch["notes"] = [];
  let useCtis = true;
  if (q.types.length === 1 && q.types[0] === "OBSERVATIONAL") {
    useCtis = false;
    notes.push({ registry: "ctis", kind: "skipped", message: "CTIS was not searched: it holds interventional trials of medicines only, and only observational studies were asked for." });
  } else if (q.countries.length && !q.countries.some((c) => EEA.has(c))) {
    useCtis = false;
    notes.push({ registry: "ctis", kind: "skipped", message: "CTIS was not searched: it covers trials in the EU and EEA, and none of the selected countries is there." });
  }
  const [ctgov, ctis, isrctn, drks] = await Promise.allSettled([
    step("ctgov", "asking for trials that name the disease", () => searchStudies(q, opts), (v) => `${nf(v.studies.length)} studies${v.setAside ? `; ${nf(v.setAside)} left out, about something else` : ""}`),
    useCtis
      ? step("ctis", "asking by every name", () => searchCtis(q, opts), (v) => `${nf(v.studies.length)} trials${v.failed ? `; ${nf(v.failed)} records could not be read yet` : ""}`)
      : (over("ctis", q.types.length === 1 ? "not searched: it has no observational studies" : "not searched: none of the countries is in the EU or EEA", "skipped"), Promise.resolve(undefined)),
    step("isrctn", "asking the registry", () => testPause(q.condition).then(() => searchIsrctn(q, opts)), (v) => `${some(v.studies.length, "study", "studies")}`),
    step("drks", "comparing every study of the hub's daily copy", () => searchDrks(q, opts), (v) => `${some(v.studies.length, "study", "studies")}, of ${nf(v.records)} compared`),
  ]);
  say("join", "matching their study numbers");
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
  const merged = mergeStudies(g?.studies ?? [], c?.studies ?? [], i?.studies ?? [], d?.studies ?? []);
  over("join", `${some(merged.length, "study", "studies")}, each counted once; ${nf(merged.filter((s) => s.registries.length > 1).length)} are in more than one registry`);
  return {
    studies: merged,
    ctgov: g && readOf(g),
    ctis: c && readOf(c),
    isrctn: i && readOf(i),
    drks: d && readOf(d),
    notes,
    inSeveral: merged.filter((s) => s.registries.length > 1).length,
    retrievedAt: new Date().toISOString(),
  };
}

/** Why a result is not complete: a registry that failed or was not fully read. Nothing may be reported as gone from such a result. */
export function incompleteReads(f: RegistriesFetch): string[] {
  return f.notes.filter((n) => n.kind !== "skipped").map((n) => (n.kind === "error" ? `${REGISTRIES[n.registry].label}: ${n.message}` : n.message));
}

/** The registries behind `incompleteReads`. */
export const unreadRegistries = (f: RegistriesFetch): Registry[] => [...new Set(f.notes.filter((n) => n.kind !== "skipped").map((n) => n.registry))];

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
  /** All names of the disease that were looked for. */
  names: string[];
  topic: { def: TopicDef; before: number } | null;
}> {
  const toYear = new Date().getUTCFullYear();
  const search = groupedSearch(q, opts);
  plan(COUNT_STEPS);
  const { fetched, result: grouped, ror, recentFrom, topic } = await search;
  const names = namesOf(allNames(q));
  const [{ result: withP, papers }, { result: withW, wikidata }] = await Promise.all([
    step("papers", `the last five years, ${some(Math.min(200, grouped.sites.filter((s) => s.ror).length), "hospital", "hospitals")}`, () => withPapers(grouped, names, recentFrom, toYear), ({ papers: p }) => (p.error ? { state: "failed", note: p.error } : `counted for ${some(p.counted, "hospital", "hospitals")}`)),
    step("facts", "asking for the recognised hospitals", () => withWikidata(grouped), ({ wikidata: w }) => (w.error ? { state: "failed", note: w.error } : `found for ${some(w.matched, "hospital", "hospitals")}`)),
  ]);
  // Both add to the same rows: take paper counts from one and Wikidata facts from the other.
  const facts = new Map(withW.sites.map((s) => [s.key, s.wikidata]));
  const result = { ...withP, sites: withP.sites.map((s) => (facts.get(s.key) ? { ...s, wikidata: facts.get(s.key) } : s)) };
  return { fetched, result, ror, papers, wikidata, recentFrom, toYear, names, topic };
}

/**
 * The search's rows as `runSiteSearch` groups them (so the same row keys and counts) without paper counts and Wikidata
 * facts, which a study list does not need: opening a count's studies then waits only for cached answers.
 */
export async function runSiteStudies(q: SiteQuery): Promise<{ fetched: RegistriesFetch; result: SiteResult; recentFrom: number }> {
  return groupedSearch(q);
}

interface Grouped {
  fetched: RegistriesFetch;
  result: SiteResult;
  ror: RorInfo;
  recentFrom: number;
  topic: { def: TopicDef; before: number } | null;
  /** When its registries were read. */
  at: number;
}
/** A result that lacks a registry, a part of one or the hospital list is looked at again sooner. */
const GROUPED_PART_MS = 5 * 60 * 1000;
/** How much the stored results may weigh together (site and study records); the newest always stays. */
const GROUPED_WEIGHT = 40_000;
const groups = shared("site-intel.grouped", () => new Map<string, { /** Current for twelve hours from its reading. */ until: number; /** Something is missing: when to ask for it again. */ again: number; weight: number; value: Promise<Grouped>; track: Track }>());

onLargeSearch("grouped", () => groups.forEach((g, k) => g.weight > GROUPED_WEIGHT / 2 && groups.delete(k)));

/**
 * The studies of a search grouped into institutions, made once: the page, every count opened on it, the details beside the
 * map and the CSVs all read the same result. Until 25 December 2026 each made it again, several at once after a search, which
 * took up to 13 s a click and, for five countries with the United States, more memory than the server has. Read-only.
 */
function groupedSearch(typed: SiteQuery, opts: { refresh?: boolean } = {}): Promise<Grouped> {
  const q = allNames(typed);
  // The names, not the one typed: "FNAIT" and its full name share one result.
  const key = JSON.stringify([namesOf(q).map((n) => n.toLowerCase()), q.terms, [...q.countries].sort(), [...q.types].sort(), q.status, q.since, q.topic]);
  const hit = groups.get(key);
  if (hit && !opts.refresh && Date.now() < hit.until) {
    joinWork(hit.track);
    if (Date.now() < hit.again) return hit.value;
    hit.again = Date.now() + GROUPED_PART_MS;
    return hit.value.then(async (was) => ((await stillMissing(q, was)) ? was : makeGrouped(key, q, {})));
  }
  return makeGrouped(key, q, opts);
}

function makeGrouped(key: string, q: SiteQuery, opts: { refresh?: boolean }): Promise<Grouped> {
  releaseCopies();
  forgetLargeSearches();
  let kept = false;
  const { value, track } = sharedWork(async () => {
    const before = opts.refresh ? null : await keptSearch("sites", key);
    const was = before && unpackSites<Grouped>(before.items);
    if (!was) return searching(group(q, opts));
    kept = true;
    plan(REGISTRY_STEPS);
    for (const s of REGISTRY_STEPS) over(s.id, `read at ${new Date(was.at).toISOString().slice(11, 16)} UTC, still current`);
    return was;
  });
  if (process.env.CTGOV_FIXTURE) return value;
  const mine = { until: Date.now() + KEPT_MS, again: Infinity, weight: 0, value, track };
  groups.delete(key);
  groups.set(key, mine);
  value.then(
    (v) => {
      mine.weight = v.fetched.studies.length * 10 + v.result.sites.reduce((n, s) => n + 5 + s.studies.length, 0);
      mine.until = v.at + KEPT_MS;
      if (incompleteReads(v.fetched).length || !v.ror.list || v.ror.missing) mine.again = kept ? 0 : Date.now() + GROUPED_PART_MS;
      trimCache(groups, (g) => g.weight, GROUPED_WEIGHT);
      if (kept) return;
      // The registries' own answers of a large search stand in the joined list: a second copy is room its papers need.
      forgetReads(["ctgov", "ctis"]);
      void keepSearch("sites", key, v.at, () => packSites(v));
    },
    () => groups.get(key) === mine && groups.delete(key),
  );
  return value;
}

/** Nobody waits longer than this for a registry that was down. */
const ASK_AGAIN_MS = 3_000;
/**
 * Whether a result would be the same if it were made again: only registries that were down are missing, and they still are. They
 * alone are asked. Grouping everything anew every five minutes while one registry is down (ISRCTN, for weeks in December 2026)
 * took the server as long as the search itself.
 */
async function stillMissing(q: SiteQuery, was: Grouped): Promise<boolean> {
  const missing = was.fetched.notes.filter((n) => n.kind !== "skipped");
  if (!was.ror.list || was.ror.missing || missing.some((n) => n.kind !== "error")) return false;
  const ask: Record<Registry, () => Promise<unknown>> = { ctgov: () => searchStudies(q), ctis: () => searchCtis(q), isrctn: () => searchIsrctn(q), drks: () => searchDrks(q) };
  const late = new Promise<false>((r) => setTimeout(r, ASK_AGAIN_MS, false));
  const answers = await Promise.all(missing.map((n) => Promise.race([ask[n.registry]().then(() => true, () => false), late])));
  return !answers.some(Boolean);
}

async function group(q: SiteQuery, opts: { refresh?: boolean }): Promise<Grouped> {
  const recentFrom = new Date().getUTCFullYear() - 4;
  const def = q.topic ? siteTopicList().find((t) => t.id === q.topic) : undefined;
  if (q.topic && !def) throw new SiteQueryError("Unknown topic.");
  plan(REGISTRY_STEPS);
  const all = await searchRegistries(q, opts);
  // A topic keeps the studies whose title is about it; the registries' own results stay cached as they are.
  const match = def ? topicMatcher([def]) : null;
  const fetched = match ? { ...all, studies: all.studies.filter((st) => match(st.title).length > 0) } : all;
  say("sites", "one row per hospital, whatever the spelling");
  const rows = aggregateSites(fetched.studies, q.countries, recentFrom, siteAliases());
  over("sites", `${some(rows.sites.length, "institution", "institutions")}`);
  const { result, ror } = await step("ror", "comparing with the list of the world's hospitals", () => withRor(rows, recentFrom), ({ ror: r }) => (r.error ? { state: "failed", note: r.error } : `${nf(r.matched)} recognised; ${nf(r.combined)} double rows joined`));
  return { fetched, result, ror, recentFrom, topic: def ? { def, before: all.studies.length } : null, at: Date.now() };
}

/** The alias list (content/sites/aliases.yaml). */
export function siteAliases(): AliasLookup {
  return readOnce("aliases", () => aliasIndex(loadSiteAliases(undefined, process.env.SITE_ALIASES_FILE || undefined).institutions));
}

/** Every topic from content/sites/topics.yaml, with its group. */
export function siteTopicGroups() {
  return readOnce("topics", () => loadSiteTopics().groups);
}
export function siteTopicList(): TopicDef[] {
  return siteTopicGroups().flatMap((g) => g.topics);
}

