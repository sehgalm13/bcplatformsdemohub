import Link from "next/link";
import { PageBand } from "@/components/brand/PageBand";
import { STUDY_CAP } from "@/lib/ctgov";
import { CTIS_CAP } from "@/lib/ctis";
import { ISRCTN_CAP } from "@/lib/isrctn";
import { runSiteSearch, siteTopicGroups, sourceLines, type RegistriesFetch } from "@/lib/site-intel";
import type { RorInfo } from "@/lib/ror";
import type { PapersInfo } from "@/lib/openalex";
import { RealSitesMap } from "@/components/sites/RealSitesMap";
import { db } from "@/lib/db";
import { addToShortlist } from "./shortlists/actions";
import { RwdMode } from "./RwdMode";
import { rwdHoldersByRor } from "@/lib/ema-rwd";
import { hdrHoldersByRor } from "@/lib/hdruk";
import { ehdenPartnersByRor } from "@/lib/ehden";
import { hdhHoldersByRor } from "@/lib/hdhfr";
import { bbmriBiobanksByRor } from "@/lib/bbmri";
import { emaStudiesByRor } from "@/lib/ema-studies";
import { EhdenBadge } from "./EhdenBadge";
import { ErnBadge } from "./ErnBadge";
import { ernMembersByRor } from "@/lib/ern";
import { erdriHoldersByRor } from "@/lib/erdri";
import { hriHoldersByRor } from "@/lib/hri";
import type { ErnBadgeInfo } from "@/lib/ern-model";
import { getContent } from "@/lib/content";
import { currentPresenter, requirePresenter } from "@/lib/session";
import {
  COUNTRY_GROUPS,
  ctgovSearchUrl,
  EU27,
  openalexWorksUrl,
  mapPoints,
  parseSiteQuery,
  shortlistKey,
  sponsorRows,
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
  studyLinks,
  SORTS,
  sortSites,
  STATUS_SETS,
  type SiteQuery,
  shownTitle,
  type SiteResult,
  type SiteSort,
} from "@/lib/site-intel-model";

export const dynamic = "force-dynamic";

/** Institutions on the map (in table order). */
const MAP_TOP = 300;
/** Rows shown on the page; the CSV has every site. */
const SHOWN = 150;
const nf = (n: number) => n.toLocaleString("en-GB");
const ctStudy = (id: string) => (id.startsWith("NCT") ? `https://clinicaltrials.gov/study/${id}` : `https://euclinicaltrials.eu/ctis-public/view/${id}`);

type Params = Record<string, string | string[] | undefined>;

function withParams(base: Params, change: Params): string {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries({ ...base, ...change })) {
    if (v === undefined || k === "refresh") continue;
    for (const x of Array.isArray(v) ? v : [v]) if (x !== "") p.append(k, x);
  }
  return p.toString();
}

/** The two modes, kept apart: clinical trial registries (institutions by study experience) or real-world data sources. */
function ModeTabs({ sp, mode }: { sp: Params; mode: "registries" | "rwd" }) {
  const keep: Params = { condition: sp.condition, countries: sp.countries };
  return (
    <nav className="si-views si-modes" aria-label="What to search" data-testid="si-modes">
      <Link href={`/sites?${withParams(keep, {})}`} className={mode === "registries" ? "active" : ""} aria-current={mode === "registries" ? "page" : undefined}>
        Clinical trial registries
      </Link>
      <Link href={`/sites?${withParams(keep, { mode: "rwd", cat: "all" })}`} className={mode === "rwd" ? "active" : ""} aria-current={mode === "rwd" ? "page" : undefined}>
        Real-world data sources
      </Link>
    </nav>
  );
}

