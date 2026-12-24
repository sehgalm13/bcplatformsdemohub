import { SourceNote } from "@/components/sites/SourceNote";
import { claimsSourceLines, searchClaims } from "@/lib/claims";
import {
  ABOUT_LABEL,
  ClaimsQueryError,
  emaPopulation,
  KIND_LABEL,
  parseClaimsQuery,
  statementsAbout,
  type ClaimsQuery,
  type ClaimsRow,
  type ClaimsStatement,
} from "@/lib/claims-model";
import { uploadDate } from "@/lib/ema-rwd";
import { SearchBox, searchSummary } from "@/components/sites/SearchBox";
import { choicesWith, tickNote } from "@/lib/tick-model";
import { CountryChoices } from "@/components/sites/CountryChoices";
import { CountryPresets } from "@/components/sites/CountryPresets";
import { SubmitButton } from "@/components/sites/SubmitButton";

type Params = Record<string, string | string[] | undefined>;
const SHOWN = 300;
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

const SRC_LABEL: Record<ClaimsQuery["src"], string> = { all: "Both", curated: "Curated list only", ema: "EMA catalogue only" };

/**
 * Site Intelligence, real-world data mode, claims and administrative databases by country: the HMA-EMA
 * catalogue's claims-type sources (uploaded export) and the team's curated list, each row saying where it
 * comes from. No condition search: neither place describes claims data by condition.
 */
