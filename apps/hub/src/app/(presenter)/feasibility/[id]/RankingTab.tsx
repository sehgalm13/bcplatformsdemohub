import Link from "next/link";
import type { ReactNode } from "react";
import { AutoRefresh } from "@/components/feasibility/AutoRefresh";
import { BusyButton } from "@/components/feasibility/BusyButton";
import { FoldRow } from "@/components/feasibility/FoldRow";
import { PickBox, Picks } from "@/components/feasibility/Picks";
import { PartnerBadges } from "@/components/partners/PartnerBadges";
import { Info, InfoTip } from "@/components/sites/Info";
import { ProgressSlot } from "@/components/sites/ProgressSlot";
import { ChangeSearch, RunAgain } from "@/components/sites/SaveSearch";
import { SearchProgress } from "@/components/sites/SearchProgress";
import { SoftForm } from "@/components/sites/SoftForm";
import { StudyCount } from "@/components/sites/StudyCount";
import { StudyLinks } from "@/components/sites/StudyLinks";
import { rorUrl } from "@/lib/feasibility-public-model";
import type { AskedHospital } from "@/lib/hospital-questions-model";
import { LIST_LABEL, PARTNER_LISTS, type NetworkMeta, type PartnerList } from "@/lib/partner-import-model";
import { onLists, siteMarks, type MembersMeta, type PartnerIndex } from "@/lib/partner-match-model";
import { ALL_COUNTRIES, pageOf } from "@/lib/site-intel-model";
import type { RankingState } from "@/lib/study-keep";
import type { StudyBasis } from "@/lib/study-basis";
import { filterRanking, parseRankFilter, placeWords, RANKED_PAGE, rankCountries, sharedWords, type RankedHospital, type StudyRanking } from "@/lib/study-ranking-model";
import type { otherScope } from "@/lib/study-search-model";
import { chooseFirst, chooseHospital, chooseKept, chooseOther, choosePartner, dropAsked, rankAgain } from "../ranking-actions";
import { chooseBasis } from "../search-actions";
import { NetworkList } from "./NetworkList";

const nf = (n: number) => n.toLocaleString("en-GB");
const day = (d: Date | string) => new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const many = (n: number, one: string, more = `${one}s`) => `${nf(n)} ${n === 1 ? one : more}`;
const listed = (l: string[]) => (l.length < 2 ? l.join("") : `${l.slice(0, -1).join(", ")} and ${l.at(-1)}`);
type Params = Record<string, string | string[] | undefined>;

export interface RankingStudy {
  id: string;
  title: string;
  customer: string;
  sample: boolean;
  /** The disease the protocol is about, for a search about another one. */
  protocol: string;
}

