import Link from "next/link";
import { AutoRefresh } from "@/components/sites/AutoRefresh";
import { EMA_SOURCE_LINE, searchRwd } from "@/lib/ema-rwd";
import { COUNTRY_GROUPS } from "@/lib/site-intel-model";
import { uploadEmaExport } from "./rwd-actions";
import { cdmLabel, emaSourceUrl, parseRwdQuery, RwdQueryError, type RwdQuery, type RwdRow } from "@/lib/rwd-model";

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

/**
 * Site Intelligence, real-world data mode: data sources from the HMA-EMA Catalogue of real-world data
 * sources, with their own filters and columns. Separate from the registry mode on purpose: a row here
 * is a data source (a database, registry or biobank and its data holder), not an institution's studies.
 */
const EXPORT_URL = "https://catalogues.ema.europa.eu/search?f%5B0%5D=content_type%3Adarwin_data_source&f%5B1%5D=data_source_domain%3Ahuman&clean_compare=1";

export async function RwdMode({ sp, conditions, isAdmin }: { sp: Params; conditions: string[]; isAdmin: boolean }) {
  let q: RwdQuery | null = null;
  let error: string | null = null;
  try {
    q = parseRwdQuery(sp);
  } catch (e) {
    if (e instanceof RwdQueryError) error = e.message;
    else throw e;
  }
  const searched = !!q && sp.go === "1";
  const f = await searchRwd(q ?? parseRwdQuery({}));
  const chosen = new Set(q?.countries ?? []);
  const types = new Set(q?.types ?? []);

  return (
    <>
      <form className="card si-form" method="get" action="/sites" data-testid="rwd-form">
        <input type="hidden" name="mode" value="rwd" />
        <input type="hidden" name="go" value="1" />
        {q?.holder && <input type="hidden" name="holder" value={q.holder} />}
        <div className="si-row">
          <label>
            Condition <span className="muted small">(optional)</span>
            <input name="condition" maxLength={120} defaultValue={q?.condition ?? ""} list="rwd-conditions" placeholder="e.g. lung cancer" />
            <datalist id="rwd-conditions">
              {conditions.map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
          </label>
          <label>
            Sources without a disease focus
            <select name="general" defaultValue={q?.general === false ? "0" : "1"} data-testid="rwd-general">
              <option value="1">Include (EHR, claims, primary care: may hold any condition)</option>
              <option value="0">Leave out</option>
            </select>
          </label>
          <label>
            Data model
            <select name="cdm" defaultValue={q?.cdm ?? "any"} data-testid="rwd-cdm">
              <option value="any">Any</option>
              <option value="cdm">Mapped to a common data model</option>
              <option value="omop">Mapped to OMOP</option>
            </select>
          </label>
          <label>
            Population at least <span className="muted small">(optional)</span>
            <input name="minpop" type="number" min={0} step={1} defaultValue={q?.minPopulation ?? ""} placeholder="e.g. 10000" />
          </label>
        </div>
        <div className="si-pair">
          <fieldset className="si-types">
            <legend>Data captured</legend>
            <label className="chip">
              <input type="checkbox" name="genetic" value="1" defaultChecked={q?.genetic} /> Genetic data
            </label>
            <label className="chip">
              <input type="checkbox" name="biomarker" value="1" defaultChecked={q?.biomarker} /> Biomarker data
            </label>
            <label className="chip">
              <input type="checkbox" name="darwin" value="1" defaultChecked={q?.darwin} /> DARWIN EU data partners only
            </label>
            <label className="chip">
              <input type="checkbox" name="outdated" value="0" defaultChecked={q?.outdated === false} /> Leave out outdated records
            </label>
          </fieldset>
          <fieldset className="si-types" data-testid="rwd-types">
            <legend>Data source type</legend>
            {f.types.slice(0, 12).map((t) => (
              <label key={t.type} className="chip">
                <input type="checkbox" name="rtypes" value={t.type} defaultChecked={types.has(t.type)} /> {t.type} <span className="muted small">({t.n})</span>
              </label>
            ))}
            <span className="muted small">None ticked: any.</span>
          </fieldset>
        </div>
        <fieldset className="si-countries" data-testid="rwd-countries">
          <legend>
            Countries covered <span className="muted small">({chosen.size ? `${chosen.size} selected` : "none ticked: any"})</span>
          </legend>
          {COUNTRY_GROUPS.map((g) => (
            <div key={g.label} className="si-country-group">
              <p className="small strong">{g.label}</p>
              <div className="chips">
                {g.countries.map((c) => (
                  <label key={c} className="chip">
                    <input type="checkbox" name="countries" value={c} defaultChecked={chosen.has(c)} /> {c}
                  </label>
                ))}
              </div>
            </div>
          ))}
        </fieldset>
        <div className="si-actions">
          <button type="submit">Find data sources</button>
          <span className="muted small">Searches the stored copy of the HMA-EMA catalogue (refreshed daily).</span>
        </div>
      </form>

      {error && (
        <p className="card issue-error" role="alert" data-testid="si-error">
          {error}
        </p>
      )}
      <UploadMessage sp={sp} />

      {q && searched && <RwdResults q={q} sp={sp} f={f} />}

      {isAdmin && <UploadBox f={f} />}

      {!searched && !error && (
        <section className="card">
          <h2>How to use it</h2>
          <ol>
            <li>Enter the condition (or leave it empty) and tick the countries the data should cover.</li>
            <li>Narrow by data model (OMOP), data captured, source type or population size.</li>
            <li>Open a source in the EMA catalogue for its full description, access conditions and contacts.</li>
          </ol>
          <Progress f={f} />
          <RwdLimits />
        </section>
      )}
    </>
  );
}

function UploadMessage({ sp }: { sp: Params }) {
  const raw = typeof sp.upload === "string" ? sp.upload : "";
  if (!raw) return null;
  if (raw.startsWith("ok:")) {
    const [, loaded, added] = raw.split(":");
    return (
      <p className="card small" role="status" data-testid="rwd-upload-result">
        Loaded {loaded} human data sources from the EMA catalogue&apos;s export ({added} new to the copy). Data holders are matched to ROR in the background.
      </p>
    );
  }
  return (
    <p className="card issue-error small" role="alert" data-testid="rwd-upload-result">
      {raw.replace(/^err:/, "")}
    </p>
  );
}

/** Admins: load the catalogue's own export, which fills the copy at once instead of page by page. */
function UploadBox({ f }: { f: Awaited<ReturnType<typeof searchRwd>> }) {
  return (
    <details className="card" data-testid="rwd-upload">
      <summary className="strong">Load the EMA catalogue&apos;s export (admins)</summary>
      <p className="small">
        Reading the catalogue page by page takes hours, as its server allows about 20 requests a minute. Its own export fills the copy at once:{" "}
        <a href={EXPORT_URL} target="_blank" rel="noreferrer">
          open the catalogue&apos;s human data sources
        </a>
        , click &quot;Export Results&quot;, and upload the .xlsx file here. Only the fields the tool shows are read; the export&apos;s contact names and
        emails are never read, and the file is not kept. Afterwards only new or changed entries are read from the pages.
        {f.importedAt ? ` Last loaded: ${f.importedAt.slice(0, 10)} (${f.imported} sources).` : ""}
      </p>
      <form action={uploadEmaExport} className="si-row">
        <input type="file" name="file" accept=".xlsx" required data-testid="rwd-upload-file" />
        <button type="submit">Load the export</button>
      </form>
    </details>
  );
}

function Progress({ f }: { f: Awaited<ReturnType<typeof searchRwd>> }) {
  if (f.fixture) return null;
  if (f.listed === 0 && f.importedAt) return null;
  if (f.listed === 0)
    return (
      <p className="small issue-warning" data-testid="rwd-progress">
        <AutoRefresh seconds={300} />
        The EMA catalogue is being read for the first time ({f.reading ? "started" : "starting"}); search again in a few minutes.
      </p>
    );
  if (f.pending > 0 || f.error)
    return (
      <p className="small issue-warning" data-testid="rwd-progress">
        {f.pending > 0 && <AutoRefresh seconds={300} />}
        EMA catalogue: {nf(f.read)} human data sources in the copy{f.importedAt ? ` (loaded from the catalogue's export on ${f.importedAt.slice(0, 10)})` : ""}; {nf(f.pending)} entries still to
        check (new or changed ones, and veterinary entries, which are skipped after one request)
        {f.reading ? " (reading continues in the background, one page every few seconds as the catalogue's server allows; this page refreshes itself every five minutes while it is open)" : " (reading resumes on the next search)"}.
        {f.error ? ` Last stop: ${f.error}` : ""}
      </p>
    );
  return null;
}

function RwdResults({ q, sp, f }: { q: RwdQuery; sp: Params; f: Awaited<ReturnType<typeof searchRwd>> }) {
  const disease = f.rows.filter((r) => r.match === "disease").length;
  const general = f.rows.length - disease;
  const omop = f.rows.filter((r) => /omop/i.test(r.cdm ?? "")).length;
  return (
    <>
      <section className="card" data-testid="rwd-summary" aria-labelledby="rwd-sum-h">
        <div className="chart-head">
          <h2 id="rwd-sum-h">Real-world data sources{q.condition ? ` for ${q.condition}` : ""}</h2>
          <span className="si-source">Real data · public catalogue metadata · not the partner network</span>
        </div>
        <Progress f={f} />
        {q.holder && (
          <p className="small" data-testid="rwd-holder-note">
            Showing one data holder&apos;s sources. <Link href={`/sites?${withParams(sp, { holder: undefined })}`}>All data holders</Link>
          </p>
        )}
        <dl className="si-kpis">
          <div>
            <dt data-testid="rwd-count">{nf(f.rows.length)}</dt>
            <dd>data sources</dd>
          </div>
          <div>
            <dt data-testid="rwd-disease-count">{nf(disease)}</dt>
            <dd>{q.condition ? "name the condition in their disease focus or name" : "with a disease focus"}</dd>
          </div>
          <div>
            <dt>{nf(general)}</dt>
            <dd>without a disease focus (may hold any condition; not checked)</dd>
          </div>
          <div>
            <dt>{nf(omop)}</dt>
            <dd>mapped to OMOP</dd>
          </div>
        </dl>
        <p className="small">
          <a href={`/sites/export?${withParams(sp, { go: undefined })}`} data-testid="rwd-csv">
            Download CSV (all {nf(f.rows.length)})
          </a>{" "}
          ·{" "}
          <a href="https://catalogues.ema.europa.eu/catalogue-rwd-sources" target="_blank" rel="noreferrer">
            Open the EMA catalogue
          </a>
        </p>
      </section>

      <section className="card" aria-labelledby="rwd-tab-h">
        <h2 id="rwd-tab-h">Data sources</h2>
        <p className="small muted">
          Sources that name the condition come first, then by population size. Population sizes, coverage and data models are as the data holders declared
          them to EMA; &quot;≥&quot; marks a source that declared sizes by age group only (the largest group is shown, so the total is at least that). &quot;Outdated&quot; is EMA&apos;s flag for a record its holder has not reviewed in the last twelve months.
          {f.rows.length > SHOWN ? ` The first ${SHOWN} are shown; the CSV has all ${nf(f.rows.length)}.` : ""}
        </p>
        <div className="table-scroll">
          <table className="si-table" data-testid="rwd-table">
            <thead>
              <tr>
                <th>Data source</th>
                <th>Data holder</th>
                <th>Type and setting</th>
                <th>Countries</th>
                <th>Population</th>
                <th>Data model</th>
                <th>Genetic / biomarker</th>
                <th>Updated</th>
              </tr>
            </thead>
            <tbody>
              {f.rows.slice(0, SHOWN).map((r) => (
                <Row key={r.id} r={r} />
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="card">
        <h2>Limits</h2>
        <RwdLimits />
        <p className="small muted" data-testid="rwd-attribution">
          Source: {EMA_SOURCE_LINE(f.readAt, f.fixture)} Data holder identifiers: ROR (Research Organization Registry), ror.org; data CC0.
        </p>
      </section>
    </>
  );
}

const yn = (v: boolean | null) => (v === null ? "not given" : v ? "yes" : "no");

function Row({ r }: { r: RwdRow }) {
  return (
    <tr data-testid="rwd-row">
      <td>
        <a href={emaSourceUrl(r.id)} target="_blank" rel="noreferrer" className="strong">
          {r.name}
        </a>
        {r.acronym && r.acronym !== r.name ? <span className="muted"> ({r.acronym})</span> : null}
        <span className="si-place">
          <span className={`chip ${r.match === "disease" ? "" : "muted"}`} data-testid="rwd-match">
            {r.match === "disease" ? "Disease focus" : "General source"}
          </span>
          {r.darwin && (
            <span className="chip" data-testid="rwd-darwin">
              DARWIN EU data partner
            </span>
          )}
          {r.outdated && (
            <span className="chip issue-warning" data-testid="rwd-outdated">
              Outdated
            </span>
          )}
        </span>
        {(r.diseases.length > 0 || r.diseaseOther) && (
          <span className="si-place small">Diseases: {[...r.diseases.slice(0, 4), ...(r.diseases.length > 4 ? [`and ${r.diseases.length - 4} more`] : [])].join("; ") || r.diseaseOther}</span>
        )}
      </td>
      <td>
        {r.holder}
        {r.holderType && <span className="si-place small muted">{r.holderType}</span>}
        {r.holderRor && (
          <span className="si-place small" data-testid="rwd-ror">
            ROR:{" "}
            <a href={r.holderRor.id} target="_blank" rel="noreferrer">
              {r.holderRor.name}
            </a>
          </span>
        )}
      </td>
      <td className="small">
        {r.types.length ? r.types.slice(0, 3).join("; ") + (r.types.length > 3 ? ` and ${r.types.length - 3} more` : "") : "not given"}
        {r.settings.length > 0 && (
          <span className="si-place muted">
            {r.settings.slice(0, 2).join("; ")}
            {r.settings.length > 2 ? ` and ${r.settings.length - 2} more` : ""}
          </span>
        )}
      </td>
      <td className="small">
        {r.countries.slice(0, 6).join(", ")}
        {r.countries.length > 6 ? ` and ${r.countries.length - 6} more` : ""}
      </td>
      <td className="small">
        {r.population !== null ? (
          r.populationIsMin ? (
            <span title="No total declared: the largest age group, so the total is at least this">≥ {nf(r.population)}</span>
          ) : (
            nf(r.population)
          )
        ) : (
          "not given"
        )}
        {r.activePopulation !== null && <span className="si-place muted">active {nf(r.activePopulation)}</span>}
        {r.firstCollection && <span className="si-place muted">since {r.firstCollection.slice(0, 4)}</span>}
      </td>
      <td className="small" data-testid="rwd-cdm-cell">
        {cdmLabel(r)}
      </td>
      <td className="small">
        {yn(r.genetic)} / {yn(r.biomarker)}
      </td>
      <td className="small">{r.updated || "not given"}</td>
    </tr>
  );
}

function RwdLimits() {
  return (
    <ul className="small">
      <li>
        The catalogue describes data sources as their holders declared them to EMA (reviewed by EMA before publication). Listing says nothing about access
        terms, costs, timelines or a holder&apos;s willingness to take part; open the source in the catalogue for its access conditions.
      </li>
      <li>
        A source &quot;names the condition&quot; when all words of the condition appear in its disease details or name. Sources without a disease focus
        (EHR, claims, primary care) may hold any condition, but that is not checked: they are shown separately and can be left out.
      </li>
      <li>Only data sources registered in the HMA-EMA catalogue are listed; many hospital and national databases are not registered.</li>
      <li>Contact details and free-text descriptions on the catalogue pages are not read or shown.</li>
    </ul>
  );
}
