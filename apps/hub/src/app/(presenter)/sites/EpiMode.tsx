import { Info, InfoTip } from "@/components/sites/Info";
import { REAL_DATA, SourceNote } from "@/components/sites/SourceNote";
import { SearchBox, searchSummary } from "@/components/sites/SearchBox";
import { CountryPresets } from "@/components/sites/CountryPresets";
import { SubmitButton } from "@/components/sites/SubmitButton";
import { epiConditions, epiSourceLines, runEpiSearch, type EpiResult, type EpiSourceResult, type OrphaResult } from "@/lib/epi";
import { EPI_SOURCE_HINT, EPI_SOURCE_NAME, EPI_SOURCES, emptyCountries, EpiQueryError, epiTable, formatValue, parseEpiQuery, type EpiQuery, type EpiSource } from "@/lib/epi-model";
import { ALL_COUNTRIES, COUNTRY_GROUPS } from "@/lib/site-intel-model";
import { isTicked, tickNote } from "@/lib/tick-model";

type Params = Record<string, string | string[] | undefined>;
const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

function withParams(base: Params, change: Params): string {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries({ ...base, ...change })) {
    if (v === undefined || k === "refresh") continue;
    for (const x of Array.isArray(v) ? v : [v]) if (x !== "") p.append(k, x);
  }
  return p.toString();
}

/**
 * Site Intelligence, disease epidemiology mode (its own mode, isolated from the registry and real-world data
 * searches): how common a condition is, as Eurostat's health survey, the WHO Global Health Observatory
 * and Orphanet give it, in the chosen countries, with the EU, WHO Europe and world totals where a source gives
 * them. One card per source; figures are never added up or compared across sources.
 */
export async function EpiMode({ sp }: { sp: Params }) {
  const conditions = epiConditions();
  let q: EpiQuery | null = null;
  let error: string | null = null;
  try {
    q = parseEpiQuery(sp);
  } catch (e) {
    if (e instanceof EpiQueryError) error = e.message;
    else throw e;
  }
  const r = q ? await runEpiSearch(q) : null;
  const typed = q?.condition ?? (typeof sp.condition === "string" ? sp.condition : "");
  const chosen = new Set(q ? (q.countries.length === ALL_COUNTRIES.length ? [] : q.countries) : Array.isArray(sp.countries) ? sp.countries : sp.countries ? [sp.countries] : ["Germany"]);
  const sources = new Set<string>(q?.sources ?? EPI_SOURCES);

  return (
    <>
      <SearchBox open={!q || !!error} summary={searchSummary(typed, q && q.countries.length < ALL_COUNTRIES.length ? q.countries : [], [sources.size < EPI_SOURCES.length ? [...sources].map((s) => EPI_SOURCE_NAME[s as EpiSource]).join(", ") : ""])}>
        <form className="si-form" method="get" action="/sites" data-testid="epi-form" key={withParams(sp, {})}>
          <input type="hidden" name="mode" value="epi" />
          <div className="si-row">
            <label>
              Condition <InfoTip text="Common conditions come from the mapping list (each source's own code, so nothing is guessed). Any other name is looked up in Orphanet as a rare disease, by its exact name or ORPHAcode (e.g. ORPHA:586)." />
              <input name="condition" required minLength={2} maxLength={120} defaultValue={typed} list="epi-conditions" placeholder="e.g. type 2 diabetes, asthma, cystic fibrosis" data-testid="epi-condition" />
              <datalist id="epi-conditions">
                {conditions.map((c) => (
                  <option key={c.id} value={c.name} />
                ))}
              </datalist>
            </label>
          </div>
          <fieldset className="si-registries" data-testid="epi-sources" data-need="source">
            <legend>Sources</legend>
            {EPI_SOURCES.map((s) => (
              <label key={s} className="chip">
                <input type="checkbox" name="sources" value={s} defaultChecked={sources.has(s)} /> {EPI_SOURCE_NAME[s]} <span className="muted small">({EPI_SOURCE_HINT[s]})</span>
              </label>
            ))}
          </fieldset>
          <fieldset className="si-countries" data-testid="epi-countries" data-need="country">
            <legend>
              Countries <span className="muted small">({tickNote(chosen, ALL_COUNTRIES)})</span>
              <InfoTip title="Countries" text="EU, WHO Europe and world totals are added where a source gives them." />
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
            <SubmitButton label="Show statistics" hint="Asking the sources; a first search can take up to half a minute." />
          </div>
        </form>
      </SearchBox>

      {error && (
        <p className="card issue-error" role="alert" data-testid="si-error">
          {error}
        </p>
      )}

      {r && <Results r={r} sp={sp} />}
    </>
  );
}

