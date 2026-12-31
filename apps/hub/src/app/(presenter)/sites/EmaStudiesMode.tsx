import { siteHref } from "@/lib/study-place";
import { StudyField } from "@/components/sites/StudyField";
import { CountryMenu } from "@/components/sites/CountryMenu";
import { stepsAhead, tabSteps, trackedTab } from "@/lib/progress";
import { allNamesOf } from "@/lib/epi-fetch";
import { NamesLooked } from "@/components/sites/NamesLooked";
import Link from "next/link";
import type { ReactNode } from "react";
import { Info } from "@/components/sites/Info";
import { NO_RESULT_TIPS, NoResults, SourceNote, RowInfo } from "@/components/sites/SourceNote";
import { EMA_STUDIES_SOURCE_LINE, searchEmaStudies } from "@/lib/ema-studies";
import { emaSourceIdsByName, uploadDate } from "@/lib/ema-rwd";
import { emaStudyUrl, nameKey, parseStudyQuery, StudyQueryError, studyLeaders, type StudyQuery, type StudyRow } from "@/lib/ema-studies-model";
import { SearchBox, searchSummary } from "@/components/sites/SearchBox";
import { choicesWith } from "@/lib/tick-model";
import { SubmitButton } from "@/components/sites/SubmitButton";
import { Carried } from "./SiShell";

/** As the steps of a running search name it. */
const SOURCE = "HMA-EMA catalogue: studies";

type Params = Record<string, string | string[] | undefined>;
/** Rows shown on the page; the CSV has all. */
const SHOWN = 300;
const nf = (n: number) => n.toLocaleString("en-GB");

function withParams(base: Params, change: Params): string {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries({ ...base, ...change })) {
    if (v === undefined) continue;
    for (const x of Array.isArray(v) ? v : [v]) if (x !== "") p.append(k, x);
  }
  return p.toString();
}

type Fetch = Awaited<ReturnType<typeof searchEmaStudies>>;

/**
 * Site Intelligence, real-world data mode, HMA-EMA catalogue, studies: real-world studies registered in
 * the catalogue (formerly the EU PAS Register), who conducted them and on which data sources. From the
 * last uploaded study export only.
 */
