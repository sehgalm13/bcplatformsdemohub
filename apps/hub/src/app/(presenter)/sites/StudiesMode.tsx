import { CountryPresets } from "@/components/sites/CountryPresets";
import { SearchBox, searchSummary } from "@/components/sites/SearchBox";
import { InfoTip, SourceNote } from "@/components/sites/SourceNote";
import { SubmitButton } from "@/components/sites/SubmitButton";
import { epiFile } from "@/lib/epi-fetch";
import { EpiQueryError } from "@/lib/epi-model";
import { pmcUrl } from "@/lib/pmc-model";
import { runStudiesSearch, studiesSourceLine, type PubmedResult } from "@/lib/pubmed";
import { parseStudiesQuery, pubmedUrl, type PubmedStudy, type StudiesQuery } from "@/lib/pubmed-model";
import { ALL_COUNTRIES, COUNTRY_GROUPS } from "@/lib/site-intel-model";
import { isTicked, tickNote } from "@/lib/tick-model";

type Params = Record<string, string | string[] | undefined>;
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
 * Site Intelligence, published studies mode (its own mode, isolated from the others; moved out of disease
 * epidemiology in December 2026): studies of how common a condition is, from PubMed and PubMed Central, with
 * the sentences that state a figure quoted word for word.
 */