/** The search a study rests on, in one line: what, for whom, from when. It is fixed; another one is run as a new search. */
export function Basis({ study, basis, condition, countries, other, ranking }: { study: RankingStudy; basis: StudyBasis; condition: string; countries: string[]; other: ReturnType<typeof otherScope>; ranking: StudyRanking | null }) {
  const saved = basis.saved;
  const from = saved && { id: saved.id, title: saved.title, customer: saved.customer, on: day(saved.on ?? new Date()), study: { id: study.id, title: study.title } };
  const differs = other && [other.disease ? `the protocol is about ${study.protocol}` : "", other.missing.length ? `it leaves out ${listed(other.missing)}` : "", other.extra.length ? `the protocol does not name ${listed(other.extra)}` : ""].filter(Boolean).join("; ");
  return (
    <>
      <div className="rs-basis" data-testid="rs-basis">
        <span>
          From the search{" "}
          {saved ? (
            <Link href={`/sites/saved/${saved.id}`}>
              {saved.title}, {saved.customer}
            </Link>
          ) : (
            <strong>{condition}</strong>
          )}
          {saved?.on && (
            <>
              {" "}
              of <strong>{day(saved.on)}</strong>
            </>
          )}
          : {countries.length > 6 ? <span title={countries.join(", ")}>{countries.length} countries</span> : countries.length ? countries.join(", ") : "all countries"}.
        </span>
        <Info title="The search behind this study" testid="rs-about">
          <p>A study rests on one saved search, so that everybody can follow where its hospitals come from. Its settings are fixed. Its registries were read again with the same settings when the hospitals were ranked{ranking ? `, on ${day(ranking.at)}` : ""}.</p>
          <p>Another search is always a new one, linked to the old. A study can move to it until somebody was sent the questions; the protocol, the criteria and the hospitals chosen stay.</p>
          {ranking && (
            <>
              <p>
                {many(ranking.studies, "registered study", "registered studies")} in {many(ranking.of, "hospital or institution", "hospitals and institutions")}, {nf(ranking.recruiting)} of them recruiting then.
              </p>
              <h3>Sources</h3>
              <ul className="small" data-testid="rs-sources">
                {ranking.sourceLines.map((l) => (
                  <li key={l}>{l}</li>
                ))}
              </ul>
            </>
          )}
        </Info>
        {basis.open && saved && from && !other && <RunAgain from={from} query={basis.search} version={saved.version} label="Run it again" className="linklike" testid="rs-rerun" />}
      </div>
      {basis.open && differs && (
        <div className="rs-differs issue-warning" data-testid="rs-differs">
          <span>The search differs from the protocol: {differs}.</span>{" "}
          {from ? (
            <ChangeSearch from={from} query={other!.search} edit={false} className="secondary" testid="rs-search-protocol">
              Run it with what the protocol names
            </ChangeSearch>
          ) : null}
        </div>
      )}
    </>
  );
}

/** Before there is a ranking: what is missing, or how far it is. */
export function RankingWait({ study, state, saved }: { study: RankingStudy; state: Exclude<RankingState, { is: "ready" }>; /** The presenter's saved searches, for a study without one. */ saved: { id: string; title: string; customer: string; on: string }[] }) {
  if (state.is === "working")
    return (
      <section className="card si-loading rs-wait" data-testid="rs-working">
        <AutoRefresh seconds={3} />
        <SearchProgress />
        <ProgressSlot part="search" query={`study=${study.id}`} title="Ranking the hospitals">
          <strong>Ranking the hospitals…</strong>
          <div className="bar" style={{ width: "70%" }} />
          <div className="bar" style={{ width: "90%" }} />
        </ProgressSlot>
        <span className="small muted">The registries are read with the settings of the saved search, and every hospital is compared with your criteria. This takes a few minutes the first time; the page shows the ranking by itself.</span>
      </section>
    );
  if (state.is === "no-search")
    return (
      <section className="sx-panel fs-start" data-testid="rs-no-search">
        <h2>Which search do the hospitals come from?</h2>
        {saved.length ? (
          <form action={chooseBasis} className="fs-link">
            <input type="hidden" name="id" value={study.id} />
            <select name="saved" required defaultValue="" aria-label="Saved search">
              <option value="" disabled>
                Choose a saved search…
              </option>
              {saved.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.title}, {x.customer} ({x.on})
                </option>
              ))}
            </select>
            <button type="submit" data-testid="rs-choose">
              Use this search
            </button>
          </form>
        ) : (
          <p>
            Run it in <Link href="/sites">Site Intelligence</Link> and save it. Then choose it here.
          </p>
        )}
      </section>
    );
  if (state.is === "no-criteria")
    return (
      <section className="sx-panel fs-start" data-testid="rs-no-criteria">
        <h2>The criteria come first</h2>
        <p>The hospitals are ranked by how close their studies are to them.</p>
        <Link className="btn" href={`/feasibility/${study.id}?tab=protocol`}>
          Read the protocol
        </Link>
      </section>
    );
  return (
    <section className="card" data-testid="rs-failed">
      <p className="issue-warning">The hospitals could not be ranked just now: a registry did not answer.</p>
      <form action={rankAgain}>
        <input type="hidden" name="id" value={study.id} />
        <BusyButton label="Try again" busyLabel="Starting…" />
      </form>
    </section>
  );
}