export async function EmaStudiesMode({ sp, conditions }: { sp: Params; conditions: string[] }) {
  let q: StudyQuery | null = null;
  let error: string | null = null;
  try {
    q = parseStudyQuery(sp);
  } catch (e) {
    if (e instanceof StudyQueryError) error = e.message;
    else throw e;
  }
  const searched = !!q && sp.go === "1";
  const f = await trackedTab(sp, searched, SOURCE, allNamesOf(q?.condition ?? ""), () => searchEmaStudies(q ?? parseStudyQuery({})));
  const chosen = new Set(q?.countries ?? []);
  // Every value the copy holds (and any chosen one it does not), ticked when searched.
  const countryChoices = choicesWith(f.countries, chosen);

  return (
    <>
      <SearchBox key={JSON.stringify(sp)} open={!searched || !!error} summary={searchSummary(q?.condition ?? "", q?.countries ?? [])}>
      <form className="si-form" method="get" action="/sites" data-testid="study-form" data-follow="" data-steps={stepsAhead(tabSteps(SOURCE))}>
        <StudyField />
        <input type="hidden" name="mode" value="rwd" />
        <input type="hidden" name="view" value="studies" />
        <input type="hidden" name="go" value="1" />
        <Carried sp={sp} own={["go", "condition", "countries"]} />
        {q?.inst && <input type="hidden" name="inst" value={q.inst} />}
        {q?.ds && <input type="hidden" name="ds" value={q.ds} />}
        <div className="si-row">
          <label>
            Condition <span className="muted small">(optional)</span>
            <input name="condition" maxLength={120} defaultValue={q?.condition ?? ""} list="study-conditions" placeholder="e.g. lung cancer" />
            <datalist id="study-conditions">
              {conditions.map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
          </label>
          <label>
            Status
            <select name="sstatus" defaultValue={q?.status ?? "any"}>
              <option value="any">Any</option>
              <option value="ongoing">Planned or ongoing</option>
              <option value="finalised">Finalised</option>
            </select>
          </label>
          <label>
            Data model
            <select name="scdm" defaultValue={q?.cdm ?? "any"}>
              <option value="any">Any</option>
              <option value="cdm">A common data model</option>
              <option value="omop">OMOP</option>
            </select>
          </label>
          <label>
            Started in or after <span className="muted small">(optional)</span>
            <input name="since" type="number" min={1990} max={2100} step={1} defaultValue={q?.since ?? ""} placeholder="e.g. 2020" />
          </label>
        </div>
        <div className="si-row sx-menus">
          <CountryMenu testid="study-countries" legend="Study countries" chosen={chosen} choices={countryChoices} />
        </div>
        <fieldset className="si-types">
          <legend>Also</legend>
          <label className="chip">
            <input type="checkbox" name="darwin" value="1" defaultChecked={q?.darwin} /> DARWIN EU studies only
          </label>
          <label className="chip">
            <input type="checkbox" name="desc" value="0" defaultChecked={q?.description === false} /> Leave out studies that mention it only in their description
          </label>
        </fieldset>
        <div className="si-actions">
          <SubmitButton label="Find studies" hint={"The first search of a source can take a few seconds."} />
{!searched && f.importedAt && (
            <Info title="About this search">
              <p>Searches the last uploaded study export of the HMA-EMA catalogue.</p>
              <StudyNote f={f} bare />
            </Info>
          )}
        </div>
      </form>
      </SearchBox>

      {error && (
        <p className="card issue-error" role="alert" data-testid="si-error">
          {error}
        </p>
      )}
      {q && searched && f.importedAt && <StudyResults q={q} sp={sp} f={f} sources={await emaSourceIdsByName()} />}
      {!f.importedAt && <StudyNote f={f} />}
    </>
  );
}

function StudyNote({ f, children, bare }: { f: Pick<Fetch, "importedAt" | "read">; bare?: boolean; children?: ReactNode }) {
  if (!f.importedAt)
    return (
      <p className="card small issue-warning" data-testid="study-data-note">
        No study export of the HMA-EMA catalogue has been uploaded yet, so there are no studies to search. An admin uploads the catalogue&apos;s study export
        (.csv) on <Link href="/admin/uploads#ema-studies">Admin uploads</Link>.
      </p>
    );
  return (
    <SourceNote bare={bare} testid="study-data-note" stamp={`EMA study export uploaded on ${uploadDate(f.importedAt)}`}>
      <p>
        The following results are per the last uploaded HMA-EMA catalogue study export, which was uploaded on <strong>{uploadDate(f.importedAt)}</strong> (
        {nf(f.read)} studies). Changes in the catalogue since then are not included.
      </p>
      {children}
    </SourceNote>
  );
}

/** A data source's name, linked to its row in the Data sources view when the uploaded data-source export has it. */
function SourceLink({ name, sources, testid }: { name: string; sources: Map<string, string>; testid?: string }) {
  const id = sources.get(nameKey(name));
  if (!id)
    return (
      <span title="Not in the uploaded data-source export of the catalogue" data-testid={testid}>
        {name}
      </span>
    );
  return (
    <Link href={siteHref(`/sites?${withParams({ mode: "rwd", go: "1", source: id }, {})}`)} title="Open this data source" data-testid={testid}>
      {name}
    </Link>
  );
}

function StudyResults({ q, sp, f, sources }: { q: StudyQuery; sp: Params; f: Fetch; sources: Map<string, string> }) {
  const lead = studyLeaders(f.rows);
  const named = f.rows.filter((r) => r.match === "named").length;
  const instName = q.inst ? f.rows.flatMap((r) => [...r.institutions, ...r.otherInstitutions]).find((n) => nameKey(n) === q.inst) : undefined;
  const dsName = q.ds ? f.rows.flatMap((r) => r.dataSources).find((n) => nameKey(n) === q.ds) : undefined;
  const filterLink = (change: Params) => siteHref(`/sites?${withParams({ mode: "rwd", view: "studies", go: "1", condition: sp.condition, countries: sp.countries }, change)}`);
  return (
    <>
      <section className="sx-sum" data-testid="study-summary" aria-labelledby="study-sum-h">
        <div className="chart-head">
          <h2 id="study-sum-h">Real-world studies</h2>
<StudyNote f={f}>
          <NamesLooked condition={q.condition} />
          <p>
            Studies that name the condition come first, then those that mention it only in their description; then the latest start first (a planned start where no
            actual start is given). As registered in the catalogue.
          </p>
<h3>Read before using the list</h3>
<div data-testid="si-limits">
<StudyLimits />
</div>
<h3>Source</h3>
<p className="small muted" data-testid="study-attribution">
  Source: {EMA_STUDIES_SOURCE_LINE(f.importedAt, f.fixture)}
</p>
</StudyNote>
          <span className="si-source">Real data</span>
        </div>
        {(instName || dsName) && (
          <p className="small" data-testid="study-filter-note">
            {instName ? `Studies with ${instName}. ` : ""}
            {dsName ? `Studies that used ${dsName}. ` : ""}
            <Link href={siteHref(`/sites?${withParams(sp, { inst: undefined, ds: undefined })}`)}>All studies</Link>
          </p>
        )}
        <dl className="si-kpis">
          <div>
            <dt data-testid="study-count">{nf(f.rows.length)}</dt>
            <dd>{f.rows.length === 1 ? "study" : "studies"}</dd>
          </div>
          {q.condition && (
            <div>
              <dt data-testid="study-named-count">{nf(named)}</dt>
              <dd>name it (title, conditions or population)</dd>
            </div>
          )}
          <div>
            <dt>{nf(f.rows.filter((r) => /^(ongoing|planned)$/i.test(r.status)).length)}</dt>
            <dd>planned or ongoing</dd>
          </div>
          <div>
            <dt>{nf(f.rows.filter((r) => /omop/i.test(r.cdm)).length)}</dt>
            <dd>used OMOP</dd>
          </div>
        </dl>
        <div className="si-pair">
          <div data-testid="study-leaders">
            <h3 className="small strong">Institutions conducting most of these studies</h3>
            <ol className="small">
              {lead.institutions.slice(0, 8).map((i) => (
                <li key={i.key}>
                  <Link href={filterLink({ inst: i.key })}>{i.name}</Link> <span className="muted">({i.n})</span>
                </li>
              ))}
            </ol>
          </div>
          <div data-testid="study-datasources">
            <h3 className="small strong">Data sources used most</h3>
            <ol className="small">
              {lead.dataSources.slice(0, 8).map((d) => (
                <li key={d.key}>
                  <SourceLink name={d.name} sources={sources} />{" "}
                  <Link href={filterLink({ ds: d.key })} className="muted" title="The studies that used it">
                    ({d.n} {d.n === 1 ? "study" : "studies"})
                  </Link>
                </li>
              ))}
            </ol>
          </div>
        </div>
        <p className="small">
          <a href={`/sites/export?${withParams(sp, { go: undefined })}`} data-testid="study-csv">
            Download CSV (all {nf(f.rows.length)})
          </a>
        </p>
      </section>

      <section className="card" aria-labelledby="study-tab-h">
        <h2 id="study-tab-h" className="sr-only">Studies</h2>
        {f.rows.length > SHOWN && <p className="small muted">The first {SHOWN} are shown; the CSV has all {nf(f.rows.length)}.</p>}
        {f.rows.length === 0 && <NoResults testid="study-none" what="studies" tips={NO_RESULT_TIPS} />}
        {f.rows.length > 0 && (
          <div className="table-scroll">
            <table className="si-table" data-testid="study-table">
              <thead>
                <tr>
                  <th>Study</th>
                  <th>Conducted by</th>
                  <th>Data sources</th>
                  <th>Countries</th>
                  <th>Design and size</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {f.rows.slice(0, SHOWN).map((r) => (
                  <Row key={r.id} r={r} link={filterLink} sources={sources} />
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

    </>
  );
}

const more = (list: string[], n: number) => list.slice(0, n).join("; ") + (list.length > n ? ` and ${list.length - n} more` : "");

function Row({ r, link, sources }: { r: StudyRow; link: (c: Params) => string; sources: Map<string, string> }) {
  return (
    <tr data-testid="study-row">
      <td>
        <a href={emaStudyUrl(r.id)} target="_blank" rel="noreferrer" className="strong">
          {r.title}
        </a>
        <RowInfo
          title={r.title}
          facts={[
            ["EU PAS number", r.euPas],
            r.conditions.length > 0 && ["Conditions", r.conditions.join("; ")],
            r.scope.length > 0 && ["Scope", r.scope.join("; ")],
            r.subjects !== null && ["Subjects", `${nf(r.subjects)} (estimated)`],
            r.institutions.length > 0 && ["Conducted by", r.institutions.join("; ")],
            r.otherInstitutions.length > 0 && ["With", r.otherInstitutions.join("; ")],
            r.centres !== null && ["Centres", `${nf(r.centres)} (not named)`],
            r.networks.length > 0 && ["Network", r.networks.join("; ")],
            r.funder && ["Funded by", r.funder],
            r.dataSources.length > 0 && ["Data sources", r.dataSources.join("; ")],
            r.cdm && ["Data model", r.cdm],
            r.finalReport && ["Final report", r.finalReport.slice(0, 7)],
          ]}
        />
        <span className="si-place">
          {r.match !== "any" && (
            <span className={`chip ${r.match === "named" ? "" : "muted"}`} data-testid="study-match">
              {r.match === "named" ? "Names it" : "In description"}
            </span>
          )}
          {r.darwin && <span className="chip">DARWIN EU</span>}
        </span>
      </td>
      <td className="small" data-testid="study-inst-cell">
        {r.institutions.length ? (
          r.institutions.slice(0, 3).map((i, n) => (
            <span key={i}>
              {n > 0 ? "; " : ""}
              <Link href={link({ inst: nameKey(i) })}>{i}</Link>
            </span>
          ))
        ) : (
          <span className="muted">not given</span>
        )}
      </td>
      <td className="small">
        {r.dataSources.length ? (
          r.dataSources.slice(0, 3).map((d, n) => (
            <span key={d}>
              {n > 0 ? "; " : ""}
              <SourceLink name={d} sources={sources} testid="study-ds-link" />
            </span>
          ))
        ) : r.otherDataSources.length ? (
          more(r.otherDataSources, 3)
        ) : (
          <span className="muted">not given</span>
        )}
        {r.dataSources.length > 3 ? ` and ${r.dataSources.length - 3} more` : ""}
      </td>
      <td className="small">{r.countries.length ? more(r.countries, 5) : <span className="muted">not given</span>}</td>
      <td className="small">
        {more(r.design, 2) || r.type || <span className="muted">not given</span>}
      </td>
      <td className="small" data-testid="study-status-cell">
        {r.status || "not given"}
        {r.start && <span className="si-place muted">{r.startPlanned ? "planned start" : "started"} {r.start.slice(0, 7)}</span>}
      </td>
    </tr>
  );
}

function StudyLimits() {
  return (
    <ul className="small">
      <li>
        The catalogue lists studies as their registrants declared them. &quot;Conducted by&quot; is often a company, a contract research organisation or a research
        department rather than the sites; centres are mostly counted, not named. It shows study experience, not patient numbers or willingness to take part.
      </li>
      <li>
        A study &quot;names the condition&quot; when one of the disease&apos;s names stands in its title, conditions or population; others have only its words apart, or mention it in their
        description (read for matching, not shown).
      </li>
      <li>
        Contact persons are not read. Institutions given as free text are kept only when they name an organisation; names of people are left out. Studies that are
        not registered in the catalogue are missing.
      </li>
    </ul>
  );
}
