import { siteHref, studyHere } from "@/lib/study-place";
import { institutionKey } from "@/lib/study-search-model";
import { RECORD_KEYS } from "@/lib/study-records-model";
import { KeepForm, KeptMark } from "@/components/sites/KeepForm";
import { RecordsView } from "./RecordsView";
import { StudyField } from "@/components/sites/StudyField";
import Link from "next/link";
import { Fragment, type ReactNode } from "react";
import { CountryField } from "@/components/sites/CountryField";
import { DataAtlas, RecordCount, SourceCount } from "@/components/sites/DataAtlas";
import { DiseaseOverview } from "@/components/sites/DiseaseOverview";
import { Info, InfoTip } from "@/components/sites/Info";
import { KeptTicks } from "@/components/sites/KeptTicks";
import { NamesLooked } from "@/components/sites/NamesLooked";
import { SearchBox, searchSummary } from "@/components/sites/SearchBox";
import { RegionButtons, ShowOnMap } from "@/components/sites/SiteAtlas";
import { FormMenu, SoftForm } from "@/components/sites/SoftForm";
import { REAL_DATA } from "@/components/sites/SourceNote";
import { SubmitButton } from "@/components/sites/SubmitButton";
import { TickAll } from "@/components/sites/TickAll";
import { TickMenu } from "@/components/sites/TickMenu";
import { PartnerBadges } from "@/components/partners/PartnerBadges";
import { db } from "@/lib/db";
import { onLists as onPartnerLists, rwdMarks, type PartnerMark } from "@/lib/partner-match-model";
import { loadPartnerIndex } from "@/lib/partner-network";
import { stepsAhead, tracked } from "@/lib/progress";
import { chosenInstitutions, DATA_KINDS, dataItems, heldIn, kindsOf, type Chosen, type DataKind } from "@/lib/rwd-map-model";
import { OVERVIEW_STEPS, runOverview, type Overview } from "@/lib/rwd-overview";
import {
  dataHeld,
  EVIDENCE_SOURCES,
  inText,
  OVERVIEW_SOURCES,
  OverviewQueryError,
  overviewSummary,
  parseOverviewQuery,
  parseTableFilter,
  sourceDef,
  studiesConducted,
  TABLE_SORTS,
  type OverviewInstitution,
  type OverviewQuery,
  type SourceCard,
} from "@/lib/rwd-overview-model";
import { rwdSiteKey } from "@/lib/rwd-shortlist-model";
import { pageOf } from "@/lib/site-intel-model";
import { REGIONS, type Region } from "@/lib/site-map-model";
import { EhdenBadge } from "./EhdenBadge";
import { ErnBadge } from "./ErnBadge";
import { addRwdToShortlist } from "./shortlists/actions";

type Params = Record<string, string | string[] | undefined>;
/** Rows per page of the institutions table; the CSV has all. */
const PAGE = 150;
/** Institutions on the map (in table order). */
const MAP_TOP = 1000;
/** The filter, order and view of the results, not the search itself. */
const TABLE_KEYS = [...RECORD_KEYS.filter((k) => k !== "find" && k !== "country" && k !== "partners"), "view", "region", "find", "country", "src", "partners", "sort", "page", "shortlistError"];
const nf = (n: number) => n.toLocaleString("en-GB");
const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

function withParams(base: Params, change: Params): string {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries({ ...base, ...change })) {
    if (v === undefined) continue;
    for (const x of Array.isArray(v) ? v : [v]) if (x !== "") p.append(k, x);
  }
  return p.toString();
}

/**
 * Site Intelligence, real-world data mode, "All sources": one condition and set of countries searched
 * across every real-world data source the hub holds, each with its own matching; the holders combined
 * across sources where they share a ROR organisation. In the frame of "Studies and sites" (the user's request, 28 December
 * 2026): the institutions on a map with the chosen one beside it, one filter, and the table under it; what each source found
 * is the second view (`view=sources`).
 */