function Band() {
  return (
    <PageBand
      eyebrow="Prepare"
      icon="sites"
      title="Site Intelligence"
      testid="si-band"
      actions={
        <Link className="btn" href="/sites/shortlists" data-testid="si-shortlists-link">
          Shortlists
        </Link>
      }
    >
      <p>
        Candidate sites for an RWE study: institutions that have run studies on a condition (ClinicalTrials.gov, the EU Clinical Trials Information System
        (CTIS), ISRCTN and DRKS), or real-world data sources and their holders (the HMA-EMA catalogue, the HDR UK Innovation Gateway, the French national health data catalogue, the Dutch Health-RI catalogue, the BBMRI-ERIC biobank Directory, ERDRI's rare disease registries, the European Reference Networks' member hospitals and EHDEN's data partners). Real public data: not synthetic, not the BC
        Platforms partner network. Internal use only: keep it off slides and account pages.
      </p>
    </PageBand>
  );
}

export default async function SiteIntelligencePage({ searchParams }: { searchParams: Promise<Params> }) {
  await requirePresenter();
  const sp = await searchParams;
  const conditions = getContent().synthetic.indications.map((i) => i.name);
  if (sp.mode === "rwd")
    return (
      <>
        <Band />
        <ModeTabs sp={sp} mode="rwd" />
        <RwdMode sp={sp} conditions={conditions} isAdmin={!!(await currentPresenter())?.isAdmin} />
      </>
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
  const holders = result ? await rwdHoldersByRor() : new Map<string, { holderId: string; names: string[] }>();
  const hdrHolders = result ? await hdrHoldersByRor() : new Map<string, { holderId: string; names: string[] }>();
  const ehden = result ? await ehdenPartnersByRor() : new Map<string, string[]>();
  const hdhHolders = result ? await hdhHoldersByRor() : new Map<string, { holderId: string; names: string[] }>();
  const bbmri = result ? await bbmriBiobanksByRor() : new Map<string, { biobankId: string; names: string[] }>();
  const emaStudies = result ? await emaStudiesByRor() : new Map<string, { key: string; n: number }>();
  const ern = result ? await ernMembersByRor() : new Map<string, ErnBadgeInfo>();
  const erdri = result ? await erdriHoldersByRor() : new Map<string, { holderId: string; names: string[] }>();
  const hri = result ? await hriHoldersByRor() : new Map<string, { holderId: string; names: string[] }>();
  const shortlists = q ? await db.siteShortlist.findMany({ orderBy: { updatedAt: "desc" }, select: { id: true, name: true }, take: 50 }) : [];
  const onShortlists = new Map<string, { id: string; name: string }[]>();
  if (result) {
    const keys = result.sites.map(shortlistKey);
    const entries = await db.siteShortlistEntry.findMany({ where: { siteKey: { in: keys } }, select: { siteKey: true, shortlist: { select: { id: true, name: true } } } });
    for (const e of entries) onShortlists.set(e.siteKey, [...(onShortlists.get(e.siteKey) ?? []), e.shortlist]);
  }
  const chosen = new Set(q?.countries ?? (Array.isArray(sp.countries) ? sp.countries : sp.countries ? [sp.countries] : ["Germany"]));
  const types = new Set(q?.types ?? []);
  const regs = new Set<string>(q?.registries ?? REGISTRY_ORDER);
  const cond = q?.condition ?? (typeof sp.condition === "string" ? sp.condition : "");
  const presetBase: Params = { ...sp, countries: undefined };

  return (
    <>
      <Band />
      <ModeTabs sp={sp} mode="registries" />

      <form className="card si-form" method="get" action="/sites" data-testid="si-form">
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
          Topic <span className="muted small">(only studies with it in their title; optional)</span>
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
        <div className="si-pair">
        <fieldset className="si-types" data-testid="si-registries">
          <legend>Registries</legend>
          {(Object.keys(REGISTRIES) as (keyof typeof REGISTRIES)[]).map((r) => (
            <label key={r} className="chip">
              <input type="checkbox" name="registries" value={r} defaultChecked={regs.has(r)} /> {REGISTRIES[r].label}
            </label>
          ))}
          <span className="muted small">
            None ticked: all. CTIS has EU and EEA trials of medicines only, no observational studies. DRKS is the German register (many observational studies).
          </span>
        </fieldset>
        <fieldset className="si-types">
          <legend>Study type</legend>
          <label className="chip">
            <input type="checkbox" name="types" value="OBSERVATIONAL" defaultChecked={types.has("OBSERVATIONAL")} /> Observational
          </label>
          <label className="chip">
            <input type="checkbox" name="types" value="INTERVENTIONAL" defaultChecked={types.has("INTERVENTIONAL")} /> Interventional
          </label>
          <span className="muted small">None ticked: both.</span>
        </fieldset>
        </div>
        <fieldset className="si-countries" data-testid="si-countries">
          <legend>
            Countries <span className="muted small">({chosen.size} selected)</span>
          </legend>
          <p className="small si-presets">
            Quick pick:{" "}
            <Link href={`/sites?${withParams(presetBase, { countries: EU27, refresh: undefined })}`}>EU 27</Link> ·{" "}
            <Link href={`/sites?${withParams(presetBase, { countries: COUNTRY_GROUPS.slice(0, 2).flatMap((g) => g.countries) })}`}>Europe</Link> ·{" "}
            <Link href={`/sites?${withParams(presetBase, { countries: [] })}`}>Clear</Link>
            <span className="muted"> (quick picks run the search again)</span>
          </p>
          {COUNTRY_GROUPS.map((g) => (
            <div key={g.label} className="si-country-group">
              <p className="small strong">{g.label}</p>
              <div className="chips">
                {g.countries.map((c) => (
                  <label key={c} className="chip">
                    <input type="checkbox" name="countries" value={c} defaultChecked={chosen.has(c)} /> {c}
                  </label>
                ))}
              </div>
            </div>
          ))}
        </fieldset>
        <div className="si-actions">
          <input type="hidden" name="sort" value={sort} />
          <button type="submit">Find sites</button>
          <span className="muted small">Reads the registries live (results are kept for 12 hours). Large searches can take up to a minute.</span>
        </div>
      </form>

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
          holders={holders}
          hdrHolders={hdrHolders}
          ehden={ehden}
          hdhHolders={hdhHolders}
          bbmri={bbmri}
          ern={ern}
          erdri={erdri}
          hri={hri}
          emaStudies={emaStudies}
        />
      )}

      {!q && !error && (
        <section className="card">
          <h2>How to use it</h2>
          <ol>
            <li>Enter the condition of the RWE study and tick the countries in scope.</li>
            <li>Narrow by study type, status or start year if needed (observational studies show RWE experience).</li>
            <li>Read the ranked institutions, open their studies in the registry, and download the CSV for the team.</li>
          </ol>
          <Limits />
        </section>
      )}
    </>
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
  holders,
  hdrHolders,
  ehden,
  hdhHolders,
  bbmri,
  ern,
  erdri,
  hri,
  emaStudies,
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
  holders: Map<string, { holderId: string; names: string[] }>;
  hdrHolders: Map<string, { holderId: string; names: string[] }>;
  ehden: Map<string, string[]>;
  hdhHolders: Map<string, { holderId: string; names: string[] }>;
  bbmri: Map<string, { biobankId: string; names: string[] }>;
  ern: Map<string, ErnBadgeInfo>;
  erdri: Map<string, { holderId: string; names: string[] }>;
  hri: Map<string, { holderId: string; names: string[] }>;
  emaStudies: Map<string, { key: string; n: number }>;
}) {
  const sites = sortSites(r.sites, sort);
  const view = sp.view === "sponsors" || sp.view === "studies" ? sp.view : "institutions";
  const studyList = studyRows(fetched.studies, q.countries);
  const sponsorList = sponsorRows(studyList, r.sites);
  const topics = topicGroups.flatMap((g) => g.topics);
  const matchAll = topicMatcher(topics);
  const topicLabel = new Map(topics.map((t) => [t.id, t.label]));
  const query = withParams(sp, {});
  return (
    <>
      <section className="card" data-testid="si-summary" aria-labelledby="si-sum-h">
        <div className="chart-head">
          <h2 id="si-sum-h">Candidate sites for {q.condition}</h2>
          <span className="si-source">Real data · {[fetched.ctgov && "ClinicalTrials.gov", fetched.ctis && "CTIS", fetched.isrctn && "ISRCTN", fetched.drks && "DRKS"].filter(Boolean).join(" + ")}</span>
        </div>
        {fetched.notes.map((n) => (
          <p key={n.registry + n.kind} className={`small ${n.kind === "error" ? "issue-error" : "issue-warning"}`} data-testid={`si-note-${n.registry}`}>
            {n.kind === "error" ? `${REGISTRIES[n.registry].label} could not be searched: ${n.message} The results below are from the other registry only.` : n.message}
          </p>
        ))}
        <dl className="si-kpis">
          <div>
            <dt data-testid="si-studies">{nf(fetched.studies.length)}</dt>
            <dd>
              studies
              {[fetched.ctgov, fetched.ctis, fetched.isrctn, fetched.drks].filter(Boolean).length > 1
                ? ` (${[
                    fetched.ctgov && `${nf(fetched.ctgov.studies.length)} ClinicalTrials.gov`,
                    fetched.ctis && `${nf(fetched.ctis.studies.length)} CTIS`,
                    fetched.isrctn && `${nf(fetched.isrctn.studies.length)} ISRCTN`,
                    fetched.drks && `${nf(fetched.drks.studies.length)} DRKS`,
                  ]
                    .filter(Boolean)
                    .join(", ")}; ${nf(fetched.inSeveral)} in more than one)`
                : ""}
            </dd>
          </div>
          <div>
            <dt data-testid="si-sites">{nf(r.sites.length)}</dt>
            <dd>named institutions</dd>
          </div>
          <div>
            <dt>{nf(r.byCountry.length)}</dt>
            <dd>countries with sites</dd>
          </div>
          <div>
            <dt data-testid="si-unnamed-count">{nf(r.unnamedRecords)}</dt>
            <dd>site records without an institution name</dd>
          </div>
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
        {fetched.drks && fetched.drks.unplaced > 0 && (
          <p className="issue-warning small" data-testid="si-drks-unplaced">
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
        {topic && (
          <p className="small" data-testid="si-topic-note">
            <strong>Topic: {topic.def.label}.</strong> {nf(fetched.studies.length)} of the {nf(topic.before)} studies have it in their title (
            {topic.def.keywords.join(", ")}); the counts below are for those studies. Real-world papers are counted for the condition, not the topic.{" "}
            <Link href={`/sites?${withParams(sp, { topic: undefined })}`}>Any topic</Link>
          </p>
        )}
        <p className="small" data-testid="si-ror-note">
          {ror.error ? (
            <span className="issue-warning">{ror.error}</span>
          ) : (
            <>
              Institutions matched to ROR, the Research Organization Registry: {nf(ror.matched)} of the {nf(ror.checked)} looked up (those with the most studies, and
              those the alias list names)
              {ror.combined > 0 ? `; ${nf(ror.combined)} ${ror.combined === 1 ? "row" : "rows"} combined because ${ror.combined === 1 ? "it is" : "they are"} the same organisation as another` : ""}
              {ror.missing > 0 ? `; ${nf(ror.missing)} not looked up this time (grouped by spelling only)` : ""}. A match needs the same city (or a place within
              25 km) and the same identifying words.
            </>
          )}
        </p>
        {r.aliased && (
          <p className="small" data-testid="si-alias-note">
            The team&apos;s alias list combined {nf(r.aliased.spellings)} registry spellings into {nf(r.aliased.rows)}{" "}
            {r.aliased.rows === 1 ? "institution" : "institutions"} (marked &quot;Alias list&quot;). Anyone can add to it: <code>content/sites/aliases.yaml</code>.
          </p>
        )}
        {fetched.ctis && fetched.ctis.failed > 0 && (
          <p className="issue-warning small">CTIS: {nf(fetched.ctis.failed)} trial records could not be read and are left out.</p>
        )}
        <p className="small">
          {fetched.ctgov && (
            <>
              <a href={ctgovSearchUrl(q)} target="_blank" rel="noreferrer">
                Open a similar search on ClinicalTrials.gov
              </a>{" "}
              ·{" "}
            </>
          )}
          {fetched.ctis && (
            <>
              <a href="https://euclinicaltrials.eu/ctis-public/search" target="_blank" rel="noreferrer">
                Search CTIS
              </a>{" "}
              ·{" "}
            </>
          )}
          {fetched.isrctn && (
            <>
              <a href="https://www.isrctn.com/" target="_blank" rel="noreferrer">
                Search ISRCTN
              </a>{" "}
              ·{" "}
            </>
          )}
          {fetched.drks && (
            <>
              <a href="https://drks.de/search/en" target="_blank" rel="noreferrer">
                Search DRKS
              </a>{" "}
              ·{" "}
            </>
          )} <a href={`/sites/export?${query}`} data-testid="si-csv">Download CSV (all {nf(r.sites.length)} sites)</a> ·{" "}
          <a href={`/sites/export?${withParams(sp, { view: "sponsors" })}`} data-testid="si-csv-sponsors">sponsors CSV</a> ·{" "}
          <a href={`/sites/export?${withParams(sp, { view: "studies" })}`} data-testid="si-csv-studies">studies CSV</a> ·{" "}
          <Link href={`/sites?${withParams(sp, { refresh: "1" })}`} prefetch={false}>
            Read again now
          </Link>
        </p>
      </section>

      {r.byCountry.length > 1 && (
        <section className="card" aria-labelledby="si-country-h">
          <h2 id="si-country-h">By country</h2>
          <div className="table-scroll">
            <table data-testid="si-by-country">
              <thead>
                <tr>
                  <th scope="col">Country</th>
                  <th scope="col">Named institutions</th>
                  <th scope="col">Studies at them</th>
                  <th scope="col">Records without a name</th>
                </tr>
              </thead>
              <tbody>
                {r.byCountry.map((c) => (
                  <tr key={c.country}>
                    <th scope="row">{c.country}</th>
                    <td>{nf(c.sites)}</td>
                    <td>{nf(c.studies)}</td>
                    <td>{nf(c.unnamedRecords)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <nav className="si-views no-print" aria-label="Views" data-testid="si-views">
        {(
          [
            ["institutions", "Institutions"],
            ["sponsors", "Sponsors"],
            ["studies", "Studies"],
          ] as const
        ).map(([v, label]) => (
          <Link key={v} href={`/sites?${withParams(sp, { view: v === "institutions" ? undefined : v })}`} aria-current={view === v ? "page" : undefined} prefetch={false}>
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
                Map of the first {nf(Math.min(MAP_TOP, sites.length))} institutions
              </h2>{" "}
              <span className="si-source">Real data · not the partner network</span>
            </summary>
            <p className="chart-sub">In the order of the table below. Real public registry data, not synthetic and not the BC Platforms partner network.</p>
            {(() => {
              const m = mapPoints(sites, MAP_TOP);
              return <RealSitesMap points={m.points} withoutPlace={m.withoutPlace} />;
            })()}
          </details>
        </section>
      )}

      <section className="card" aria-labelledby="si-sites-h">
        <div className="chart-head">
          <h2 id="si-sites-h">Institutions</h2>
          <form method="get" action="/sites" className="si-sort">
            {Object.entries(sp).flatMap(([k, v]) =>
              k === "sort" || k === "refresh" || v === undefined ? [] : (Array.isArray(v) ? v : [v]).map((x, i) => <input key={`${k}${i}`} type="hidden" name={k} value={x} />),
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
            <button type="submit" className="secondary">
              Sort
            </button>
          </form>
        </div>
        <p className="chart-sub">
          Each study counts once per institution, also when several registries list it. &quot;Recruiting now&quot; is the site&apos;s own status on ClinicalTrials.gov;
          CTIS gives the status per country, ISRCTN per study (from its recruitment dates) and DRKS per study, not per site. &quot;Recent&quot; means a start in {recentFrom} or later. Start dates of trials not yet started are planned dates (CTIS: the first start of trial notified, else the estimated recruitment start). Open a row for its studies.{sites.length > SHOWN ? ` The first ${SHOWN} are shown; the CSV has all ${nf(sites.length)}.` : ""}
        </p>
        <p className="small" data-testid="si-papers-note">
          {papers.error ? (
            <span className="issue-warning">Real-world papers: {papers.error}</span>
          ) : (
            <>
              <strong>Real-world papers</strong> ({papers.from}–{papers.to}): papers in OpenAlex with &quot;{q.condition}&quot; and one of {RWE_TERMS.join(", ")} in the title or
              abstract, with an author at the institution (OpenAlex links authors to ROR organisations, sub-units included). Counted for the {nf(papers.counted)} rows
              matched to ROR; &quot;–&quot; where there is no match. Each count opens its papers. Publication experience, not patient numbers.
            </>
          )}
        </p>
        {sites.length === 0 ? (
          <p data-testid="si-none">No named institution in the selected countries for this search.</p>
        ) : (
          <form action={addToShortlist} data-testid="si-shortlist-form">
            <input type="hidden" name="search" value={withParams(sp, {})} />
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
              <input name="newName" maxLength={120} placeholder="Name of a new shortlist" aria-label="Name of a new shortlist" />
              <button type="submit" className="secondary">
                Add to shortlist
              </button>
              {typeof sp.shortlistError === "string" && <span className="issue-error small">{sp.shortlistError}</span>}
            </div>
          <div className="table-scroll">
            <table className="si-table" data-testid="si-table">
              <thead>
                <tr>
                  <th scope="col">
                    <span className="sr-only">Pick</span>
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
                {sites.slice(0, SHOWN).map((s, i) => (
                  <tr key={s.key} data-testid="si-row">
                    <td>
                      <input type="checkbox" name="site" value={shortlistKey(s)} aria-label={`Pick ${s.name}`} />
                    </td>
                    <td className="muted">{i + 1}</td>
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
                          </span>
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
                          {s.ror && holders.get(s.ror.id) && (
                            <span className="si-place" data-testid="si-rwd-xref">
                              RWD:{" "}
                              <Link href={`/sites?${withParams({ mode: "rwd", go: "1", holder: holders.get(s.ror.id)!.holderId }, {})}`}>
                                holds {holders.get(s.ror.id)!.names.length} {holders.get(s.ror.id)!.names.length === 1 ? "data source" : "data sources"} in the EMA catalogue
                              </Link>{" "}
                              ({holders.get(s.ror.id)!.names.slice(0, 3).join("; ")})
                            </span>
                          )}
                          {s.ror && <EhdenBadge names={ehden.get(s.ror.id)} />}
                          {s.ror && <ErnBadge info={ern.get(s.ror.id)} />}
                          {s.ror && erdri.get(s.ror.id) && (
                            <span className="si-place" data-testid="si-erdri-xref">
                              RWD:{" "}
                              <Link href={`/sites?${withParams({ mode: "rwd", cat: "erdri", go: "1", holder: erdri.get(s.ror.id)!.holderId }, {})}`}>
                                holds {erdri.get(s.ror.id)!.names.length} rare disease {erdri.get(s.ror.id)!.names.length === 1 ? "registry" : "registries"} in ERDRI
                              </Link>{" "}
                              ({erdri.get(s.ror.id)!.names.slice(0, 3).join("; ")})
                            </span>
                          )}
                          {s.ror && emaStudies.get(s.ror.id) && (
                            <span className="si-place" data-testid="si-emastudy-xref">
                              RWD:{" "}
                              <Link href={`/sites?${withParams({ mode: "rwd", view: "studies", go: "1", inst: emaStudies.get(s.ror.id)!.key }, {})}`}>
                                conducted {emaStudies.get(s.ror.id)!.n} real-world {emaStudies.get(s.ror.id)!.n === 1 ? "study" : "studies"} in the EMA catalogue
                              </Link>
                            </span>
                          )}
                          {s.ror && bbmri.get(s.ror.id) && (
                            <span className="si-place" data-testid="si-bbmri-xref">
                              RWD:{" "}
                              <Link href={`/sites?${withParams({ mode: "rwd", cat: "bbmri", go: "1", condition: q.condition, biobank: bbmri.get(s.ror.id)!.biobankId }, {})}`}>
                                {bbmri.get(s.ror.id)!.names.length} sample {bbmri.get(s.ror.id)!.names.length === 1 ? "collection" : "collections"} in the BBMRI-ERIC Directory
                              </Link>
                            </span>
                          )}
                          {s.ror && hdhHolders.get(s.ror.id) && (
                            <span className="si-place" data-testid="si-hdh-xref">
                              RWD:{" "}
                              <Link href={`/sites?${withParams({ mode: "rwd", cat: "hdhfr", go: "1", holder: hdhHolders.get(s.ror.id)!.holderId }, {})}`}>
                                holds {hdhHolders.get(s.ror.id)!.names.length} {hdhHolders.get(s.ror.id)!.names.length === 1 ? "dataset" : "datasets"} in the French national catalogue
                              </Link>{" "}
                              ({hdhHolders.get(s.ror.id)!.names.slice(0, 3).join("; ")})
                            </span>
                          )}
                          {s.ror && hri.get(s.ror.id) && (
                            <span className="si-place" data-testid="si-hri-xref">
                              RWD:{" "}
                              <Link href={`/sites?${withParams({ mode: "rwd", cat: "hri", go: "1", holder: hri.get(s.ror.id)!.holderId }, {})}`}>
                                holds {hri.get(s.ror.id)!.names.length} {hri.get(s.ror.id)!.names.length === 1 ? "dataset" : "datasets"} in the Health-RI catalogue
                              </Link>
                            </span>
                          )}
                          {s.ror && hdrHolders.get(s.ror.id) && (
                            <span className="si-place" data-testid="si-hdr-xref">
                              RWD:{" "}
                              <Link href={`/sites?${withParams({ mode: "rwd", cat: "hdruk", go: "1", holder: hdrHolders.get(s.ror.id)!.holderId }, {})}`}>
                                publishes {hdrHolders.get(s.ror.id)!.names.length} {hdrHolders.get(s.ror.id)!.names.length === 1 ? "dataset" : "datasets"} on the HDR UK Gateway
                              </Link>
                            </span>
                          )}
                          {s.ror && (
                            <span className="si-place" data-testid="si-ror">
                              ROR:{" "}
                              <a href={s.ror.id} target="_blank" rel="noreferrer">
                                {s.ror.name}
                              </a>
                              {s.ror.parent ? ` · part of ${s.ror.parent}` : ""}
                            </span>
                          )}
                          {s.wikidata && (s.wikidata.types.length > 0 || s.wikidata.beds) && (
                            <span className="si-place" data-testid="si-wikidata">
                              <a href={`https://www.wikidata.org/wiki/${s.wikidata.qid}`} target="_blank" rel="noreferrer">
                                Wikidata
                              </a>
                              :{" "}
                              {[
                                s.wikidata.types.slice(0, 2).join(", "),
                                s.wikidata.beds && `${nf(s.wikidata.beds.n)} beds (${s.wikidata.beds.year ?? "year not given"})`,
                              ]
                                .filter(Boolean)
                                .join(" · ")}
                            </span>
                          )}
                          {(() => {
                            const tops = siteTopicsByGroup(s, topicGroups, matchAll);
                            return tops.length ? (
                              <span className="si-place" data-testid="si-topics">
                                Topics:{" "}
                                {tops.map((t, k) => (
                                  <span key={t.id}>
                                    {k > 0 && " · "}
                                    {topicLabel.get(t.id)} ({t.n})
                                  </span>
                                ))}
                              </span>
                            ) : null;
                          })()}
                          <span className="si-place">
                            Lead sponsors: {s.sponsors.slice(0, 3).map((x) => `${x.name} (${x.n})`).join("; ")}
                            {s.sponsors.length > 3 ? ` and ${s.sponsors.length - 3} more` : ""}
                          </span>
                        </summary>
                        {s.variants.length > 0 && <p className="small muted">Also registered as: {s.variants.join("; ")}</p>}
                        <ul className="si-studies">
                          {s.studies.map((st) => (
                            <li key={st.key}>
                              {studyLinks(st).map((l, k) => (
                                <span key={l.label}>
                                  {k > 0 && " · "}
                                  <a href={l.href} target="_blank" rel="noreferrer">
                                    {l.label}
                                  </a>
                                </span>
                              ))}{" "}
                              {st.titleHidden ? <span className="muted">{shownTitle(st)}</span> : st.title}{" "}
                              <span className="muted small">
                                ({st.type === "OBSERVATIONAL" ? (st.patientRegistry ? "observational, registry" : "observational") : st.type.toLowerCase() || "type not given"}
                                {st.phase ? `, ${st.phase}` : ""}; start {st.start || "not given"}; {st.sponsor}; {st.scope === "site" ? "status at this site" : st.scope === "country" ? "status in this country" : "status of the study"}:{" "}
                                {st.siteStatus ? st.siteStatus.toLowerCase() : "not given"})
                              </span>
                            </li>
                          ))}
                        </ul>
                      </details>
                    </td>
                    <td className="strong">{s.studies.length}</td>
                    <td>{s.observational}</td>
                    <td>{s.recruitingHere}</td>
                    <td>{s.recentStarts}</td>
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
                ))}
              </tbody>
            </table>
          </div>
          </form>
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
                            <a href={ctStudy(id)} target="_blank" rel="noreferrer">
                              {id}
                            </a>
                          </span>
                        ))}
                        {u.studies.length > 6 && ` and ${u.studies.length - 6} more`}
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

      {view === "studies" && <StudyTable rows={studyList} />}
      {view === "sponsors" && <SponsorTable rows={sponsorList} />}

      <section className="card" aria-labelledby="si-limits-h">
        <h2 id="si-limits-h">Read before using the list</h2>
        <Limits />
        <Attribution fetched={fetched} />
      </section>
    </>
  );
}

function Limits() {
  return (
    <ul className="small">
      <li>A study at an institution shows experience with the condition. It says nothing about patient volumes, the data the site holds or its willingness to take part.</li>
      <li>
        Only ClinicalTrials.gov, EU CTIS, ISRCTN and DRKS are searched. CTIS holds interventional trials of medicines in the EU and EEA (all trials since 2023 and those
        moved from the earlier EU register), not observational studies; ISRCTN is strongest on UK and academic studies and gives recruitment dates, not a status.
        DRKS, the German register, has many observational and investigator-initiated studies; it has no search service, so the tool reads its daily export and
        matches the condition itself (all its words in the English title or condition text, or the ICD-10 category for common conditions), and it gives countries
        per study, not per institute. Studies only in other registries are missing.
      </li>
      <li>
        Names are grouped by spelling within a city, across the registries, and the institutions with the most studies are matched to ROR (the Research
        Organization Registry) so that different names of one organisation become one row. A match needs the same country, the same city (or a place within 25
        km) and the same identifying words, so hospitals of one group or campuses in other cities stay apart; some duplicates remain, and CTIS often names a legal
        entity where ClinicalTrials.gov names a hospital.
      </li>
      <li>The condition search follows each registry, which also matches related terms; open the studies to check them.</li>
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

function StudyTable({ rows }: { rows: StudyRow[] }) {
  return (
    <section className="card" aria-labelledby="si-studies-h" data-testid="si-study-view">
      <div className="chart-head">
        <h2 id="si-studies-h">Studies ({nf(rows.length)})</h2>
      </div>
      <p className="chart-sub">
        Every study with at least one site in the chosen countries, latest start first. Sites counts include sites without an institution name.
        {rows.length > VIEW_SHOWN ? ` The first ${VIEW_SHOWN} are shown; the studies CSV has all ${nf(rows.length)}.` : ""}
      </p>
      <div className="table-scroll">
        <table className="si-table" data-testid="si-study-table">
          <thead>
            <tr>
              <th scope="col">Study</th>
              <th scope="col">Type</th>
              <th scope="col">Status</th>
              <th scope="col">Start</th>
              <th scope="col">Lead sponsor</th>
              <th scope="col">Sites here</th>
              <th scope="col">Recruiting</th>
              <th scope="col">Countries</th>
            </tr>
          </thead>
          <tbody>
            {rows.slice(0, VIEW_SHOWN).map((r) => (
              <tr key={r.key} data-testid="si-study-row">
                <td className="si-name">
                  {r.links.map((l, k) => (
                    <span key={l.label}>
                      {k > 0 && " · "}
                      <a href={l.href} target="_blank" rel="noreferrer">
                        {l.label}
                      </a>
                    </span>
                  ))}
                  <span className="si-place">{r.title}</span>
                </td>
                <td className="small">
                  {r.type.toLowerCase() || "–"}
                  {r.phase ? <span className="muted"> · {r.phase}</span> : null}
                </td>
                <td className="small">{r.status || "–"}</td>
                <td className="si-nowrap">{r.start.slice(0, 7) || "–"}</td>
                <td className="small">{r.sponsor}</td>
                <td>{r.sites}</td>
                <td>{r.recruitingSites}</td>
                <td className="small">{r.countries.join(", ")}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function SponsorTable({ rows }: { rows: SponsorRow[] }) {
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
                <td className="strong">{r.studies}</td>
                <td>{r.observational}</td>
                <td>{r.recruiting}</td>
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

