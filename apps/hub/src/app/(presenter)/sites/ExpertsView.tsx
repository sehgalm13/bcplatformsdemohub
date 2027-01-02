import Link from "next/link";
import { Info, InfoTip } from "@/components/sites/Info";
import { MoreRows } from "@/components/sites/MoreRows";
import { ProgressSlot } from "@/components/sites/ProgressSlot";
import { SoftForm } from "@/components/sites/SoftForm";
import { NoResults } from "@/components/sites/SourceNote";
import { StudyCount } from "@/components/sites/StudyCount";
import { PartnerBadges } from "@/components/partners/PartnerBadges";
import { expertSources, runExperts } from "@/lib/experts";
import { EXPERT_SORTS, filterExperts, parseExpertFilter, type ExpertRow } from "@/lib/experts-model";
import { siteMarks, type PartnerIndex } from "@/lib/partner-match-model";
import { PublicationsError } from "@/lib/publications";
import { chosenNames, countryName, PUBLICATION_YEARS, withTrialSites } from "@/lib/publications-model";
import type { Site, SiteQuery } from "@/lib/site-intel-model";

type Params = Record<string, string | string[] | undefined>;
const nf = (n: number) => n.toLocaleString("en-GB");
const SHOWN = 25;
const ROWS_TOP = 200;
/** The address of the view without its filter. */
const allOf = (query: string) => {
  const u = new URLSearchParams(query);
  for (const k of EXPERT_KEYS) u.delete(k);
  return u;
};
/** The view's own fields: not part of the search. */
export const EXPERT_KEYS = ["who", "ecountry", "eror", "esort"];

export function ExpertsLoading({ query }: { query: string }) {
  return (
    <section className="card si-loading" data-testid="kol-loading">
      <ProgressSlot part="kols" query={query} title="Finding the KOLs">
        <strong>Finding the KOLs…</strong>
        <div className="bar" style={{ width: "70%" }} />
        <div className="bar" style={{ width: "90%" }} />
      </ProgressSlot>
      <span className="small muted">A common condition can take a few minutes the first time; the other views are ready.</span>
    </section>
  );
}

type Found = Awaited<ReturnType<typeof runExperts>>;

/** How they are found and what to know before writing to somebody: the same behind the "i" wherever KOLs stand. */
function AboutExperts({ p, x }: Found) {
  const from = new Date().getUTCFullYear() - 4;
  return (
    <Info title="How the KOLs are found" testid="kol-about">
      <p>
        People with at least two study papers on the disease in PubMed in the last {PUBLICATION_YEARS} years who work in the chosen countries by their own address. First come those with the most papers since {from} and as first or last author. People at companies are left out.
      </p>
      <p>
        <strong>How good is this order?</strong> Tested in four diseases and countries on papers up to 2021: of the first ten people, 30 of 40 went on to co-write a guideline on the disease.
      </p>
      <p>
        <strong>Guidelines:</strong> guidelines and consensus papers with the disease in their title, from any country{x.guidelines.failed ? "; they could not be read this time" : ` (${nf(x.guidelines.read)}${x.guidelines.total > x.guidelines.read ? ` of ${nf(x.guidelines.total)}` : ""} read)`}. <strong>Studies led:</strong> studies of this search on ClinicalTrials.gov that name the person as principal investigator or study chair
        {x.leads.failed ? "; they could not be read this time" : `. Most studies name nobody, and ${nf(x.leads.others)} named leaders are not in this list`}.
      </p>
      <h3>Read before you write to somebody</h3>
      <ul>
        <li>Papers show who is active, not who has patients or wants to take part. Somebody can have moved since their last paper.</li>
        <li>People are told apart by their ORCID iD and OpenAlex&apos;s number. &quot;Same name&quot; marks another entry with exactly the same name: it can be another person, or the same one registered twice. Entries of one name at one hospital that never share a paper are joined.</li>
        <li>These are real people&apos;s data from public sources, for internal use. No email addresses or telephone numbers are read or shown, and the list is never part of a saved search, a shared link, a report or a slide.</li>
      </ul>
      <h3>Sources</h3>
      {expertSources(p, x).map((l) => (
        <p key={l} className="small">
          {l}
        </p>
      ))}
    </Info>
  );
}
/** A person's number, opening the papers it counts. */
const papersOf = (query: string) =>
  function papers(e: ExpertRow, n: number, which: string, what: string, words = false) {
    const count = <StudyCount n={n} noun="paper" heading={`${e.name}: ${nf(n)} ${what}`} src={`/sites/publications?${query}&person=${encodeURIComponent(e.id)}&which=${which}`} testId={`kol-${which}`} />;
    return words ? <>{count} {what}</> : count;
  };

