import Link from "next/link";
import { EMA_SOURCE_LINE, searchRwd, uploadDate } from "@/lib/ema-rwd";
import { COUNTRY_GROUPS } from "@/lib/site-intel-model";
import { uploadEmaExport } from "./rwd-actions";
import { HdrukMode } from "./HdrukMode";
import { EhdenMode } from "./EhdenMode";
import { HdhMode } from "./HdhMode";
import { BbmriMode } from "./BbmriMode";
import { ErnMode } from "./ErnMode";
import { ErdriMode } from "./ErdriMode";
import { HriMode } from "./HriMode";
import { OverviewMode } from "./OverviewMode";
import { ClaimsMode } from "./ClaimsMode";
import { EmaStudiesMode, STUDIES_EXPORT_URL } from "./EmaStudiesMode";
import { emaStudiesByDataSource, searchEmaStudies } from "@/lib/ema-studies";
import { nameKey, parseStudyQuery } from "@/lib/ema-studies-model";
import { EhdenBadge } from "./EhdenBadge";
import { ehdenPartnersByRor } from "@/lib/ehden";
import { cdmLabel, emaSourceUrl, parseRwdQuery, RwdQueryError, type RwdQuery, type RwdRow } from "@/lib/rwd-model";
import { SearchBox, searchSummary } from "@/components/sites/SearchBox";
import { CountryPresets } from "@/components/sites/CountryPresets";
import { SubmitButton } from "@/components/sites/SubmitButton";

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
 * sources (or, with cat=hdruk, datasets from the HDR UK Innovation Gateway), with their own filters and columns. Separate from the registry mode on purpose: a row here
 * is a data source (a database, registry or biobank and its data holder), not an institution's studies.
 */
const EXPORT_URL = "https://catalogues.ema.europa.eu/search?f%5B0%5D=content_type%3Adarwin_data_source&f%5B1%5D=data_source_domain%3Ahuman&clean_compare=1";

type Cat = "all" | "ema" | "hdruk" | "ehden" | "hdhfr" | "bbmri" | "erdri" | "ern" | "hri" | "claims";
/** The sources in groups: the overview, data catalogues, biobanks and registries, networks and partners. */
const CAT_GROUPS: { label: string; tabs: { cat: Cat; name: string; hint: string; keepCondition: boolean }[] }[] = [
  { label: "Overview", tabs: [{ cat: "all", name: "All sources", hint: "one search", keepCondition: true }] },
  {
    label: "Data catalogues",
    tabs: [
      { cat: "ema", name: "HMA-EMA catalogue", hint: "Europe", keepCondition: true },
      { cat: "hdruk", name: "HDR UK Gateway", hint: "UK", keepCondition: true },
      { cat: "hdhfr", name: "French national catalogue", hint: "Health Data Hub", keepCondition: true },
      { cat: "hri", name: "Health-RI catalogue", hint: "Netherlands", keepCondition: true },
      { cat: "claims", name: "Claims and administrative data", hint: "by country", keepCondition: true },
    ],
  },
  {
    label: "Biobanks and registries",
    tabs: [
      { cat: "bbmri", name: "BBMRI-ERIC Directory", hint: "biobanks", keepCondition: true },
      { cat: "erdri", name: "ERDRI", hint: "rare disease registries", keepCondition: true },
    ],
  },
  {
    label: "Networks and partners",
    tabs: [
      { cat: "ern", name: "European Reference Networks", hint: "hospitals", keepCondition: false },
      { cat: "ehden", name: "EHDEN data partners", hint: "OMOP", keepCondition: false },
    ],
  },
];

/** The sources, searched one at a time on their own tabs (their fields differ), or all at once on the overview. */
function CatalogueTabs({ sp, cat }: { sp: Params; cat: Cat }) {
  return (
    <nav className="si-cat-groups" aria-label="Which source" data-testid="rwd-catalogues">
      {CAT_GROUPS.map((g) => (
        <div key={g.label} className="si-cat-group" role="group" aria-label={g.label}>
          <span className="si-cat-label">{g.label}</span>
          <div className="si-views si-wrap">
            {g.tabs.map((t) => (
              <Link
                key={t.cat}
                href={`/sites?${withParams(t.keepCondition ? { mode: "rwd", condition: sp.condition, countries: sp.countries } : { mode: "rwd", countries: sp.countries }, t.cat === "ema" ? {} : { cat: t.cat })}`}
                className={cat === t.cat ? "active" : ""}
                aria-current={cat === t.cat ? "page" : undefined}
              >
                {t.name} <span className="muted small">({t.hint})</span>
              </Link>
            ))}
          </div>
        </div>
      ))}
    </nav>
  );
}

