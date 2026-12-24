import Link from "next/link";
import { InfoTip } from "@/components/sites/SourceNote";
import { loadPartnerIndex } from "@/lib/partner-network";
import { onLists as onPartnerLists, siteMarks, type PartnerMark } from "@/lib/partner-match-model";
import { PartnerBadges } from "@/components/partners/PartnerBadges";
import { runOverview } from "@/lib/rwd-overview";
import { db } from "@/lib/db";
import { rwdSiteKey } from "@/lib/rwd-shortlist-model";
import { addRwdToShortlist } from "./shortlists/actions";
import {
  inText,
  OVERVIEW_SOURCES,
  OverviewQueryError,
  EVIDENCE_SOURCES,
  filterInstitutions,
  overviewSummary,
  parseTableFilter,
  type TableFilter,
  parseOverviewQuery,
  sourceDef,
  type OverviewInstitution,
  type OverviewQuery,
  type SourceCard,
} from "@/lib/rwd-overview-model";
import { ALL_COUNTRIES, COUNTRY_GROUPS } from "@/lib/site-intel-model";
import { ErnBadge } from "./ErnBadge";
import { EhdenBadge } from "./EhdenBadge";
import { SearchBox, searchSummary } from "@/components/sites/SearchBox";
import { isTicked, tickNote } from "@/lib/tick-model";
import { CountryPresets } from "@/components/sites/CountryPresets";
import { SubmitButton } from "@/components/sites/SubmitButton";
import { TickAll, TickCount } from "@/components/sites/TickAll";

type Params = Record<string, string | string[] | undefined>;
/** Institutions shown on the page; the CSV has all. */
const SHOWN = 150;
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
 * across sources where they share a ROR organisation.
 */