export async function StudiesMode({ sp }: { sp: Params }) {
  let q: StudiesQuery | null = null;
  let error: string | null = null;
  try {
    q = parseStudiesQuery(sp);
  } catch (e) {
    if (e instanceof EpiQueryError) error = e.message;
    else throw e;
  }
  const p = q ? await runStudiesSearch(q) : null;
  const typed = q?.condition ?? (typeof sp.condition === "string" ? sp.condition : "");
  const chosen = new Set(q ? (q.countries.length === ALL_COUNTRIES.length ? [] : q.countries) : Array.isArray(sp.countries) ? sp.countries : sp.countries ? [sp.countries] : ["Germany"]);
  const file = epiFile();
  const suggestions = [...new Set([...file.title_names.map((g) => g[0]), ...file.conditions.map((c) => c.name)])].sort((a, b) => a.localeCompare(b, "en", { sensitivity: "base" }));

  return (
    <>
      <SearchBox open={!q || !!error} summary={searchSummary(typed, q && q.countries.length < ALL_COUNTRIES.length ? q.countries : [], [])}>
        <form className="si-form" method="get" action="/sites" data-testid="pm-form" key={withParams(sp, {})}>
          <input type="hidden" name="mode" value="studies" />
          <div className="si-row">
            <label>
              Condition <InfoTip text="Any condition: PubMed is searched for it in study titles, over the last ten years. Common conditions are also searched by their other names (e.g. NSCLC). An ORPHAcode (e.g. ORPHA:586) is searched by Orphanet's name for the disease." />
              <input name="condition" required minLength={2} maxLength={120} defaultValue={typed} list="pm-conditions" placeholder="e.g. lung cancer, NSCLC, asthma" data-testid="pm-condition" />
              <datalist id="pm-conditions">
                {suggestions.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
            </label>
          </div>
          <fieldset className="si-countries" data-testid="pm-countries" data-need="country">
            <legend>
              Countries <span className="muted small">({tickNote(chosen, ALL_COUNTRIES)}; studies of Europe or worldwide are included)</span>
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
            <SubmitButton label="Find studies" hint="Searching PubMed and reading the studies; a first search takes about 10 seconds." />
          </div>
        </form>
      </SearchBox>

      {error && (
        <p className="card issue-error" role="alert" data-testid="si-error">
          {error}
        </p>
      )}

      {p && q && <Results p={p} q={q} sp={sp} />}
    </>
  );
}

const STUDIES_SHOWN = 10;

/** The condition itself first, then what is found among its patients (biomarkers, subtypes, comorbidities). */
function Results({ p, q, sp }: { p: PubmedResult; q: StudiesQuery; sp: Params }) {
  return (
    <>
      <section className="card" data-testid="pm-summary" aria-labelledby="pm-h">
        <div className="chart-head">
          <h2 id="pm-h">{(p.names[0] ?? q.condition).replace(/^\p{Ll}/u, (x) => x.toUpperCase())}</h2>
          <span className="si-source">Real data · published studies · not the partner network</span>
        </div>
        {p.status !== "failed" && p.total > 0 && (
          <p className="small si-links">
            {p.status === "ok" && (
              <a href={`/sites/export?${withParams(sp, { mode: "studies" })}`} data-testid="pm-csv">
                Download CSV
              </a>
            )}
            <a href={p.url} target="_blank" rel="noreferrer" data-testid="pm-link">
              Open this search in PubMed ({p.total.toLocaleString("en-GB")})
            </a>
          </p>
        )}
      {p.status === "failed" && (
        <p className="issue-error small" role="alert" data-testid="pm-failed">
          PubMed could not be read: {p.message}.{" "}
          <a href={p.url} target="_blank" rel="noreferrer">
            Open this search in PubMed
          </a>
          .
        </p>
      )}
      {p.status === "none" && (
        <p className="small muted" data-testid="pm-none">
          {p.message}
          {p.articlesFailed && " Their full articles could not be read in PubMed Central; try again in a few minutes."}
        </p>
      )}
      {p.status === "ok" && (
        <>
          <SourceNote testid="pm-note" stamp={<>searched {day(p.read)}</>}>
            <p>
              Studies of the last ten years with {p.names.map((n) => `"${n}"`).join(" or ")} and prevalence, incidence or epidemiology in the title, naming a chosen
              country (or Europe or worldwide). {p.total > p.readCount ? `PubMed's ${p.readCount} most relevant of ${p.total.toLocaleString("en-GB")} were read.` : `All ${p.readCount} were read.`}{" "}
              {p.articlesRead > 0 && `Where the abstract gives no figure, the full article was read in PubMed Central when it is free there (${p.articlesRead} read). `}
              {p.noFigure + p.elsewhere > 0 &&
                `Left out: ${[p.noFigure > 0 && `${p.noFigure} with no figure found`, p.elsewhere > 0 && `${p.elsewhere} of other countries only`].filter(Boolean).join(", ")}.`}
            </p>
            <p>The sentences are quoted word for word (without citation numbers), picked by fixed rules (no AI): at most two per study. Full articles are quoted only from their results and only when their licence allows commercial reuse. Studies naming a chosen country in the title come first.</p>
          </SourceNote>
          {p.articlesFailed && (
            <p className="issue-error small" role="alert" data-testid="pm-failed-pmc">
              PubMed Central could not be read: {p.articlesFailed}. Figures from the abstracts are shown.
            </p>
          )}
          {p.main.length > 0 ? (
            <StudyTable title="How common the condition is" studies={p.main} testid="pm-main" />
          ) : (
            <p className="small muted" data-testid="pm-nomain">
              No study of how common the condition itself is states a figure that can be quoted here. Try a broader name (e.g. lung cancer).
            </p>
          )}
          {p.among.length > 0 && (
            <details className="si-fold epi-more" open={p.main.length === 0} data-testid="pm-among-fold">
              <summary>Among people with the condition: biomarkers, subtypes, other illnesses ({p.among.length})</summary>
              <StudyTable studies={p.among} testid="pm-among" />
            </details>
          )}
          {p.toOpen.length > 0 && (
            <details className="si-fold epi-more" data-testid="pm-toopen">
              <summary>Free full articles to open yourself ({p.toOpen.length})</summary>
              <p className="small muted">On how common the condition is, with no figure in the abstract. They are not quoted here because they carry no licence that allows commercial reuse.</p>
              <ul className="small">
                {p.toOpen.map((s) => (
                  <li key={s.pmid}>
                    <a href={pmcUrl(s.pmcid)} target="_blank" rel="noreferrer">
                      {s.title}
                    </a>{" "}
                    <span className="muted">{[s.areas.join(", "), s.journal, s.year].filter(Boolean).join(" · ")}</span>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </>
      )}
      </section>

      {p.status === "ok" && (
        <section className="card">
          <details className="si-fold" data-testid="si-limits">
            <summary>Read before using the figures</summary>
            <ul className="small">
              <li>
                Studies differ in population, years, case definition and design, and the quoted sentences leave that out: open the study before using a figure. A quote
                may be of another area or group than the one you need.
              </li>
              <li>Do not add up or average the figures. Several studies may use the same data (e.g. the Global Burden of Disease estimates).</li>
              <li>This is not a systematic review: only titles that name the condition are searched, and figures given only in an article&apos;s tables are missed.</li>
              <li>A published study says nothing about whether its data can be accessed.</li>
            </ul>
          </details>
          <div className="small muted si-attribution" data-testid="pm-attribution">
            <p>Source: {studiesSourceLine(p)}</p>
          </div>
        </section>
      )}
    </>
  );
}

function StudyTable({ title, studies, testid }: { title?: string; studies: PubmedStudy[]; testid: string }) {
  return (
    <>
      {title && (
        <h3 className="epi-studies-h">
          {title} ({studies.length})
        </h3>
      )}
      <StudyRows studies={studies.slice(0, STUDIES_SHOWN)} testid={testid} />
      {studies.length > STUDIES_SHOWN && (
        <details className="si-fold epi-more" data-testid={`${testid}-more`}>
          <summary>{studies.length - STUDIES_SHOWN} more</summary>
          <StudyRows studies={studies.slice(STUDIES_SHOWN)} testid={`${testid}-rest`} />
        </details>
      )}
    </>
  );
}

function StudyRows({ studies, testid }: { studies: PubmedStudy[]; testid: string }) {
  return (
      <div className="table-scroll">
        <table className="si-table epi-studies" data-testid={testid}>
          <thead>
            <tr>
              <th>Countries named</th>
              <th>What the study says</th>
              <th>Study</th>
            </tr>
          </thead>
          <tbody>
            {studies.map((s) => (
              <tr key={s.pmid} data-testid="pm-study">
                <td className="strong">{s.areas.length ? s.areas.join(", ") : <span className="muted">not named</span>}</td>
                <td>
                  {s.quotes.map((q) => (
                    <p key={q}>&ldquo;{q}&rdquo;</p>
                  ))}
                  {s.fullLicence && <div className="small muted">From the full article ({s.fullLicence})</div>}
                </td>
                <td className="small">
                  <a href={pubmedUrl(s.pmid)} target="_blank" rel="noreferrer">
                    {s.title}
                  </a>
                  <div className="muted">
                    {[s.journal, s.year, s.review ? "systematic review or meta-analysis" : ""].filter(Boolean).join(" · ")}
                    {s.pmcid && (
                      <>
                        {" · "}
                        <a href={pmcUrl(s.pmcid)} target="_blank" rel="noreferrer">
                          Free full article
                        </a>
                      </>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
  );
}
