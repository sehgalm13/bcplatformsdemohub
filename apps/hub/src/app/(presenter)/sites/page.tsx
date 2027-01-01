import { enterStudy, keepSearch, siteHref, studyHere } from "@/lib/study-place";
import { firstSearch, institutionKey, queryIn, sameSearch, searchOf } from "@/lib/study-search-model";
import { siteKey } from "@/lib/feasibility-public";
import { KeepForm, KeptMark } from "@/components/sites/KeepForm";
import { StudyField } from "@/components/sites/StudyField";
import { plan, step, stepsAhead, tracked } from "@/lib/progress";
import Link from "next/link";
import { Fragment, Suspense, ViewTransition, type ReactNode } from "react";
import { STUDY_CAP } from "@/lib/ctgov";
import { CTIS_CAP } from "@/lib/ctis";
import { ISRCTN_CAP } from "@/lib/isrctn";
import { PARTNERS_STEP, runSiteSearch, SEARCH_STEPS, siteTopicGroups, sourceLines, type RegistriesFetch } from "@/lib/site-intel";
import { PAPERS_TOP } from "@/lib/openalex";
import { RANK_STEP, rankHospitals, sharedWords, whyOf, type Ranking } from "@/lib/ranking";
import { RankWhy } from "@/components/sites/RankWhy";
import type { RorInfo } from "@/lib/ror";
import type { PapersInfo } from "@/lib/openalex";
import { RegionButtons, ShowOnMap, SiteAtlas } from "@/components/sites/SiteAtlas";
import { askedRegion, atlasItems, REGIONS, siteRegions, strongestMark, type Region } from "@/lib/site-map-model";
import { db } from "@/lib/db";
import { addToShortlist } from "./shortlists/actions";
import { RwdMode } from "./RwdMode";
import { ModeTabs, rwdCat, SiShell, rwdSearched } from "./SiShell";
import { loadPartnerIndex } from "@/lib/partner-network";
import { onLists, siteMarks, type PartnerIndex } from "@/lib/partner-match-model";
import { PartnerBadges } from "@/components/partners/PartnerBadges";
import { getContent } from "@/lib/content";
import { currentPresenter, requirePresenter } from "@/lib/session";
import {
  ALL_COUNTRIES,
  ctgovSearchUrl,
  EU27,
  openalexWorksUrl,
  parseSiteQuery,
  shortlistKey,
  filterSites,
  pageOf,
  parseSiteTableFilter,
  peopleKind,
  STUDY_DESIGNS,
  tableFilterActive,
  sponsorRows,
  linkedPapers,
  studyRows,
  type Site,
  type SponsorRow,
  type StudyRow,
  siteTopicsByGroup,
  topicMatcher,
  type TopicDef,
  REGISTRIES,
  REGISTRY_ORDER,
  RWE_TERMS,
  SiteQueryError,
  studyRefLinks,
  STUDY_WHICH,
  type StudyWhich,
  SORTS,
  sortSites,
  STATUS_SETS,
  type SiteQuery,
  shownTitle,
  type SiteResult,
  type SiteSort,
} from "@/lib/site-intel-model";
import { SearchBox, searchSummary } from "@/components/sites/SearchBox";
import { ViewTabs } from "@/components/sites/ViewTabs";
import { CountryField } from "@/components/sites/CountryField";
import { isTicked } from "@/lib/tick-model";
import { SubmitButton } from "@/components/sites/SubmitButton";
import { DiseaseOverview } from "@/components/sites/DiseaseOverview";
import { Info, InfoTip } from "@/components/sites/Info";
import { TickAll } from "@/components/sites/TickAll";
import { KeptTicks } from "@/components/sites/KeptTicks";
import { FormMenu, SoftForm } from "@/components/sites/SoftForm";
import { StudyCount } from "@/components/sites/StudyCount";
import { StudyLinks } from "@/components/sites/StudyLinks";
import { EpiMode } from "./EpiMode";
import { StudiesMode } from "./StudiesMode";
import { EXPERT_KEYS, ExpertsLoading, ExpertsView } from "./ExpertsView";
import { PublicationsLoading, PublicationsView } from "./PublicationsView";
import { chosenNames, DATABASES, papersBySite, PUBLICATION_YEARS, withTrialSites, type SitePapers } from "@/lib/publications-model";
import { PublicationsError, runPublications, type Publications } from "@/lib/publications";

export const dynamic = "force-dynamic";
/** Seconds the browser keeps a view it has shown, so going back to it is immediate. A new search, "Read again now" and every saved change load afresh. */
export const unstable_dynamicStaleTime = 300;

const inWords = (l: string[]) => (l.length < 2 ? l.join("") : `${l.slice(0, -1).join(", ")} and ${l[l.length - 1]}`);
const DATABASE_NAMES = Object.values(DATABASES);
/** Every search runs all of them: nobody has to choose. */
const ALL_SOURCES = inWords([...REGISTRY_ORDER.map((x) => REGISTRIES[x].label), ...DATABASE_NAMES]);

/** Institutions on the map (in table order). */
const MAP_TOP = 1000;
/** Rows shown on the page; the CSV has every site. */
const SHOWN = 150;
const nf = (n: number) => n.toLocaleString("en-GB");
/** Rows per page of the institutions table. */
const PAGE = SHOWN;
/** Query parameters of the hospitals' filter, order and view (not the search): kept when the search is edited. */
const TABLE_KEYS = ["view", "region", "partners", "find", "country", "recruiting", "design", "sort", ...EXPERT_KEYS];

type Params = Record<string, string | string[] | undefined>;
/** The orders of the hospitals; "match" only for a feasibility study. */
type Order = SiteSort | "match";

function withParams(base: Params, change: Params): string {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries({ ...base, ...change })) {
    if (v === undefined || k === "refresh" || k === "registries") continue; // "registries": links from before every search ran all of them
    for (const x of Array.isArray(v) ? v : [v]) if (x !== "") p.append(k, x);
  }
  return p.toString();
}

/** What the search is, behind the page's "i". */
const INTRO = (
  <p>
    Candidate sites and data holders for an RWE study. Real public data: not synthetic, not the BC Platforms partner network. Internal only.
  </p>
);

/** The disease epidemiology mode's title bar: statistics, not sites. */
const INTRO_EPI = <p>How common a disease is: official prevalence and incidence statistics for the chosen countries. Real public data, no patient data. Internal only.</p>;

/** The published studies mode's title bar. */
const INTRO_STUDIES = <p>What published studies say about how common a disease is, from PubMed and PubMed Central. Real publications, no patient data. Internal only.</p>;