/** The key opinion leaders of a search: one row per person, each number opening the papers, guidelines or studies it counts. */
export async function ExpertsView({ q, sp, sites, partnerIdx, query, at, placeOf, shown = SHOWN }: { q: SiteQuery; sp: Params; sites: Site[]; partnerIdx: PartnerIndex | null; query: string; /** Where the view stands, when that is not the page of the search itself (a feasibility study, the Results page): its page, and what its address always holds. */ at?: { path: string; keep: Record<string, string | string[]> }; /** A hospital's place in that study's ranking, by its ROR identifier. */ placeOf?: (ror: string) => number | undefined; /** How many rows show before "Show all". */ shown?: number }) {
  let found: Found;
  try {
    found = await runExperts(q, chosenNames(sp.names));
  } catch (e) {
    if (!(e instanceof PublicationsError)) throw e;
    return (
      <p className="card issue-error" role="alert" data-testid="kol-error">
        The papers could not be read, so there are no KOLs to show: {e.message.replace(/\.?$/, ".")}
      </p>
    );
  }
  const { p, x } = found;
  if (x.failed)
    return (
      <p className="card issue-warning" role="status" data-testid="kol-failed">
        The authors of the papers could not be read: {x.failed.replace(/\.?$/, ".")} Reload the page in a minute.
      </p>
    );
  const f = parseExpertFilter(sp);
  const rows = filterExperts(x.rows, f, countryName);
  const countries = [...x.rows.reduce((m, e) => m.set(countryName(e.orgs[0].cc), (m.get(countryName(e.orgs[0].cc)) ?? 0) + 1), new Map<string, number>())].sort((a, b) => b[1] - a[1]);
  // The trial site each workplace is, and its place for the study.
  const site = new Map(withTrialSites(p.rows, sites).flatMap((r) => (r.ror && r.site ? [[r.ror, r.site.keys] as const] : [])));
  const from = new Date().getUTCFullYear() - 4;
  const papers = papersOf(query);
  return (
    <section className="card" aria-labelledby="kol-h" data-testid="kol">
      <div className="chart-head">
        <h2 id="kol-h">Key opinion leaders (KOLs)</h2>
        <AboutExperts p={p} x={x} />
        {x.rows.length > 0 && (
          <a className="sx-link" href={`/sites/export?${query}`} data-testid="si-csv">
            Download CSV ({nf(rows.length)} {rows.length === 1 ? "person" : "people"})
          </a>
        )}
      </div>
      {!p.complete && (
        <p className="issue-warning small" data-testid="kol-partial">
          Only {nf(p.papers.length)} of {nf(p.total)} papers were read, so somebody can be missing or stand too low. Choose fewer countries or add other terms for all of them.
        </p>
      )}
      {x.rows.length === 0 ? (
        <NoResults testid="kol-none" what="people with two papers" tips={["Tick more countries.", "Tick more names of the condition in the Publications view."]} />
      ) : (
        <>
          <SoftForm action={at?.path ?? "/sites"} className="kol-filter" testId="kol-filter" usual={{ esort: "active" }} key={query}>
            {Object.entries(at?.keep ?? sp).flatMap(([k, v]) => (EXPERT_KEYS.includes(k) || k === "page" || k === "refresh" || v === undefined ? [] : (Array.isArray(v) ? v : [v]).map((y, i) => <input key={`${k}${i}`} type="hidden" name={k} value={y} />)))}
            <label>
              <span className="sr-only">Find</span>
              <input name="who" type="search" maxLength={80} defaultValue={f.who} placeholder="Person, hospital or city" data-testid="kol-who" />
            </label>
            {countries.length > 1 && (
              <label>
                <span className="sr-only">Country</span>
                <select name="ecountry" defaultValue={f.country} data-testid="kol-country">
                  <option value="">All {countries.length} countries</option>
                  {countries.map(([c, n]) => (
                    <option key={c} value={c}>
                      {c} ({nf(n)})
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label>
              <span className="sr-only">Order</span>
              <select name="esort" defaultValue={f.sort} data-testid="kol-sort">
                {Object.entries(EXPERT_SORTS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </label>
            <button type="submit" className="secondary">
              Apply
            </button>
          </SoftForm>
          {f.ror && (
            <p className="small" data-testid="kol-at">
              {rows.length ? <>People who work at {x.rows.flatMap((e) => e.orgs).find((o) => o.ror.endsWith(`/${f.ror}`))?.name}, also beside another hospital. </> : "Nobody with two papers on the disease names this hospital as their workplace. "}
              <Link href={at ? `${at.path}?${new URLSearchParams(Object.entries(at.keep).flatMap(([k, v]) => [v].flat().map((x) => [k, x])))}` : `/sites?${allOf(query)}`}>Show everybody</Link>
            </p>
          )}
          {rows.length === 0 ? (
            !f.ror && <p data-testid="kol-nobody">Nobody passes these filters.</p>
          ) : (
            <MoreRows total={Math.min(rows.length, ROWS_TOP)} shown={shown} what="people">
              <div className="table-scroll">
                <table className="si-table kol-table" data-testid="kol-table">
                  <thead>
                    <tr>
                      <th scope="col">Person</th>
                      <th scope="col">Workplace</th>
                      <th scope="col">Papers</th>
                      <th scope="col">Since {from}</th>
                      <th scope="col">
                        First or last author <InfoTip text="The first author usually did the work; the last author usually led it." />
                      </th>
                      <th scope="col">Guidelines</th>
                      <th scope="col">Studies led</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.slice(0, ROWS_TOP).map((e, i) => {
                      const [main, ...more] = e.orgs;
                      const keys = site.get(main.ror);
                      const place = keys && placeOf?.(main.ror);
                      return (
                        <tr key={e.id} className={i >= shown ? "si-extra" : undefined} data-testid="kol-row">
                          <td className="si-name">
                            <span className="si-inst">{e.name}</span>
                            <span className="si-place si-flush">
                              {e.orcids.length === 0 && "No ORCID iD"}
                              {e.orcids.map((o, k) => (
                                <a key={o} href={`https://orcid.org/${o}`} target="_blank" rel="noreferrer" className={k ? "kol-next" : undefined}>
                                  ORCID{k ? ` ${k + 1}` : ""}
                                </a>
                              ))}
                              {e.twin && (
                                <span className="kol-twin" title={`Another entry with this name has ${nf(e.twin.papers)} papers at ${e.twin.at}. Check whether it is the same person.`} data-testid="kol-twin">
                                  Same name: {nf(e.twin.papers)} papers at {e.twin.at}
                                </span>
                              )}
                            </span>
                          </td>
                          <td>
                            {main.ror ? (
                              <a href={main.ror} target="_blank" rel="noreferrer">
                                {main.name}
                              </a>
                            ) : (
                              main.name
                            )}
                            <span className="si-place si-flush">
                              {[main.city, countryName(main.cc)].filter(Boolean).join(", ")}
                              {keys && (place ? ` · trial site, rank ${nf(place)}` : " · also a trial site")}
                            </span>
                            {more.length > 0 && <span className="si-place si-flush">Also: {more.slice(0, 2).map((o) => o.name).join("; ")}</span>}
                            <PartnerBadges marks={siteMarks(partnerIdx, { name: main.name, city: main.city, country: countryName(main.cc) })} short />
                          </td>
                          <td className="strong">{papers(e, e.papers.length, "all", e.papers.length === 1 ? "paper" : "papers")}</td>
                          <td>{papers(e, e.recent.length, "recent", `since ${from}`)}</td>
                          <td>{papers(e, e.lead.length, "lead", "as first or last author")}</td>
                          <td>{x.guidelines.failed ? "–" : papers(e, e.guidelines.length, "guidelines", "guidelines and consensus papers")}</td>
                          <td>
                            {x.leads.failed ? (
                              "–"
                            ) : (
                              <StudyCount n={e.leads.length} heading={`${e.name}: studies led`} refs={e.leads.map((l) => ({ key: l.study, links: [{ label: l.study, href: `https://clinicaltrials.gov/study/${l.study}` }] }))} testId="kol-leads" />
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              {rows.length > ROWS_TOP && <p className="small muted">The first {nf(ROWS_TOP)} are on this page; the CSV has all.</p>}
            </MoreRows>
          )}
        </>
      )}
    </section>
  );
}

const TOP = 8;
/** The first KOLs of a search, above the map of its hospitals: who they are, where they work and what stands behind them; the KOLs view has everybody. */
export async function TopExperts({ q, sp, partnerIdx, query, all }: { q: SiteQuery; sp: Params; partnerIdx: PartnerIndex | null; query: string; /** The address of the KOLs view. */ all: string }) {
  const found = await runExperts(q, chosenNames(sp.names)).catch((e: unknown) => {
    if (e instanceof PublicationsError) return e.message;
    throw e;
  });
  const failed = typeof found === "string" ? found : found.x.failed;
  if (typeof found === "string" || failed)
    return (
      <section className="sx-panel kt" data-testid="kt">
        <h2>Key opinion leaders (KOLs)</h2>
        <p className="issue-warning small" role="status" data-testid="kt-failed">
          They could not be found this time: {failed!.replace(/\.?$/, ".")} Reload the page in a minute.
        </p>
      </section>
    );
  const { p, x } = found;
  const papers = papersOf(query);
  return (
    <section className="sx-panel kt" aria-labelledby="kt-h" data-testid="kt">
      <div className="kt-head">
        <h2 id="kt-h">Key opinion leaders (KOLs)</h2>
        <AboutExperts p={p} x={x} />
        {x.rows.length > 0 && (
          <Link className="btn" href={all} prefetch={false} data-testid="kt-all">
            {x.rows.length > TOP ? `See all ${nf(x.rows.length)} KOLs` : "Open the KOLs"}
          </Link>
        )}
      </div>
      {!p.complete && (
        <p className="issue-warning small">
          Only {nf(p.papers.length)} of {nf(p.total)} papers were read, so somebody can be missing or stand too low.
        </p>
      )}
      {x.rows.length === 0 ? (
        <p data-testid="kt-none">Nobody in the chosen countries has two study papers on this disease.</p>
      ) : (
        <ol className="kt-list">
          {x.rows.slice(0, TOP).map((e, i) => {
            const org = e.orgs[0];
            return (
              <li key={e.id} data-testid="kt-person">
                <span className="kt-n" aria-hidden="true">
                  {i + 1}
                </span>
                <div>
                  <strong>{e.name}</strong>
                  <span className="kt-at" title={org.name}>
                    {org.name}
                  </span>
                  <span className="kt-at">
                    {[org.city, countryName(org.cc)].filter(Boolean).join(", ")}
                    <PartnerBadges marks={siteMarks(partnerIdx, { name: org.name, city: org.city, country: countryName(org.cc) })} short />
                  </span>
                  <span className="kt-work">
                    <span>{papers(e, e.papers.length, "all", "papers", true)}</span>
                    {e.guidelines.length > 0 && <span>{papers(e, e.guidelines.length, "guidelines", e.guidelines.length === 1 ? "guideline" : "guidelines", true)}</span>}
                    {e.leads.length > 0 && (
                      <span>
                        <StudyCount n={e.leads.length} heading={`${e.name}: studies led`} refs={e.leads.map((l) => ({ key: l.study, links: [{ label: l.study, href: `https://clinicaltrials.gov/study/${l.study}` }] }))} testId="kt-leads" /> {e.leads.length === 1 ? "study led" : "studies led"}
                      </span>
                    )}
                  </span>
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
/** In its place while they are looked for: as tall as the list, so that the map under it stays where it is. */
export function TopExpertsLoading({ query }: { query: string }) {
  return (
    <section className="sx-panel kt kt-wait" data-testid="kt-loading">
      <ProgressSlot part="kols" query={query} title="Finding the KOLs">
        <strong>Finding the KOLs…</strong>
      </ProgressSlot>
      <span className="small muted">A common disease can take a few minutes the first time; everything below is ready.</span>
    </section>
  );
}
