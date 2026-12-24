import { NoResults, SourceNote } from "@/components/sites/SourceNote";
import { EHDEN_SOURCE_LINE, searchEhden } from "@/lib/ehden";
import { EhdenQueryError, parseEhdenQuery, type EhdenQuery } from "@/lib/ehden-model";
import { SearchBox, searchSummary } from "@/components/sites/SearchBox";
import { choicesWith, tickNote } from "@/lib/tick-model";
import { CountryChoices } from "@/components/sites/CountryChoices";
import { CountryPresets } from "@/components/sites/CountryPresets";
import { SubmitButton } from "@/components/sites/SubmitButton";

type Params = Record<string, string | string[] | undefined>;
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
 * Site Intelligence, real-world data mode, EHDEN data partners: institutions the EHDEN Foundation lists
 * as mapping their data to the OMOP CDM. Names, countries and regions only: no conditions or population,
 * so there is no condition search; the list is shown whole, filtered by country or name.
 */
export async function EhdenMode({ sp }: { sp: Params }) {
  let q: EhdenQuery = { text: "", countries: [] };
  let error: string | null = null;
  try {
    q = parseEhdenQuery(sp);
  } catch (e) {
    if (e instanceof EhdenQueryError) error = e.message;
    else throw e;
  }
  const f = await searchEhden(q);
  const chosen = new Set(q.countries);
  // Every value the copy holds (and any chosen one it does not), ticked when searched.
  const countryChoices = choicesWith(f.countries, chosen);
  const matched = f.rows.filter((r) => r.ror).length;

  return (
    <>
      <SearchBox open={!(q.text || q.countries.length) || !!error} summary={searchSummary("All data partners", q.countries, [q.text ? `name or region: ${q.text}` : ""])}>
      <form className="si-form" method="get" action="/sites" data-testid="ehden-form">
        <input type="hidden" name="mode" value="rwd" />
        <input type="hidden" name="cat" value="ehden" />
        <div className="si-row">
          <label>
            Name or region <span className="muted small">(optional)</span>
            <input name="q" maxLength={120} defaultValue={q.text} placeholder="e.g. university hospital" />
          </label>
        </div>
        <fieldset className="si-countries" data-testid="ehden-countries" data-need="country">
          <legend>
            Countries <span className="muted small">({tickNote(chosen, countryChoices.map((c) => c.v))})</span>
          </legend>
        <CountryPresets />
          <CountryChoices choices={countryChoices} chosen={chosen} />
        </fieldset>
        <div className="si-actions">
          <SubmitButton label="Show partners" />
          <span className="muted small">The EHDEN list has names, countries and regions only: no conditions or population sizes.</span>
        </div>
      </form>
      </SearchBox>

      {(error || f.error) && (
        <p className="card issue-error" role="alert" data-testid="si-error">
          {error ?? f.error}
        </p>
      )}

      {f.readAt && (
        <>
          <section className="card" data-testid="ehden-summary" aria-labelledby="ehden-sum-h">
            <div className="chart-head">
              <h2 id="ehden-sum-h">EHDEN data partners</h2>
              <span className="si-source">Real data · public list, names only · not the partner network</span>
            </div>
            <SourceNote testid="ehden-data-note" stamp={`EHDEN partner list read on ${day(f.readAt)}`}>
              <p>
                The following results are per the hub&apos;s copy of EHDEN&apos;s data partner list, read on <strong>{day(f.readAt)}</strong> ({nf(f.read)} partners). EHDEN
                describes them as partners &quot;mapping their data to the OMOP common data model&quot;; the list does not say whose mapping is finished. The copy is read
                again once a week.
              </p>
            </SourceNote>
            <dl className="si-kpis">
              <div>
                <dt data-testid="ehden-count">{nf(f.rows.length)}</dt>
                <dd>partners shown</dd>
              </div>
              <div>
                <dt>{nf(new Set(f.rows.map((r) => r.country)).size)}</dt>
                <dd>countries</dd>
              </div>
              <div>
                <dt>{nf(matched)}</dt>
                <dd>matched to ROR (shown as a badge in the registry, EMA and HDR UK views)</dd>
              </div>
            </dl>
            <p className="small">
              <a href={`/sites/export?${withParams(sp, {})}`} data-testid="ehden-csv">
                Download CSV (all {nf(f.rows.length)})
              </a>
            </p>
          </section>

          <section className="card" aria-labelledby="ehden-tab-h">
            <h2 id="ehden-tab-h">Partners</h2>
            {f.rows.length === 0 && <NoResults testid="ehden-none" what="partners" tips={["Tick more countries.", "Clear the name or region words."]} />}
            {f.rows.length > 0 && (
              <div className="table-scroll">
                <table className="si-table" data-testid="ehden-table">
                  <thead>
                    <tr>
                      <th>Data partner</th>
                      <th>Country</th>
                      <th>Region</th>
                      <th>ROR</th>
                    </tr>
                  </thead>
                  <tbody>
                    {f.rows.map((r) => (
                      <tr key={r.id} data-testid="ehden-row">
                        <td>
                          {r.website ? (
                            <a href={r.website} target="_blank" rel="noreferrer" className="strong">
                              {r.name}
                            </a>
                          ) : (
                            <span className="strong">{r.name}</span>
                          )}
                        </td>
                        <td className="small">{r.country}</td>
                        <td className="small">{r.region || <span className="muted">not given</span>}</td>
                        <td className="small" data-testid="ehden-ror">
                          {r.ror ? (
                            <a href={r.ror.id} target="_blank" rel="noreferrer">
                              {r.ror.name}
                            </a>
                          ) : (
                            <span className="muted">no match</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="card">
            <details className="si-fold" data-testid="si-limits">
              <summary>Limits: read before using the list</summary>
              <ul className="small">
                <li>EHDEN&apos;s list gives names, countries and regions only. It says nothing about the conditions, population or data a partner holds, or about access.</li>
                <li>
                  Partners are listed as mapping their data to OMOP; the list does not say whose mapping is finished. Some entries name two organisations or a
                  department, so they may not match ROR.
                </li>
                <li>Being an EHDEN data partner says nothing about a partner&apos;s willingness to take part in a study.</li>
              </ul>
            </details>
            <p className="small muted" data-testid="ehden-attribution">
              Source: {EHDEN_SOURCE_LINE(f.readAt, f.fixture)} Identifiers: ROR (Research Organization Registry), ror.org; data CC0.
            </p>
          </section>
        </>
      )}
    </>
  );
}
