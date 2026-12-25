import Link from "next/link";
import { PartnerBadges } from "@/components/partners/PartnerBadges";
import { MoreRows } from "@/components/sites/MoreRows";
import { InfoTip, NoResults } from "@/components/sites/SourceNote";
import { StudyCount } from "@/components/sites/StudyCount";
import { SubmitButton } from "@/components/sites/SubmitButton";
import { siteMarks, onLists, type PartnerIndex } from "@/lib/partner-match-model";
import { chosenNames, countryName, isChoice, isTrial, ORG_KINDS, PAPER_CHOICES, PAPER_TYPES, PAPERS_READ, paperUrl, PUBLICATION_YEARS, trialsOfPapers, trialUrl, unconfirmed, withTrialSites, type OrgKind, type OrgShown, type Paper, type PaperChoice, type PaperTrial } from "@/lib/publications-model";
import { PUBMED_LINK_MAX } from "@/lib/pubmed-model";
import { publicationSources, PublicationsError, runPublications, type Publications } from "@/lib/publications";
import type { RegStudy, Site, SiteQuery } from "@/lib/site-intel-model";

type Params = Record<string, string | string[] | undefined>;
const nf = (n: number) => n.toLocaleString("en-GB");
const HOSPITALS_SHOWN = 25;
const PAPERS_SHOWN = 25;
/** Rows sent with the page: hospitals, and papers; the CSV has all. */
const ROWS_TOP = 300;
const PAPERS_TOP = 100;
/** Trial numbers shown per paper (pooled analyses name dozens). */
const TRIALS_SHOWN = 3;

/** What a search's publications view shows while PubMed and OpenAlex answer: the registry results above it are there already. */
export function PublicationsLoading() {
  return (
    <section className="card si-loading" role="status" data-testid="pub-loading">
      <strong>Reading the publications…</strong>
      <span className="small muted">PubMed for the papers, OpenAlex for the hospitals. A common condition can take a few minutes the first time.</span>
      <div className="bar" style={{ width: "70%" }} />
      <div className="bar" style={{ width: "90%" }} />
    </section>
  );
}

/**
 * The publications of a registry search: study papers of every design in PubMed that name the condition, each with its
 * study type, and the hospitals their authors work at. "Trial site" (a registry lists it) and "author's hospital" (someone there co-wrote a paper) are different facts
 * and never added together. Read only when this view is opened.
 */
