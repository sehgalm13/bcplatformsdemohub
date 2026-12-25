import Link from "next/link";
import { Suspense } from "react";
import { STUDY_CAP } from "@/lib/ctgov";
import { CTIS_CAP } from "@/lib/ctis";
import { ISRCTN_CAP } from "@/lib/isrctn";
import { runSiteSearch, siteTopicGroups, sourceLines, type RegistriesFetch } from "@/lib/site-intel";
import { PAPERS_TOP } from "@/lib/openalex";
import type { RorInfo } from "@/lib/ror";
import type { PapersInfo } from "@/lib/openalex";
import { SiteMap } from "@/components/sites/SiteMap";
import { siteMapPoints, strongestMark } from "@/lib/site-map-model";
import { db } from "@/lib/db";
import { addToShortlist } from "./shortlists/actions";
import { RwdMode } from "./RwdMode";
import { rwdCat, SiShell } from "./SiShell";
import { loadPartnerIndex } from "@/lib/partner-network";
import { onLists, siteMarks, type PartnerIndex } from "@/lib/partner-match-model";
import { PartnerBadges } from "@/components/partners/PartnerBadges";
import { getContent } from "@/lib/content";
import { currentPresenter, requirePresenter } from "@/lib/session";
import {
  ALL_COUNTRIES,
  COUNTRY_GROUPS,
  ctgovSearchUrl,
  EU27,
  openalexWorksUrl,
  parseSiteQuery,
  shortlistKey,
  filterSites,
  pageOf,
  parseSiteTableFilter,
  STUDY_DESIGNS,
  tableFilterActive,
  sponsorRows,
  linkedPapers,
  studyRows,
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
  SORTS,
  sortSites,
  STATUS_SETS,
  type SiteQuery,
  shownTitle,
  type SiteResult,
  type SiteSort,
} from "@/lib/site-intel-model";
import { SearchBox, searchSummary } from "@/components/sites/SearchBox";
import { CountryPresets } from "@/components/sites/CountryPresets";
import { isTicked, tickNote } from "@/lib/tick-model";
import { SubmitButton } from "@/components/sites/SubmitButton";
import { InfoTip } from "@/components/sites/SourceNote";
import { TickAll, TickCount } from "@/components/sites/TickAll";
import { StudyCount } from "@/components/sites/StudyCount";
import { StudyLinks } from "@/components/sites/StudyLinks";
import { EpiMode } from "./EpiMode";
import { StudiesMode } from "./StudiesMode";
import { PublicationsLoading, PublicationsView } from "./PublicationsView";
import { chosenNames, DATABASES, PUBLICATION_YEARS } from "@/lib/publications-model";
import { PublicationsError, runPublications, type Publications } from "@/lib/publications";

export const dynamic = "force-dynamic";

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
/** Query parameters of the institutions table (not the search): kept when the search is edited. */
const TABLE_KEYS = ["view", "partners", "find", "country", "recruiting", "design", "sort", "papers"];

type Params = Record<string, string | string[] | undefined>;

function withParams(base: Params, change: Params): string {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries({ ...base, ...change })) {
    if (v === undefined || k === "refresh" || k === "registries") continue; // "registries": links from before every search ran all of them
    for (const x of Array.isArray(v) ? v : [v]) if (x !== "") p.append(k, x);
  }
  return p.toString();
}

