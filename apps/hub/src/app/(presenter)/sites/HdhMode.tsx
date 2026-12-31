import { siteHref } from "@/lib/study-place";
import { StudyField } from "@/components/sites/StudyField";
import { InfoTip } from "@/components/sites/Info";
import { stepsAhead, tabSteps, trackedTab } from "@/lib/progress";
import { allNamesOf } from "@/lib/epi-fetch";
import { NamesLooked } from "@/components/sites/NamesLooked";
import Link from "next/link";
import type { ReactNode } from "react";
import { Info } from "@/components/sites/Info";
import { NO_RESULT_TIPS, NoResults, SourceNote, RowInfo, RorLink } from "@/components/sites/SourceNote";
import { HDH_SOURCE_LINE, searchHdh } from "@/lib/hdhfr";
import { frenchTerms, hdhAges, hdhPeriod, HdhQueryError, parseHdhQuery, type HdhQuery, type HdhRow } from "@/lib/hdhfr-model";
import { EhdenBadge } from "./EhdenBadge";
import { ehdenPartnersByRor } from "@/lib/ehden";
import { SearchBox, searchSummary } from "@/components/sites/SearchBox";
import { CountryPresets } from "@/components/sites/CountryPresets";
import { SubmitButton } from "@/components/sites/SubmitButton";
import { Carried } from "./SiShell";

/** As the steps of a running search name it. */
const SOURCE = "French national catalogue (Health Data Hub)";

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

type Fetch = Awaited<ReturnType<typeof searchHdh>>;

/**
 * Site Intelligence, real-world data mode, the French national health data metadata catalogue (Health
 * Data Hub): one row per dataset and its data holder. French and English titles; the condition is also
 * searched with the French spellings shown on the page.
 */