function Results({ r, sp }: { r: EpiResult; sp: Params }) {
  const c = r.condition;
  const lines = epiSourceLines(r);
  // No national statistic or Orphanet record: the summary says so once, without an empty card per source.
  const unanswered = !c && !r.orpha.disease && (r.orpha.status === "none" || r.orpha.status === "skipped");
  const anything = EPI_SOURCES.some((s) => (s === "orpha" ? r[s].status === "ok" : r.sources[s].status === "ok"));
  return (
    <>
      <section className="card" data-testid="epi-summary" aria-labelledby="epi-h">
        <div className="chart-head">
          <h2 id="epi-h">{c ? c.name : r.orpha.disease ? r.orpha.disease.term : r.q.condition}</h2>
          <Info title="About these results" testid="epi-about">
            {c ? (
              <p data-testid="epi-covers">
                <strong>What the statistics count:</strong> {c.covers}
              </p>
            ) : (
              r.orpha.disease && (
                <p data-testid="epi-covers">
                  <strong>What the statistics count:</strong> Orphanet&apos;s epidemiological data for {r.orpha.disease.term} (ORPHA:{r.orpha.disease.code}).
                </p>
              )
            )}
            <p>{REAL_DATA}</p>
            <h3>Read before using the figures</h3>
            <div data-testid="si-limits">
            <ul className="small">
              <li>
                Each source has its own definitions, coding, standardisation and years. Never add figures up or compare them across sources; compare countries only
                within one statistic of one source.
              </li>
              <li>The statistics often count more than the condition (e.g. all types of diabetes): see &quot;What the statistics count&quot;.</li>
              <li>Each cell is the latest year the source gives for that country; years differ between countries and statistics (the CSV has every year).</li>
              <li>Self-reported survey figures (Eurostat EHIS) and modelled estimates (WHO) are not counts of diagnosed patients.</li>
              <li>Orphanet&apos;s figures come from published studies per area, often as a class (e.g. 1-5 / 10 000), with their references.</li>
              <li>National aggregates say nothing about which data sources hold these patients or whether they can be accessed.</li>
            </ul>
            </div>
            {lines.length > 0 && <h3>Sources</h3>}
          {lines.length > 0 && (
            <div className="small muted si-attribution" data-testid="epi-attribution">
              {lines.map((l) => (
                <p key={l}>Source: {l}</p>
              ))}
            </div>
          )}
          </Info>
          <span className="si-source">Real data</span>
        </div>
        {!c && !r.orpha.disease && (
          <p className="small" data-testid="epi-unmapped">
            <strong>No national statistic for &quot;{r.q.condition}&quot; here</strong>
            {r.orpha.status === "none" && <>, and it is not an Orphanet disease name</>}. For studies of it, search under Published studies in the menu.
            {r.orpha.closest && (
              <>
                {" "}
                Orphanet&apos;s closest term is{" "}
                <a href={`/sites?${withParams(sp, { condition: r.orpha.closest.term })}`} data-testid="epi-closest">
                  {r.orpha.closest.term} (ORPHA:{r.orpha.closest.code})
                </a>
                : open it if that is what you meant.
              </>
            )}
          </p>
        )}
        {c && r.orpha.closest && !r.orpha.disease && (
          <p className="small muted" data-testid="epi-closest-note">
            Orphanet lists a related rare disease:{" "}
            <a href={`/sites?${withParams(sp, { condition: r.orpha.closest.term })}`} data-testid="epi-closest">
              {r.orpha.closest.term} (ORPHA:{r.orpha.closest.code})
            </a>
            .
          </p>
        )}
        {anything && (
          <p className="small">
            <a href={`/sites/export?${withParams(sp, { mode: "epi" })}`} data-testid="epi-csv">
              Download CSV (everything found, with the source lines)
            </a>
          </p>
        )}
      </section>

      {(["eurostat", "who"] as const).map((s) => (unanswered || r.sources[s].status === "skipped" ? null : <SourceCard key={s} res={r.sources[s]} countries={r.q.countries} />))}
      {!unanswered && r.orpha.status !== "skipped" && <OrphaCard o={r.orpha} />}
    </>
  );
}

