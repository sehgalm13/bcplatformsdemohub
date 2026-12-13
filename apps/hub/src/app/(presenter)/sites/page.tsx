import Link from "next/link";
import { PageBand } from "@/components/brand/PageBand";
import { CtgovError, STUDY_CAP, searchStudies, type CtFetch } from "@/lib/ctgov";
import { getContent } from "@/lib/content";
import { requirePresenter } from "@/lib/session";
import {
  aggregateSites,
  COUNTRY_GROUPS,
  ctgovSearchUrl,
  EU27,
  parseSiteQuery,
  SiteQueryError,
  SORTS,
  sortSites,
  STATUS_SETS,
  type SiteQuery,
  type SiteResult,
  type SiteSort,
} from "@/lib/site-intel-model";

export const dynamic = "force-dynamic";

/** Rows shown on the page; the CSV has every site. */
const SHOWN = 150;
const STATUS_TEXT: Record<string, string> = {
  RECRUITING: "Recruiting",
  NOT_YET_RECRUITING: "Not yet recruiting",
  ACTIVE_NOT_RECRUITING: "Active, not recruiting",
  ENROLLING_BY_INVITATION: "Enrolling by invitation",
  COMPLETED: "Completed",
  TERMINATED: "Terminated",
  WITHDRAWN: "Withdrawn",
  SUSPENDED: "Suspended",
  UNKNOWN: "Unknown",
};
const nf = (n: number) => n.toLocaleString("en-GB");
const fmtStamp = (iso: string) => (iso ? iso.replace("T", " ").slice(0, 16) + " UTC" : "not given");
const ctStudy = (id: string) => `https://clinicaltrials.gov/study/${id}`;

type Params = Record<string, string | string[] | undefined>;

function withParams(base: Params, change: Params): string {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries({ ...base, ...change })) {
    if (v === undefined || k === "refresh") continue;
    for (const x of Array.isArray(v) ? v : [v]) if (x !== "") p.append(k, x);
  }
  return p.toString();
}

export default async function SiteIntelligencePage({ searchParams }: { searchParams: Promise<Params> }) {
  await requirePresenter();
  const sp = await searchParams;
  const conditions = getContent().synthetic.indications.map((i) => i.name);
  const sort = (typeof sp.sort === "string" && sp.sort in SORTS ? sp.sort : "studies") as SiteSort;
  const recentFrom = new Date().getUTCFullYear() - 4;

  let q: SiteQuery | null = null;
  let error: string | null = null;
  let fetched: CtFetch | null = null;
  let result: SiteResult | null = null;
  try {
    q = parseSiteQuery(sp);
    if (q) {
      fetched = await searchStudies(q, { refresh: sp.refresh === "1" });
      result = aggregateSites(fetched.studies, q.countries, recentFrom);
    }
  } catch (e) {
    if (e instanceof SiteQueryError || e instanceof CtgovError) error = e.message;
    else throw e;
  }
  const chosen = new Set(q?.countries ?? (Array.isArray(sp.countries) ? sp.countries : sp.countries ? [sp.countries] : ["Germany"]));
  const types = new Set(q?.types ?? []);
  const cond = q?.condition ?? (typeof sp.condition === "string" ? sp.condition : "");
  const presetBase: Params = { ...sp, countries: undefined };

  return (
    <>
      <PageBand eyebrow="Prepare" icon="sites" title="Site Intelligence" testid="si-band">
        <p>
          Candidate sites for an RWE study, from the institutions that have run studies on a condition, by country. Real
          public data from ClinicalTrials.gov: not synthetic, not the BC Platforms partner network. Internal use only:
          keep it off slides and account pages.
        </p>
      </PageBand>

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
          <span className="muted small">Reads ClinicalTrials.gov live (results are kept for 12 hours). Large searches can take up to a minute.</span>
        </div>
      </form>

      {error && (
        <p className="card issue-error" role="alert" data-testid="si-error">
          {error}
        </p>
      )}

      {q && fetched && result && <Results q={q} sp={sp} sort={sort} fetched={fetched} r={result} recentFrom={recentFrom} />}

      {!q && !error && (
        <section className="card">
          <h2>How to use it</h2>
          <ol>
            <li>Enter the condition of the RWE study and tick the countries in scope.</li>
            <li>Narrow by study type, status or start year if needed (observational studies show RWE experience).</li>
            <li>Read the ranked institutions, open their studies on ClinicalTrials.gov, and download the CSV for the team.</li>
          </ol>
          <Limits />
        </section>
      )}
    </>
  );
}