export async function RwdMode({ sp, conditions, isAdmin }: { sp: Params; conditions: string[]; isAdmin: boolean }) {
  if (sp.cat === "all")
    return (
      <>
        <CatalogueTabs sp={sp} cat="all" />
        <OverviewMode sp={sp} conditions={conditions} />
      </>
    );
  if (sp.cat === "claims")
    return (
      <>
        <CatalogueTabs sp={sp} cat="claims" />
        <ClaimsMode sp={sp} />
      </>
    );
  if (sp.cat === "hri")
    return (
      <>
        <CatalogueTabs sp={sp} cat="hri" />
        <HriMode sp={sp} conditions={conditions} />
      </>
    );
  if (sp.cat === "ern")
    return (
      <>
        <CatalogueTabs sp={sp} cat="ern" />
        <ErnMode sp={sp} />
      </>
    );
  if (sp.cat === "erdri")
    return (
      <>
        <CatalogueTabs sp={sp} cat="erdri" />
        <ErdriMode sp={sp} conditions={conditions} />
      </>
    );
  if (sp.cat === "bbmri")
    return (
      <>
        <CatalogueTabs sp={sp} cat="bbmri" />
        <BbmriMode sp={sp} conditions={conditions} />
      </>
    );
  if (sp.cat === "hdhfr")
    return (
      <>
        <CatalogueTabs sp={sp} cat="hdhfr" />
        <HdhMode sp={sp} conditions={conditions} />
      </>
    );
  if (sp.cat === "ehden")
    return (
      <>
        <CatalogueTabs sp={sp} cat="ehden" />
        <EhdenMode sp={sp} />
      </>
    );
  if (sp.cat === "hdruk")
    return (
      <>
        <CatalogueTabs sp={sp} cat="hdruk" />
        <HdrukMode sp={sp} conditions={conditions} />
      </>
    );
  if (sp.view === "studies") {
    const st = await searchEmaStudies(parseStudyQuery({}));
    const ds = await searchRwd(parseRwdQuery({}));
    return (
      <>
        <CatalogueTabs sp={sp} cat="ema" />
        <EmaViewTabs sp={sp} view="studies" />
        <UploadMessage sp={sp} />
        <EmaStudiesMode sp={sp} conditions={conditions} />
        {isAdmin && <UploadBox f={ds} studies={{ importedAt: st.importedAt, read: st.read }} />}
      </>
    );
  }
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
      <CatalogueTabs sp={sp} cat="ema" />
      <EmaViewTabs sp={sp} view="sources" />
      <SearchBox open={!searched || !!error} summary={searchSummary(q?.condition ?? "", q?.countries ?? [])}>
      <form className="si-form" method="get" action="/sites" data-testid="rwd-form">
        <input type="hidden" name="mode" value="rwd" />
        <input type="hidden" name="go" value="1" />
        {q?.holder && <input type="hidden" name="holder" value={q.holder} />}
        {q?.source && <input type="hidden" name="source" value={q.source} />}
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
            <span>
              Sources without a disease focus <span className="muted small">(EHR, claims, primary care)</span>
            </span>
            <select name="general" defaultValue={q?.general === false ? "0" : "1"} data-testid="rwd-general">
              <option value="1">Include (may hold any condition)</option>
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
        <CountryPresets />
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
          <SubmitButton label="Find data sources" hint={"The first search of a source can take a few seconds."} />
          <span className="muted small">Searches the last uploaded export of the HMA-EMA catalogue.</span>
        </div>
      </form>
      </SearchBox>

      {error && (
        <p className="card issue-error" role="alert" data-testid="si-error">
          {error}
        </p>
      )}
      <UploadMessage sp={sp} />

      {q && searched && <RwdResults q={q} sp={sp} f={f} ehden={await ehdenPartnersByRor()} usage={await emaStudiesByDataSource()} />}

      {!searched && <DataNote f={f} isAdmin={isAdmin} />}
      {isAdmin && <UploadBox f={f} studies={await searchEmaStudies(parseStudyQuery({})).then((x) => ({ importedAt: x.importedAt, read: x.read }))} />}

      {!searched && !error && (
        <section className="card">
          <h2>How to use it</h2>
          <ol>
            <li>Enter the condition (or leave it empty) and tick the countries the data should cover.</li>
            <li>Narrow by data model (OMOP), data captured, source type or population size.</li>
            <li>Open a source in the EMA catalogue for its full description, access conditions and contacts.</li>
          </ol>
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
    const [, loaded, added, kind] = raw.split(":");
    if (kind === "studies")
      return (
        <p className="card small" role="status" data-testid="rwd-upload-result">
          Loaded {loaded} studies from the EMA catalogue&apos;s study export ({added} not in the previous upload). It replaces the previous study upload;
          institutions are matched to ROR in the background.
        </p>
      );
    return (
      <p className="card small" role="status" data-testid="rwd-upload-result">
        Loaded {loaded} human data sources from the EMA catalogue&apos;s export ({added} not in the previous upload). It replaces the previous upload; data
        holders are matched to ROR in the background.
      </p>
    );
  }
  return (
    <p className="card issue-error small" role="alert" data-testid="rwd-upload-result">
      {raw.replace(/^err:/, "")}
    </p>
  );
}

/** Admins: load the catalogue's own exports (data sources as .xlsx, studies as .csv). */
function UploadBox({ f, studies }: { f: Awaited<ReturnType<typeof searchRwd>>; studies: { importedAt?: string; read: number } }) {
  return (
    <details className="card" data-testid="rwd-upload" open={!f.importedAt || !studies.importedAt}>
      <summary className="strong">Load the EMA catalogue&apos;s exports (admins)</summary>
      <p className="small">
        Results come only from the catalogue&apos;s exports uploaded here; the hub does not contact the catalogue. To refresh, open the catalogue&apos;s{" "}
        <a href={EXPORT_URL} target="_blank" rel="noreferrer">
          human data sources
        </a>{" "}
        or its{" "}
        <a href={STUDIES_EXPORT_URL} target="_blank" rel="noreferrer">
          studies
        </a>
        , click &quot;Export Results&quot;, and upload the file here: the .xlsx of data sources or the .csv of studies. Each replaces the previous upload of its
        kind. Only the fields the tool shows are read; contact names and emails are never read, and the file is not kept.
        {f.importedAt ? ` Data sources last uploaded: ${uploadDate(f.importedAt)} (${f.read}).` : " No data source export uploaded yet."}
        {studies.importedAt ? ` Studies last uploaded: ${uploadDate(studies.importedAt)} (${studies.read}).` : " No study export uploaded yet."}
      </p>
      <form action={uploadEmaExport} className="si-row">
        <input type="file" name="file" accept=".xlsx,.csv" required data-testid="rwd-upload-file" />
        <button type="submit">Load the export</button>
      </form>
    </details>
  );
}

/** Data sources or studies of the HMA-EMA catalogue. */
function EmaViewTabs({ sp, view }: { sp: Params; view: "sources" | "studies" }) {
  const keep: Params = { mode: "rwd", condition: sp.condition };
  return (
    <nav className="si-views" aria-label="Data sources or studies" data-testid="ema-views">
      <Link href={`/sites?${withParams(keep, {})}`} aria-current={view === "sources" ? "page" : undefined}>
        Data sources
      </Link>
      <Link href={`/sites?${withParams(keep, { view: "studies" })}`} aria-current={view === "studies" ? "page" : undefined}>
        Studies
      </Link>
    </nav>
  );
}

/** Which upload the results come from (or that none has been uploaded yet). */
function DataNote({ f, isAdmin }: { f: Awaited<ReturnType<typeof searchRwd>>; isAdmin: boolean }) {
  if (!f.importedAt)
    return (
      <p className="card small issue-warning" data-testid="rwd-data-note">
        No export of the HMA-EMA catalogue has been uploaded yet, so there is nothing to search.{" "}
        {isAdmin ? "Upload the catalogue's export below." : "Ask an admin to upload the catalogue's export."}
      </p>
    );
  return (
    <p className="small" data-testid="rwd-data-note">
      The following results are per the last uploaded HMA-EMA catalogue export, which was uploaded on <strong>{uploadDate(f.importedAt)}</strong> (
      {nf(f.read)} human data sources). Changes in the catalogue since then are not included{isAdmin ? "; upload a newer export below whenever you wish" : "; an admin can upload a newer export"}.
    </p>
  );
}

function RwdResults({ q, sp, f, ehden, usage }: { q: RwdQuery; sp: Params; f: Awaited<ReturnType<typeof searchRwd>>; ehden: Map<string, string[]>; usage: Map<string, number> }) {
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
        <DataNote f={f} isAdmin={false} />
        {q.source && (
          <p className="small" data-testid="rwd-source-note">
            Showing one data source. <Link href={`/sites?${withParams({ mode: "rwd", go: "1" }, {})}`}>All data sources</Link>
          </p>
        )}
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
                <Row key={r.id} r={r} ehden={r.holderRor ? ehden.get(r.holderRor.id) : undefined} studies={usage.get(nameKey(r.name))} condition={q.condition} />
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="card">
        <h2>Limits</h2>
        <RwdLimits />
        <p className="small muted" data-testid="rwd-attribution">
          Source: {EMA_SOURCE_LINE(f.importedAt, f.fixture)} Data holder identifiers: ROR (Research Organization Registry), ror.org; data CC0.
        </p>
      </section>
    </>
  );
}

const yn = (v: boolean | null) => (v === null ? "not given" : v ? "yes" : "no");

function Row({ r, ehden, studies, condition }: { r: RwdRow; ehden?: string[]; studies?: number; condition: string }) {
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
        {studies ? (
          <span className="si-place small" data-testid="rwd-study-use">
            <Link href={`/sites?${withParams({ mode: "rwd", view: "studies", go: "1", condition, ds: nameKey(r.name) }, {})}`}>
              Used in {studies} {studies === 1 ? "study" : "studies"} in the catalogue
            </Link>
          </span>
        ) : null}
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
        <EhdenBadge names={ehden} />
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