function SourceCard({ res, countries }: { res: EpiSourceResult; countries: string[] }) {
  const t = epiTable(res.figs, countries);
  const empty = new Set(emptyCountries(t));
  const rows = t.rows.filter((row) => !empty.has(row.area));
  return (
    <section className="card" data-testid={`epi-card-${res.source}`} aria-labelledby={`epi-${res.source}-h`}>
      <div className="chart-head">
        <h2 id={`epi-${res.source}-h`}>{EPI_SOURCE_NAME[res.source]}</h2>
        {res.status === "ok" && (
          <SourceNote testid={`epi-note-${res.source}`} stamp={<>read {day(res.read)}</>}>
            <p>Asked: {res.datasets.map((d, i) => (
              <span key={d.name}>
                {i > 0 && "; "}
                <a href={d.url} target="_blank" rel="noreferrer">
                  {d.name}
                </a>
              </span>
            ))}
            .{res.updated ? ` Updated by the source on ${day(res.updated)}.` : ""}</p>
            <p>Each cell is the latest year with a value; the year is under it. The chosen countries come first, then the totals the source gives.</p>
          </SourceNote>
        )}
      </div>
      {res.status === "failed" && (
        <p className="issue-error small" role="alert" data-testid={`epi-failed-${res.source}`}>
          {EPI_SOURCE_NAME[res.source]} could not be read: {res.message}. The other sources&apos; figures are shown.
          {res.datasets.length > 0 && (
            <>
              {" "}On the source&apos;s own site:{" "}
              {res.datasets.map((d, i) => (
                <span key={d.name}>
                  {i > 0 && "; "}
                  <a href={d.url} target="_blank" rel="noreferrer" data-testid={`epi-failed-link-${res.source}`}>
                    {d.name}
                  </a>
                </span>
              ))}
              .
            </>
          )}
        </p>
      )}
      {res.status === "none" && (
        <p className="small muted" data-testid={`epi-none-${res.source}`}>
          {res.message}
        </p>
      )}
      {res.status === "ok" && (
        <>
          <div className="table-scroll">
            <table className="si-table" data-testid={`epi-table-${res.source}`}>
              <thead>
                <tr>
                  <th>Area</th>
                  {t.series.map((s) => (
                    <th key={s.key}>{s.label}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.area} className={row.total ? "epi-total" : undefined} data-testid="epi-row">
                    <td className={row.total ? "strong" : undefined}>{row.area}</td>
                    {t.series.map((s) => {
                      const f = row.cells[s.key];
                      return (
                        <td key={s.key} className="num">
                          {f ? (
                            <>
                              {formatValue(f)}
                              <div className="small muted">
                                {f.year}
                                {f.note ? ` · ${f.note}` : ""}
                              </div>
                            </>
                          ) : (
                            <span className="muted">—</span>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {empty.size > 0 && (
            <p className="small muted" data-testid={`epi-empty-${res.source}`}>
              No figure for {[...empty].join(", ")}.
            </p>
          )}
        </>
      )}
    </section>
  );
}

function OrphaCard({ o }: { o: OrphaResult }) {
  return (
    <section className="card" data-testid="epi-card-orpha" aria-labelledby="epi-orpha-h">
      <div className="chart-head">
        <h2 id="epi-orpha-h">{EPI_SOURCE_NAME.orpha}</h2>
        {o.status === "ok" && o.disease && (
          <SourceNote testid="epi-note-orpha" stamp={<>read {day(o.read)}</>}>
            <p>
              <a href={o.disease.url} target="_blank" rel="noreferrer">
                {o.disease.term} (ORPHA:{o.disease.code})
              </a>{" "}
              in Orphanet{o.version ? `, record of ${o.version.slice(0, 10)}` : ""}. Orphanet gives a class per estimate and, for many, a mean value; the mean is
              shown per 100 000 only when it lies inside its class. Each estimate cites its study.
            </p>
            {o.elsewhere > 0 && <p>{o.elsewhere} estimates for other countries are left out (the CSV has the chosen ones).</p>}
          </SourceNote>
        )}
      </div>
      {o.status === "failed" && (
        <p className="issue-error small" role="alert" data-testid="epi-failed-orpha">
          Orphadata could not be read: {o.message}. The other sources&apos; figures are shown.
        </p>
      )}
      {o.status === "none" && (
        <p className="small muted" data-testid="epi-none-orpha">
          {o.message}
          {o.disease && (
            <>
              {" "}
              <a href={o.disease.url} target="_blank" rel="noreferrer">
                {o.disease.term} in Orphanet
              </a>
            </>
          )}
        </p>
      )}
      {o.status === "ok" && o.disease && (
        <>
          <div className="table-scroll">
            <table className="si-table" data-testid="epi-table-orpha">
              <thead>
                <tr>
                  <th>Area</th>
                  <th>Type</th>
                  <th>Class</th>
                  <th>Mean per 100 000</th>
                  <th>Reference</th>
                </tr>
              </thead>
              <tbody>
                {o.rows.map((row, i) => (
                  <tr key={i} className={row.total ? "epi-total" : undefined} data-testid="epi-orpha-row">
                    <td className={row.total ? "strong" : undefined}>{row.area}</td>
                    <td>
                      {row.type}
                      {row.qualification && <div className="small muted">{row.qualification}</div>}
                    </td>
                    <td>{row.cls}</td>
                    <td className="num">{row.per100k !== null ? row.per100k.toLocaleString("en-GB", { maximumFractionDigits: 2 }) : <span className="muted">—</span>}</td>
                    <td className="small">
                      {row.refs.length
                        ? row.refs.map((x, k) => (
                            <span key={k}>
                              {k > 0 && ", "}
                              {x.url ? (
                                <a href={x.url} target="_blank" rel="noreferrer">
                                  {x.text}
                                </a>
                              ) : (
                                x.text
                              )}
                            </span>
                          ))
                        : <span className="muted">not given</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}