export default async function SiteIntelligencePage({ searchParams }: { searchParams: Promise<Params> }) {
  const username = await requirePresenter();
  const given = await searchParams;
  // For a feasibility study the same pages carry its steps, start from its protocol and keep what is ticked as its candidates.
  const study = await enterStudy(given.study);
  const sp: Params = study || !given.study ? given : { ...given, study: undefined };
  const conditions = getContent().synthetic.indications.map((i) => i.name);
  if (sp.mode === "epi")
    return (
      <SiShell sp={sp} mode="epi" name="Disease epidemiology" intro={INTRO_EPI} testid="si-band">
        <EpiMode sp={sp} />
      </SiShell>
    );
  if (sp.mode === "studies")
    return (
      <SiShell sp={sp} mode="studies" name="Published studies" intro={INTRO_STUDIES} testid="si-band">
        <StudiesMode sp={sp} />
      </SiShell>
    );
  if (sp.mode === "rwd")
    return (
      <ViewTransition key={`${rwdCat(sp)}|${sp.view ?? ""}`} {...PAGE_MOVE}>
        <SiShell sp={sp} mode="rwd" cat={rwdCat(sp)} name="Real-world data sources" intro={INTRO} testid="si-band" start={!rwdSearched(sp)}>
          <RwdMode sp={sp} conditions={conditions} isAdmin={!!(await currentPresenter())?.isAdmin} />
        </SiShell>
      </ViewTransition>
    );
  // What the form of a study starts from: its own search, else the protocol's disease and countries.
  const from = study && !sp.condition ? queryIn(firstSearch(study, study.last?.params ?? null)) : null;
  // For a study whose protocol was read, the hospitals come in the order to ask them.
  const usual = study?.question ? "match" : "studies";
  const sort: Order = typeof sp.sort === "string" && (sp.sort in SORTS || sp.sort === usual) ? (sp.sort as Order) : usual;
  const recentFrom = new Date().getUTCFullYear() - 4;

  let q: SiteQuery | null = null;
  let error: string | null = null;
  let fetched: RegistriesFetch | null = null;
  let result: SiteResult | null = null;
  let ror: RorInfo | null = null;
  let papers: PapersInfo | null = null;
  let topic: { def: TopicDef; before: number } | null = null;
  let names: string[] = [];
  let partnerIdx: PartnerIndex | null = null;
  let ranking: Ranking | string | null = null;
  const topicGroups = siteTopicGroups();
  try {
    q = parseSiteQuery(sp);
    if (q) {
      const query = q;
      // The waiting screen follows the search step by step (`/sites/progress`).
      ({ fetched, result, ror, papers, topic, names } = await tracked(sp, async () => {
        const search = runSiteSearch(query, { refresh: sp.refresh === "1" });
        // After the search, not beside it: together they are more than the server's memory for a large one.
        plan(study?.question ? [RANK_STEP, PARTNERS_STEP] : [PARTNERS_STEP]);
        const found = await search;
        if (study?.question)
          ranking = await step("rank", "comparing them", () => rankHospitals(query, found.result.sites, study).catch((e: unknown) => (e instanceof Error ? e.message : String(e))), (x) => (typeof x === "string" ? { state: "failed", note: x } : `${nf(x.compared)} studies compared`));
        partnerIdx = await step("partners", "comparing with our partner lists", () => loadPartnerIndex(), (p) => (p ? "ready" : "no partner lists uploaded"));
        return found;
      }));
    }
  } catch (e) {
    if (e instanceof SiteQueryError) error = e.message;
    else throw e;
  }
  if (study && !study.sample && q && fetched) {
    // The first search of a study is its own; it is kept as a dated run each time it was read anew.
    const [mine, readAt] = [searchOf(q), fetched.retrievedAt];
    if (!study.search) {
      await db.feasibilityStudy.update({ where: { id: study.id }, data: { search: mine, condition: q.condition, countries: q.countries } });
      study.search = mine;
    }
    if (sameSearch(study.search, mine)) keepSearch(study.id, study.search, username, { readAt, after: runPublications(q, chosenNames(sp.names)) });
  }
  const shortlists = q ? await db.siteShortlist.findMany({ orderBy: { updatedAt: "desc" }, select: { id: true, name: true }, take: 50 }) : [];
  const onShortlists = new Map<string, { id: string; name: string }[]>();
  if (result) {
    const keys = result.sites.map(shortlistKey);
    const entries = await db.siteShortlistEntry.findMany({ where: { siteKey: { in: keys } }, select: { siteKey: true, shortlist: { select: { id: true, name: true } } } });
    for (const e of entries) onShortlists.set(e.siteKey, [...(onShortlists.get(e.siteKey) ?? []), e.shortlist]);
  }
  const chosen = new Set(q?.countries ?? from?.countries ?? (Array.isArray(sp.countries) ? sp.countries : sp.countries ? [sp.countries] : ["Germany"]));
  const types = new Set((q ?? from)?.types ?? []);
  const cond = (q ?? from)?.condition ?? (typeof sp.condition === "string" ? sp.condition : "");

  // Beside the button of an empty search: what it searches, how to use it, and what to know before using the result.
  const start = (
    <Info title="About this search" testid="si-howto">
      <div data-testid="si-band">{INTRO}</div>
      <p data-testid="si-what">Searches {ALL_SOURCES}.</p>
      <p>Results are kept for 12 hours; &quot;Read again now&quot;, on the results, reads the registries afresh.</p>
      <h3>How to use it</h3>
      <ol>
        <li>Enter the condition of the RWE study and tick the countries in scope.</li>
        <li>Narrow by study type, status or start year if needed (observational studies show RWE experience).</li>
        <li>Read the ranked institutions, open their studies in the registry, and download the CSV for the team.</li>
      </ol>
      <h3>Read before using the list</h3>
      <Limits />
    </Info>
  );
  const form = (
      <form className="si-form sx-form" method="get" action="/sites" data-testid="si-form" data-follow="" data-steps={stepsAhead(study?.question ? [...SEARCH_STEPS.filter((x) => x !== PARTNERS_STEP), RANK_STEP, PARTNERS_STEP] : SEARCH_STEPS)} key={withParams(sp, {})}>
        <StudyField />
        <div className="sx-form-first">
          <label className="sx-disease">
            Condition
            <input name="condition" required minLength={3} maxLength={120} defaultValue={cond} list="si-conditions" placeholder="e.g. non-small cell lung cancer" />
            <datalist id="si-conditions">
              {conditions.map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
          </label>
          <label>
            Other terms <span className="muted small">(optional)</span>
            <input name="terms" maxLength={120} defaultValue={(q ?? from)?.terms ?? ""} placeholder="e.g. EGFR, real-world, registry" />
          </label>
        </div>
        <CountryField chosen={chosen} testid="si-countries" />
        <div className="sx-form-row">
          <fieldset className="si-types" data-testid="si-types" data-need="study type">
            <legend>
              Study type <InfoTip text="Study type, study status, start year and topic narrow the registered studies. Papers are found for every type and can be narrowed in the Publications view." />
            </legend>
            <label className="chip">
              <input type="checkbox" name="types" value="OBSERVATIONAL" defaultChecked={isTicked(types, "OBSERVATIONAL")} /> Observational
            </label>
            <label className="chip">
              <input type="checkbox" name="types" value="INTERVENTIONAL" defaultChecked={isTicked(types, "INTERVENTIONAL")} /> Interventional
            </label>
          </fieldset>
          <label>
            Study status
            <select name="status" defaultValue={(q ?? from)?.status ?? "any"}>
              {Object.entries(STATUS_SETS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v.label}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span>
              Started in or after
              {study && (
                <InfoTip
                  title="When the registered studies started"
                  text={`Usually left empty: older trials show a hospital's experience too. This is not the period the patients' data come from${study.period ? ` ("${study.period}" in the criteria)` : ""}; that is checked for each data source on the study's Candidates page.`}
                />
              )}
            </span>
            <input name="since" type="number" min={1990} max={2100} defaultValue={(q ?? from)?.since ?? ""} placeholder="any year" />
          </label>
          <label className="si-topic-pick">
            <span>
              Topic <span className="muted small">(optional)</span>
              <InfoTip text="Keeps only studies with the topic in their title. Topics and their keywords are in content/sites/topics.yaml." />
            </span>
            <select name="topic" defaultValue={(q ?? from)?.topic ?? (typeof sp.topic === "string" ? sp.topic : "")} data-testid="si-topic">
              <option value="">Any topic</option>
              {topicGroups.map((g) => (
                <optgroup key={g.label} label={g.label}>
                  {g.topics.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.label}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </label>
        </div>
        <div className="si-actions">
          {TABLE_KEYS.filter((k) => k !== "find" && k !== "country" && k !== "region" && typeof sp[k] === "string" && sp[k]).map((k) => (
            <input key={k} type="hidden" name={k} value={sp[k] as string} />
          ))}
          <SubmitButton label="Find sites" hint={"Searching; large searches can take up to a minute."} />
          {result ? null : start}
        </div>
      </form>
  );

  if (!(q && fetched && result && ror && papers))
    return (
      <SiShell sp={sp} mode="registries" start>
        <section className="sx-panel sx-start">
          <h1>Which hospitals have studied this disease?</h1>
          {from && !study?.search && !study?.last && <p className="small muted" data-testid="fk-filled">{study?.startSearch ? "Filled in from the saved search this study was planned from." : "Filled in from the protocol: check the disease and the countries."}</p>}
          {error && (
            <p className="issue-error" role="alert" data-testid="si-error">
              {error}
            </p>
          )}
          {form}
        </section>
      </SiShell>
    );
  return (
    <Results
      q={q}
      sp={sp}
      form={form}
      sort={sort}
      fetched={fetched}
      r={result}
      ror={ror}
      papers={papers}
            names={names}
      recentFrom={recentFrom}
      shortlists={shortlists}
      onShortlists={onShortlists}
      topic={topic}
      topicGroups={topicGroups}
      partnerIdx={partnerIdx}
      ranking={ranking}
    />
  );
}

/** The form around the hospitals' table: its ticked rows go on a shortlist, or become candidates of the study the search works for. */
function Rows({ study, search, scope, rows, shortlists, error, children }: { study: string | null; search: string; scope: string; rows: string; shortlists: { id: string; name: string }[]; error?: string; children: ReactNode }) {
  if (studyHere())
    return study ? (
      <KeepForm study={study} search={search} name="site" scope={`${study}|${scope}`} rows={rows} testId="si-shortlist-form">
        {children}
      </KeepForm>
    ) : (
      <>{children}</>
    );
  return (
    <form action={addToShortlist} data-testid="si-shortlist-form">
      <input type="hidden" name="search" value={search} />
      <div className="si-add-bar">
        <span className="small">Add to</span>
        <select name="shortlist" defaultValue={shortlists[0]?.id ?? "new"} aria-label="Shortlist">
          <option value="new">a new shortlist named…</option>
          {shortlists.map((l) => (
            <option key={l.id} value={l.id}>
              {l.name}
            </option>
          ))}
        </select>
        <input name="newName" maxLength={120} placeholder="or name a new shortlist" aria-label="Name of a new shortlist" title="A name here creates a new shortlist" />
        <button type="submit" className="secondary">
          Add to shortlist
        </button>
        <KeptTicks name="site" scope={scope} rows={rows} refused={!!error} />
        {error && <span className="issue-error small">{error}</span>}
      </div>
      {children}
    </form>
  );
}

/** How one view gives way to the next (styles: "Moving between the views" in globals.css). */
const PAGE_MOVE = { enter: "sx-page", exit: "sx-page", default: "none" } as const;
const BODY_MOVE = { "sx-forward": "sx-body-forward", "sx-back": "sx-body-back", default: "sx-body" };

async function Results({
  q,
  sp,
  form,
  sort,
  fetched,
  r,
  ror,
  papers,
  names,
  recentFrom,
  shortlists,
  onShortlists,
  topic,
  topicGroups,
  partnerIdx,
  ranking,
}: {
  q: SiteQuery;
  sp: Params;
  /** The search form, filled with this search. */
  form: ReactNode;
  sort: Order;
  fetched: RegistriesFetch;
  r: SiteResult;
  ror: RorInfo;
  papers: PapersInfo;
  names: string[];
  recentFrom: number;
  shortlists: { id: string; name: string }[];
  onShortlists: Map<string, { id: string; name: string }[]>;
  topic: { def: TopicDef; before: number } | null;
  topicGroups: { label: string; topics: TopicDef[] }[];
  partnerIdx: PartnerIndex | null;
  /** The order to ask the hospitals in, for a feasibility study; why there is none when it failed. */
  ranking: Ranking | string | null;
}) {
  const study = studyHere();
  const ranks = ranking && typeof ranking !== "string" ? ranking : null;
  const usual = study?.question ? "match" : "studies";
  // The publication databases run with every search; the page does not wait for them (they stream in when read).
  const papersRead: Promise<Publications | string> = runPublications(q, chosenNames(sp.names)).catch((e: unknown) => {
    if (!(e instanceof PublicationsError)) console.error("site publications", e);
    return e instanceof Error ? e.message : String(e);
  });
  const sitePapers = papersRead.then((p) => siteCounts(p, r.sites));
  // Ordered by its papers the list has to wait for them; a partial read gives no ranking.
  const cowrote = sort === "cowrote" ? await sitePapers : null;
  const byStudies = sortSites(r.sites, sort === "match" ? "studies" : sort);
  if (sort === "match" && ranks) byStudies.sort((a, b) => ranks.by.get(a.key)!.at - ranks.by.get(b.key)!.at);
  const sorted = cowrote?.by && !cowrote.partial ? byStudies.sort((a, b) => (cowrote.by!.get(b.key)?.n ?? 0) - (cowrote.by!.get(a.key)?.n ?? 0)) : byStudies;
  // BC Platforms' partner lists (Data partners page): internal marks, matched by name and country (and town for members).
  const marks = new Map(sorted.map((s) => [s.key, siteMarks(partnerIdx, s)]));
  const listed = sorted.filter((s) => onLists(marks.get(s.key)!)).length;
  const hinted = sorted.filter((s) => !onLists(marks.get(s.key)!) && marks.get(s.key)!.length > 0).length;
  const onlyPartners = sp.partners === "1" && !!partnerIdx;
  const tf = parseSiteTableFilter(sp);
  // The region of each country is decided once, from all results, so the map, the table and the CSV agree.
  const regions = siteRegions(r.sites);
  const region = askedRegion(sp.region, tf.country, regions);
  const filtering = tableFilterActive(tf) || onlyPartners || region !== "world";
  const view = sp.view === "sponsors" || sp.view === "studies" || sp.view === "publications" || sp.view === "experts" ? sp.view : "map";
  const sites = filterSites(
    sorted.filter((s) => (!onlyPartners || marks.get(s.key)!.length > 0) && (region === "world" || regions.get(s.country) === region)),
    tf,
  );
  const pg = pageOf(sites.length, Number(typeof sp.page === "string" ? sp.page : 1), PAGE);
  // One row per study and per sponsor, only for the views that show them.
  const studyList = view === "studies" || view === "sponsors" ? studyRows(fetched.studies, q.countries) : [];
  const sponsorList = sponsorRows(studyList, r.sites);
  const topics = topicGroups.flatMap((g) => g.topics);
  const matchAll = topicMatcher(topics);
  const topicLabel = new Map(topics.map((t) => [t.id, t.label]));
  const query = withParams(sp, { page: undefined });
  // Every searched country is listed, with 0 where it has no named institution.
  const countryOptions = [
    ...r.byCountry,
    ...q.countries.filter((c) => !r.byCountry.some((x) => x.country === c)).map((country) => ({ country, sites: 0, studies: 0, unnamedRecords: 0 })),
  ];
  const registryCounts = [
    fetched.ctgov && `${nf(fetched.ctgov.studies.length)} ClinicalTrials.gov`,
    fetched.ctis && `${nf(fetched.ctis.studies.length)} CTIS`,
    fetched.isrctn && `${nf(fetched.isrctn.studies.length)} ISRCTN`,
    fetched.drks && `${nf(fetched.drks.studies.length)} DRKS`,
  ].filter(Boolean);
  const href = (change: Params) => siteHref(`/sites?${withParams(sp, { page: undefined, ...change })}`);
  const where = placesOf(r, q);
  const topStudies = Math.max(1, ...r.sites.map((s) => s.studies.length));

  const searchOnly = withParams(Object.fromEntries(Object.entries(sp).filter(([k]) => !TABLE_KEYS.includes(k))), { page: undefined, shortlistError: undefined });
  const search = (
    <SearchBox
      key={searchOnly}
      open={false}
      summary={
        <>
          <h1>{q.condition.charAt(0).toUpperCase() + q.condition.slice(1)}</h1>
          <small>{searchSummary("", q.countries).replace("Any condition · ", "").replace(/^all countries$/, "All countries")}</small>
        </>
      }
      testid="si-searchbox"
    >
      {form}
    </SearchBox>
  );
  const views = (
      <ViewTransition name="sx-tabs" share="sx-tabs" default="none">
        <ViewTabs
          current={view}
          tabs={(
            [
              ["map", "Hospitals"],
              ["studies", "Studies"],
              ["publications", "Publications"],
              ["experts", "KOLs"],
              ["sponsors", "Sponsors"],
            ] as const
          ).map(([id, label]) => ({ id, label, href: href({ view: id === "map" ? undefined : id }) }))}
        />
      </ViewTransition>
  );
  const numbers = (
    <>
      {nf(sorted.filter((s) => s.recruitingHere > 0).length)} recruiting now
      {partnerIdx && (
        <span data-testid="si-partner-kpi">
          , {nf(listed)} on our partner lists
          {hinted > 0 && <> (and {nf(hinted)} with a network&apos;s name in theirs, a hint)</>}
        </span>
      )}
      . From{" "}
      <Link href={href({ view: "studies", page: undefined })} title="Open the studies, one row each with links to their registries">
        <span data-testid="si-studies">{nf(fetched.studies.length)}</span> registered {fetched.studies.length === 1 ? "study" : "studies"}
      </Link>{" "}
      and{" "}
      <span data-testid="si-papers-kpi">
        <Suspense fallback={<span role="status">papers that are still being read</span>}>
          <PapersLink read={papersRead} href={href({ view: "publications", page: undefined })} />
        </Suspense>
      </span>
      .
    </>
  );
  const notes = (
    <>
        <Suspense fallback={null}>
          <PapersFailed read={papersRead} />
        </Suspense>
        {fetched.notes
          .filter((n) => n.kind !== "skipped")
          .map((n) => (
          <p key={n.registry + n.kind} className={`small ${n.kind === "error" ? "issue-error" : "issue-warning"}`} data-testid={`si-note-${n.registry}`}>
            {n.kind === "error" ? (
              <>
                {REGISTRIES[n.registry].label} could not be searched. The results are from the other registries.
                <InfoTip title={`${REGISTRIES[n.registry].label} could not be searched`} text={n.message} />
              </>
            ) : (
              n.message
            )}
          </p>
        ))}
        {fetched.ctgov?.capped && (
          <p className="issue-warning small" data-testid="si-capped">
            ClinicalTrials.gov: only the first {nf(STUDY_CAP)} of {nf(fetched.ctgov.total)} studies were read. Narrow the search (countries, study type, status or start
            year) for a complete list.
          </p>
        )}
        {fetched.ctis?.capped && (
          <p className="issue-warning small" data-testid="si-capped-ctis">
            CTIS: only the latest {nf(CTIS_CAP)} of {nf(fetched.ctis.matched)} trials were read. Narrow the search for a complete list.
          </p>
        )}
        {fetched.isrctn?.capped && (
          <p className="issue-warning small" data-testid="si-capped-isrctn">
            ISRCTN: only {nf(ISRCTN_CAP)} of {nf(fetched.isrctn.total)} studies were read. Narrow the search for a complete list.
          </p>
        )}
        {ror.error && <p className="issue-warning small">{ror.error}</p>}
        {papers.error && <p className="issue-warning small">Real-world papers: {papers.error}</p>}
        {topic && (
          <p className="small" data-testid="si-topic-note">
            <strong>Topic: {topic.def.label}.</strong> {nf(fetched.studies.length)} of the {nf(topic.before)} studies have it in their title.{" "}
            <Link href={href({ topic: undefined })}>Any topic</Link>
          </p>
        )}
    </>
  );
  // One filter for the map and the table, above both.
  const refine = (
        <SoftForm action="/sites" className="sx-panel si-refine sx-filters" testId="si-refine" id="si-filters" usual={{ sort: usual }} key={query /* re-drawn on every change, so a link's filter shows in the fields */}>
          <RegionButtons
            given={region}
            regions={[
              { id: "world", label: "World", n: r.sites.length },
              ...(Object.keys(REGIONS) as Region[]).map((id) => ({ id, label: REGIONS[id], n: r.sites.filter((s) => regions.get(s.country) === id).length })),
            ]}
          />
          {Object.entries(sp).flatMap(([k, v]) =>
            [...TABLE_KEYS, "page", "refresh", "shortlistError"].includes(k) || v === undefined
              ? []
              : (Array.isArray(v) ? v : [v]).map((x, i) => <input key={`${k}${i}`} type="hidden" name={k} value={x} />),
          )}
          <label className="si-refine-find">
            <span className="sr-only">Find</span>
            <input name="find" type="search" maxLength={80} defaultValue={tf.find} placeholder="Name or city" data-testid="si-find" />
          </label>
          {countryOptions.length > 1 && (
            <label>
              <span className="sr-only">Country</span>
              <select name="country" defaultValue={tf.country} data-testid="si-country">
                <option value="">All {countryOptions.length} countries</option>
                {countryOptions.map((c) => (
                  <option key={c.country} value={c.country} disabled={c.sites === 0}>
                    {c.country} ({nf(c.sites)} {c.sites === 1 ? "institution" : "institutions"}, {nf(c.studies)} {c.studies === 1 ? "study" : "studies"})
                  </option>
                ))}
              </select>
            </label>
          )}
          <label className="sx-design" title="Studies whose type the registry does not give are not counted.">
            <span className="sr-only">Study design</span>
            <select name="design" defaultValue={tf.design} data-testid="si-design">
              <option value="">Any design</option>
              {Object.entries(STUDY_DESIGNS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </label>
          <div className="si-refine-checks">
            <label className="chip">
              <input type="checkbox" name="recruiting" value="1" defaultChecked={tf.recruiting} data-testid="si-only-recruiting" /> Only recruiting now
            </label>
            {partnerIdx && (
              <label className="chip">
                <input type="checkbox" name="partners" value="1" defaultChecked={onlyPartners} data-testid="si-only-partners" /> <span className="sx-partner-key" aria-hidden="true" /> Only our partners ({nf(listed + hinted)})
              </label>
            )}
          </div>
          <button type="submit" className="secondary" data-testid="si-refine-apply">
            Apply
          </button>
          {filtering && (
            <Link href={href({ region: undefined, find: undefined, country: undefined, recruiting: undefined, design: undefined, partners: undefined })} prefetch={false} scroll={false} data-testid="si-refine-clear">
              Clear
            </Link>
          )}
        </SoftForm>
  );
  const none = (
          <p key="none" data-testid="si-none">
            {filtering
              ? onlyPartners && !tableFilterActive(tf) && region === "world"
                ? "None of these institutions is on our partner lists."
                : "No institution passes these filters. Clear them to see all."
              : "No named institution in the selected countries for this search."}
          </p>
  );
  // Everything that explains the results, the same behind every view's "i".
  const about = (
    <Info title="About these results" testid="si-about">
      <div data-testid="si-band">{INTRO}</div>
      <Searched fetched={fetched} papers={papersRead} />
      {fetched.notes
        .filter((n) => n.kind === "skipped")
        .map((n) => (
          <p key={n.registry} data-testid={`si-note-${n.registry}`}>
            {n.message}
          </p>
        ))}
      {topic && (
        <p>
          The topic {topic.def.label} is found by {topic.def.keywords.join(", ")} in a study&apos;s title; the counts are for those studies. Real-world papers are counted for the condition, not the topic.
        </p>
      )}
      {!partnerIdx && (
        <p data-testid="si-partner-none">
          No partner lists are uploaded, so no institution is marked as our partner (<Link href="/partners">Data partners</Link>).
        </p>
      )}
      <p>Results are kept for 12 hours; &quot;Read again now&quot; reads the registries again.</p>
      <h3>How these results were built</h3>
      <p className="small" data-testid="si-registry-counts">
        <strong>Registered studies per registry:</strong> {registryCounts.join(" · ")}; {nf(fetched.inSeveral)} in more than one, each counted once.
      </p>
      <p className="small" data-testid="si-named-note">
        <strong>Only studies that name the disease:</strong> a study counts when its title, conditions or keywords name it, in any usual spelling.
        {names.length > 1 && <> Looked for: {names.join(", ")}.</>}
        {(fetched.ctgov?.setAside || fetched.ctis?.setAside) ? (
          <>
            {" "}
            Left out:{" "}
            {[
              fetched.ctgov?.setAside ? `${nf(fetched.ctgov.setAside)} from ClinicalTrials.gov` : "",
              fetched.ctis?.setAside ? `${nf(fetched.ctis.setAside)} from CTIS` : "",
            ]
              .filter(Boolean)
              .join(" and ")}
            , which the registry&apos;s own search returns but which are about something else (for example non-small cell for small cell) or never name it. So the registry&apos;s own website can show a higher
            number.
          </>
        ) : null}
      </p>
      {fetched.drks && fetched.drks.unplaced > 0 && (
        <p className="small" data-testid="si-drks-unplaced">
          DRKS: {nf(fetched.drks.unplaced)} institute {fetched.drks.unplaced === 1 ? "record" : "records"} of multi-country studies left out, because DRKS gives
          the countries of a study, not of each institute.
        </p>
      )}
      {fetched.drks && fetched.drks.studies.some((s) => s.titleHidden) && (
        <p className="small" data-testid="si-drks-titles">
          DRKS titles: entries registered or last updated before 2025 may be subject to copyright (BfArM&apos;s terms), so their titles are not shown; they count
          like any other study and open in DRKS from their number.
        </p>
      )}
      {!ror.error && (
        <p className="small" data-testid="si-ror-note">
          <strong>One hospital, one row:</strong> {nf(ror.matched)} of {nf(ror.rows)} rows recognised as an organisation in ROR, the Research Organization Registry
          {ror.list
            ? ` (${nf(ror.fromList)} by name, city and kind of hospital in its list of ${nf(ror.list.hospitals)} healthcare organisations, read on ${ror.list.readAt.slice(0, 10)})`
            : `. ROR's list of hospitals is being read for the first time, so only the ${nf(ror.checked)} rows with the most studies were checked; search again in a minute`}
          {ror.combined > 0 ? `; ${nf(ror.combined)} ${ror.combined === 1 ? "row" : "rows"} combined because ${ror.combined === 1 ? "it is" : "they are"} the same organisation as another` : ""}
          {ror.missing > 0 ? `; ${nf(ror.missing)} not looked up this time (grouped by spelling only)` : ""}. A doubtful match is not made, so a hospital with an
          unusual spelling can still have a row of its own.
        </p>
      )}
      {r.aliased && (
        <p className="small" data-testid="si-alias-note">
          The team&apos;s alias list combined {nf(r.aliased.spellings)} registry spellings into {nf(r.aliased.rows)}{" "}
          {r.aliased.rows === 1 ? "institution" : "institutions"} (marked &quot;Alias list&quot;). Anyone can add to it: <code>content/sites/aliases.yaml</code>.
        </p>
      )}
      <p className="small">
        Each study counts once per institution, also when several registries list it. &quot;Recruiting now&quot; is the site&apos;s own status on ClinicalTrials.gov;
        CTIS gives the status per country (its site lists are kept for up to a week; &quot;Read again now&quot; reads those older than a day), ISRCTN per study (from its recruitment dates) and DRKS per study, not per site. &quot;Recent&quot; means a start in{" "}
        {recentFrom} or later. Start dates of trials not yet started are planned dates (CTIS: the first start of trial notified, else the estimated recruitment
        start).
      </p>
      {!papers.error && (
        <p className="small" data-testid="si-papers-note">
          <strong>Real-world papers</strong> ({papers.from}–{papers.to}): papers in OpenAlex with &quot;{q.condition}&quot; and one of {RWE_TERMS.join(", ")} in the
          title or abstract, with an author at the institution (OpenAlex links authors to ROR organisations, sub-units included). Counted for{" "}
          {nf(papers.counted)} rows matched to ROR (the {PAPERS_TOP} with the most studies are asked about); &quot;–&quot; means not counted, not zero. Each count opens its papers. Publication experience, not patient numbers.
        </p>
      )}
      {partnerIdx && (
        <p className="small" data-testid="si-partner-note">
          <strong>Our partners</strong> (internal): rows are matched by name and country (network members also by town) with the{" "}
          <Link href="/partners">Data partners</Link> lists; a partner spelled differently in the registries is not marked. A dashed mark means only that a
          network&apos;s name is part of the institution&apos;s name.
        </p>
      )}
      <p className="small">
        Search the registries yourself:{" "}
        {[
          fetched.ctgov && { href: ctgovSearchUrl(q), label: "a similar search on ClinicalTrials.gov" },
          fetched.ctis && { href: "https://euclinicaltrials.eu/ctis-public/search", label: "CTIS" },
          fetched.isrctn && { href: "https://www.isrctn.com/", label: "ISRCTN" },
          fetched.drks && { href: "https://drks.de/search/en", label: "DRKS" },
        ]
          .filter((x): x is { href: string; label: string } => !!x)
          .map((x, k) => (
            <span key={x.label}>
              {k > 0 && " · "}
              <a href={x.href} target="_blank" rel="noreferrer">
                {x.label}
              </a>
            </span>
          ))}
      </p>
      <h3>Read before using the list</h3>
      <div data-testid="si-limits">
        <Limits />
      </div>
      <h3>Sources</h3>
      <Attribution fetched={fetched} />
    </Info>
  );
  const actions = (
        <div className="sx-tools">
          {view !== "publications" && view !== "experts" && (
            <a href={`/sites/export?${query}`} data-testid="si-csv">
              Download CSV (
              {view === "sponsors"
                ? `${nf(sponsorList.length)} ${sponsorList.length === 1 ? "sponsor" : "sponsors"}`
                : view === "studies"
                  ? `${nf(studyList.length)} ${studyList.length === 1 ? "study" : "studies"}`
                  : `${nf(sites.length)} ${sites.length === 1 ? "institution" : "institutions"}${sites.length < r.sites.length ? " shown" : ""}`}
              )
            </a>
          )}
          {/* A plain link: the whole page is loaded anew, so no view the browser kept shows the earlier results. */}
          <a href={`${href({})}&refresh=1`} data-testid="si-refresh">
            Read again now
          </a>
          <span className="sx-real">
            <span className="si-source">Real data</span>
            {about}
          </span>
        </div>
  );
  const below = (
    <>
      {r.unnamed.length > 0 && (
        <section className="card" aria-labelledby="si-unnamed-h">
          <details data-testid="si-unnamed">
            <summary>
              <h2 id="si-unnamed-h" className="si-inline-h">
                Sites without an institution name ({nf(r.unnamedRecords)} {r.unnamedRecords === 1 ? "record" : "records"})
              </h2>
              <InfoTip
                title="Sites without an institution name"
                text='Some sponsors register sites as "Research Site", "Investigative Site" or a site number, or leave the name empty. They are grouped here by country, city and lead sponsor; the study pages or the sponsor may say which institution it is.'
              />
            </summary>
            {r.unnamed.length > SHOWN && (
              <p className="small muted">
                First {SHOWN} of {nf(r.unnamed.length)} groups shown; the CSV has all.
              </p>
            )}
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th scope="col">Country</th>
                    <th scope="col">City</th>
                    <th scope="col">Lead sponsor</th>
                    <th scope="col">Records</th>
                    <th scope="col">Studies</th>
                  </tr>
                </thead>
                <tbody>
                  {r.unnamed.slice(0, SHOWN).map((u) => (
                    <tr key={`${u.country}|${u.city}|${u.sponsor}`}>
                      <td>{u.country}</td>
                      <td>{u.city || "–"}</td>
                      <td>{u.sponsor}</td>
                      <td>{u.records}</td>
                      <td className="small">
                        {u.studies.slice(0, 6).map((id, k) => (
                          <span key={id}>
                            {k > 0 && " "}
                            <a href={studyRefLinks(id)[0].href} target="_blank" rel="noreferrer">
                              {id}
                            </a>
                          </span>
                        ))}
                        {u.studies.length > 6 && (
                          <>
                            {" "}and{" "}
                            <StudyCount
                              n={u.studies.length - 6}
                              heading={`${u.sponsor}, ${u.city || u.country}: ${nf(u.studies.length - 6)} more`}
                              refs={u.studies.slice(6).map((id) => ({ key: id, links: studyRefLinks(id) }))}
                            />{" "}
                            more
                          </>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        </section>
      )}
    </>
  );

  // What is ticked becomes the study's candidates.
  const isKept = (s: Site) => !!study?.kept.has(institutionKey(siteKey(s)));
  // What identifies the search itself, whatever its table's filter, order, page or view: ticks and the map belong to it.
  const inMap = view === "map" ? sites.slice(0, MAP_TOP) : [];
  const onMap = new Set(inMap.map((s) => s.key));

  // Every institution of the search, with its trials and papers: the page's one list, under the map.
  const table = view === "map" && (
      <section className="card bt-card" aria-labelledby="si-sites-h">
      {/* Another page or order is another table: it shows at once, with its papers following, instead of waiting for them. */}
      <div key={`${query}|${pg.page}`}>
        <div className="bt-head">
          <h2 id="si-sites-h">
            Institutions
            {filtering && <span className="muted si-h-count"> {nf(sites.length)} of {nf(r.sites.length)} institutions</span>}
          </h2>
          <InfoTip
            title="Trials on the left, papers on the right"
            text={`Tick institutions to ${study ? "keep them as candidates of this study" : "add them to a shortlist"}. Left: a registry lists the hospital as a trial site. Right: someone there co-wrote a paper. A paper does not show that patients were recruited there, so the two are never added up. Each side has its own scale. Interventional: the researchers assigned a treatment and tested it (a clinical trial). Observational: they followed patients or read their records. Real-world papers are a separate count from OpenAlex, of the last five years only; do not add them to the bar.`}
          />
          {/* Part of the filter form above, so another order never drops a filter that was filled in but not yet applied. */}
          <label className="bt-sort">
            Sort by
            <FormMenu name="sort" form="si-filters" defaultValue={sort} data-testid="si-sort">
              {study?.question && <option value="match">Closest to the protocol</option>}
              {Object.entries(SORTS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </FormMenu>
          </label>
          {ranks && (
            <Info title="How the hospitals are ranked" testid="rk-about">
              <p>
                Each of the {nf(ranks.compared)} studies on ClinicalTrials.gov is compared with this study&apos;s criteria, treatments and outcomes by the words both use; rare words such as a medicine count most. A hospital&apos;s rank comes from the sum over its studies: closer
                studies count more, a study loses a tenth of its weight every year, and studies for {study!.customer} count twice.
              </p>
              <p>
                <strong>How good is it?</strong> Tested on 628 cases: real observational studies were hidden and the hospitals ranked with what was public before. Of the first 15 places, 29% went to hospitals that took part; counting studies gave 26%, chance 3%.
              </p>
              <p>It shows relevant experience. It does not show how many patients a hospital has or whether it wants to take part: that is what to ask them.</p>
              <p>Studies only in CTIS, ISRCTN or DRKS cannot be compared and count as average. No AI is used, and the protocol&apos;s words stay in the hub.</p>
            </Info>
          )}
        </div>
        {typeof ranking === "string" && (
          <p className="small issue-warning" data-testid="rk-failed">
            The hospitals could not be compared with the protocol ({ranking.replace(/\.?$/, "")}), so they are in order of their studies. Reload the page to try again.
          </p>
        )}
        {study && !study.question && !study.sample && (
          <p className="small" data-testid="rk-none">
            These hospitals are in order of their studies. <Link href={`/feasibility/${study.id}?tab=protocol`}>Read the protocol</Link> to rank them by how close their studies are to it.
          </p>
        )}
        {sort === "cowrote" && cowrote && (cowrote.partial || !cowrote.by) && (
          <p className="small issue-warning" data-testid="si-cowrote-note">
            {cowrote.by ? "Not every paper found was read, so the institutions are not ranked by papers." : "The papers could not be read, so the institutions are not ranked by papers."} They are in order of their studies.
          </p>
        )}
        <Suspense fallback={null}>
          <PapersNote read={sitePapers} />
        </Suspense>
        {sites.length === 0 ? (
          none
        ) : (
          <Rows
            study={study && !study.sample ? study.id : null}
            search={withParams(sp, { page: undefined, shortlistError: undefined })}
            scope={searchOnly}
            rows={`${query}|${pg.page}`}
            shortlists={shortlists}
            error={typeof sp.shortlistError === "string" ? sp.shortlistError : undefined}
          >
          <div className="table-scroll bt-scroll">
            <table className="bt" data-testid="si-table">
              <thead>
                <tr>
                  <th scope="col">
                    {!study?.sample && <TickAll name="site" label="Tick every institution on this page" />}
                  </th>
                  <th scope="col" className="bt-left">
                    <span className="bt-key bt-key-all">Studies</span> <span className="bt-key bt-key-rec">recruiting now</span>
                  </th>
                  <th scope="col" className="bt-name">
                    Institution
                  </th>
                  <th scope="col">
                    <span className="bt-papers-h">Papers</span>
                    <span className="bt-key bt-key-trial">interventional</span> <span className="bt-key bt-key-obs">observational</span> <span className="bt-key bt-key-unclear">design not stated</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {sites.slice(pg.from, pg.to).map((s, i) => {
                  const tops = siteTopicsByGroup(s, topicGroups, matchAll);
                  const all = s.studies.length;
                  const why = ranks && whyOf(ranks, s);
                  const count = (w: StudyWhich, n: number) => (
                    <StudyCount
                      n={n}
                      heading={`${s.name}: ${nf(n)} ${n === 1 ? STUDY_WHICH[w].replace("studies", "study") : STUDY_WHICH[w]}`}
                      src={`/sites/studies?${query}&site=${encodeURIComponent(s.key)}&which=${w}`}
                      testId={`si-count-${w}`}
                    />
                  );
                  return (
                  <tr key={s.key} data-key={s.key} data-testid="si-row">
                    <td className="bt-tick">
                      {isKept(s) ? <KeptMark /> : !study?.sample && <input type="checkbox" name="site" value={shortlistKey(s)} aria-label={`Pick ${s.name}`} />}
                      {why && sort === "match" ? (
                        <span className="muted" title={why.tied ? `Rank ${nf(why.place)}, shared with ${nf(why.tied)} whose studies are equally close` : undefined}>
                          {nf(why.place)}
                          {why.tied > 0 && "="}
                        </span>
                      ) : (
                        <span className="muted">{pg.from + i + 1}</span>
                      )}
                    </td>
                    <td className="bt-side bt-left">
                      <div className="bt-main">
                        <span className="bt-n">{count("all", all)}</span>
                        <span className="bt-bar" style={{ width: `${(all / topStudies) * 78}%` }}>
                          <i style={{ flex: all - s.recruitingHere }} />
                          <b style={{ flex: s.recruitingHere }} />
                        </span>
                      </div>
                      <dl className="bt-sub">
                        <div>
                          <dt>Recruiting now</dt>
                          <dd>{count("recruiting", s.recruitingHere)}</dd>
                        </div>
                        <div>
                          <dt>Observational</dt>
                          <dd>{count("observational", s.observational)}</dd>
                        </div>
                        <div>
                          <dt>Interventional</dt>
                          <dd>{count("interventional", s.interventional)}</dd>
                        </div>
                        <div>
                          <dt>Recent</dt>
                          <dd>{count("recent", s.recentStarts)}</dd>
                        </div>
                      </dl>
                    </td>
                    <th scope="row" className="si-name bt-name">
                      <span className="si-inst">{s.name}</span>
                      <Info title={s.name} testid="si-inst-info">
                        <dl className="si-facts-list">
                          <dt>Place</dt>
                          <dd>
                            {s.city ? `${s.city}, ` : ""}
                            {s.country}
                          </dd>
                          {s.wikidata && s.wikidata.types.length > 0 && (
                            <>
                              <dt>Type</dt>
                              <dd data-testid="si-wikidata">{s.wikidata.types.slice(0, 2).join(", ")}</dd>
                            </>
                          )}
                          {s.wikidata?.beds && (
                            <>
                              <dt>Beds</dt>
                              <dd data-testid="si-beds">
                                {nf(s.wikidata.beds.n)} ({s.wikidata.beds.year ?? "year not given"})
                              </dd>
                            </>
                          )}
                          <dt>Registries</dt>
                          <dd>{s.registries.map((reg) => REGISTRIES[reg].label).join(", ")}</dd>
                          {tops.length > 0 && (
                            <>
                              <dt title="Read from the studies' titles">Topics</dt>
                              <dd data-testid="si-topics">{tops.map((t) => `${topicLabel.get(t.id)} (${t.n})`).join(", ")}</dd>
                            </>
                          )}
                          <dt>Lead sponsors</dt>
                          <dd>
                            {s.sponsors.slice(0, 5).map((x) => `${x.name} (${x.n})`).join("; ")}
                            {s.sponsors.length > 5 ? ` and ${s.sponsors.length - 5} more` : ""}
                          </dd>
                          {s.variants.length > 0 && (
                            <>
                              <dt>Also registered as</dt>
                              <dd>
                                {s.variants.join("; ")}
                                {s.alias && (
                                  <span className="muted" data-testid="si-alias">
                                    {" "}
                                    ({s.variants.length + 1} spellings combined by the team&apos;s Alias list)
                                  </span>
                                )}
                              </dd>
                            </>
                          )}
                          {s.ror && (
                            <>
                              <dt>ROR</dt>
                              <dd data-testid="si-ror">
                                <a href={s.ror.id} target="_blank" rel="noreferrer">
                                  {s.ror.name}
                                </a>
                                {s.ror.parent ? `, part of ${s.ror.parent}` : ""}
                              </dd>
                            </>
                          )}
                          {s.wikidata && (
                            <>
                              <dt>Wikidata</dt>
                              <dd>
                                <a href={`https://www.wikidata.org/wiki/${s.wikidata.qid}`} target="_blank" rel="noreferrer">
                                  {s.wikidata.qid}
                                </a>
                              </dd>
                            </>
                          )}
                          {onShortlists.get(shortlistKey(s))?.map((l) => (
                            <Fragment key={l.id}>
                              <dt>On shortlist</dt>
                              <dd data-testid="si-on-shortlist">
                                <Link href={`/sites/shortlists/${l.id}`}>{l.name}</Link>
                              </dd>
                            </Fragment>
                          ))}
                        </dl>
                        {why && <RankWhy why={why} customer={study!.customer} />}
                        {onMap.has(s.key) && <ShowOnMap id={s.key} />}
                      </Info>
                      <span className="si-place">
                        {s.city ? `${s.city}, ` : ""}
                        {s.country}
                      </span>
                      <PartnerBadges marks={marks.get(s.key)} block short />
                      {why && (sharedWords(why) || why.own > 0) && (
                        <span className="rk-line" data-testid="rk-line" title="Words its closest study shares with the protocol">
                          {sharedWords(why) && `In both: ${sharedWords(why)}`}
                          {why.own > 0 && (
                            <b>
                              {nf(why.own)} for {study!.customer}
                            </b>
                          )}
                        </span>
                      )}
                    </th>
                    <td className="bt-side bt-right">
                      <Suspense fallback={<div className="bt-main small muted">reading the papers…</div>}>
                        <PapersSide read={sitePapers} site={s} query={query} />
                      </Suspense>
                      <dl className="bt-sub">
                        <div>
                          <dt>Real-world papers</dt>
                          <dd data-testid="si-papers">
                            {s.papers != null && s.openalexId ? (
                              <a href={openalexWorksUrl(names, papers.from, papers.to, s.openalexId)} target="_blank" rel="noreferrer" title="Open these papers in OpenAlex">
                                {s.papers}
                              </a>
                            ) : (
                              <span className="muted">–</span>
                            )}
                          </dd>
                        </div>
                      </dl>
                    </td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          </Rows>
        )}
        {pg.pages > 1 && (
          <nav className="si-pager" aria-label="Pages of the institutions table" data-testid="si-pager">
            <span className="small">
              Rows {nf(pg.from + 1)}–{nf(pg.to)} of {nf(sites.length)}
            </span>
            {pg.page > 1 && (
              <Link href={href({ page: String(pg.page - 1) }) + "#si-sites-h"} prefetch={false}>
                ← Previous {PAGE}
              </Link>
            )}
            {pg.page < pg.pages && (
              <Link href={href({ page: String(pg.page + 1) }) + "#si-sites-h"} prefetch={false} data-testid="si-next-page">
                Next {Math.min(PAGE, sites.length - pg.to)} →
              </Link>
            )}
          </nav>
        )}
      </div>
      </section>
  );

  const m = atlasItems(inMap, MAP_TOP, (s) => strongestMark(marks.get(s.key) ?? []), regions);
  return (
    <ViewTransition key={view} {...PAGE_MOVE}>
    <SiShell sp={sp} mode="registries">
      {/* The same head over every view, so it and the tabs stay where they are. */}
      <ViewTransition name="sx-card" share="sx-card" default="none">
      <section className="sx-panel sx-head" data-testid="si-summary" aria-label="The search and its results">
        {search}
        <DiseaseOverview condition={q.condition} />
        <p>
          <strong>
            <span data-testid="si-sites">{nf(r.sites.length)}</span> {r.sites.length === 1 ? "named institution" : "named institutions"}
          </strong>
          {/* The title line names the countries searched; here only when some of them have none. */}
          {where && ` in ${where}`}, {numbers}
        </p>
        {actions}
        {views}
        <div className="sx-notes small">{notes}</div>
      </section>
      </ViewTransition>

      <ViewTransition name="sx-body" share={BODY_MOVE} default="none">
      <div className="sx-body">

      {view === "map" && (
        <SiteAtlas
          key={searchOnly}
          items={m.items}
          withoutPlace={m.withoutPlace}
          marks={Object.fromEntries(inMap.flatMap((s) => (marks.get(s.key)?.length ? [[s.key, marks.get(s.key)!]] : [])))}
          total={sites.length}
          query={searchOnly}
          names={names}
          years={[papers.from, papers.to]}
          shortlists={shortlists}
          onShortlists={Object.fromEntries(onShortlists)}
          keeping={study ? { study: study.id, readonly: study.sample, kept: inMap.filter(isKept).map(shortlistKey) } : undefined}
          region={region}
          stamp={`${query}|${pg.page}`}
          filters={refine}
        >
          {table}
        </SiteAtlas>
      )}
      {view === "studies" && <StudyTable rows={studyList} />}
      {view === "publications" && (
        <Suspense key={query} fallback={<PublicationsLoading query={query} />}>
          <PublicationsView q={q} sp={sp} studies={fetched.studies} sites={r.sites} partnerIdx={partnerIdx} query={query} />
        </Suspense>
      )}
      {view === "experts" && (
        <Suspense key={query} fallback={<ExpertsLoading query={query} />}>
          <ExpertsView q={q} sp={sp} sites={r.sites} partnerIdx={partnerIdx} query={query} ranks={ranks} />
        </Suspense>
      )}
      {view === "sponsors" && <SponsorTable rows={sponsorList} query={query} />}
      </div>
      </ViewTransition>

      {below}
    </SiShell>
    </ViewTransition>
  );
}

/** "Spain and Switzerland", or "33 countries": where the named institutions are; "" when in every country searched. */
function placesOf(r: SiteResult, q: SiteQuery): string {
  const names = r.byCountry.filter((c) => c.sites > 0).map((c) => c.country);
  if (names.length === q.countries.length) return "";
  const list = names.length ? names : q.countries;
  return list.length && list.length <= 3 ? inWords(list) : `${nf(list.length)} countries`;
}

/** The papers of every trial site of the search; `by` is missing when the papers or their organisations could not be read. */
interface SiteCounts {
  by?: Map<string, SitePapers>;
  /** The most papers of one institution: the scale of the right-hand side. */
  top: number;
  partial: boolean;
  read: number;
  total: number;
  failed?: string;
}
function siteCounts(p: Publications | string, sites: Site[]): SiteCounts {
  if (typeof p === "string") return { top: 1, partial: false, read: 0, total: 0, failed: p };
  if (p.orgsFailed) return { top: 1, partial: false, read: p.papers.length, total: p.total, failed: p.orgsFailed };
  const by = papersBySite(withTrialSites(p.rows, sites), p.papers);
  return { by, top: Math.max(1, ...[...by.values()].map((x) => x.n)), partial: !p.complete, read: p.papers.length, total: p.total };
}
async function PapersNote({ read }: { read: Promise<SiteCounts> }) {
  const c = await read;
  if (c.failed) return <p className="small issue-warning" data-testid="bt-papers-note">The papers of the institutions could not be read: {c.failed.replace(/\.?$/, ".")}</p>;
  return c.partial ? (
    <p className="small issue-warning" data-testid="bt-papers-note">
      Only {nf(c.read)} of {nf(c.total)} papers were read, so the numbers of papers are too low and not a ranking. Choose fewer countries or add other terms for all of them.
    </p>
  ) : null;
}
/** The right-hand side of a row: the papers someone at the institution co-wrote. */
async function PapersSide({ read, site, query }: { read: Promise<SiteCounts>; site: Site; query: string }) {
  const c = await read;
  const x = c.by?.get(site.key);
  if (!x)
    return (
      <div className="bt-main small muted" data-testid="bt-papers">
        {c.by ? <span title="No paper of this search has an author whose address names this institution">none found</span> : "–"}
      </div>
    );
  const list = (which: "confirmed" | "trials" | "observational" | "unclear", n: number, what: string) => (
    <StudyCount n={n} noun="paper" heading={`${site.name}: ${nf(n)} ${what}`} src={`/sites/publications?${query}&org=${encodeURIComponent(x.ror)}&which=${which}`} testId={`bt-papers-${which}`} />
  );
  return (
    <>
      <div className="bt-main" data-testid="bt-papers">
        <span className="bt-bar" style={{ width: `${(x.n / c.top) * 82}%` }}>
          <b style={{ flex: x.trials }} />
          <i style={{ flex: x.observational }} />
          <u style={{ flex: x.unclear }} />
        </span>
        <span className="bt-n">{list("confirmed", x.n, x.n === 1 ? "paper" : "papers")}</span>
      </div>
      <dl className="bt-sub">
        <div>
          <dt>Interventional</dt>
          <dd>{list("trials", x.trials, "interventional")}</dd>
        </div>
        <div>
          <dt>Observational</dt>
          <dd>{list("observational", x.observational, "observational")}</dd>
        </div>
        <div>
          <dt>Design not stated</dt>
          <dd>{list("unclear", x.unclear, "with no stated design")}</dd>
        </div>
      </dl>
    </>
  );
}
async function PapersLink({ read, href }: { read: Promise<Publications | string>; href: string }) {
  const p = await read;
  if (typeof p === "string") return <>papers that could not be read</>;
  return (
    <>
      <Link href={href} prefetch={false} title="Open the papers and the organisations behind them">
        {p.complete ? nf(p.papers.length) : `${nf(p.papers.length)} of ${nf(p.total)}`} study {p.papers.length === 1 ? "paper" : "papers"}
      </Link>{" "}
      (last {PUBLICATION_YEARS} years)
    </>
  );
}

/** The one line that says what was searched. A registry that failed or was skipped has its own note below it. */
function Searched({ fetched, papers }: { fetched: RegistriesFetch; papers: Promise<Publications | string> }) {
  const read = REGISTRY_ORDER.filter((x) => fetched[x]).map((x) => REGISTRIES[x].label);
  return (
    <p className="small" data-testid="si-searched">
      {read.length > 0 && (
        <>
          <strong>Trial registries searched:</strong> {inWords(read)}.{" "}
        </>
      )}
      <Suspense fallback={<span role="status">Now reading {inWords(DATABASE_NAMES)}…</span>}>
        <SearchedPapers read={papers} />
      </Suspense>
    </p>
  );
}
async function SearchedPapers({ read }: { read: Promise<Publications | string> }) {
  const p = await read;
  if (typeof p === "string") return <>The publications could not be read.</>;
  return (
    <>
      <strong>Publication databases searched:</strong> {inWords(p.databases.filter((d) => !d.failed).map((d) => DATABASES[d.id]))}.
    </>
  );
}
/** What could not be read of the papers: the one thing about them that stays in view. */
async function PapersFailed({ read }: { read: Promise<Publications | string> }) {
  const p = await read;
  if (typeof p === "string") return <p className="small issue-error">The publications could not be read: {p.replace(/\.?$/, ".")}</p>;
  const failed = p.databases.filter((d) => d.failed);
  return failed.length > 0 ? <p className="small issue-error">Could not be searched: {inWords(failed.map((d) => DATABASES[d.id]))}.</p> : null;
}
function Limits() {
  return (
    <ul className="small">
      <li>A study at an institution shows experience with the condition. It says nothing about patient volumes, the data the site holds or its willingness to take part.</li>
      <li>
        Studies only in registries other than the four searched are missing. CTIS holds interventional trials of medicines in the EU and EEA (all trials since 2023 and those
        moved from the earlier EU register), not observational studies; ISRCTN is strongest on UK and academic studies and gives recruitment dates, not a status.
        DRKS, the German register, has many observational and investigator-initiated studies; it has no search service, so the tool reads its daily export and
        matches the condition itself (all its words in the English title or condition text, or the ICD-10 category for common conditions), and it gives countries
        per study, not per institute.
      </li>
      <li>
        Names are grouped by spelling within a city, across the registries, and the institutions with the most studies are matched to ROR (the Research
        Organization Registry) so that different names of one organisation become one row. A match needs the same country, the same city (or a place within 25
        km) and the same identifying words, so hospitals of one group or campuses in other cities stay apart; some duplicates remain, and CTIS often names a legal
        entity where ClinicalTrials.gov names a hospital.
      </li>
      <li>CTIS is read through the calls its public search page makes, not a documented service; if they change, CTIS shows an error here and the rest still works.</li>
      <li>No contact details are read or shown. People are named in the KOLs view only. Contact sites through the usual BC Platforms channels.</li>
    </ul>
  );
}

function Attribution({ fetched }: { fetched: RegistriesFetch }) {
  return (
    <div className="small muted si-attribution" data-testid="si-attribution">
      {sourceLines(fetched).map((l) => (
        <p key={l}>Source: {l}</p>
      ))}
      <p>
        Institution identifiers: ROR (Research Organization Registry), ror.org; data CC0. Institution type and beds: Data from Wikidata (wikidata.org), CC0;
        bed counts are shown with their year and left out when dated before 2010. Real-world papers: Data from OpenAlex (openalex.org), CC0.
      </p>
      <p>
        Changes made: facility names cleaned (site numbers removed) and grouped by spelling, city and country across registries, and by ROR organisation where matched; sponsor placeholders listed separately;
        studies counted once per institution, and a CTIS trial that records an NCT number counted once with that study. Contact details are not
        read or shown.
      </p>
    </div>
  );
}

const VIEW_SHOWN = 300;

/** A study's papers on its ClinicalTrials.gov record: its own, and background reading apart; "–" when no registry of it gives papers. */
function StudyPapers({ r }: { r: StudyRow }) {
  if (!r.papers) return <span title="The registry of this study does not give papers">–</span>;
  const n = linkedPapers(r);
  const bg = r.papers.background.length;
  return (
    <>
      <StudyCount n={n} noun="paper" heading={`${r.key}: ${nf(n)} ${n === 1 ? "paper" : "papers"}`} src={`/sites/publications?named=${r.papers.named.join(",")}&sponsor=${r.papers.sponsor.join(",")}`} testId="si-paper-count" />
      {bg > 0 && (
        <span className="si-place si-flush">
          <StudyCount n={bg} noun="paper" heading={`${r.key}: ${nf(bg)} cited as background`} src={`/sites/publications?background=${r.papers.background.join(",")}`} testId="si-paper-background" /> background
        </span>
      )}
    </>
  );
}

/** A study's participants; where its registries give different numbers, the others are behind the "i". */
function People({ r }: { r: StudyRow }) {
  if (!r.people) return <span className="muted">–</span>;
  const differ = r.participants.some((p) => p.n !== r.people!.n);
  return (
    <>
      {nf(r.people.n)}{" "}
      {differ && <InfoTip title="Participants by registry" text={r.participants.map((p) => `${REGISTRIES[p.registry].label}: ${nf(p.n)}${peopleKind(p) ? ` (${peopleKind(p)})` : ""}`).join(". ")} />}
      {peopleKind(r.people) && <span className="si-place si-flush">{peopleKind(r.people)}</span>}
    </>
  );
}

function StudyTable({ rows }: { rows: StudyRow[] }) {
  return (
    <section className="card" aria-labelledby="si-studies-h" data-testid="si-study-view">
      <div className="chart-head">
        <h2 id="si-studies-h">Studies ({nf(rows.length)})</h2>
        <InfoTip
          title="Studies"
          text={`Every study in the chosen countries, latest start first. Sites counts include sites without an institution name; "none named": the registry (DRKS) gives the country only, so the study is under no hospital.`}
        />
      </div>
      {rows.length > VIEW_SHOWN && <p className="small muted">First {VIEW_SHOWN} of {nf(rows.length)} shown; the CSV has all.</p>}
      <div className="table-scroll">
        <table className="si-table" data-testid="si-study-table">
          <thead>
            <tr>
              <th scope="col">Study</th>
              <th scope="col">Type</th>
              <th scope="col">Status</th>
              <th scope="col">Start</th>
              <th scope="col">
                Participants{" "}
                <InfoTip text="The number in the registry, for the whole study in all its countries; no registry gives it per hospital. Actual: people who took part. Planned: the target. A dash: the registry gives none, or a placeholder such as 99999999. Not to be added up: one person can be in several studies." />
              </th>
              <th scope="col" className="si-papers-col">
                Papers listed on study&apos;s own page on ClinicalTrials.gov <InfoTip text="Papers that give the study's number, and those the sponsor entered as results. They can also describe only its design. The other registries do not give papers (–)." />
              </th>
              <th scope="col">Sites here</th>
              <th scope="col">Lead sponsor</th>
              <th scope="col">Countries</th>
            </tr>
          </thead>
          <tbody>
            {rows.slice(0, VIEW_SHOWN).map((r) => (
              <tr key={r.key} data-testid="si-study-row">
                <td className="si-name">
                  <StudyLinks links={r.links} />
                  <span className="si-place">{r.title}</span>
                </td>
                <td className="small">
                  {r.type.toLowerCase() || "–"}
                  {r.phase ? <span className="muted"> · {r.phase}</span> : null}
                </td>
                <td className="small">{r.status || "–"}</td>
                <td className="si-nowrap">{r.start.slice(0, 7) || "–"}</td>
                <td data-testid="si-people">
                  <People r={r} />
                </td>
                <td>
                  <StudyPapers r={r} />
                </td>
                <td>
                  {r.sites || <span className="muted">none named</span>}
                  {r.recruitingSites > 0 && <span className="si-place si-flush si-nowrap">{r.recruitingSites} recruiting</span>}
                </td>
                <td className="small">{r.sponsor}</td>
                <td className="small">{r.countries.join(", ")}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function SponsorTable({ rows, query }: { rows: SponsorRow[]; query: string }) {
  return (
    <section className="card" aria-labelledby="si-sponsors-h" data-testid="si-sponsor-view">
      <div className="chart-head">
        <h2 id="si-sponsors-h">Lead sponsors ({nf(rows.length)})</h2>
        <InfoTip
          title="Lead sponsors"
          text={`Lead sponsors of the studies in the chosen countries, spellings merged (e.g. "F. Hoffmann-La Roche AG" and "Hoffmann-La Roche"). "Recruiting": studies with at least one site recruiting there. Internal view: keep sponsor commentary off account pages.`}
        />
      </div>
      {rows.length > VIEW_SHOWN && <p className="small muted">First {VIEW_SHOWN} of {nf(rows.length)} shown; the CSV has all.</p>}
      <div className="table-scroll">
        <table className="si-table" data-testid="si-sponsor-table">
          <thead>
            <tr>
              <th scope="col">Sponsor</th>
              <th scope="col">Studies</th>
              <th scope="col">Observational</th>
              <th scope="col">Recruiting</th>
              <th scope="col">Latest start</th>
              <th scope="col">Top sites</th>
            </tr>
          </thead>
          <tbody>
            {rows.slice(0, VIEW_SHOWN).map((r) => (
              <tr key={r.key} data-testid="si-sponsor-row">
                <td className="si-name">
                  <span className="si-inst">{r.name}</span>
                  <span className="si-place">
                    {r.industry ? "Industry" : "Academic or other"} · {r.countries.join(", ")}
                  </span>
                  {r.variants.length > 0 && <span className="si-place">Also: {r.variants.join("; ")}</span>}
                </td>
                {(["all", "observational", "recruiting"] as const).map((w) => {
                  const n = w === "all" ? r.studies : w === "observational" ? r.observational : r.recruiting;
                  return (
                    <td key={w} className={w === "all" ? "strong" : undefined}>
                      <StudyCount
                        n={n}
                        heading={`${r.name}: ${nf(n)} ${n === 1 ? STUDY_WHICH[w].replace("studies", "study") : STUDY_WHICH[w]}`}
                        src={`/sites/studies?${query}&sponsor=${encodeURIComponent(r.key)}&which=${w}`}
                        testId={`si-sponsor-count-${w}`}
                      />
                    </td>
                  );
                })}
                <td className="si-nowrap">{r.latestStart.slice(0, 7) || "–"}</td>
                <td className="small">{r.topSites.map((x) => `${x.name}, ${x.city} (${x.n})`).join("; ") || "–"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