function Results({ q, sp, sort, fetched, r, recentFrom }: { q: SiteQuery; sp: Params; sort: SiteSort; fetched: CtFetch; r: SiteResult; recentFrom: number }) {
  const sites = sortSites(r.sites, sort);
  const query = withParams(sp, {});
  return (
    <>
      <section className="card" data-testid="si-summary" aria-labelledby="si-sum-h">
        <div className="chart-head">
          <h2 id="si-sum-h">Candidate sites for {q.condition}</h2>
          <span className="si-source">Real data · ClinicalTrials.gov</span>
        </div>
        <dl className="si-kpis">
          <div>
            <dt data-testid="si-studies">{nf(fetched.total)}</dt>
            <dd>studies matched</dd>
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
        {fetched.capped && (
          <p className="issue-warning small" data-testid="si-capped">
            Only the first {nf(STUDY_CAP)} of {nf(fetched.total)} studies were read. Narrow the search (countries, study type, status or start year) for a complete list.
          </p>
        )}
        <p className="small">
          <a href={ctgovSearchUrl(q)} target="_blank" rel="noreferrer">
            Open a similar search on ClinicalTrials.gov
          </a>{" "}
          · <a href={`/sites/export?${query}`} data-testid="si-csv">Download CSV (all {nf(r.sites.length)} sites)</a> ·{" "}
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
          Each study counts once per institution. &quot;Recruiting here&quot; is the site&apos;s own status in the record; &quot;recent&quot; means started in {recentFrom} or
          later. Open a row for its studies.{sites.length > SHOWN ? ` The first ${SHOWN} are shown; the CSV has all ${nf(sites.length)}.` : ""}
        </p>
        {sites.length === 0 ? (
          <p data-testid="si-none">No named institution in the selected countries for this search.</p>
        ) : (
          <div className="table-scroll">
            <table className="si-table" data-testid="si-table">
              <thead>
                <tr>
                  <th scope="col">#</th>
                  <th scope="col">Institution</th>
                  <th scope="col">Studies</th>
                  <th scope="col">Observational</th>
                  <th scope="col">Recruiting here</th>
                  <th scope="col">Recent</th>
                  <th scope="col">Latest start</th>
                </tr>
              </thead>
              <tbody>
                {sites.slice(0, SHOWN).map((s, i) => (
                  <tr key={s.key} data-testid="si-row">
                    <td className="muted">{i + 1}</td>
                    <td className="si-name">
                      <details>
                        <summary>
                          <span className="si-inst">{s.name}</span>
                          <span className="si-place">
                            {s.city ? `${s.city}, ` : ""}
                            {s.country}
                          </span>
                          <span className="si-place">
                            Lead sponsors: {s.sponsors.slice(0, 3).map((x) => `${x.name} (${x.n})`).join("; ")}
                            {s.sponsors.length > 3 ? ` and ${s.sponsors.length - 3} more` : ""}
                          </span>
                        </summary>
                        {s.variants.length > 0 && <p className="small muted">Also registered as: {s.variants.join("; ")}</p>}
                        <ul className="si-studies">
                          {s.studies.map((st) => (
                            <li key={st.nctId}>
                              <a href={ctStudy(st.nctId)} target="_blank" rel="noreferrer">
                                {st.nctId}
                              </a>{" "}
                              {st.title}{" "}
                              <span className="muted small">
                                ({st.type === "OBSERVATIONAL" ? (st.registry ? "observational, registry" : "observational") : st.type.toLowerCase() || "type not given"}
                                {st.phases.length && st.phases[0] !== "NA" ? `, ${st.phases.join("/").replace(/PHASE/g, "phase ").toLowerCase()}` : ""}; started {st.start || "not given"}; {st.sponsor}; status at this site:{" "}
                                {STATUS_TEXT[st.siteStatus] ?? (st.siteStatus ? st.siteStatus.toLowerCase() : "not given")})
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
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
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
      <li>Only studies registered on ClinicalTrials.gov are included. Studies registered only in the EU Clinical Trials Information System (CTIS) or other registries are not.</li>
      <li>Names are grouped by spelling within a city. Departments of one hospital, or a hospital registered under different names or cities, can appear as separate rows.</li>
      <li>The condition search follows ClinicalTrials.gov, which also matches related terms; open the studies to check them.</li>
      <li>No contact details are read or shown. Contact sites through the usual BC Platforms channels.</li>
    </ul>
  );
}

function Attribution({ fetched }: { fetched: CtFetch }) {
  return (
    <p className="small muted si-attribution" data-testid="si-attribution">
      Source: ClinicalTrials.gov, a database of the U.S. National Library of Medicine. Data processed by ClinicalTrials.gov: {fmtStamp(fetched.dataTimestamp)}. Read by the
      hub: {fmtStamp(fetched.retrievedAt)}
      {fetched.fixture ? " (test fixture, not live data)" : ""}. Changes made: facility names cleaned (site numbers removed) and grouped by spelling, city and country; sponsor
      placeholders listed separately; studies counted once per institution.
    </p>
  );
}