export async function ClaimsMode({ sp }: { sp: Params }) {
  let q: ClaimsQuery = { countries: [], src: "all" };
  let error: string | null = null;
  try {
    q = parseClaimsQuery(sp);
  } catch (e) {
    if (e instanceof ClaimsQueryError) error = e.message;
    else throw e;
  }
  const f = await searchClaims(q);
  const chosen = new Set(q.countries);
  // Every value the copy holds (and any chosen one it does not), ticked when searched.
  const countryChoices = choicesWith(f.countries, chosen);
  const condition = typeof sp.condition === "string" ? sp.condition.trim() : "";

  return (
    <>
      <SearchBox open={!q.countries.length || !!error} summary={searchSummary("Claims and administrative databases", q.countries, [q.src !== "all" ? SRC_LABEL[q.src] : ""])}>
        <form className="si-form" method="get" action="/sites" data-testid="claims-form">
          <input type="hidden" name="mode" value="rwd" />
          <input type="hidden" name="cat" value="claims" />
          {condition && <input type="hidden" name="condition" value={condition} />}
          <fieldset className="si-countries" data-testid="claims-countries" data-need="country">
            <legend>
              Countries <span className="muted small">({tickNote(chosen, countryChoices.map((c) => c.v))})</span>
            </legend>
            <CountryPresets />
            <CountryChoices choices={countryChoices} chosen={chosen} />
          </fieldset>
          <div className="si-row">
            <label>
              From
              <select name="src" defaultValue={q.src} data-testid="claims-src">
                <option value="all">The curated list and the EMA catalogue</option>
                <option value="curated">The curated list only</option>
                <option value="ema">The EMA catalogue only</option>
              </select>
            </label>
          </div>
          <div className="si-actions">
            <SubmitButton label="Show databases" />
            <span className="muted small">Claims data are not described by condition, so the list is by country.</span>
          </div>
        </form>
      </SearchBox>

      {error && (
        <p className="card issue-error" role="alert" data-testid="si-error">
          {error}
        </p>
      )}

      <section className="card" data-testid="claims-summary" aria-labelledby="claims-sum-h">
        <div className="chart-head">
          <h2 id="claims-sum-h">Claims and administrative databases</h2>
          <span className="si-source">Real data · public information · not the partner network</span>
        </div>
        <SourceNote testid="claims-data-note" stamp="the condition is not checked here (claims data are not described by condition)">
        <p>
          From two places, kept apart on every row: the <strong>HMA-EMA catalogue</strong>&apos;s sources of the type &quot;Administrative healthcare records
          (e.g., claims)&quot;{" "}
          {f.emaImportedAt ? (
            <>
              (per the last uploaded export, uploaded on <strong>{uploadDate(f.emaImportedAt)}</strong>)
            </>
          ) : (
            <strong>(no export has been uploaded yet: an admin uploads it in the HMA-EMA tab)</strong>
          )}
          , and the team&apos;s <strong>curated list</strong> of databases the catalogues do not describe, each statement quoted from the holder&apos;s own page
          (read {f.curatedRead ? day(f.curatedRead) : "—"}). Claims data are not described by condition{condition ? `, so ${condition} is not checked here` : ""}:
          whether a database holds it well enough is for the study team to check.
        </p>
        </SourceNote>
        <dl className="si-kpis">
          <div>
            <dt data-testid="claims-count">{nf(f.rows.length)}</dt>
            <dd>databases{chosen.size ? " in the chosen countries" : ""}</dd>
          </div>
          <div>
            <dt>{nf(f.rows.filter((r) => r.curated).length)}</dt>
            <dd>from the curated list</dd>
          </div>
          <div>
            <dt>{nf(f.rows.filter((r) => r.ema).length)}</dt>
            <dd>in the EMA catalogue</dd>
          </div>
          <div>
            <dt>{nf(new Set(f.rows.flatMap((r) => r.countries.filter((c) => !chosen.size || chosen.has(c)))).size)}</dt>
            <dd>countries</dd>
          </div>
        </dl>
        <p className="small">
          <a href={`/sites/export?${withParams(sp, { mode: "rwd", cat: "claims" })}`} data-testid="claims-csv">
            Download CSV (all {nf(f.rows.length)}, with the quoted statements)
          </a>
        </p>
      </section>

      <section className="card" aria-labelledby="claims-tab-h">
        <h2 id="claims-tab-h">Databases</h2>
        {f.rows.length > SHOWN && <p className="small muted">First {SHOWN} of {nf(f.rows.length)} shown; the CSV has all.</p>}
        {f.rows.length ? (
          <div className="table-scroll">
            <table className="si-table" data-testid="claims-table">
              <thead>
                <tr>
                  <th>Database</th>
                  <th>Countries</th>
                  <th>Holder</th>
                  <th>Population (EMA, declared)</th>
                  <th>Data model (EMA)</th>
                  <th>What the holder says (quoted)</th>
                </tr>
              </thead>
              <tbody>
                {f.rows.slice(0, SHOWN).map((r) => (
                  <Row key={r.key} r={r} />
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="small" data-testid="claims-none">
            No claims or administrative database is listed for {chosen.size ? "the chosen countries" : "any country"}
            {q.src !== "all" ? ` in ${q.src === "curated" ? "the curated list" : "the EMA catalogue"}` : ""}. Neither place is complete.
          </p>
        )}
      </section>

      <section className="card">
        <details className="si-fold" data-testid="si-limits">
          <summary>Limits: read before using the list</summary>
          <ul className="small">
            <li>Neither place is complete: many claims databases are in neither. The curated list is short on purpose (only what the holders&apos; own pages state).</li>
            <li>
              Claims data record what was billed or reimbursed: diagnoses, procedures, medicines and stays, usually without clinical detail such as stage or
              biomarker results. Neither place says how well a database covers a condition.
            </li>
            <li>
              Catalogue entries are declared by their holders and not checked by EMA. Curated statements are as the holders word them, on the date read; access
              rules, fees and timelines change, so check the holder&apos;s page before advising anyone.
            </li>
            <li>Listed here says nothing about a holder&apos;s willingness to take part in a study, its fees or how long access takes, unless its own statement says so.</li>
          </ul>
        </details>
        <div className="small muted si-attribution" data-testid="claims-attribution">
          {claimsSourceLines(f).map((l) => (
            <p key={l}>Source: {l}</p>
          ))}
        </div>
      </section>
    </>
  );
}

function Quote({ s }: { s: ClaimsStatement }) {
  return (
    <li className="cl-quote">
      <span className="cl-about">{ABOUT_LABEL[s.about]}</span>{" "}
      <q lang={s.lang}>{s.text}</q>
      {s.en && (
        <span className="cl-en muted">
          {" "}
          Our translation: {s.en}
        </span>
      )}{" "}
      <a href={s.url} target="_blank" rel="noreferrer" className="small">
        source
      </a>
    </li>
  );
}

function Row({ r }: { r: ClaimsRow }) {
  const d = r.curated;
  const access = d ? statementsAbout(d, "access")[0] : undefined;
  return (
    <tr data-testid="claims-row" data-key={r.key}>
      <td>
        <a href={r.url} target="_blank" rel="noreferrer" className="strong">
          {r.name}
        </a>
        {r.nameEn && <div className="small muted">{r.nameEn}</div>}
        <div className="cl-tags">
          {d && (
            <span className="tag" data-testid="claims-curated" title={`Read on ${day(d.retrieved)}`}>
              Curated list{r.kind ? ` · ${KIND_LABEL[r.kind]}` : ""}
            </span>
          )}
          {r.ema && (
            <a className="tag" href={r.ema.url} target="_blank" rel="noreferrer" data-testid="claims-ema" title="Its record in the HMA-EMA catalogue">
              EMA catalogue{r.ema.outdated ? " (outdated)" : ""}
            </a>
          )}
        </div>
      </td>
      <td className="small">{r.countries.join(", ")}</td>
      <td className="small">
        {r.holder || <span className="muted">not given</span>}
        {r.holderRor && (
          <div>
            <a href={r.holderRor.id} target="_blank" rel="noreferrer" className="muted">
              ROR: {r.holderRor.name}
            </a>
          </div>
        )}
      </td>
      <td className="small">{r.ema ? emaPopulation(r.ema) || <span className="muted">not given</span> : <span className="muted">—</span>}</td>
      <td className="small">{r.ema ? r.ema.dataModel : <span className="muted">—</span>}</td>
      <td className="small cl-says">
        {d ? (
          <>
            {access && (
              <p className="cl-access" data-testid="claims-access">
                <span className="cl-about">Access</span> {access.en ?? access.text}
                {access.en && <span className="muted"> (our translation)</span>}
              </p>
            )}
            <details data-testid="claims-statements">
              <summary>
                All {d.statements.length} quoted statements ({[...new Set(d.statements.map((s) => ABOUT_LABEL[s.about].toLowerCase()))].join(", ")})
              </summary>
              <ul>
                {d.statements.map((s, i) => (
                  <Quote key={i} s={s} />
                ))}
              </ul>
            </details>
          </>
        ) : (
          <span className="muted">Catalogue record only: open it for the details its holder declared.</span>
        )}
      </td>
    </tr>
  );
}