export async function OverviewMode({ sp, conditions }: { sp: Params; conditions: string[] }) {
  let q: OverviewQuery | null = null;
  let filter: TableFilter = { sources: [], find: "", sort: "sources", focus: "" };
  let error: string | null = null;
  try {
    q = parseOverviewQuery(sp);
    filter = parseTableFilter(sp);
  } catch (e) {
    if (e instanceof OverviewQueryError) error = e.message;
    else throw e;
  }
  const searched = !!q && sp.go === "1";
  const chosen = new Set(q?.countries ?? []);

  return (
    <>
      <SearchBox open={!searched || !!error} summary={searchSummary(q?.condition ?? "", q?.countries ?? [], [q?.weak ? "weaker matches counted" : "", q?.holdersOnly ? "data holders only" : ""])}>
      <form className="si-form" method="get" action="/sites" data-testid="ov-form">
        <input type="hidden" name="mode" value="rwd" />
        <input type="hidden" name="cat" value="all" />
        <input type="hidden" name="go" value="1" />
        <div className="si-row ov-row">
          <label>
            Condition <span className="muted small">(optional; each source matches it in its own way)</span>
            <input name="condition" maxLength={120} defaultValue={q?.condition ?? ""} list="ov-conditions" placeholder="e.g. lung cancer" data-testid="ov-condition" />
            <datalist id="ov-conditions">
              {conditions.map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
          </label>
          <label>
            Institution table counts
            <select name="weak" defaultValue={q?.weak ? "1" : "0"} data-testid="ov-weak">
              <option value="0">Strong matches only</option>
              <option value="1">Also weaker matches</option>
            </select>
          </label>
          <label>
            Institutions shown
            <select name="holders" defaultValue={q?.holdersOnly ? "1" : "0"} data-testid="ov-holders">
              <option value="0">All, including study-only</option>
              <option value="1">Data holders only</option>
            </select>
          </label>
        </div>
        <fieldset className="si-countries" data-testid="ov-countries" data-need="country">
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
          <SubmitButton label="Search all sources" hint={"The first search of a source can take a few seconds."} />
        </div>
      </form>
      </SearchBox>

      {error && (
        <p className="card issue-error" role="alert" data-testid="si-error">
          {error}
        </p>
      )}
      {q && searched && <Results q={q} filter={filter} sp={sp} />}
      {!searched && !error && <Intro />}
    </>
  );
}

function Intro() {
  return (
    <section className="card" data-testid="ov-intro">
      <h2>What this does</h2>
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
      <Limits />
    </section>
  );
}

async function Results({ q, filter, sp }: { q: OverviewQuery; filter: TableFilter; sp: Params }) {
  const o = await runOverview(q);
  // BC Platforms' partner lists (internal): the same marks as in the registry search.
  const partnerIdx = await loadPartnerIndex();
  const pmarks = new Map<string, PartnerMark[]>(
    o.institutions.map((i) => [i.key, siteMarks(partnerIdx, { name: i.name, variants: i.listedAs, city: i.ror?.city ?? "", country: "", countries: i.countries, ror: i.ror ?? undefined })]),
  );
  const onlyPartners = sp.partners === "1" && !!partnerIdx;
  const partnerCount = o.institutions.filter((i) => onPartnerLists(pmarks.get(i.key)!)).length;
  const shown = filterInstitutions(o.institutions, filter, q).filter((i) => !onlyPartners || pmarks.get(i.key)!.length > 0);
  const filtered = !!(filter.sources.length || filter.find || filter.focus);
  const shortlists = await db.siteShortlist.findMany({ orderBy: { updatedAt: "desc" }, select: { id: true, name: true }, take: 50 });
  const onLists = new Map<string, { id: string; name: string }[]>();
  for (const e of await db.siteShortlistEntry.findMany({ where: { siteKey: { in: shown.slice(0, SHOWN).map((i) => rwdSiteKey(i.key)) } }, select: { siteKey: true, shortlist: { select: { id: true, name: true } } } }))
    onLists.set(e.siteKey, [...(onLists.get(e.siteKey) ?? []), e.shortlist]);
  const pageQ = withParams(sp, { shortlistError: undefined });
  const base = { mode: "rwd", cat: "all", go: "1", condition: q.condition, countries: q.countries, weak: q.weak ? "1" : undefined, holders: q.holdersOnly ? "1" : undefined };
  const s = overviewSummary(q, o.cards, o.institutions, { withCards: true });
  const exportQ = withParams({ ...base, go: undefined }, { src: filter.sources, find: filter.find || undefined, sort: filter.sort === "sources" ? undefined : filter.sort, focus: filter.focus || undefined });
  const registriesQ = withParams({ condition: q.condition, countries: q.countries }, {});
  return (
    <>
      <section className="card" data-testid="ov-summary" aria-labelledby="ov-sum-h">
        <div className="chart-head">
          <h2 id="ov-sum-h">All real-world data sources{q.condition ? ` for ${q.condition}` : ""}</h2>
          <span className="si-source">Real data · public metadata · not the partner network</span>
        </div>
        <p className="ov-headline" data-testid="ov-headline">
          {s.headline}
        </p>
        <ul className="small" data-testid="ov-points">
          {s.points.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
        <p className="small">
          <a href={`/sites/export?${exportQ}`} data-testid="ov-csv">
            Download the institution table (CSV, {filtered ? `the ${nf(shown.length)} shown` : `all ${nf(o.institutions.length)}`})
          </a>
          {q.condition && (
            <>
              {" "}
              ·{" "}
              <Link href={`/sites?${registriesQ}`} data-testid="ov-registries">
                The same question in the clinical trial registries
              </Link>
            </>
          )}
        </p>
      </section>

      <section aria-labelledby="ov-src-h">
        <h2 id="ov-src-h" className="ov-section-h">
          By source
        </h2>
        <div className="ov-cards" data-testid="ov-cards">
          {o.cards.map((c) => (
            <Card key={c.def.id} c={c} q={q} />
          ))}
        </div>
      </section>

      <section className="card" id="ov-institutions" aria-labelledby="ov-inst-h" data-testid="ov-institutions">
        <h2 id="ov-inst-h">
          Institutions across sources{" "}
          <InfoTip
            text={`One row per institution across the sources (holders not matched to ROR stay one row per source), ranked by the number of sources with ${q.weak ? "matches (weaker ones counted)" : "strong matches"}, then by records.`}
          />
        </h2>
        {shown.length > SHOWN && <p className="small muted">First {SHOWN} of {nf(shown.length)} shown; the CSV has all.</p>}
        {filter.focus && (
          <p className="small card-note" data-testid="ov-focus-note">
            Showing one institution, from a registry row (weaker matches counted).{" "}
            <Link href={`/sites?${withParams(base, {})}`}>Show all institutions</Link>
          </p>
        )}
        {!filter.focus && o.institutions.length > 0 && (
          <form className="ov-filter" method="get" action="/sites" data-testid="ov-filter">
            {partnerIdx && (
              <label className="chip" data-testid="ov-partners-only">
                <input type="checkbox" name="partners" value="1" defaultChecked={onlyPartners} /> Our partners only ({nf(partnerCount)})
              </label>
            )}
            {Object.entries(base).map(([k, v]) =>
              (Array.isArray(v) ? v : v ? [v] : []).map((x) => <input key={`${k}:${x}`} type="hidden" name={k} value={x} />),
            )}
            <fieldset className="si-types">
              <legend className="small">Only institutions with evidence in every ticked source</legend>
              {/* Every source, with the institutions that have evidence in it (0: nothing to require). */}
              {EVIDENCE_SOURCES.map((src) => {
                const n = o.institutions.filter((i) => i.sources.some((x) => x.source === src)).length;
                return (
                  <label key={src} className={`chip${n === 0 ? " muted" : ""}`}>
                    <input type="checkbox" name="src" value={src} defaultChecked={filter.sources.includes(src)} disabled={n === 0} /> {sourceDef(src).short} ({nf(n)})
                  </label>
                );
              })}
            </fieldset>
            <label>
              Name or country contains
              <input name="find" maxLength={80} defaultValue={filter.find} placeholder="e.g. university, Germany" />
            </label>
            <label>
              Sort by
              <select name="sort" defaultValue={filter.sort}>
                <option value="sources">Sources with evidence</option>
                <option value="records">Records</option>
                <option value="name">Name</option>
              </select>
            </label>
            <span className="si-actions">
              <button type="submit" className="secondary">
                Apply
              </button>
              {(filtered || onlyPartners || filter.sort !== "sources") && <Link href={`/sites?${withParams(base, {})}`}>Clear</Link>}
              <span className="small muted" data-testid="ov-shown">
                {nf(shown.length)} of {nf(o.institutions.length)} institutions
              </span>
            </span>
          </form>
        )}
        {shown.length ? (
          <form action={addRwdToShortlist} data-testid="ov-shortlist-form">
            <input type="hidden" name="page" value={pageQ} />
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
              <TickCount name="inst" />
              {typeof sp.shortlistError === "string" && <span className="issue-error small">{sp.shortlistError}</span>}
            </div>
          <div className="table-scroll">
            <table className="si-table" data-testid="ov-table">
              <thead>
                <tr>
                  <th>
                    <TickAll name="inst" label="Tick every institution shown" />
                  </th>
                  <th>#</th>
                  <th>Institution</th>
                  <th>Sources</th>
                  <th>Evidence by source (records; opens the source&apos;s tab filtered to the holder)</th>
                </tr>
              </thead>
              <tbody>
                {shown.slice(0, SHOWN).map((i, n) => (
                  <Row key={i.key} i={i} n={n + 1} q={q} lists={onLists.get(rwdSiteKey(i.key))} marks={pmarks.get(i.key)} />
                ))}
              </tbody>
            </table>
          </div>
          </form>
        ) : (
          <p className="small" data-testid="ov-no-institutions">
            {filter.focus
              ? "This institution has no records for this search in the real-world data sources (it may be listed under another spelling, or not matched to ROR)."
              : filtered
                ? "No institution matches the table's filters."
                : `No institution holds ${q.weak ? "a matching record" : "a record that names the condition"} in the sources searched.${!q.weak && q.condition ? " Try counting weaker matches too." : ""}`}
          </p>
        )}
      </section>

      <section className="card">
        <details className="si-fold" data-testid="si-limits">
          <summary>Limits: read before using the list</summary>
          <Limits />
        </details>
        <div className="small muted si-attribution" data-testid="ov-attribution">
          {o.sourceLines.map((l) => (
            <p key={l}>Source: {l}</p>
          ))}
          <p>Institution identifiers: ROR (Research Organization Registry), ror.org; data CC0.</p>
        </div>
      </section>
    </>
  );
}

function Card({ c, q }: { c: SourceCard; q: OverviewQuery }) {
  const d = c.def;
  return (
    <article className="ov-card" data-status={c.status} data-testid="ov-card" data-source={d.id}>
      <h3>
        {d.label} <InfoTip text={d.what} />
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
          <p className="small muted">{q.condition ? `${q.condition[0].toUpperCase()}${q.condition.slice(1)} is not checked; not` : "Not"} counted as evidence below.</p>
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
              {c.kinds.map((k) => (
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
        {c.asOf && (
          <span className="muted">
            {c.asOfWord === "uploaded" ? "Uploaded" : "Read"} {day(c.asOf)}.{" "}
          </span>
        )}
        {c.status !== "out-of-scope" && (
          <Link href={c.href} data-testid="ov-card-link">
            Open in its tab →
          </Link>
        )}
      </p>
    </article>
  );
}

function Row({ i, n, q, lists, marks }: { i: OverviewInstitution; n: number; q: OverviewQuery; lists?: { id: string; name: string }[]; marks?: PartnerMark[] }) {
  return (
    <tr data-testid="ov-row">
      <td>
        <input type="checkbox" name="inst" value={i.key} aria-label={`Pick ${i.name}`} />
      </td>
      <td className="small">{n}</td>
      <td className="si-name">
        <span className="si-inst">{i.name}</span>
        <span className="si-place">
          {[i.ror?.city, i.countries.slice(0, 3).join(", ")].filter(Boolean).join(" · ") || "Place not given"}
        </span>
        <PartnerBadges marks={marks} block short />
        {i.ror ? (
          <span className="si-place small" data-testid="ov-ror">
            ROR:{" "}
            <a href={i.ror.id} target="_blank" rel="noreferrer">
              {i.ror.name}
            </a>
            {i.ror.parent ? ` · part of ${i.ror.parent}` : ""}
          </span>
        ) : (
          <span className="si-place small muted" data-testid="ov-no-ror">
            Not matched to ROR (one source only)
          </span>
        )}
        {i.listedAs.length > 0 && <span className="si-place small muted">Listed as: {i.listedAs.join("; ")}</span>}
        {lists?.map((l) => (
          <span key={l.id} className="si-place small" data-testid="ov-on-shortlist">
            On shortlist: <Link href={`/sites/shortlists/${l.id}`}>{l.name}</Link>
          </span>
        ))}
        {i.studiesOnly && (
          <span className="si-place small" data-testid="ov-studies-only">
            Conducted studies only: no data source, dataset, collection or registry listed (often a company or research organisation)
          </span>
        )}
        {(i.ern || i.ehden?.length) && (
          <span className="si-place si-rwd">
            <ErnBadge info={i.ern} compact />
            <EhdenBadge names={i.ehden} compact />
          </span>
        )}
      </td>
      <td className="small" data-testid="ov-source-count">
        {i.sourceCount}
      </td>
      <td className="small">
        <ul className="ov-ev">
          {i.sources
            .filter((s) => s.strong > 0 || s.weak > 0)
            .map((s) => (
              <li key={s.source} data-testid="ov-ev" data-source={s.source} className={s.strong || q.weak ? "" : "muted"}>
                <strong>{sourceDef(s.source).short}</strong>:{" "}
                {s.holders.length === 1 ? (
                  <Link href={s.holders[0].href}>{evidence(s.strong, s.weak, sourceDef(s.source).unit)}</Link>
                ) : (
                  <>
                    {evidence(s.strong, s.weak, sourceDef(s.source).unit)} (
                    {s.holders.slice(0, 3).map((h, k) => (
                      <span key={h.href}>
                        {k ? "; " : ""}
                        <Link href={h.href}>
                          {h.name} ({h.n})
                        </Link>
                      </span>
                    ))}
                    {s.holders.length > 3 ? ` and ${s.holders.length - 3} more` : ""})
                  </>
                )}
              </li>
            ))}
        </ul>
      </td>
    </tr>
  );
}

function evidence(strong: number, weak: number, unit: [string, string]): string {
  const parts = [];
  if (strong) parts.push(`${nf(strong)} ${strong === 1 ? unit[0] : unit[1]}`);
  if (weak) parts.push(`${nf(weak)} weaker`);
  return parts.join(" + ");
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