export async function OverviewMode({ sp, conditions }: { sp: Params; conditions: string[] }) {
  let q: OverviewQuery | null = null;
  let error: string | null = null;
  try {
    q = parseOverviewQuery(sp);
    parseTableFilter(sp); // the filter's words are checked with the search
  } catch (e) {
    if (e instanceof OverviewQueryError) error = e.message;
    else throw e;
  }
  const searched = !!q && sp.go === "1";
  const chosen = new Set(q?.countries ?? []);

  return (
    <>
      <SearchBox key={withParams(sp, Object.fromEntries(TABLE_KEYS.map((k) => [k, undefined])))} open={!searched || !!error} summary={searchSummary(q?.condition ?? "", q?.countries ?? [], [q?.weak ? "weaker matches counted" : "", q?.holdersOnly ? "data holders only" : ""])}>
        <form className="si-form sx-form" method="get" action="/sites" data-testid="ov-form" data-follow="" data-steps={stepsAhead(OVERVIEW_STEPS)}>
          <StudyField />
          <input type="hidden" name="mode" value="rwd" />
          <input type="hidden" name="cat" value="all" />
          <input type="hidden" name="go" value="1" />
          <label className="sx-disease">
            Condition <span className="muted small">(optional)</span>
            <input name="condition" maxLength={120} defaultValue={q?.condition ?? ""} list="ov-conditions" placeholder="e.g. lung cancer" data-testid="ov-condition" />
            <datalist id="ov-conditions">
              {conditions.map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
          </label>
          <CountryField chosen={chosen} testid="ov-countries" />
          <div className="sx-form-row rw-two">
            <label>
              Matches counted
              <select name="weak" defaultValue={q?.weak ? "1" : "0"} data-testid="ov-weak">
                <option value="0">Strong matches only</option>
                <option value="1">Also weaker matches</option>
              </select>
            </label>
            <label>
              Institutions
              <select name="holders" defaultValue={q?.holdersOnly ? "1" : "0"} data-testid="ov-holders">
                <option value="0">All, including study-only</option>
                <option value="1">Data holders only</option>
              </select>
            </label>
          </div>
          <div className="si-actions">
            {/* The filter over the results is kept when the search is changed, as in "Studies and sites". */}
            {["sort", "partners"].filter((k) => typeof sp[k] === "string" && sp[k]).map((k) => (
              <input key={k} type="hidden" name={k} value={sp[k] as string} />
            ))}
            <SubmitButton label="Search all sources" hint={"The first search of a source can take a few seconds."} />
            {!searched && <Intro />}
          </div>
        </form>
      </SearchBox>

      {error && (
        <p className="card issue-error" role="alert" data-testid="si-error">
          {error}
        </p>
      )}
      {q && searched && !error && <DiseaseOverview condition={q.condition} />}
      {q && searched && !error && <Results q={q} sp={sp} />}
    </>
  );
}

function Intro() {
  return (
    <Info title="What this does" testid="ov-intro">
      <ol>
        <li>Enter a condition (or none) and the countries of the study. Every source below is searched with its own matching rules, so each count equals what its tab shows.</li>
        <li>
          Each source&apos;s card separates records that name the condition from weaker matches (general sources, description-only, broad collections), and
          opens its tab with the same search.
        </li>
        <li>
          The institution table brings each holder&apos;s records together across sources where they match the same ROR organisation, ranked by the number of
          sources with evidence. ERN membership and EHDEN data partnership show as badges.
        </li>
      </ol>
      <h3>Sources searched</h3>
      <ul className="small">
        {OVERVIEW_SOURCES.map((s) => (
          <li key={s.id}>
            <strong>{s.label}</strong>: {s.what}
            {s.country ? ` Searched only when ${inText(s.country)} is chosen (or no country is).` : ""}
          </li>
        ))}
      </ul>
      <h3>Read before using the list</h3>
      <Limits />
    </Info>
  );
}

async function Results({ q, sp }: { q: OverviewQuery; sp: Params }) {
  const o = await tracked(sp, () => runOverview(q));
  const search = withParams({ mode: "rwd", cat: "all", go: "1", condition: q.condition, countries: q.countries, weak: q.weak ? "1" : undefined, holders: q.holdersOnly ? "1" : undefined }, {});
  const href = (change: Params) => siteHref(`/sites?${withParams(sp, { page: undefined, shortlistError: undefined, ...change })}`);
  // BC Platforms' partner lists (internal): the same marks as in the search of studies and sites.
  const partnerIdx = await loadPartnerIndex();
  const marks = new Map<string, PartnerMark[]>(o.institutions.map((i) => [i.key, rwdMarks(partnerIdx, i)]));
  const listed = o.institutions.filter((i) => onPartnerLists(marks.get(i.key)!)).length;
  const hinted = o.institutions.filter((i) => !onPartnerLists(marks.get(i.key)!) && marks.get(i.key)!.length > 0).length;
  const c = chosenInstitutions(o.institutions, sp, q, partnerIdx ? (i) => marks.get(i.key)!.length > 0 : undefined);
  const s = overviewSummary(q, o.cards, o.institutions, { withCards: true });
  const sources = sp.view === "sources";
  const study = studyHere();
  const exportQ = withParams(sp, { go: undefined, view: undefined, page: undefined, shortlistError: undefined });
  return (
    <>
      <section className="sx-sum" data-testid="ov-summary" aria-label="The results">
        <p className="rw-said">
          <strong>
            <span data-testid="ov-total">{nf(o.institutions.length)}</span> {o.institutions.length === 1 ? "institution" : "institutions"}
          </strong>
          {partnerIdx && (
            <span data-testid="ov-partner-kpi">
              , {nf(listed)} on our partner lists
              {hinted > 0 && <> (and {nf(hinted)} with a network&apos;s name in theirs, a hint)</>}
            </span>
          )}
          .{" "}
          <Link href={href({ view: sources ? undefined : "sources" })} data-testid="ov-headline" title={sources ? "Open the institutions behind them" : "Open them by source"}>
            {s.headline}
          </Link>
        </p>
        <p className="rw-tools">
          {!(studyHere() && sp.view === "records") && (
            <a href={`/sites/export?${exportQ}`} data-testid="ov-csv">
              Download CSV ({nf(c.rows.length)} {c.rows.length === 1 ? "institution" : "institutions"}
              {c.filtered ? " shown" : ""})
            </a>
          )}
        </p>
        <div className="chart-head">
          <Info title="About these results" testid="ov-about">
            <p>{REAL_DATA}</p>
            <NamesLooked condition={q.condition} />
            <h3>What each source holds</h3>
            <ul>
              {OVERVIEW_SOURCES.map((x) => (
                <li key={x.id}>
                  <strong>{x.label}</strong>: {x.what}
                </li>
              ))}
            </ul>
            {partnerIdx ? (
              <p>
                <strong>Our partners</strong> (internal): rows are matched by name and country (network members also by town) with the <Link href="/partners">Data partners</Link> lists; a partner spelled
                differently in the catalogues is not marked. A dashed mark means only that a network&apos;s name is part of the institution&apos;s name.
              </p>
            ) : (
              <p data-testid="ov-partner-none">
                No partner lists are uploaded, so no institution is marked as our partner (<Link href="/partners">Data partners</Link>).
              </p>
            )}
            <h3>Read before using the list</h3>
            <div data-testid="si-limits">
              <Limits />
            </div>
            <h3>Sources</h3>
            <div className="small muted si-attribution" data-testid="ov-attribution">
              {o.sourceLines.map((l) => (
                <p key={l}>Source: {l}</p>
              ))}
              <p>Institution identifiers and their places: ROR (Research Organization Registry), ror.org; data CC0.</p>
            </div>
          </Info>
          <span className="si-source">Real data</span>
        </div>
        <ul className="small" data-testid="ov-points">
          {s.points.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      </section>
      {study && sp.view === "records" ? (
        <RecordsView o={o} sp={sp} study={study} partners={partnerIdx} search={search} href={href} />
      ) : sources ? (
        <Sources o={o} q={q} />
      ) : (
        <Institutions o={o} q={q} sp={sp} c={c} marks={marks} partners={partnerIdx ? listed + hinted : null} search={search} href={href} />
      )}
    </>
  );
}

/** What each source found, one card per source. */
function Sources({ o, q }: { o: Overview; q: OverviewQuery }) {
  const off = o.cards.filter((c) => c.status === "out-of-scope");
  return (
    <section aria-label="By source">
      <div className="ov-cards" data-testid="ov-cards">
        {o.cards
          .filter((c) => c.status !== "out-of-scope")
          .map((c) => (
            <Card key={c.def.id} c={c} q={q} />
          ))}
      </div>
      {off.length > 0 && (
        <p className="small muted ov-off" data-testid="ov-off">
          Not searched, because their country is not chosen: {off.map((c) => `${c.def.label}${c.def.country && !c.def.label.includes(c.def.country) ? ` (${c.def.country})` : ""}`).join(", ")}.
        </p>
      )}
    </section>
  );
}

/** The institutions behind the records: one filter, the map, and the table of all of them, as in "Studies and sites". */
async function Institutions({ o, q, sp, c, marks, partners, search, href }: { o: Overview; q: OverviewQuery; sp: Params; c: Chosen; marks: Map<string, PartnerMark[]>; /** Rows with a mark; null without partner lists. */ partners: number | null; search: string; href: (change: Params) => string }) {
  const { rows, filter, region, regions } = c;
  const all = o.institutions;
  const pg = pageOf(rows.length, Number(typeof sp.page === "string" ? sp.page : 1), PAGE);
  const shortlists = await db.siteShortlist.findMany({ orderBy: { updatedAt: "desc" }, select: { id: true, name: true }, take: 50 });
  const inMap = rows.slice(0, MAP_TOP);
  const lists = new Map<string, { id: string; name: string }[]>();
  const keyOf = new Map(rows.map((i) => [rwdSiteKey(i.key), i.key]));
  for (const e of await db.siteShortlistEntry.findMany({ where: { siteKey: { in: [...keyOf.keys()] } }, select: { siteKey: true, shortlist: { select: { id: true, name: true } } } })) {
    const key = keyOf.get(e.siteKey)!;
    lists.set(key, [...(lists.get(key) ?? []), e.shortlist]);
  }
  const m = dataItems(inMap, MAP_TOP, q.weak, (i) => marks.get(i.key)!, regions);
  const onMap = new Set(m.items.filter((x) => x.placed).map((x) => x.key));
  const study = studyHere();
  const isKept = (i: OverviewInstitution) => !!study?.kept.has(institutionKey(i.key));
  const topHeld = Math.max(1, ...all.map((i) => dataHeld(i, q.weak)));
  const topStudies = Math.max(1, ...all.map((i) => studiesConducted(i, q.weak)));
  const query = withParams(sp, { page: undefined, shortlistError: undefined });
  const byCountry = new Map<string, number>();
  for (const i of all) for (const x of i.countries) byCountry.set(x, (byCountry.get(x) ?? 0) + 1);
  // Every searched country is listed, with 0 where no institution is in it.
  for (const x of q.countries) if (!byCountry.has(x)) byCountry.set(x, 0);
  const countries = [...byCountry].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));

  const refine = (
    <SoftForm action="/sites" className="sx-panel si-refine sx-filters" testId="ov-filter" id="ov-filters" usual={{ sort: "sources" }} key={query}>
      <RegionButtons
        given={region}
        regions={[
          { id: "world", label: "World", n: all.length },
          ...(Object.keys(REGIONS) as Region[]).map((id) => ({ id, label: REGIONS[id], n: all.filter((i) => regions.get(i.key) === id).length })),
        ]}
      />
      <StudyField />
      {[...new URLSearchParams(search)].map(([k, v]) => (
        <input key={`${k}:${v}`} type="hidden" name={k} value={v} />
      ))}
      <label className="si-refine-find">
        <span className="sr-only">Find</span>
        <input name="find" type="search" maxLength={80} defaultValue={filter.find} placeholder="Name or city" data-testid="ov-find" />
      </label>
      {countries.length > 1 && (
        <label>
          <span className="sr-only">Country</span>
          <select name="country" defaultValue={filter.country} data-testid="ov-country">
            <option value="">All {countries.length} countries</option>
            {countries.map(([name, n]) => (
              <option key={name} value={name} disabled={n === 0}>
                {name} ({nf(n)} {n === 1 ? "institution" : "institutions"})
              </option>
            ))}
          </select>
        </label>
      )}
      <TickMenu testid="ov-src" legend={<span className="sr-only">Only institutions with evidence in every ticked source</span>} noun="sources" none="Any source" ticked={filter.sources.map((x) => sourceDef(x).short)} total={EVIDENCE_SOURCES.length + 1}>
        <p className="small strong">Only institutions with evidence in every ticked source</p>
        <div className="chips">
          {/* Every source, with the institutions that have evidence in it (0: nothing to require). */}
          {EVIDENCE_SOURCES.map((src) => {
            const n = all.filter((i) => i.sources.some((x) => x.source === src && (x.strong > 0 || (q.weak && x.weak > 0)))).length;
            return (
              <label key={src} className={`chip${n === 0 ? " muted" : ""}`}>
                <input type="checkbox" name="src" value={src} data-name={sourceDef(src).short} defaultChecked={filter.sources.includes(src)} disabled={n === 0} /> {sourceDef(src).short} ({nf(n)})
              </label>
            );
          })}
        </div>
      </TickMenu>
      {partners !== null && (
        <div className="si-refine-checks">
          <label className="chip" data-testid="ov-partners-only">
            <input type="checkbox" name="partners" value="1" defaultChecked={sp.partners === "1"} /> <span className="sx-partner-key" aria-hidden="true" /> Only our partners ({nf(partners)})
          </label>
        </div>
      )}
      <button type="submit" className="secondary" data-testid="ov-apply">
        Apply
      </button>
      {c.filtered && (
        <Link href={href({ region: undefined, find: undefined, country: undefined, src: undefined, partners: undefined })} prefetch={false} scroll={false}>
          Clear
        </Link>
      )}
    </SoftForm>
  );

  return (
    <DataAtlas
      key={search}
      items={m.items}
      withoutPlace={m.withoutPlace}
      extra={Object.fromEntries(inMap.flatMap((i) => (marks.get(i.key)!.length || i.ern || i.ehden?.length ? [[i.key, { marks: marks.get(i.key), ern: i.ern, ehden: i.ehden }]] : [])))}
      total={rows.length}
      query={search}
      page={query}
      shortlists={shortlists}
      onShortlists={Object.fromEntries(lists)}
      keeping={study ? { study: study.id, readonly: study.sample, kept: inMap.filter(isKept).map((i) => i.key) } : undefined}
      region={region}
      stamp={`${query}|${pg.page}`}
      filters={refine}
    >
      <section className="card bt-card" id="ov-institutions" aria-labelledby="ov-inst-h" data-testid="ov-institutions">
        <div key={`${query}|${pg.page}`}>
          <div className="bt-head">
            <h2 id="ov-inst-h">
              Institutions
              {c.filtered && (
                <span className="muted si-h-count" data-testid="ov-shown">
                  {" "}
                  {nf(rows.length)} of {nf(all.length)} institutions
                </span>
              )}
            </h2>
            <InfoTip
              title="Data on the left, studies on the right"
              text={`Tick institutions to ${study ? "keep them as candidates of this study" : "add them to a shortlist"}. Left: records of data it holds in public catalogues (data sources, datasets, sample collections, registries). Right: studies in the HMA-EMA catalogue it conducted, which does not show that it holds the data; the two are never added together. ${q.weak ? "Weaker matches are counted." : "Only records that name or list the condition are counted; weaker matches are shown beside them."} One row per ROR organisation; a holder not matched to ROR stays one row per source. A number of records says nothing about how much data is behind them.`}
            />
            <label className="bt-sort">
              Sort by
              <FormMenu name="sort" form="ov-filters" defaultValue={filter.sort} data-testid="ov-sort">
                {Object.entries(TABLE_SORTS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </FormMenu>
            </label>
          </div>
          {rows.length ? (
            <Rows study={study && !study.sample ? study.id : null} search={search} page={query} scope={search} rows={`${query}|${pg.page}`} shortlists={shortlists} error={typeof sp.shortlistError === "string" ? sp.shortlistError : undefined}>
              <div className="table-scroll bt-scroll">
                <table className="bt" data-testid="ov-table">
                  <thead>
                    <tr>
                      <th scope="col">
                        {!study?.sample && <TickAll name="inst" label="Tick every institution on this page" />}
                      </th>
                      <th scope="col" className="bt-left">
                        <span className="bt-papers-h">Data it holds</span>
                        {(Object.keys(DATA_KINDS) as DataKind[]).map((k) => (
                          <span key={k} className={`bt-key rw-key-${k}`}>
                            {DATA_KINDS[k].label}
                          </span>
                        ))}
                      </th>
                      <th scope="col" className="bt-name">
                        Institution
                      </th>
                      <th scope="col">
                        <span className="bt-key bt-key-trial">Studies it conducted</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.slice(pg.from, pg.to).map((i, n) => (
                      <Row key={i.key} kept={isKept(i)} tick={!study?.sample} i={i} n={pg.from + n + 1} q={q} query={search} lists={lists.get(i.key)} marks={marks.get(i.key)} onMap={onMap.has(i.key)} topHeld={topHeld} topStudies={topStudies} />
                    ))}
                  </tbody>
                </table>
              </div>
            </Rows>
          ) : (
            <p data-testid="ov-no-institutions">
              {c.filtered
                ? "No institution passes these filters. Clear them to see all."
                : `No institution holds ${q.weak ? "a matching record" : "a record that names the condition"} in the sources searched.${!q.weak && q.condition ? " Try counting weaker matches too." : ""}`}
            </p>
          )}
          {pg.pages > 1 && (
            <nav className="si-pager" aria-label="Pages of the institutions table" data-testid="ov-pager">
              <span className="small">
                Rows {nf(pg.from + 1)}–{nf(pg.to)} of {nf(rows.length)}
              </span>
              {pg.page > 1 && (
                <Link href={href({ page: String(pg.page - 1) }) + "#ov-inst-h"} prefetch={false}>
                  ← Previous {PAGE}
                </Link>
              )}
              {pg.page < pg.pages && (
                <Link href={href({ page: String(pg.page + 1) }) + "#ov-inst-h"} prefetch={false}>
                  Next {Math.min(PAGE, rows.length - pg.to)} →
                </Link>
              )}
            </nav>
          )}
        </div>
      </section>
    </DataAtlas>
  );
}

/** The form around the institutions' table: its ticked rows go on a shortlist, or become candidates of the study the search works for. */
function Rows({ study, search, page, scope, rows, shortlists, error, children }: { study: string | null; search: string; page: string; scope: string; rows: string; shortlists: { id: string; name: string }[]; error?: string; children: ReactNode }) {
  if (studyHere())
    return study ? (
      <KeepForm study={study} search={search} name="inst" scope={`${study}|${scope}`} rows={rows} testId="ov-shortlist-form">
        {children}
      </KeepForm>
    ) : (
      <>{children}</>
    );
  return (
    <form action={addRwdToShortlist} data-testid="ov-shortlist-form">
      <input type="hidden" name="page" value={page} />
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
        <KeptTicks name="inst" scope={scope} rows={rows} refused={!!error} />
        {error && <span className="issue-error small">{error}</span>}
      </div>
      {children}
    </form>
  );
}

function Card({ c, q }: { c: SourceCard; q: OverviewQuery }) {
  const d = c.def;
  return (
    <article className="ov-card" data-status={c.status} data-testid="ov-card" data-source={d.id}>
      <h3>
        {d.label}
      </h3>
      {c.status !== "ok" ? (
        <p className="small" data-testid="ov-card-note">
          {c.note}
        </p>
      ) : d.reference ? (
        <>
          <p>
            <span className="ov-num" data-testid="ov-card-count">
              {nf(c.total)}
            </span>{" "}
            {c.total === 1 ? d.unit[0] : d.unit[1]}
            {q.countries.length ? " in the chosen countries" : ""}
          </p>
          {c.refs.length > 0 && (
            <ul className="ov-top small" data-testid="ov-refs">
              {c.refs.map((r) => (
                <li key={r.key}>
                  <a href={r.url} target="_blank" rel="noreferrer">
                    {r.title.length > 90 ? `${r.title.slice(0, 90)}…` : r.title}
                  </a>
                  <span className="muted">{r.note ? ` · ${r.note}` : ""}</span>
                </li>
              ))}
            </ul>
          )}
          <p className="small muted">Not counted as evidence for the institutions.</p>
        </>
      ) : d.attribute ? (
        <>
          <p>
            <span className="ov-num" data-testid="ov-card-count">
              {nf(c.total)}
            </span>{" "}
            {c.total === 1 ? d.unit[0] : d.unit[1]}
            {q.countries.length ? " in the chosen countries" : ""}
          </p>
        </>
      ) : (
        <>
          <p>
            <span className="ov-num" data-testid="ov-card-count">
              {nf(c.strong)}
            </span>{" "}
            {c.strong === 1 ? d.unit[0] : d.unit[1]}
            {q.condition ? (c.strong === 1 ? " names it" : " name it") : ""}
          </p>
          {q.condition && c.kinds.some((k) => !k.kind.strong) && (
            <ul className="ov-kinds small" data-testid="ov-kinds">
              {/* One strong kind is the number above. */}
              {c.kinds
                .filter((k) => !k.kind.strong || c.kinds.filter((x) => x.kind.strong).length > 1)
                .map((k) => (
                <li key={k.kind.key} className={k.kind.strong ? "" : "muted"}>
                  {nf(k.n)} · {k.kind.label}
                </li>
              ))}
            </ul>
          )}
          {c.top.length > 0 && (
            <ul className="ov-top small" data-testid="ov-top">
              {c.top.map((r) => (
                <li key={r.id}>
                  <a href={r.url} target="_blank" rel="noreferrer">
                    {r.title.length > 90 ? `${r.title.slice(0, 90)}…` : r.title}
                  </a>
                  <span className="muted">
                    {r.holder ? ` · ${r.holder}` : ""}
                    {r.size ? ` · ${r.size}` : ""}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      <p className="small ov-card-foot">
        <Link href={siteHref(c.href)} data-testid="ov-card-link" title={c.asOf ? `${c.asOfWord === "uploaded" ? "Uploaded" : "Read"} ${day(c.asOf)}` : undefined}>
          Open in its tab →
        </Link>
      </p>
    </article>
  );
}

function Row({ kept, tick, i, n, q, query, lists, marks, onMap, topHeld, topStudies }: { /** Kept for the study. */ kept: boolean; tick: boolean; i: OverviewInstitution; n: number; q: OverviewQuery; query: string; lists?: { id: string; name: string }[]; marks?: PartnerMark[]; onMap: boolean; topHeld: number; topStudies: number }) {
  const from = heldIn(i, q.weak);
  const held = dataHeld(i, q.weak);
  const conducted = studiesConducted(i, q.weak);
  const kinds = kindsOf(from);
  const studies = from.find((s) => s.source === "emaStudies");
  const count = { name: i.name, inst: i.key, query };
  return (
    <tr data-key={i.key} data-testid="ov-row">
      <td className="bt-tick">
        {kept ? <KeptMark /> : tick && <input type="checkbox" name="inst" value={i.key} aria-label={`Pick ${i.name}`} />}
        <span className="muted">{n}</span>
      </td>
      <td className="bt-side bt-left">
        <div className="bt-main">
          <span className="bt-n">
            <RecordCount {...count} n={held} which="held" what="data records" testId="ov-count-held" />
          </span>
          {held > 0 && (
            <span className="bt-bar" style={{ width: `${(held / topHeld) * 78}%` }}>
              {(Object.keys(DATA_KINDS) as DataKind[]).map((k) => (
                <span key={k} className={`rw-bar-${k}`} style={{ flex: kinds[k] }} />
              ))}
            </span>
          )}
        </div>
        <dl className="bt-sub">
          {from
            .filter((s) => s.source !== "emaStudies")
            .map((s) => (
              <div key={s.source} data-testid="ov-ev" data-source={s.source}>
                <dt>{s.label}</dt>
                <dd>
                  <SourceCount s={s} {...count} />
                </dd>
              </div>
            ))}
        </dl>
      </td>
      <th scope="row" className="si-name bt-name">
        <span className="si-inst">{i.name}</span>
        <Info title={i.name} testid="ov-inst-info">
          <dl className="si-facts-list">
            <dt>Place</dt>
            <dd>{[i.city, i.countries.join(", ")].filter(Boolean).join(", ") || "Not given by its sources"}</dd>
            {i.dataFrom && (
              <>
                <dt>Data from</dt>
                <dd>{i.dataFrom.join(", ")}</dd>
              </>
            )}
            {from.map((s) => (
              <Fragment key={s.source}>
                <dt>{s.label}</dt>
                <dd data-testid="ov-open" data-source={s.source}>
                  {s.holders.map((h, k) => (
                    <span key={h.href}>
                      {k > 0 && "; "}
                      <Link href={siteHref(h.href)}>
                        {h.name} ({nf(h.n)})
                      </Link>
                    </span>
                  ))}
                </dd>
              </Fragment>
            ))}
            {i.listedAs.length > 0 && (
              <>
                <dt>Listed as</dt>
                <dd>{i.listedAs.join("; ")}</dd>
              </>
            )}
            <dt>ROR</dt>
            {i.ror ? (
              <dd data-testid="ov-ror">
                <a href={i.ror.id} target="_blank" rel="noreferrer">
                  {i.ror.name}
                </a>
                {i.ror.parent ? `, part of ${i.ror.parent}` : ""}
              </dd>
            ) : (
              <dd data-testid="ov-no-ror">Not matched to ROR (one source only)</dd>
            )}
            {i.studiesOnly && (
              <>
                <dt>Evidence</dt>
                <dd data-testid="ov-studies-only">Conducted studies only: no data source, dataset, collection or registry listed (often a company or research organisation)</dd>
              </>
            )}
            {lists?.map((l) => (
              <Fragment key={l.id}>
                <dt>On shortlist</dt>
                <dd data-testid="ov-on-shortlist">
                  <Link href={`/sites/shortlists/${l.id}`}>{l.name}</Link>
                </dd>
              </Fragment>
            ))}
          </dl>
          {onMap && <ShowOnMap id={i.key} />}
        </Info>
        <span className="si-place">
          {[i.city, i.countries.slice(0, 3).join(", ") + (i.countries.length > 3 ? ` and ${i.countries.length - 3} more` : "")].filter(Boolean).join(", ") || "Place not given"}
          {i.sourceCount > 1 && (
            <>
              {" · "}
              <span data-testid="ov-source-count">{i.sourceCount}</span> sources
            </>
          )}
        </span>
        <PartnerBadges marks={marks} block short />
        {(i.ern || i.ehden?.length) && (
          <span className="si-place si-rwd">
            <ErnBadge info={i.ern} compact />
            <EhdenBadge names={i.ehden} compact />
          </span>
        )}
      </th>
      <td className="bt-side bt-right">
        <div className="bt-main">
          {conducted > 0 && (
            <span className="bt-bar" style={{ width: `${(conducted / topStudies) * 78}%` }}>
              <b style={{ flex: 1 }} />
            </span>
          )}
          <span className="bt-n">
            <RecordCount {...count} n={conducted} which="conducted" what="studies conducted" testId="ov-count-conducted" />
          </span>
        </div>
        {studies && studies.weaker > 0 && (
          <dl className="bt-sub">
            <div data-testid="ov-ev" data-source="emaStudies">
              <dt>{studies.label}</dt>
              <dd>
                <SourceCount s={{ ...studies, n: 0 }} {...count} />
              </dd>
            </div>
          </dl>
        )}
      </td>
    </tr>
  );
}

function Limits() {
  return (
    <>
      <ul className="small">
        <li>
          Everything here is metadata the holders declared to each catalogue or directory, not checked. It says nothing about access, costs, timelines or
          willingness to take part in a study.
        </li>
        <li>
          Counts are of different things (data sources, datasets, studies, sample collections, registries) and are not added up into one figure. Each source matches
          the condition in its own way, said on its card; many databases are in none of these sources.
        </li>
        <li>
          Institutions are combined only where each source&apos;s holder was matched to the same ROR organisation; some holders are departments, networks,
          companies or research organisations, and some are not matched. A study counts for every institution listed as conducting it.
        </li>
        <li>The HDR UK Gateway, the French catalogue and Health-RI each cover one country and are searched only when that country is chosen.</li>
        <li>ERN membership (rare disease expertise) and EHDEN data partnership (mapping to OMOP) are not about a condition: they are badges, never evidence.</li>
      </ul>
    </>
  );
}