/** The title bar's text, the same on every Site Intelligence search page (Shortlists are in the sidebar). */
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
  await requirePresenter();
  const sp = await searchParams;
  const conditions = getContent().synthetic.indications.map((i) => i.name);
  if (sp.mode === "epi")
    return (
      <SiShell sp={sp} mode="epi" title="Site Intelligence" intro={INTRO_EPI} testid="si-band">
        <EpiMode sp={sp} />
      </SiShell>
    );
  if (sp.mode === "studies")
    return (
      <SiShell sp={sp} mode="studies" title="Site Intelligence" intro={INTRO_STUDIES} testid="si-band">
        <StudiesMode sp={sp} />
      </SiShell>
    );
  if (sp.mode === "rwd")
    return (
      <SiShell sp={sp} mode="rwd" cat={rwdCat(sp)} title="Site Intelligence" intro={INTRO} testid="si-band">
        <RwdMode sp={sp} conditions={conditions} isAdmin={!!(await currentPresenter())?.isAdmin} />
      </SiShell>
    );
  const sort = (typeof sp.sort === "string" && sp.sort in SORTS ? sp.sort : "studies") as SiteSort;
  const recentFrom = new Date().getUTCFullYear() - 4;

  let q: SiteQuery | null = null;
  let error: string | null = null;
  let fetched: RegistriesFetch | null = null;
  let result: SiteResult | null = null;
  let ror: RorInfo | null = null;
  let papers: PapersInfo | null = null;
  let topic: { def: TopicDef; before: number } | null = null;
  const topicGroups = siteTopicGroups();
  try {
    q = parseSiteQuery(sp);
    if (q) {
      ({ fetched, result, ror, papers, topic } = await runSiteSearch(q, { refresh: sp.refresh === "1" }));
    }
  } catch (e) {
    if (e instanceof SiteQueryError) error = e.message;
    else throw e;
  }
  const partnerIdx = result ? await loadPartnerIndex() : null;
  const shortlists = q ? await db.siteShortlist.findMany({ orderBy: { updatedAt: "desc" }, select: { id: true, name: true }, take: 50 }) : [];
  const onShortlists = new Map<string, { id: string; name: string }[]>();
  if (result) {
    const keys = result.sites.map(shortlistKey);
    const entries = await db.siteShortlistEntry.findMany({ where: { siteKey: { in: keys } }, select: { siteKey: true, shortlist: { select: { id: true, name: true } } } });
    for (const e of entries) onShortlists.set(e.siteKey, [...(onShortlists.get(e.siteKey) ?? []), e.shortlist]);
  }
  const chosen = new Set(q?.countries ?? (Array.isArray(sp.countries) ? sp.countries : sp.countries ? [sp.countries] : ["Germany"]));
  const types = new Set(q?.types ?? []);
  const cond = q?.condition ?? (typeof sp.condition === "string" ? sp.condition : "");

  return (
    <SiShell sp={sp} mode="registries" title="Site Intelligence" intro={INTRO} testid="si-band">

      <SearchBox open={!q || !!error} summary={searchSummary(cond, [...chosen])}>
      <form className="si-form" method="get" action="/sites" data-testid="si-form" key={withParams(sp, {})}>
        <div className="si-row">
          <label>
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
            <input name="terms" maxLength={120} defaultValue={q?.terms ?? ""} placeholder="e.g. EGFR, real-world, registry" />
          </label>
          <label>
            Study status
            <select name="status" defaultValue={q?.status ?? "any"}>
              {Object.entries(STATUS_SETS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v.label}
                </option>
              ))}
            </select>
          </label>
          <label>
            Started in or after <span className="muted small">(year)</span>
            <input name="since" type="number" min={1990} max={2100} defaultValue={q?.since ?? ""} placeholder="any" />
          </label>
        </div>
        <label className="si-topic-pick">
          Topic <span className="muted small">(optional)</span>
          <InfoTip text="Keeps only studies with the topic in their title. Topics and their keywords are in content/sites/topics.yaml." />
          <select name="topic" defaultValue={q?.topic ?? (typeof sp.topic === "string" ? sp.topic : "")} data-testid="si-topic">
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
        <fieldset className="si-countries" data-testid="si-countries" data-need="country">
          <legend>
            Countries <span className="muted small">({tickNote(chosen, ALL_COUNTRIES)})</span>
          </legend>
        <CountryPresets />
          {COUNTRY_GROUPS.map((g) => (
            <div key={g.label} className="si-country-group">
              <p className="small strong">{g.label}</p>
              <div className="chips">
                {g.countries.map((c) => (
                  <label key={c} className="chip">
                    <input type="checkbox" name="countries" value={c} defaultChecked={isTicked(chosen, c)} /> {c}
                  </label>
                ))}
              </div>
            </div>
          ))}
        </fieldset>
        <div className="si-actions">
          {TABLE_KEYS.filter((k) => k !== "find" && k !== "country" && typeof sp[k] === "string" && sp[k]).map((k) => (
            <input key={k} type="hidden" name={k} value={sp[k] as string} />
          ))}
          <SubmitButton label="Find sites" hint={"Searching; large searches can take up to a minute."} />
          <InfoTip text="Results are kept for 12 hours; Read again now, on the results, reads the registries afresh." />
          <span className="small muted" data-testid="si-what">
            Searches {ALL_SOURCES}.
          </span>
        </div>
      </form>
      </SearchBox>

      {error && (
        <p className="card issue-error" role="alert" data-testid="si-error">
          {error}
        </p>
      )}

      {q && fetched && result && ror && papers && (
        <Results
          q={q}
          sp={sp}
          sort={sort}
          fetched={fetched}
          r={result}
          ror={ror}
          papers={papers}
          recentFrom={recentFrom}
          shortlists={shortlists}
          onShortlists={onShortlists}
          topic={topic}
          topicGroups={topicGroups}
          partnerIdx={partnerIdx}
        />
      )}

      {!q && !error && (
        <details className="card si-fold" data-testid="si-howto">
          <summary>How to use it</summary>
          <ol>
            <li>Enter the condition of the RWE study and tick the countries in scope.</li>
            <li>Narrow by study type, status or start year if needed (observational studies show RWE experience).</li>
            <li>Read the ranked institutions, open their studies in the registry, and download the CSV for the team.</li>
          </ol>
          <Limits />
        </details>
      )}
    </SiShell>
  );
}