export async function HdhMode({ sp, conditions }: { sp: Params; conditions: string[] }) {
  let q: HdhQuery | null = null;
  let error: string | null = null;
  try {
    q = parseHdhQuery(sp);
  } catch (e) {
    if (e instanceof HdhQueryError) error = e.message;
    else throw e;
  }
  const searched = !!q && sp.go === "1";
  const f = await trackedTab(sp, searched, SOURCE, allNamesOf(q?.condition ?? ""), () => searchHdh(q ?? parseHdhQuery({})));

  return (
    <>
      <SearchBox key={JSON.stringify(sp)} open={!searched || !!error} summary={searchSummary(q?.condition ?? "", ["France"])}>
      <form className="si-form" method="get" action="/sites" data-testid="hdh-form" data-follow="" data-steps={stepsAhead(tabSteps(SOURCE))}>
        <StudyField />
        <input type="hidden" name="mode" value="rwd" />
        <input type="hidden" name="cat" value="hdhfr" />
        <input type="hidden" name="go" value="1" />
        <Carried sp={sp} own={["go", "condition"]} />
        {q?.holder && <input type="hidden" name="holder" value={q.holder} />}
        <div className="si-row">
          <label>
            Condition <span className="muted small">(optional; also searched in French)</span>
            <input name="condition" maxLength={120} defaultValue={q?.condition ?? ""} list="hdh-conditions" placeholder="e.g. lung cancer" />
            <datalist id="hdh-conditions">
              {conditions.map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
          </label>
          <label>
            <span>
              Description-only matches <InfoTip title="Description-only matches" text="Datasets that mention the condition only in their description, not in their title or keywords." />
            </span>
            <select name="desc" defaultValue={q?.description === false ? "0" : "1"}>
              <option value="1">Include</option>
              <option value="0">Leave out</option>
            </select>
          </label>
          <label>
            Individuals at least <span className="muted small">(optional)</span>
            <input name="minpop" type="number" min={0} step={1} defaultValue={q?.minIndividuals ?? ""} placeholder="e.g. 10000" />
          </label>
        </div>
        <fieldset className="si-types">
          <legend>Access</legend>
          <label className="chip">
            <input type="checkbox" name="pds" value="1" defaultChecked={q?.pds} /> Only datasets made available via the Health Data Hub (PDS)
          </label>
        </fieldset>
        <div className="si-actions">
          <SubmitButton label="Find datasets" hint={"The first search of a source can take a few seconds."} />
{!searched && (
<Info title="How to use it" testid="si-howto">
<p>Searches the hub&apos;s copy of the Health Data Hub&apos;s national metadata catalogue.</p>
{f.readAt && <DataNote f={f} bare />}
          <ol>
            <li>Enter the condition in English (or leave it empty). Common conditions are also searched with their French spellings, which the results list.</li>
            <li>Datasets that name the condition in their title, acronym or keywords come first; those that mention it only in their description follow.</li>
            <li>Open a dataset in the catalogue for its variables, access conditions and contacts.</li>
          </ol>
<h3>Read before using the list</h3>
<HdhLimits />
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
      {q && searched && <HdhResults q={q} sp={sp} f={f} ehden={await ehdenPartnersByRor()} />}
      {!searched && !f.readAt && <DataNote f={f} />}
    </>
  );
}

function DataNote({ f, children, bare }: { f: Fetch; bare?: boolean; children?: ReactNode }) {
  if (!f.readAt)
    return (
      <p className="card small issue-warning" data-testid="hdh-data-note">
        {f.loading}
      </p>
    );
  return (
    <SourceNote bare={bare} testid="hdh-data-note" stamp={`French national catalogue copy read on ${day(f.readAt)}`}>
      <p>
        The following results are per the hub&apos;s copy of the French national health data metadata catalogue (Health Data Hub), read on <strong>{day(f.readAt)}</strong> (
        {nf(f.read)} datasets). The copy is read again once a week.
      </p>
      {children}
    </SourceNote>
  );
}

function HdhResults({ q, sp, f, ehden }: { q: HdhQuery; sp: Params; f: Fetch; ehden: Map<string, string[]> }) {
  const named = f.rows.filter((r) => r.match === "named").length;
  const desc = f.rows.filter((r) => r.match === "description").length;
  const fr = q.condition ? frenchTerms(allNamesOf(q.condition)) : [];
  return (
    <>
      <section className="sx-sum" data-testid="hdh-summary" aria-labelledby="hdh-sum-h">
        <div className="chart-head">
          <h2 id="hdh-sum-h">French national catalogue datasets</h2>
<DataNote f={f}>
          <NamesLooked condition={q.condition} />
          <p>Named datasets first, then those that mention the condition only in their description; then by number of individuals.</p>
          {q.condition && (
            <p data-testid="hdh-french">
              {fr.length ? (
                <>Also searched in French (accents and plurals ignored): {fr.map((t) => `"${t.join(" ")}"`).join(", ")}.</>
              ) : (
                <>No French spellings are known to the tool for this condition: only its English names are searched, so French-only records may be missed.</>
              )}
            </p>
          )}
<h3>Read before using the list</h3>
<div data-testid="si-limits">
<HdhLimits />
</div>
<h3>Source</h3>
<p className="small muted" data-testid="hdh-attribution">
  Source: {HDH_SOURCE_LINE(f.readAt, f.fixture)} Data holder identifiers: ROR (Research Organization Registry), ror.org; data CC0.
</p>
</DataNote>
          <span className="si-source">Real data</span>
        </div>
        {q.holder && (
          <p className="small" data-testid="hdh-holder-note">
            Showing one data holder&apos;s datasets. <Link href={siteHref(`/sites?${withParams(sp, { holder: undefined })}`)}>All data holders</Link>
          </p>
        )}
        <dl className="si-kpis">
          <div>
            <dt data-testid="hdh-count">{nf(f.rows.length)}</dt>
            <dd>{f.rows.length === 1 ? "dataset" : "datasets"}</dd>
          </div>
          {q.condition && (
            <>
              <div>
                <dt data-testid="hdh-named-count">{nf(named)}</dt>
                <dd>name the condition (title, acronym or keywords)</dd>
              </div>
              <div>
                <dt>{nf(desc)}</dt>
                <dd>mention it only in their description</dd>
              </div>
            </>
          )}
          <div>
            <dt>{nf(f.rows.filter((r) => r.viaPds).length)}</dt>
            <dd>made available via the Health Data Hub (PDS)</dd>
          </div>
        </dl>
        <p className="small">
          <a href={`/sites/export?${withParams(sp, { go: undefined })}`} data-testid="hdh-csv">
            Download CSV (all {nf(f.rows.length)})
          </a>{" "}
          · Dataset links open catalogue-metadonnees.health-data-hub.fr
        </p>
      </section>

      <section className="card" aria-labelledby="hdh-tab-h">
        <h2 id="hdh-tab-h" className="sr-only">Datasets</h2>
        {f.rows.length === 0 && <NoResults testid="hdh-none" what="datasets" tips={NO_RESULT_TIPS} />}
        {f.rows.length > 0 && (
          <div className="table-scroll">
            <table className="si-table" data-testid="hdh-table">
              <thead>
                <tr>
                  <th>Dataset</th>
                  <th>Data holder</th>
                  <th>Population</th>
                  <th>Period</th>
                  <th>Coverage</th>
                  <th>Variables</th>
                  <th>Access</th>
                </tr>
              </thead>
              <tbody>
                {f.rows.map((r) => (
                  <Row key={r.id} r={r} sp={sp} ehden={r.holderRor ? ehden.get(r.holderRor.id) : undefined} />
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

    </>
  );
}

function Row({ r, sp, ehden }: { r: HdhRow; sp: Params; ehden?: string[] }) {
  return (
    <tr data-testid="hdh-row">
      <td>
        <a href={r.url} target="_blank" rel="noreferrer" className="strong">
          {r.title}
        </a>
        {r.acronym && r.acronym !== r.title ? <span className="muted"> ({r.acronym})</span> : null}
        <RowInfo
          title={r.title}
          facts={[
            r.titleFr && ["French title", r.titleFr],
            r.population && ["Population", r.population],
            hdhAges(r) && ["Ages", hdhAges(r)],
            r.records !== null && ["Records", nf(r.records)],
            r.frequency && ["Updates", r.frequency],
            ["Data holder", r.holder],
            r.holderRor && ["ROR", <RorLink key="ror" ror={r.holderRor} />, "hdh-ror"],
            ehden?.length && ["EHDEN", <EhdenBadge key="e" names={ehden} />],
          ]}
        />
        <span className="si-place">
          {r.match !== "any" && (
            <span className={`chip ${r.match === "named" ? "" : "muted"}`} data-testid="hdh-match">
              {r.match === "named" ? "Names it" : "In description"}
            </span>
          )}
          {r.viaPds && (
            <span className="chip" data-testid="hdh-pds">
              Via the Health Data Hub
            </span>
          )}
        </span>
      </td>
      <td>
        {!sp.holder && r.holder !== "Not given" ? (
          <Link href={siteHref(`/sites?${withParams({ mode: "rwd", cat: "hdhfr", go: "1", condition: sp.condition, holder: r.holderId }, {})}`)} title="All datasets of this holder">
            {r.holder}
          </Link>
        ) : (
          r.holder
        )}
      </td>
      <td className="small" data-testid="hdh-pop-cell">
        {r.individuals !== null ? `${nf(r.individuals)} ${r.individuals === 1 ? "individual" : "individuals"}` : "individuals not given"}
      </td>
      <td className="small">
        {hdhPeriod(r) || "not given"}
      </td>
      <td className="small">{r.coverage === "national" ? "France (national)" : r.coverage ? `France (regional: NUTS ${r.coverage})` : "not given"}</td>
      <td className="small">{r.variables ? nf(r.variables) : "not documented"}</td>
      <td className="small">{r.access || "not given"}</td>
    </tr>
  );
}

function HdhLimits() {
  return (
    <ul className="small">
      <li>
        The catalogue describes datasets as their data controllers declared them; the Health Data Hub does not guarantee the figures. Listing says nothing about
        access terms, costs, timelines or willingness to take part; open the dataset in the catalogue for its access conditions.
      </li>
      <li>
        Many records are in French only. The condition is matched in English as typed and with the French spellings listed above; a condition without known French
        spellings may miss French-only records.
      </li>
      <li>
        The catalogue is young and lists only the datasets their controllers have described so far; most French databases are not in it yet. &quot;Variables&quot;
        counts the variables documented in the catalogue.
      </li>
      <li>Contact names and emails in the catalogue are not read or shown; neither is a person named as the dataset&apos;s creator.</li>
    </ul>
  );
}