/** The hospitals in the order to ask them, each with what puts it there: tick whom to ask. */
export function RankingTab({ study, ranking, changed, asked, kept, sp, partners, directory }: { study: RankingStudy; ranking: StudyRanking; /** The criteria were changed since it was made. */ changed: boolean; asked: AskedHospital[]; /** Institutions kept before, not asked. */ kept: { id: string; name: string; place: string }[]; sp: Params; partners: { index: PartnerIndex | null; meta: Record<PartnerList, NetworkMeta | null>; members: MembersMeta | null }; directory: { id: string; name: string; country: string; list: string }[] }) {
  const f = parseRankFilter(sp);
  const marks = new Map(ranking.rows.map((h) => [h.key, siteMarks(partners.index, { name: h.name, variants: h.names, city: h.city, country: h.country })]));
  const ours = ranking.rows.filter((h) => onLists(marks.get(h.key)!));
  const rows = filterRanking(ranking.rows, f, (h) => onLists(marks.get(h.key)!));
  const filtered = rows.length !== ranking.rows.length;
  const pg = pageOf(rows.length, Number(typeof sp.page === "string" ? sp.page : 1), RANKED_PAGE);
  const inList = new Map(asked.filter((a) => a.key.startsWith("inst:")).map((a) => [a.key.slice(5), a]));
  const ranked = new Set(ranking.rows.map((h) => h.key));
  const others = asked.filter((a) => !a.key.startsWith("inst:") || !ranked.has(a.key.slice(5)));
  const chosen = [...inList.keys()].filter((k) => ranked.has(k));
  const at = (page: number) => `/feasibility/${study.id}?${new URLSearchParams({ tab: "ranking", ...(f.find ? { find: f.find } : {}), ...(f.country ? { country: f.country } : {}), ...(f.partners ? { partners: "1" } : {}), ...(page > 1 ? { page: String(page) } : {}) })}`;
  const id = <input type="hidden" name="id" value={study.id} />;
  const free = directory.filter((p) => !asked.some((a) => a.partner?.id === p.id || a.name.toLowerCase() === p.name.toLowerCase()));
  return (
    <Picks key={chosen.join()} start={chosen} save={chooseHospital.bind(null, study.id)} readonly={study.sample} bar={{ one: "chosen to ask", more: "chosen to ask", besides: others.length, href: `/feasibility/${study.id}?tab=questions`, label: "Questions and queries" }}>
      <section className="card" data-testid="rs-ranking" aria-labelledby="rs-h">
        <div className="chart-head">
          <h2 id="rs-h">
            {filtered ? `${nf(rows.length)} of ${many(ranking.of, "hospital")}` : many(ranking.of, "hospital")}, best placed first
          </h2>
          <Info title="How the hospitals are ranked" testid="rk-about">
            <p>
              Each of the {nf(ranking.compared)} studies on ClinicalTrials.gov is compared with this study&apos;s criteria, treatments and outcomes by the words both use; rare words such as a medicine count most. A hospital&apos;s rank comes from the sum over its studies: closer studies count more, a study loses a tenth of its
              weight every year, and studies for {study.customer} count twice.
            </p>
            <p>
              <strong>How good is it?</strong> Tested on 628 cases: real observational studies were hidden and the hospitals ranked with what was public before. Of the first 15 places, 29% went to hospitals that took part; counting studies gave 26%, chance 3%.
            </p>
            <p>It shows relevant experience. It does not show how many patients a hospital has or whether it wants to take part: that is what you ask them next.</p>
            <p>Studies only in CTIS, ISRCTN or DRKS cannot be compared and count as average. No AI is used, and the protocol&apos;s words stay in the hub.</p>
            <p>What is marked as our partner is internal and never in the customer&apos;s report. Whether a hospital is our partner or not changes nothing: everybody is asked the same.</p>
            <NetworkList meta={partners.meta} members={partners.members} />
          </Info>
          <a className="sx-link" href={`/feasibility/${study.id}/ranking-csv`} download data-testid="rs-csv">
            Download CSV
          </a>
          {!study.sample && (
            <form action={chooseFirst} className="rs-first">
              {id}
              <button type="submit" name="n" value="10" className="secondary" data-testid="rs-first-10">
                Choose the first 10
              </button>
              <button type="submit" name="n" value="15" className="secondary" data-testid="rs-first-15">
                First 15
              </button>
            </form>
          )}
        </div>
        {changed && (
          <form action={rankAgain} className="issue-warning rs-changed" data-testid="rs-changed">
            {id}
            <span>The criteria were changed after this ranking of {day(ranking.at)}.</span>
            <button type="submit" className="linklike">
              Rank again
            </button>
          </form>
        )}
        {/* A registry that failed or was read in part: ranked again once it answers */}
        {ranking.notes.length > 0 && (
          <form action={rankAgain} className="issue-warning rs-changed" data-testid="rs-notes">
            {id}
            <span>{ranking.notes.map((n) => n.replace("search again", "rank again")).join(" ")}</span>
            {!study.sample && !changed && (
              <button type="submit" className="linklike">
                Rank again
              </button>
            )}
          </form>
        )}
        <SoftForm action={`/feasibility/${study.id}`} className="rs-filter" testId="rs-filter" key={JSON.stringify(f)}>
          <input type="hidden" name="tab" value="ranking" />
          <label>
            <span className="sr-only">Find</span>
            <input name="find" type="search" maxLength={80} defaultValue={f.find} placeholder="Hospital or city" data-testid="rs-find" />
          </label>
          {rankCountries(ranking.rows).length > 1 && (
            <label>
              <span className="sr-only">Country</span>
              <select name="country" defaultValue={f.country} data-testid="rs-country">
                <option value="">All countries</option>
                {rankCountries(ranking.rows).map(([c, n]) => (
                  <option key={c} value={c}>
                    {c} ({nf(n)})
                  </option>
                ))}
              </select>
            </label>
          )}
          {partners.index && (
            <label className="chip">
              <input type="checkbox" name="partners" value="1" defaultChecked={f.partners} data-testid="rs-partners" /> <span className="sx-partner-key" aria-hidden="true" /> Only our partners ({nf(ours.length)})
            </label>
          )}
          <button type="submit" className="secondary">
            Apply
          </button>
          {filtered && <Link href={`/feasibility/${study.id}?tab=ranking`}>Clear</Link>}
        </SoftForm>
        {rows.length === 0 ? (
          <p data-testid="rs-none">{ranking.of ? "No hospital passes these filters." : "The registries list no hospital for this search. Ask our data partners, or add hospitals by hand below."}</p>
        ) : (
          <div className="table-scroll">
            <table className="si-table fc-table rs-table">
              <thead>
                <tr>
                  <th scope="col">
                    <span className="sr-only">Open</span>
                  </th>
                  <th scope="col">Ask</th>
                  <th scope="col">Rank</th>
                  <th scope="col">Hospital</th>
                  <th scope="col">
                    Closest to your protocol <InfoTip title="Closest to your protocol" text="Words its closest study shares with your criteria, treatments and outcomes. Open the row for the studies themselves." />
                  </th>
                  <th scope="col">Studies</th>
                  <th scope="col">Observational</th>
                  <th scope="col">Recruiting now</th>
                </tr>
              </thead>
              <tbody>
                {rows.slice(pg.from, pg.to).map((h) => (
                  <Row key={h.key} study={study} h={h} ranking={ranking} marks={marks.get(h.key)!} asked={inList.get(h.key)} />
                ))}
              </tbody>
            </table>
          </div>
        )}
        {pg.pages > 1 && (
          <nav className="si-pager" aria-label="Pages of the ranking">
            <span className="small">
              {nf(pg.from + 1)}–{nf(pg.to)} of {nf(rows.length)}
            </span>
            {pg.page > 1 && <Link href={`${at(pg.page - 1)}#rs-h`}>← Previous {RANKED_PAGE}</Link>}
            {pg.page < pg.pages && <Link href={`${at(pg.page + 1)}#rs-h`}>Next {Math.min(RANKED_PAGE, rows.length - pg.to)} →</Link>}
          </nav>
        )}
        {ranking.of > ranking.rows.length && pg.page === pg.pages && <p className="small muted">The first {nf(ranking.rows.length)} are kept. One that is missing can be added by hand below.</p>}
      </section>

      <section className="card" id="others" data-testid="rs-others" aria-labelledby="rs-others-h">
        <h2 id="rs-others-h">
          Somebody who is not in the ranking{" "}
          <InfoTip title="Somebody who is not in the ranking" text="A data partner from our lists, for example a network, or a hospital you know. They get the same questions and queries." />
        </h2>
        {others.length > 0 && (
          <ul className="rs-list" data-testid="rs-others-list">
            {others.map((a) => (
              <li key={a.id}>
                <span>
                  {a.name} <span className="muted">{[a.city, a.country, a.partner ? "our data partner" : ""].filter(Boolean).join(", ")}</span>
                </span>
                {!study.sample && a.status === "not_sent" && (
                  <form action={dropAsked}>
                    {id}
                    <input type="hidden" name="h" value={a.id} />
                    <button type="submit" className="linklike">
                      Take off
                    </button>
                  </form>
                )}
              </li>
            ))}
          </ul>
        )}
        {kept.length > 0 && (
          <>
            <h3>Kept earlier, not asked</h3>
            <ul className="rs-list" data-testid="rs-kept">
              {kept.map((c) => (
                <li key={c.id}>
                  <span>
                    {c.name} <span className="muted">{c.place}</span>
                  </span>
                  {!study.sample && (
                    <form action={chooseKept}>
                      {id}
                      <input type="hidden" name="candidate" value={c.id} />
                      <button type="submit" className="linklike">
                        Ask it too
                      </button>
                    </form>
                  )}
                </li>
              ))}
            </ul>
          </>
        )}
        {study.sample ? (
          !others.length && !kept.length && <p className="muted">Nobody.</p>
        ) : (
          <div className="rs-add">
            <form action={choosePartner} className="fs-link">
              {id}
              <select name="partnerId" required defaultValue="" aria-label="A data partner from our lists" data-testid="rs-partner" disabled={!free.length}>
                <option value="" disabled>
                  {directory.length ? "One of our data partners…" : "No partner lists are uploaded"}
                </option>
                {PARTNER_LISTS.map((l) => {
                  const mine = free.filter((p) => p.list === l);
                  return (
                    mine.length > 0 && (
                      <optgroup key={l} label={LIST_LABEL[l]}>
                        {mine.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name} ({p.country})
                          </option>
                        ))}
                      </optgroup>
                    )
                  );
                })}
              </select>
              <button type="submit" className="secondary" disabled={!free.length} data-testid="rs-partner-add">
                Add
              </button>
            </form>
            <form action={chooseOther} className="fs-link">
              {id}
              <input name="name" required minLength={3} maxLength={200} placeholder="Another hospital" aria-label="Name of the hospital" data-testid="rs-other" />
              <input name="city" maxLength={100} placeholder="City" aria-label="City" />
              <input name="country" required maxLength={80} placeholder="Country" aria-label="Country" list="rs-countries" />
              <datalist id="rs-countries">
                {ALL_COUNTRIES.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
              <button type="submit" className="secondary" data-testid="rs-other-add">
                Add
              </button>
            </form>
          </div>
        )}
      </section>
    </Picks>
  );
}