function Results({
  q,
  sp,
  sort,
  fetched,
  r,
  ror,
  papers,
  recentFrom,
  shortlists,
  onShortlists,
  topic,
  topicGroups,
  partnerIdx,
}: {
  q: SiteQuery;
  sp: Params;
  sort: SiteSort;
  fetched: RegistriesFetch;
  r: SiteResult;
  ror: RorInfo;
  papers: PapersInfo;
  recentFrom: number;
  shortlists: { id: string; name: string }[];
  onShortlists: Map<string, { id: string; name: string }[]>;
  topic: { def: TopicDef; before: number } | null;
  topicGroups: { label: string; topics: TopicDef[] }[];
  partnerIdx: PartnerIndex | null;
}) {
  const sorted = sortSites(r.sites, sort);
  // BC Platforms' partner lists (Data partners page): internal marks, matched by name and country (and town for members).
  const marks = new Map(sorted.map((s) => [s.key, siteMarks(partnerIdx, s)]));
  const listed = sorted.filter((s) => onLists(marks.get(s.key)!)).length;
  const hinted = sorted.filter((s) => !onLists(marks.get(s.key)!) && marks.get(s.key)!.length > 0).length;
  const onlyPartners = sp.partners === "1" && !!partnerIdx;
  const tf = parseSiteTableFilter(sp);
  const filtering = tableFilterActive(tf) || onlyPartners;
  const sites = filterSites(onlyPartners ? sorted.filter((s) => marks.get(s.key)!.length > 0) : sorted, tf);
  const pg = pageOf(sites.length, Number(typeof sp.page === "string" ? sp.page : 1), PAGE);
  const view = sp.view === "sponsors" || sp.view === "studies" || sp.view === "publications" ? sp.view : "institutions";
  const studyList = studyRows(fetched.studies, q.countries);
  const withPaper = studyList.filter((s) => linkedPapers(s) > 0);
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
  const href = (change: Params) => `/sites?${withParams(sp, { page: undefined, ...change })}`;
  // The publication databases run with every search; the page does not wait for them (they stream in when read).
  const papersRead: Promise<Publications | string> = runPublications(q, chosenNames(sp.names)).catch((e: unknown) => {
    if (!(e instanceof PublicationsError)) console.error("site publications", e);
    return e instanceof Error ? e.message : String(e);
  });
  return (
    <>
      <section className="card" data-testid="si-summary" aria-labelledby="si-sum-h">
        <div className="chart-head">
          <h2 id="si-sum-h">Candidate sites for {q.condition}</h2>
          <span className="si-source">Real data</span>
        </div>
        <Searched fetched={fetched} papers={papersRead} />
        {fetched.notes.map((n) => (
          <p key={n.registry + n.kind} className={`small ${n.kind === "error" ? "issue-error" : "issue-warning"}`} data-testid={`si-note-${n.registry}`}>
            {n.kind === "error" ? `${REGISTRIES[n.registry].label} could not be searched: ${n.message} The results below are from the other registries.` : n.message}
          </p>
        ))}
        <dl className="si-kpis">
          <div>
            <dt data-testid="si-studies">
              <Link href={href({ view: "studies", page: undefined })} title="Open the studies, one row each with links to their registries">
                {nf(fetched.studies.length)}
              </Link>
            </dt>
            <dd>
              registered studies
            </dd>
          </div>
          <Suspense
            fallback={
              <div data-testid="si-papers-kpi" role="status">
                <dt className="muted">…</dt>
                <dd>reading the papers</dd>
              </div>
            }
          >
            <PapersTile read={papersRead} href={href({ view: "publications", page: undefined })} />
          </Suspense>
          <div>
            <dt data-testid="si-sites">{nf(r.sites.length)}</dt>
            <dd>
              named institutions
              <span className="muted si-kpi-sub">in {nf(r.byCountry.length)} {r.byCountry.length === 1 ? "country" : "countries"}</span>
            </dd>
          </div>
          <div>
            <dt>{nf(sorted.filter((s) => s.recruitingHere > 0).length)}</dt>
            <dd>recruiting now</dd>
          </div>
          {partnerIdx && (
            <div data-testid="si-partner-kpi">
              <dt>{nf(listed)}</dt>
              <dd>
                on our partner lists
                {hinted > 0 && <span className="muted si-kpi-sub">and {nf(hinted)} with a network&apos;s name in theirs (a hint)</span>}
              </dd>
            </div>
          )}
        </dl>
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
            <strong>Topic: {topic.def.label}.</strong> {nf(fetched.studies.length)} of the {nf(topic.before)} studies have it in their title (
            {topic.def.keywords.join(", ")}); the counts below are for those studies. Real-world papers are counted for the condition, not the topic.{" "}
            <Link href={href({ topic: undefined })}>Any topic</Link>
          </p>
        )}
        <div className="si-toolbar">
          {view !== "publications" && (
            <a className="btn secondary" href={`/sites/export?${query}`} data-testid="si-csv">
              Download CSV (
              {view === "sponsors"
                ? `${nf(sponsorList.length)} sponsors`
                : view === "studies"
                  ? sp.papers === "1"
                    ? `${nf(withPaper.length)} studies shown`
                    : `${nf(studyList.length)} studies`
                  : `${nf(filtering ? sites.length : r.sites.length)} ${filtering ? "institutions shown" : "institutions"}`}
              )
            </a>
          )}
          <Link className="btn secondary" href={href({ refresh: "1" })} prefetch={false} title="Results are kept for 12 hours; this reads the registries again.">
            Read again now
          </Link>
        </div>
        <details className="si-about" data-testid="si-about">
          <summary>How these results were built</summary>
          <p className="small" data-testid="si-registry-counts">
            <strong>Registered studies per registry:</strong> {registryCounts.join(" · ")}; {nf(fetched.inSeveral)} in more than one, each counted once.
          </p>
          <p className="small" data-testid="si-named-note">
            <strong>Only studies that name the disease:</strong> a study counts when its title, conditions or keywords name it, in any usual spelling.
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
        </details>
      </section>

      <nav className="si-views no-print" aria-label="Views" data-testid="si-views">
        {(
          [
            ["institutions", "Institutions"],
            ["studies", "Studies"],
            ["publications", "Publications"],
            ["sponsors", "Sponsors"],
          ] as const
        ).map(([v, label]) => (
          <Link key={v} href={href({ view: v === "institutions" ? undefined : v })} aria-current={view === v ? "page" : undefined} prefetch={false}>
            {label}
          </Link>
        ))}
      </nav>

      {view === "institutions" && (
        <>
      {sites.length > 0 && (
        <section className="card" aria-labelledby="si-map-h">
          <details open data-testid="si-map-section">
            <summary>
              <h2 id="si-map-h" className="si-inline-h">
                {sites.length > MAP_TOP ? `Map of the first ${nf(MAP_TOP)} institutions` : "Map of the institutions"}{filtering ? " shown" : ""}
              </h2>
            </summary>
            {(() => {
              const m = siteMapPoints(sites, MAP_TOP, (s) => strongestMark(marks.get(s.key) ?? []));
              return (
                <SiteMap
                  points={m.points}
                  withoutPlace={m.withoutPlace}
                  findHref={`/sites?${withParams(sp, { find: undefined, page: undefined })}&find=`}
                  studiesSrc={`/sites/studies?${query}`}
                  partnersKnown={!!partnerIdx}
                />
              );
            })()}
          </details>
        </section>
      )}

      <section className="card" aria-labelledby="si-sites-h">
        <div className="chart-head">
          <h2 id="si-sites-h">
            Institutions
            {filtering && <span className="muted si-h-count"> {nf(sites.length)} of {nf(r.sites.length)}</span>}
          </h2>
        </div>
        <form method="get" action="/sites" className="si-refine" data-testid="si-refine" key={query /* re-drawn on every change, so a link's filter shows in the fields */}>
          {Object.entries(sp).flatMap(([k, v]) =>
            [...TABLE_KEYS, "page", "refresh", "shortlistError"].includes(k) || v === undefined
              ? []
              : (Array.isArray(v) ? v : [v]).map((x, i) => <input key={`${k}${i}`} type="hidden" name={k} value={x} />),
          )}
          <label className="si-refine-find">
            Find
            <input name="find" type="search" maxLength={80} defaultValue={tf.find} placeholder="hospital name or city" data-testid="si-find" />
          </label>
          {countryOptions.length > 1 && (
            <label>
              Country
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
          <label>
            Sort by
            <select name="sort" defaultValue={sort}>
              {Object.entries(SORTS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </label>
          <label title="Studies whose type the registry does not give are not counted.">
            Study design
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
                <input type="checkbox" name="partners" value="1" defaultChecked={onlyPartners} data-testid="si-only-partners" /> Only our partners ({nf(listed + hinted)})
              </label>
            )}
          </div>
          <button type="submit" className="secondary" data-testid="si-refine-apply">
            Apply
          </button>
          {filtering && (
            <Link href={href({ find: undefined, country: undefined, recruiting: undefined, design: undefined, partners: undefined })} prefetch={false} data-testid="si-refine-clear">
              Clear
            </Link>
          )}
        </form>
        {!partnerIdx && (
          <p className="small muted" data-testid="si-partner-none">
            No partner lists are uploaded, so no institution is marked as our partner (<Link href="/partners">Data partners</Link>).
          </p>
        )}
        {sites.length === 0 ? (
          <p data-testid="si-none">
            {filtering
              ? onlyPartners && !tableFilterActive(tf)
                ? "None of these institutions is on our partner lists."
                : "No institution passes these filters. Clear them to see all."
              : "No named institution in the selected countries for this search."}
          </p>
        ) : (
          <form action={addToShortlist} data-testid="si-shortlist-form">
            <input type="hidden" name="search" value={withParams(sp, { page: undefined, shortlistError: undefined })} />
            <div className="si-add-bar">
              <span className="small strong">Add ticked institutions to</span>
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
              <TickCount name="site" />
              {typeof sp.shortlistError === "string" && <span className="issue-error small">{sp.shortlistError}</span>}
            </div>
          <div className="table-scroll">
            <table className="si-table" data-testid="si-table">
              <thead>
                <tr>
                  <th scope="col">
                    <TickAll name="site" label="Tick every institution on this page" />
                  </th>
                  <th scope="col">#</th>
                  <th scope="col">Institution</th>
                  <th scope="col">Studies</th>
                  <th scope="col">Observational</th>
                  <th scope="col">Recruiting now</th>
                  <th scope="col">Recent</th>
                  <th scope="col">Latest start</th>
                  <th scope="col">Real-world papers</th>
                </tr>
              </thead>
              <tbody>
                {sites.slice(pg.from, pg.to).map((s, i) => {
                  const tops = siteTopicsByGroup(s, topicGroups, matchAll);
                  const facts = [
                    s.wikidata && s.wikidata.types.length > 0 ? s.wikidata.types.slice(0, 2).join(", ") : "",
                    s.wikidata?.beds ? `${nf(s.wikidata.beds.n)} beds (${s.wikidata.beds.year ?? "year not given"})` : "",
                  ].filter(Boolean);
                  return (
                  <tr key={s.key} data-testid="si-row">
                    <td>
                      <input type="checkbox" name="site" value={shortlistKey(s)} aria-label={`Pick ${s.name}`} />
                    </td>
                    <td className="muted">{pg.from + i + 1}</td>
                    <td className="si-name">
                      <details>
                        <summary>
                          <span className="si-inst">{s.name}</span>
                          <span className="si-place">
                            {s.city ? `${s.city}, ` : ""}
                            {s.country}
                            {s.registries.map((reg) => (
                              <span key={reg} className={`si-reg si-reg-${reg}`}>
                                {REGISTRIES[reg].short}
                              </span>
                            ))}
                            {facts.length > 0 && (
                              <span className="si-facts" data-testid="si-wikidata">
                                {" "}
                                · {facts.join(" · ")}
                              </span>
                            )}
                          </span>
                          <PartnerBadges marks={marks.get(s.key)} block short />
                          {onShortlists.get(shortlistKey(s))?.map((l) => (
                            <span key={l.id} className="si-place" data-testid="si-on-shortlist">
                              On shortlist: <Link href={`/sites/shortlists/${l.id}`}>{l.name}</Link>
                            </span>
                          ))}
                          {s.alias && (
                            <span className="si-place" data-testid="si-alias" title="Registry spellings of this institution combined by content/sites/aliases.yaml">
                              Alias list: {s.variants.length + 1} spellings combined
                            </span>
                          )}
                          {tops.length > 0 && (
                            <span className="si-place si-topics-short">
                              {tops
                                .slice(0, 3)
                                .map((t) => `${topicLabel.get(t.id)} (${t.n})`)
                                .join(" · ")}
                              {tops.length > 3 ? ` · +${tops.length - 3} topics` : ""}
                            </span>
                          )}
                        </summary>
                        <div className="si-more">
                          {s.ror && (
                            <p className="small" data-testid="si-ror">
                              ROR:{" "}
                              <a href={s.ror.id} target="_blank" rel="noreferrer">
                                {s.ror.name}
                              </a>
                              {s.ror.parent ? ` · part of ${s.ror.parent}` : ""}
                              {s.wikidata && (
                                <>
                                  {" "}
                                  ·{" "}
                                  <a href={`https://www.wikidata.org/wiki/${s.wikidata.qid}`} target="_blank" rel="noreferrer">
                                    Wikidata
                                  </a>
                                </>
                              )}
                            </p>
                          )}
                          {tops.length > 3 && (
                            <p className="small" data-testid="si-topics">
                              More topics:{" "}
                              {tops.slice(3).map((t, k) => (
                                <span key={t.id}>
                                  {k > 0 && " · "}
                                  {topicLabel.get(t.id)} ({t.n})
                                </span>
                              ))}
                            </p>
                          )}
                          <p className="small">
                            Lead sponsors: {s.sponsors.slice(0, 5).map((x) => `${x.name} (${x.n})`).join("; ")}
                            {s.sponsors.length > 5 ? ` and ${s.sponsors.length - 5} more` : ""}
                          </p>
                          {s.variants.length > 0 && <p className="small muted">Also registered as: {s.variants.join("; ")}</p>}
                        </div>
                      </details>
                    </td>
                    {(["all", "observational", "recruiting", "recent"] as const).map((w) => {
                      const n = w === "all" ? s.studies.length : w === "observational" ? s.observational : w === "recruiting" ? s.recruitingHere : s.recentStarts;
                      return (
                        <td key={w} className={w === "all" ? "strong" : undefined}>
                          <StudyCount
                            n={n}
                            heading={`${s.name}: ${nf(n)} ${n === 1 ? STUDY_WHICH[w].replace("studies", "study") : STUDY_WHICH[w]}`}
                            src={`/sites/studies?${query}&site=${encodeURIComponent(s.key)}&which=${w}`}
                            testId={`si-count-${w}`}
                          />
                        </td>
                      );
                    })}
                    <td className="si-nowrap">{s.latestStart.slice(0, 7) || "–"}</td>
                    <td data-testid="si-papers">
                      {s.papers != null && s.openalexId ? (
                        <a href={openalexWorksUrl(q.condition, papers.from, papers.to, s.openalexId)} target="_blank" rel="noreferrer" title="Open these papers in OpenAlex">
                          {s.papers}
                        </a>
                      ) : (
                        <span className="muted">–</span>
                      )}
                    </td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          </form>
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
            <span className="small muted">Ticks are kept per page: add them to a shortlist before you turn the page.</span>
          </nav>
        )}
      </section>
      {r.unnamed.length > 0 && (
        <section className="card" aria-labelledby="si-unnamed-h">
          <details data-testid="si-unnamed">
            <summary>
              <h2 id="si-unnamed-h" className="si-inline-h">
                Sites without an institution name ({nf(r.unnamedRecords)} records)
              </h2>
            </summary>
            <p className="chart-sub">
              Some sponsors register sites as &quot;Research Site&quot;, &quot;Investigative Site&quot; or a site number, or leave the name empty. They are grouped here by
              country, city and lead sponsor; the study pages or the sponsor may say which institution it is.
            </p>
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
      )}

      {view === "studies" && <StudyTable rows={sp.papers === "1" ? withPaper : studyList} all={studyList.length} withPaper={withPaper.length} only={sp.papers === "1"} href={href} />}
      {view === "publications" && (
        <Suspense key={query} fallback={<PublicationsLoading />}>
          <PublicationsView q={q} sp={sp} studies={fetched.studies} sites={r.sites} partnerIdx={partnerIdx} query={query} />
        </Suspense>
      )}
      {view === "sponsors" && <SponsorTable rows={sponsorList} query={query} />}

      <section className="card">
        <details className="si-fold" data-testid="si-limits">
          <summary>Read before using the list</summary>
          <Limits />
        </details>
        <Attribution fetched={fetched} />
      </section>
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
  if (typeof p === "string") return <span className="issue-error">The publications could not be read: {p.replace(/\.?$/, ".")}</span>;
  const failed = p.databases.filter((d) => d.failed);
  return (
    <>
      <strong>Publication databases searched:</strong> {inWords(p.databases.filter((d) => !d.failed).map((d) => DATABASES[d.id]))}.
      {failed.length > 0 && <span className="issue-error"> Could not be searched: {inWords(failed.map((d) => DATABASES[d.id]))}.</span>}
    </>
  );
}
async function PapersTile({ read, href }: { read: Promise<Publications | string>; href: string }) {
  const p = await read;
  return (
    <div data-testid="si-papers-kpi">
      <dt>
        {typeof p === "string" ? (
          "–"
        ) : (
          <Link href={href} prefetch={false} title="Open the papers and the organisations behind them">
            {p.complete ? nf(p.papers.length) : `${nf(p.papers.length)} of ${nf(p.total)}`}
          </Link>
        )}
      </dt>
      <dd>
        study papers
        <span className="muted si-kpi-sub">{typeof p === "string" ? "could not be read" : `last ${PUBLICATION_YEARS} years`}</span>
      </dd>
    </div>
  );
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
      <li>No contact details are read or shown. Contact sites through the usual BC Platforms channels.</li>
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
        studies counted once per institution, and a CTIS trial that records an NCT number counted once with that study. Investigator names and contact details are not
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

function StudyTable({ rows, all, withPaper, only, href }: { rows: StudyRow[]; all: number; withPaper: number; only: boolean; href: (change: Params) => string }) {
  return (
    <section className="card" aria-labelledby="si-studies-h" data-testid="si-study-view">
      <div className="chart-head">
        <h2 id="si-studies-h">Studies ({only ? `${nf(rows.length)} of ${nf(all)}` : nf(all)})</h2>
      </div>
      <p className="chart-sub">
        Every study with at least one site in the chosen countries, latest start first. Sites counts include sites without an institution name.
        {rows.length > VIEW_SHOWN ? ` The first ${VIEW_SHOWN} are shown; the studies CSV has all ${nf(rows.length)}.` : ""}
      </p>
      <nav className="si-views si-wrap no-print" aria-label="Which studies" data-testid="si-study-filter">
        <Link href={href({ papers: undefined })} aria-current={only ? undefined : "page"} prefetch={false} scroll={false}>
          All studies
        </Link>
        <Link href={href({ papers: "1" })} aria-current={only ? "page" : undefined} prefetch={false} scroll={false}>
          With a paper <span className="muted">({nf(withPaper)})</span>
        </Link>
      </nav>
      <div className="table-scroll">
        <table className="si-table" data-testid="si-study-table">
          <thead>
            <tr>
              <th scope="col">Study</th>
              <th scope="col">Type</th>
              <th scope="col">Status</th>
              <th scope="col">Start</th>
              <th scope="col">
                Papers <InfoTip text="Papers on the study's ClinicalTrials.gov record: those that give its number, and those the sponsor entered as results. They can also describe only its design. The other registries do not give papers (–)." />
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
                <td>
                  <StudyPapers r={r} />
                </td>
                <td>
                  {r.sites}
                  {r.recruitingSites > 0 && <span className="si-place si-flush">{r.recruitingSites} recruiting</span>}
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
      </div>
      <p className="chart-sub">
        Lead sponsors of the studies in the chosen countries, spellings merged (e.g. &quot;F. Hoffmann-La Roche AG&quot; and &quot;Hoffmann-La Roche&quot;). &quot;Recruiting&quot;:
        studies with at least one site recruiting there. Internal view: keep sponsor commentary off account pages.
        {rows.length > VIEW_SHOWN ? ` The first ${VIEW_SHOWN} are shown; the sponsors CSV has all ${nf(rows.length)}.` : ""}
      </p>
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