export async function PublicationsView({ q, sp, studies, sites, partnerIdx, query }: { q: SiteQuery; sp: Params; studies: RegStudy[]; sites: Site[]; partnerIdx: PartnerIndex | null; query: string }) {
  let p: Publications;
  try {
    p = await runPublications(q, chosenNames(sp.names));
  } catch (e) {
    if (!(e instanceof PublicationsError)) throw e;
    return (
      <p className="card issue-error" role="alert" data-testid="pub-error">
        The publications could not be read: {e.message.replace(/\.?$/, ".")} The registry results in the other views are not affected.
      </p>
    );
  }
  const kind: OrgKind = typeof sp.kind === "string" && sp.kind in ORG_KINDS ? (sp.kind as OrgKind) : "hospital";
  const all = withTrialSites(p.rows, sites);
  const marks = new Map(all.map((r) => [r.ror || r.name, siteMarks(partnerIdx, { name: r.name, city: r.city, country: countryName(r.cc) })]));
  // One study type chosen: only its papers count in the tables, and the ranking follows it.
  const choice: PaperChoice | null = typeof sp.ptype === "string" && sp.ptype in PAPER_CHOICES ? (sp.ptype as PaperChoice) : null;
  const paperOf = new Map(p.papers.map((x) => [x.pmid, x]));
  const count = (r: OrgShown, test: (x: Paper) => boolean) => r.confirmed.filter((x) => test(paperOf.get(x)!)).length;
  const chosen = (r: OrgShown) => (choice ? count(r, (x) => isChoice(x, choice)) : r.confirmed.length);
  const hospitals = all.filter((r) => r.kind === "hospital" && r.confirmed.length > 0);
  const sure = all.filter((r) => chosen(r) > 0);
  const rows = sure.filter((r) => r.kind === kind);
  if (choice && p.complete) rows.sort((a, b) => chosen(b) - chosen(a) || b.confirmed.length - a.confirmed.length);
  // The numbers of a row beside all its papers: the type chosen, and the two broad kinds.
  const columns: { which: PaperChoice | "trials"; label: string; n: (r: OrgShown) => number }[] = [
    ...(choice && choice !== "observational" ? [{ which: choice, label: PAPER_CHOICES[choice], n: chosen }] : []),
    { which: "trials", label: "Clinical trials", n: (r) => count(r, isTrial) },
    { which: "observational", label: "Observational", n: (r) => count(r, (x) => isChoice(x, "observational")) },
  ];
  const open = all.filter((r) => r.kind === kind && !r.confirmed.length);
  const trials = trialsOfPapers(studies, p.papers);
  // Papers about trials this search found come first.
  const shown = choice ? p.papers.filter((x) => isChoice(x, choice)) : p.papers;
  const here = new Set(shown.filter((x) => trials.get(x.pmid)?.some((t) => t.here)).map((x) => x.pmid));
  const listed = [...shown.filter((x) => here.has(x.pmid)), ...shown.filter((x) => !here.has(x.pmid))];
  const href = (k: OrgKind, c: PaperChoice | null) => {
    const u = new URLSearchParams(query);
    u.delete("kind");
    u.delete("ptype");
    if (k !== "hospital") u.set("kind", k);
    if (c) u.set("ptype", c);
    return `/sites?${u}`;
  };
  const papersSrc = (r: { ror: string }, which: "confirmed" | "open" | "trials" | PaperChoice) => `/sites/publications?${query}&org=${encodeURIComponent(r.ror)}&which=${which}`;
  const what = kind === "hospital" ? "hospitals" : ORG_KINDS[kind].toLowerCase();
  return (
    <>
      <section className="card" aria-labelledby="pub-h" data-testid="pub-summary">
        <div className="chart-head">
          <h2 id="pub-h">Publications on {q.condition}</h2>
          <span className="si-source">Real data · PubMed + OpenAlex</span>
        </div>
        <NamesForm p={p} sp={sp} />
        {p.papers.length > 0 && (
          <dl className="si-kpis" data-testid="pub-kpis">
            <div>
              <dt data-testid="pub-total">
                {p.url.length <= PUBMED_LINK_MAX ? (
                  <a href={p.url} target="_blank" rel="noreferrer" title="Open the same search in PubMed">
                    {p.complete ? nf(p.papers.length) : `${nf(p.papers.length)} of ${nf(p.total)}`}
                  </a>
                ) : p.complete ? (
                  nf(p.papers.length)
                ) : (
                  `${nf(p.papers.length)} of ${nf(p.total)}`
                )}
              </dt>
              <dd>{p.complete ? `study papers of every design, last ${PUBLICATION_YEARS} years` : "study papers read, PubMed's most relevant first"}</dd>
            </div>
            {p.complete && !p.orgsFailed && (
              <>
                <div>
                  <dt data-testid="pub-hospitals">{nf(hospitals.length)}</dt>
                  <dd>
                    hospitals and clinics whose staff co-wrote them
                    <span className="muted si-kpi-sub">
                      in {nf(new Set(hospitals.map((r) => r.cc)).size)} {new Set(hospitals.map((r) => r.cc)).size === 1 ? "country" : "countries"}
                    </span>
                  </dd>
                </div>
                <div>
                  <dt data-testid="pub-also">{nf(hospitals.filter((r) => r.site).length)}</dt>
                  <dd>of them also found as trial sites</dd>
                </div>
                {partnerIdx && (
                  <div>
                    <dt data-testid="pub-partners">{nf(hospitals.filter((r) => onLists(marks.get(r.ror || r.name)!)).length)}</dt>
                    <dd>of them on our partner lists</dd>
                  </div>
                )}
              </>
            )}
          </dl>
        )}
        {!p.complete && (
          <p className="issue-warning small" data-testid="pub-partial">
            PubMed has {nf(p.total)} papers and only {nf(p.papers.length)} were read, so the hospitals below are examples, listed by country and name, not ranked or totalled. Choose fewer
            countries or add other terms for a complete list.
          </p>
        )}
        {(q.types.length > 0 || q.status !== "any" || q.since || q.topic) && (
          <p className="small muted" data-testid="pub-filters">
            The study type, status, start year and topic of your search apply to the registries, not to papers.
          </p>
        )}
        {p.papers.length > 0 && (
          <div className="si-toolbar">
            <a className="btn secondary" href={`/sites/export?${query}`} data-testid="si-csv">
              Download CSV ({nf(p.papers.length)} papers, {nf(p.rows.length)} organisations)
            </a>
          </div>
        )}
        {p.papers.length > 0 && (
          <nav className="si-views si-wrap no-print" aria-label="Study type" data-testid="pub-types">
            {([null, ...Object.keys(PAPER_CHOICES)] as (PaperChoice | null)[]).map((c) => (
              <Link key={c ?? "all"} href={href(kind, c)} aria-current={c === choice ? "page" : undefined} prefetch={false} scroll={false}>
                {c ? PAPER_CHOICES[c] : "All studies"} {c && <span className="muted">({nf(p.papers.filter((x) => isChoice(x, c)).length)})</span>}
              </Link>
            ))}
          </nav>
        )}
        <About p={p} />
      </section>

      {p.papers.length === 0 && (
        <section className="card">
          <NoResults testid="pub-none" what="study papers" tips={["Tick more names of the condition above, or check its spelling.", "Tick more countries: a paper counts when an author's address names one of them.", "Remove the other terms."]} />
        </section>
      )}

      {p.orgsFailed && (
        <p className="card issue-warning small" role="status" data-testid="pub-orgs-failed">
          The hospitals of the authors could not be read: {p.orgsFailed.replace(/\.?$/, ".")} The papers are below.
        </p>
      )}

      {p.papers.length > 0 && !p.orgsFailed && (
        <section className="card" aria-labelledby="pub-org-h" data-testid="pub-orgs">
          <div className="chart-head">
            <h2 id="pub-org-h">{kind === "hospital" ? "Hospitals" : ORG_KINDS[kind]} in these papers{choice && `: ${PAPER_CHOICES[choice]}`}</h2>
          </div>
          <p className="chart-sub">Someone there co-wrote the paper. That does not show that patients were recruited there.</p>
          <nav className="si-views si-wrap no-print" aria-label="Kind of organisation" data-testid="pub-kinds">
            {(Object.keys(ORG_KINDS) as OrgKind[]).map((k) => (
              <Link key={k} href={href(k, choice)} aria-current={k === kind ? "page" : undefined} prefetch={false} scroll={false}>
                {ORG_KINDS[k]} <span className="muted">({nf(sure.filter((r) => r.kind === k).length)})</span>
              </Link>
            ))}
          </nav>
          {rows.length > 0 ? (
            <MoreRows total={Math.min(rows.length, ROWS_TOP)} shown={HOSPITALS_SHOWN} what={what}>
              <div className="table-scroll">
                <table className="si-table" data-testid="pub-org-table">
                  <thead>
                    <tr>
                      <th scope="col">{kind === "hospital" ? "Author's hospital" : "Author's organisation"}</th>
                      <th scope="col">Country</th>
                      <th scope="col">
                        Papers <InfoTip text="Papers with an author whose own address names this organisation. Papers OpenAlex links to it without that are given apart." />
                      </th>
                      {columns.map((c) => (
                        <th key={c.which} scope="col">
                          {c.label}
                        </th>
                      ))}
                      <th scope="col">
                        In the registries <InfoTip text="Whether this search found it as a trial site, matched by its ROR identifier. Part of a trial site: the registries list the organisation it belongs to, not this hospital itself. No match found does not mean that it is not a trial site: the registries may spell it differently." />
                      </th>
                      {partnerIdx && <th scope="col">Our partners</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {rows.slice(0, ROWS_TOP).map((r, i) => {
                      const rest = unconfirmed(r).length;
                      return (
                        <tr key={r.ror || r.name} className={i >= HOSPITALS_SHOWN ? "si-extra" : undefined} data-testid="pub-org-row">
                          <td className="si-name">
                            {r.ror ? (
                              <a className="si-inst" href={r.ror} target="_blank" rel="noreferrer" title="Open its ROR record">
                                {r.name}
                              </a>
                            ) : (
                              <span className="si-inst">{r.name}</span>
                            )}
                            <span className="si-place">
                              {r.city}
                              {r.parent && `${r.city ? " · " : ""}part of ${r.parent}`}
                            </span>
                          </td>
                          <td>{countryName(r.cc)}</td>
                          <td className="strong">
                            <StudyCount n={r.confirmed.length} noun="paper" heading={`${r.name}: ${nf(r.confirmed.length)} ${r.confirmed.length === 1 ? "paper" : "papers"}`} src={papersSrc(r, "confirmed")} testId="pub-count" />
                            {rest > 0 && (
                              <span className="si-place si-flush si-nowrap">
                                and <StudyCount n={rest} noun="paper" heading={`${r.name}: ${nf(rest)} per OpenAlex, not confirmed by the author's address`} src={papersSrc(r, "open")} testId="pub-count-open" /> not confirmed
                              </span>
                            )}
                          </td>
                          {columns.map((c) => (
                            <td key={c.which}>
                              <StudyCount n={c.n(r)} noun="paper" heading={`${r.name}: ${c.label.toLowerCase()}`} src={papersSrc(r, c.which)} testId={`pub-count-${c.which}`} />
                            </td>
                          ))}
                          <td>
                            {r.site ? (
                              <span className="si-nowrap">
                                <span className="si-trialsite">Also a trial site</span> <SiteStudies s={r.site} query={query} />
                              </span>
                            ) : r.parentSite ? (
                              <>
                                Part of a trial site
                                <span className="si-place si-flush">
                                  {r.parentSite.name}: <SiteStudies s={r.parentSite} query={query} />
                                </span>
                              </>
                            ) : (
                              <span className="muted">No match found</span>
                            )}
                          </td>
                          {partnerIdx && (
                            <td>
                              <PartnerBadges marks={marks.get(r.ror || r.name)} />
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              {rows.length > ROWS_TOP && <p className="small muted">The first {nf(ROWS_TOP)} are on this page; the CSV has all.</p>}
            </MoreRows>
          ) : (
            <p className="small muted">None in these papers.</p>
          )}
          {open.length > 0 && (
            <details className="si-fold" data-testid="pub-open">
              <summary>
                {nf(open.length)} more per OpenAlex, not confirmed
              </summary>
              <p className="small">OpenAlex links these to an author, but the author&apos;s address does not name them in a spelling the hub knows. Some are right, some are not: check the paper.</p>
              <ul className="small si-columns">
                {open.map((r) => (
                  <li key={r.ror || r.name}>
                    {r.name}, {[r.city, countryName(r.cc)].filter(Boolean).join(", ")}: <StudyCount n={r.pmids.length} noun="paper" heading={`${r.name}: not confirmed`} src={papersSrc(r, "open")} />
                  </li>
                ))}
              </ul>
            </details>
          )}
        </section>
      )}

      {p.papers.length > 0 && (
        <section className="card" aria-labelledby="pub-papers-h" data-testid="pub-papers">
          <div className="chart-head">
            <h2 id="pub-papers-h">Papers{choice && `: ${PAPER_CHOICES[choice]}`}</h2>
          </div>
          {listed.length > 0 ? <PaperTable papers={listed} trials={trials} /> : <p className="small muted">None in this search.</p>}
        </section>
      )}

      {p.indexed.papers.length > 0 && (
        <section className="card">
          <details className="si-fold" data-testid="pub-indexed">
            <summary>
              {p.indexed.total > p.indexed.papers.length ? `${nf(p.indexed.papers.length)} of ${nf(p.indexed.total)}` : nf(p.indexed.total)} more papers PubMed files under &quot;{p.heading}&quot;, not counted above
            </summary>
            <p className="small">Their title and abstract do not use the names searched, so they may be about something broader. Open them to decide.</p>
            <ul className="small">
              {p.indexed.papers.map((x) => (
                <li key={x.pmid}>
                  <a href={paperUrl(x.pmid)} target="_blank" rel="noreferrer">
                    {x.title}
                  </a>{" "}
                  <span className="muted">({[x.journal, x.year].filter(Boolean).join(", ")})</span>
                </li>
              ))}
            </ul>
          </details>
        </section>
      )}
    </>
  );
}

/** The studies a trial site has in the registry search, opened by their count. */
function SiteStudies({ s, query }: { s: { key: string; name: string; studies: number }; query: string }) {
  const word = s.studies === 1 ? "study" : "studies";
  return (
    <span className="small">
      <StudyCount n={s.studies} heading={`${s.name}: ${nf(s.studies)} ${word}`} src={`/sites/studies?${query}&site=${encodeURIComponent(s.key)}&which=all`} testId="pub-site-studies" /> {word}
    </span>
  );
}

/** The names searched, each a tick box; broader or doubtful names of PubMed's dictionary start unticked. */
function NamesForm({ p, sp }: { p: Publications; sp: Params }) {
  const on = new Set(p.names.map((n) => n.toLowerCase()));
  return (
    <details className="si-fold" data-testid="pub-names">
      <summary>
        <span>
          Searched as {p.names.map((n) => `“${n}”`).join(", ")} <span className="si-change">Change</span>
        </span>
      </summary>
      <form className="si-form" method="get" action="/sites">
        {Object.entries(sp).flatMap(([k, v]) => (k === "names" || k === "page" || k === "refresh" || v === undefined ? [] : (Array.isArray(v) ? v : [v]).map((x, i) => <input key={`${k}-${i}`} type="hidden" name={k} value={x} />)))}
        <fieldset className="si-types" data-need="name" data-explicit="">
          <legend>
            Names of the condition <InfoTip text="A paper is found when its title or abstract uses a ticked name, in British or American spelling. Unticked names from PubMed's dictionary can mean something broader." />
          </legend>
          {p.options.map((o) => (
            <label key={o.name} className="chip">
              <input type="checkbox" name="names" value={o.name} defaultChecked={on.has(o.name.toLowerCase())} /> {o.name}
            </label>
          ))}
        </fieldset>
        <SubmitButton label="Search with these names" />
      </form>
    </details>
  );
}

/** The papers: those about a trial this search found come first, then PubMed's most relevant. */
function PaperTable({ papers, trials }: { papers: Paper[]; trials: Map<string, PaperTrial[]> }) {
  return (
    <MoreRows total={Math.min(papers.length, PAPERS_TOP)} shown={PAPERS_SHOWN} what="papers">
      <div className="table-scroll">
        <table className="si-table" data-testid="pub-paper-table">
          <thead>
            <tr>
              <th scope="col">Title</th>
              <th scope="col">Journal</th>
              <th scope="col">Year</th>
              <th scope="col">
                Study type <InfoTip text="From PubMed's own filing, else the title or a plain statement in the abstract. A paper can have several." />
              </th>
              <th scope="col">
                Registered study <InfoTip text="Registry numbers, of trials and observational studies, in the paper's PubMed record or abstract, or ClinicalTrials.gov's own link. An abstract can also name a study the paper only builds on. None recorded does not mean that it was not registered." />
              </th>
            </tr>
          </thead>
          <tbody>
            {papers.slice(0, PAPERS_TOP).map((x, i) => {
              const t = trials.get(x.pmid) ?? [];
              return (
                <tr key={x.pmid} className={i >= PAPERS_SHOWN ? "si-extra" : undefined} data-testid="pub-paper-row">
                  <td>
                    <a href={paperUrl(x.pmid)} target="_blank" rel="noreferrer">
                      {x.title}
                    </a>
                  </td>
                  <td className="small">{x.journal}</td>
                  <td>{x.year}</td>
                  <td className="small">{x.types.map((y) => PAPER_TYPES[y]).join(", ")}</td>
                  <td className="small">
                      {t.length === 0 && <span className="muted">None recorded</span>}
                      {t.slice(0, TRIALS_SHOWN).map((y) => (
                        <span key={y.label} className="si-trialno">
                          {trialUrl(y.label) ? (
                            <a href={trialUrl(y.label)} target="_blank" rel="noreferrer">
                              {y.label}
                            </a>
                          ) : (
                            y.label
                          )}
                          {y.here && <span className="muted"> in this search</span>}
                          {y.bySponsor && <span className="muted"> (entered by the sponsor)</span>}
                        </span>
                      ))}
                      {t.length > TRIALS_SHOWN && <span className="muted">and {nf(t.length - TRIALS_SHOWN)} more</span>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {papers.length > PAPERS_TOP && <p className="small muted">The first {nf(PAPERS_TOP)} are on this page; the CSV has all.</p>}
    </MoreRows>
  );
}

function About({ p }: { p: Publications }) {
  return (
    <details className="si-about" data-testid="pub-about">
      <summary>How these results were built</summary>
      <p className="small">
        <strong>Papers:</strong> PubMed records of the last {PUBLICATION_YEARS} years whose title or abstract uses a name searched, that report a study of any design (randomised trial, phase 1 to 4, other trial,
        observational, real-world) and, when countries are ticked, have an author address in one of them. Left out: reviews, meta-analyses, case reports, letters, preprints, retracted papers, and papers whose record
        never mentions a study design, a trial number or a trial phase (mostly laboratory work).
      </p>
      <p className="small">
        <strong>Study type:</strong> PubMed&apos;s own filing first, then the title, then what the abstract says about its own design; a trial phase in the title goes before PubMed&apos;s filing. A paper can have several types, such as a randomised phase 3 trial; every
        real-world study is also counted as observational. Where none is stated, the paper says &quot;Design not given&quot;. Later analyses of a trial carry that trial&apos;s type.
      </p>
      <p className="small">
        <strong>Hospitals:</strong> OpenAlex ties each paper&apos;s authors to organisations. One counts here only when the author&apos;s own address names it; the address text is used for this check and not kept. Author
        names are never read. OpenAlex gives at most 100 authors per paper, so hospitals of large author groups can be missing, and it files blood services under hospitals and clinics.
        {p.withoutOrg > 0 && ` For ${nf(p.withoutOrg)} ${p.withoutOrg === 1 ? "paper" : "papers"} it gives no organisation.`}
      </p>
      <p className="small">
        The Institutions view has another count, &quot;Real-world papers&quot;: a wider keyword count in OpenAlex over five years, so the two differ.
      </p>
      {publicationSources(p).map((l) => (
        <p key={l} className="small muted">
          Source: {l}
        </p>
      ))}
    </details>
  );
}