function Row({ study, h, ranking, marks, asked }: { study: RankingStudy; h: RankedHospital; ranking: StudyRanking; marks: ReturnType<typeof siteMarks>; asked?: AskedHospital }) {
  const words = sharedWords(h);
  const count = (which: string, n: number, what: string): ReactNode =>
    h.studyRefs ? <StudyCount n={n} heading={`${h.name}: ${nf(n)} ${what}`} src={`/feasibility/${study.id}/studies?site=${encodeURIComponent(h.key)}&which=${which}`} testId={`rs-count-${which}`} /> : nf(n);
  const ror = h.ror?.split("/").pop();
  const facts: [string, ReactNode][] = [
    ["Interventional", h.interventional ?? "–"],
    [`Started since ${ranking.recentFrom}`, count("recent", h.recent, "studies with a recent start")],
    ["Latest start", h.latestStart || "not given"],
    ["Real-world papers", h.papers === null ? "–" : h.papersUrl ? <a key="p" href={h.papersUrl} target="_blank" rel="noreferrer">{nf(h.papers)}</a> : nf(h.papers)],
    ["Registries", h.registries.join(", ")],
    ["Lead sponsors (internal)", h.sponsors.join("; ") || "–"],
    ...(h.names.length ? ([["Also registered as", h.names.join("; ")]] as [string, ReactNode][]) : []),
  ];
  return (
    <FoldRow
      id={`rs-${h.place}-${ranking.rows.indexOf(h)}`}
      label={h.name}
      span={7}
      testId="rs-row"
      cells={
        <>
          <td className="fr-tick">
            <PickBox k={h.key} label={h.name} locked={asked && asked.status !== "not_sent" ? `Asked${asked.sentOn ? ` on ${asked.sentOn}` : ""}` : undefined} />
          </td>
          <td className="rs-place" title={h.tied ? `Shared with ${nf(h.tied)} whose studies are equally close` : undefined}>
            {placeWords(h)}
          </td>
          <th scope="row" className="fc-name">
            {h.name}
            <span className="si-place">{[h.city, h.country].filter(Boolean).join(", ")}</span>
            <PartnerBadges marks={marks} block short />
          </th>
          <td className="rs-why">
            {words || <span className="muted">{h.why.some((w) => w.words) ? "Few words in common" : "Only in other registries, so not compared"}</span>}
            {h.own > 0 && (
              <span className="rk-line">
                <b>
                  {nf(h.own)} for {study.customer}
                </b>
              </span>
            )}
          </td>
          <td>{count("all", h.studies, "studies")}</td>
          <td>{count("observational", h.observational, "observational studies")}</td>
          <td>{count("recruiting", h.recruiting, "studies recruiting here now")}</td>
        </>
      }
    >
      <div className="rs-more">
        <div>
          <h3>Its closest studies</h3>
          <ol className="rs-closest" data-testid="rk-why">
            {h.why.map((w) => {
              const st = ranking.index[w.key];
              return (
                st && (
                  <li key={w.key}>
                    <StudyLinks links={st.links} /> {st.title}
                    {st.start && <span className="muted"> ({st.start.slice(0, 4)})</span>}
                    {w.own && <span className="muted"> · for {study.customer}</span>}
                    <span className="rk-words">{w.words === null ? "Not on ClinicalTrials.gov, so not compared" : w.words.length ? `In both: ${w.words.join(", ")}` : "Few words in common"}</span>
                  </li>
                )
              );
            })}
          </ol>
        </div>
        <div>
          <dl className="si-facts-list">
            {facts.map(([k, v]) => (
              <div key={k}>
                <dt>{k}</dt>
                <dd>{v}</dd>
              </div>
            ))}
          </dl>
          {ror && (
            <p className="rs-links">
              {!study.sample && (
                <Link href={`/feasibility/${study.id}?tab=ranking&view=kols&eror=${ror}`} data-testid="rs-kols">
                  Whom to write to: KOLs here
                </Link>
              )}
              <a href={rorUrl(h.ror!)} target="_blank" rel="noreferrer">
                ROR
              </a>
            </p>
          )}
        </div>
      </div>
    </FoldRow>
  );
}
