import Link from "next/link";
import { NoResults, SourceNote } from "@/components/sites/SourceNote";
import { ERN_SOURCE_LINE, searchErn } from "@/lib/ern";
import { ERN_TOOL_URL, ErnQueryError, memberLabel, parseErnQuery, type ErnQuery } from "@/lib/ern-model";
import { SearchBox, searchSummary } from "@/components/sites/SearchBox";
import { choicesWith, isTicked, tickNote } from "@/lib/tick-model";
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
 * Site Intelligence, real-world data mode, European Reference Networks: hospitals that are members of the
 * ERNs for rare and complex diseases, with their networks. Choose networks (any of them qualifies),
 * countries, full members only, or a name. Expertise in rare diseases, not data holdings.
 */
export async function ErnMode({ sp }: { sp: Params }) {
  let q: ErnQuery = { text: "", countries: [], networks: [], fullOnly: false, hospital: "" };
  let error: string | null = null;
  try {
    q = parseErnQuery(sp);
  } catch (e) {
    if (e instanceof ErnQueryError) error = e.message;
    else throw e;
  }
  const f = await searchErn(q);
  const chosen = new Set(q.countries);
  const nets = new Set(q.networks);
  // Every value the copy holds (and any chosen one it does not), ticked when searched.
  const countryChoices = choicesWith(f.countries, chosen);
  const area = new Map(f.networks.map((n) => [n.code, n.area]));
  const memberships = f.rows.reduce((s, r) => s + r.shown.length, 0);
  const one = q.hospital ? f.rows[0] : undefined;

  return (
    <>
      <SearchBox open={!(q.text || q.countries.length || q.networks.length || q.fullOnly || q.hospital) || !!error} summary={searchSummary(q.networks.length ? q.networks.join(", ") : "all networks", q.countries, [q.fullOnly ? "full members only" : "", q.text ? `name: ${q.text}` : ""])}>
      <form className="si-form" method="get" action="/sites" data-testid="ern-form">
        <input type="hidden" name="mode" value="rwd" />
        <input type="hidden" name="cat" value="ern" />
        <fieldset className="si-types" data-testid="ern-networks" data-need="network">
          <legend>
            Networks <span className="muted small">({tickNote(nets, f.networks.map((n) => n.code))}: a hospital in any of them is shown)</span>
          </legend>
          <div className="chips">
            {f.networks.map((n) => (
              <label key={n.code} className="chip" title={n.code}>
                <input type="checkbox" name="networks" value={n.code} defaultChecked={isTicked(nets, n.code)} /> {n.area} <span className="muted small">({n.code}, {n.n})</span>
              </label>
            ))}
          </div>
        </fieldset>
        <div className="si-row">
          <label>
            Hospital name or city <span className="muted small">(optional)</span>
            <input name="q" maxLength={120} defaultValue={q.text} placeholder="e.g. Charité" />
          </label>
        </div>
        <div className="si-row">
          <label className="chip">
            <input type="checkbox" name="full" value="1" defaultChecked={q.fullOnly} data-testid="ern-full" /> Full members only{" "}
            <span className="muted small">(not associated national centres or coordination hubs)</span>
          </label>
        </div>
        <fieldset className="si-countries" data-testid="ern-countries" data-need="country">
          <legend>
            Countries <span className="muted small">({tickNote(chosen, countryChoices.map((c) => c.v))})</span>
          </legend>
        <CountryPresets />
          <CountryChoices choices={countryChoices} chosen={chosen} />
        </fieldset>
        <div className="si-actions">
          <SubmitButton label="Show hospitals" />
          <span className="muted small">ERNs are organised by disease area, not by condition: choose the network(s) that cover the study&apos;s condition.</span>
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
          <section className="card" data-testid="ern-summary" aria-labelledby="ern-sum-h">
            <div className="chart-head">
              <h2 id="ern-sum-h">{one ? one.name : "ERN member hospitals"}</h2>
              <span className="si-source">Real data · public list, organisations only · not the partner network</span>
            </div>
            <SourceNote testid="ern-data-note" stamp={`ERN member list read on ${day(f.readAt)}`}>
              <p>
                The following results are per the hub&apos;s copy of the European Commission&apos;s list of European Reference Network members, read on{" "}
                <strong>{day(f.readAt)}</strong> ({nf(f.read)} hospitals in {nf(f.networks.length)} networks). The copy is read again once a week.
              </p>
              {nets.size > 1 && <p>Hospitals in more of the chosen networks first.</p>}
            </SourceNote>
            {q.hospital && (
              <p className="small" data-testid="ern-hospital-note">
                Showing one hospital. <Link href="/sites?mode=rwd&cat=ern">Show all hospitals</Link>
              </p>
            )}
            <dl className="si-kpis">
              <div>
                <dt data-testid="ern-count">{nf(f.rows.length)}</dt>
                <dd>hospitals shown</dd>
              </div>
              <div>
                <dt data-testid="ern-memberships">{nf(memberships)}</dt>
                <dd>memberships{nets.size ? " in the chosen networks" : ""}</dd>
              </div>
              <div>
                <dt>{nf(new Set(f.rows.map((r) => r.country)).size)}</dt>
                <dd>countries</dd>
              </div>
              <div>
                <dt>{nf(f.rows.filter((r) => r.ror).length)}</dt>
                <dd>matched to ROR (shown as a badge in the registry and RWD views)</dd>
              </div>
            </dl>
            <p className="small">
              <a href={`/sites/export?${withParams(sp, {})}`} data-testid="ern-csv">
                Download CSV (all {nf(f.rows.length)})
              </a>{" "}
              ·{" "}
              <a href={ERN_TOOL_URL} target="_blank" rel="noreferrer">
                Open the Commission&apos;s ERN search tool
              </a>
            </p>
          </section>

          <section className="card" aria-labelledby="ern-tab-h">
            <h2 id="ern-tab-h">Hospitals</h2>
            {f.rows.length === 0 && <NoResults testid="ern-none" what="hospitals" tips={["Tick more countries or networks.", "Clear the name or city words, or untick Full members only."]} />}
            {f.rows.length > 0 && (
              <div className="table-scroll">
                <table className="si-table" data-testid="ern-table">
                  <thead>
                    <tr>
                      <th>Hospital</th>
                      <th>Country</th>
                      <th>Networks</th>
                      <th>ROR</th>
                    </tr>
                  </thead>
                  <tbody>
                    {f.rows.map((r) => (
                      <tr key={r.id} data-testid="ern-row">
                        <td>
                          {r.website ? (
                            <a href={r.website} target="_blank" rel="noreferrer" className="strong">
                              {r.name}
                            </a>
                          ) : (
                            <span className="strong">{r.name}</span>
                          )}
                          {r.consortium && <span className="si-place muted">Consortium (as listed by the ERN)</span>}
                        </td>
                        <td className="small">
                          {r.city ? `${r.city}, ` : ""}
                          {r.country}
                        </td>
                        <td className="small" data-testid="ern-networks-cell">
                          {r.shown.map((m) => (
                            <span key={m.network} className="si-place" title={area.get(m.network)}>
                              <span className="strong">{m.network}</span> {area.get(m.network) ? `${area.get(m.network)} · ` : ""}
                              {memberLabel(m.type)}
                              {m.coordinator ? " · coordinates the network" : ""}
                              {m.since ? <span className="muted"> · since {m.since.slice(0, 4)}</span> : null}
                            </span>
                          ))}
                          {r.shown.length < r.members.length && (
                            <span className="si-place muted">
                              Also in {r.members.length - r.shown.length} other {r.members.length - r.shown.length === 1 ? "network" : "networks"}
                            </span>
                          )}
                        </td>
                        <td className="small" data-testid="ern-ror">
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
                <li>
                  ERN membership says a hospital has an expert team for a group of rare or complex diseases, approved by its country and the network. It says nothing
                  about the number of patients, the data held or access, or willingness to take part in a study.
                </li>
                <li>Networks cover disease areas, not single conditions: a hospital in a network may not treat the study&apos;s condition.</li>
                <li>
                  Associated national centres and national coordination hubs link countries without a full member to a network; they are listed with their type.
                </li>
                <li>Cities are read from the listed address where it is clear; some entries give none.</li>
              </ul>
            </details>
            <p className="small muted" data-testid="ern-attribution">
              Source: {ERN_SOURCE_LINE(f.readAt, f.fixture)} Identifiers: ROR (Research Organization Registry), ror.org; data CC0.
            </p>
          </section>
        </>
      )}
    </>
  );
}
