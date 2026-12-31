import { siteHref } from "@/lib/study-place";
import { StudyField } from "@/components/sites/StudyField";
import { InfoTip } from "@/components/sites/Info";
import { CountryMenu } from "@/components/sites/CountryMenu";
import { TickMenu } from "@/components/sites/TickMenu";
import { stepsAhead, tabSteps, trackedTab } from "@/lib/progress";
import { allNamesOf } from "@/lib/epi-fetch";
import { NamesLooked } from "@/components/sites/NamesLooked";
import type { ReactNode } from "react";
import Link from "next/link";
import { EhdenBadge } from "./EhdenBadge";
import { ehdenPartnersByRor } from "@/lib/ehden";
import { HDR_SOURCE_LINE, searchHdr } from "@/lib/hdruk";
import { hdrDatasetUrl, hdrPeriod, hdrStandardLabel, HdrQueryError, parseHdrQuery, type HdrQuery, type HdrRow } from "@/lib/hdruk-model";
import { SearchBox, searchSummary } from "@/components/sites/SearchBox";
import { choicesWith, isTicked, tickedOf } from "@/lib/tick-model";
import { SubmitButton } from "@/components/sites/SubmitButton";
import { Info } from "@/components/sites/Info";
import { NoResults, SourceNote, RowInfo, RorLink } from "@/components/sites/SourceNote";
import { Carried } from "./SiShell";

/** As the steps of a running search name it. */
const SOURCE = "HDR UK Innovation Gateway";

type Params = Record<string, string | string[] | undefined>;
/** Rows shown on the page; the CSV has all. */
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

type Fetch = Awaited<ReturnType<typeof searchHdr>>;

/**
 * Site Intelligence, real-world data mode, HDR UK Innovation Gateway: one row per active dataset and its
 * data custodian (publisher), with the Gateway's own filters. Read from the Gateway's public API once a
 * week; the page names the date of the copy.
 */
export async function HdrukMode({ sp, conditions }: { sp: Params; conditions: string[] }) {
  let q: HdrQuery | null = null;
  let error: string | null = null;
  try {
    q = parseHdrQuery(sp);
  } catch (e) {
    if (e instanceof HdrQueryError) error = e.message;
    else throw e;
  }
  const searched = !!q && sp.go === "1";
  const f = await trackedTab(sp, searched, SOURCE, allNamesOf(q?.condition ?? ""), () => searchHdr(q ?? parseHdrQuery({})));
  const chosen = new Set(q?.countries ?? []);
  const types = new Set(q?.types ?? []);
  const access = new Set(q?.access ?? []);
  // Every value the copy holds (and any chosen one it does not), ticked when searched.
  const countryChoices = choicesWith(f.choices.countries, chosen);
  const typeChoices = choicesWith(f.choices.types, types);
  const accessChoices = choicesWith(f.choices.access, access);

  return (
    <>
      <SearchBox key={JSON.stringify(sp)} open={!searched || !!error} summary={searchSummary(q?.condition ?? "", q?.countries ?? [])}>
      <form className="si-form" method="get" action="/sites" data-testid="hdr-form" data-follow="" data-steps={stepsAhead(tabSteps(SOURCE))}>
        <StudyField />
        <input type="hidden" name="mode" value="rwd" />
        <input type="hidden" name="cat" value="hdruk" />
        <input type="hidden" name="go" value="1" />
        <Carried sp={sp} own={["go", "condition", "countries"]} />
        {q?.holder && <input type="hidden" name="holder" value={q.holder} />}
        <div className="si-row">
          <label>
            Condition <span className="muted small">(optional)</span>
            <input name="condition" maxLength={120} defaultValue={q?.condition ?? ""} list="hdr-conditions" placeholder="e.g. lung cancer" />
            <datalist id="hdr-conditions">
              {conditions.map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
          </label>
          <label>
            <span>
              Description-only matches <InfoTip title="Description-only matches" text="Datasets that mention the condition only in their description, not in their title or keywords." />
            </span>
            <select name="desc" defaultValue={q?.description === false ? "0" : "1"} data-testid="hdr-desc">
              <option value="1">Include</option>
              <option value="0">Leave out</option>
            </select>
          </label>
          <label>
            Data standard
            <select name="std" defaultValue={q?.standard ?? "any"} data-testid="hdr-std">
              <option value="any">Any</option>
              <option value="omop">OMOP</option>
            </select>
          </label>
          <label>
            Population at least <span className="muted small">(optional)</span>
            <input name="minpop" type="number" min={0} step={1} defaultValue={q?.minPopulation ?? ""} placeholder="e.g. 10000" />
          </label>
        </div>
        <div className="si-row sx-menus">
          <CountryMenu testid="hdr-countries" legend="Countries covered" chosen={chosen} choices={countryChoices} />
          <TickMenu testid="hdr-types" legend="Dataset type" need="dataset type" noun="types" ticked={tickedOf(types, typeChoices.map((t) => t.v))} total={typeChoices.length}>
<div className="chips">
            {typeChoices.map((t) => (
              <label key={t.v} className="chip">
                <input type="checkbox" name="htypes" value={t.v} defaultChecked={isTicked(types, t.v)} /> {t.v} <span className="muted small">({t.n})</span>
              </label>
            ))}
          
</div>
          </TickMenu>
          <TickMenu testid="hdr-access" legend="Access" need="access category" noun="categories" ticked={tickedOf(access, accessChoices.map((t) => t.v))} total={accessChoices.length}>
<div className="chips">
            {accessChoices.map((t) => (
              <label key={t.v} className="chip">
                <input type="checkbox" name="access" value={t.v} defaultChecked={isTicked(access, t.v)} /> {t.v} <span className="muted small">({t.n})</span>
              </label>
            ))}
          
</div>
          </TickMenu>
        </div>
        <div className="si-actions">
          <SubmitButton label="Find datasets" hint={"The first search of a source can take a few seconds."} />
{!searched && (
<Info title="How to use it" testid="si-howto">
<p>Searches the hub&apos;s copy of the HDR UK Innovation Gateway.</p>
{f.readAt && <DataNote f={f} bare />}
          <ol>
            <li>Enter the condition (or leave it empty) and narrow by data standard (OMOP), dataset type, access or population.</li>
            <li>Datasets that name the condition in their title, keywords or disease area come first; those that mention it only in their description follow.</li>
            <li>Datasets that name only a region, not a country, are kept whatever countries are ticked.</li>
            <li>Open a dataset on the Gateway for its full description, access conditions and contacts.</li>
          </ol>
<h3>Read before using the list</h3>
<HdrLimits />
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

      {q && searched && <HdrResults q={q} sp={sp} f={f} ehden={await ehdenPartnersByRor()} />}
      {!searched && !f.readAt && <DataNote f={f} />}

    </>
  );
}

/** Which copy the results come from (or that it is being read). */
function DataNote({ f, children, bare }: { f: Fetch; bare?: boolean; children?: ReactNode }) {
  if (!f.readAt)
    return (
      <p className="card small issue-warning" data-testid="hdr-data-note">
        {f.loading}
      </p>
    );
  return (
    <SourceNote bare={bare} testid="hdr-data-note" stamp={`HDR UK Gateway copy read on ${day(f.readAt)}`}>
      <p>
        The following results are per the hub&apos;s copy of the HDR UK Innovation Gateway, read on <strong>{day(f.readAt)}</strong> ({nf(f.read)} active datasets). The
        copy is read again once a week.
      </p>
      {children}
    </SourceNote>
  );
}

function HdrResults({ q, sp, f, ehden }: { q: HdrQuery; sp: Params; f: Fetch; ehden: Map<string, string[]> }) {
  const named = f.rows.filter((r) => r.match === "named").length;
  const desc = f.rows.filter((r) => r.match === "description").length;
  const omop = f.rows.filter((r) => r.standards.some((s) => /omop/i.test(s))).length;
  const noCountry = f.rows.filter((r) => !r.countries.length).length;
  const custodians = new Set(f.rows.map((r) => r.holderId)).size;
  return (
    <>
      <section className="sx-sum" data-testid="hdr-summary" aria-labelledby="hdr-sum-h">
        <div className="chart-head">
          <h2 id="hdr-sum-h">HDR UK Gateway datasets</h2>
<DataNote f={f}>
          <NamesLooked condition={q.condition} />
          <p>Datasets that name the condition come first, then those that mention it only in their description; then by population size.</p>
          {noCountry > 0 && (
            <p data-testid="hdr-no-country">
              {nf(noCountry)} of these name only a region or an organisation as their coverage, not a country; they are kept whatever countries are ticked.
            </p>
          )}
<h3>Read before using the list</h3>
<div data-testid="si-limits">
<HdrLimits />
</div>
<h3>Source</h3>
<p className="small muted" data-testid="hdr-attribution">
  Source: {HDR_SOURCE_LINE(f.readAt, f.fixture)} Data custodian identifiers: ROR (Research Organization Registry), ror.org; data CC0.
</p>
</DataNote>
          <span className="si-source">Real data</span>
        </div>
        {q.holder && (
          <p className="small" data-testid="hdr-holder-note">
            Showing one data custodian&apos;s datasets. <Link href={siteHref(`/sites?${withParams(sp, { holder: undefined })}`)}>All data custodians</Link>
          </p>
        )}
        <dl className="si-kpis">
          <div>
            <dt data-testid="hdr-count">{nf(f.rows.length)}</dt>
            <dd>
              {f.rows.length === 1 ? "dataset" : "datasets"} from {nf(custodians)} data {custodians === 1 ? "custodian" : "custodians"}
            </dd>
          </div>
          {q.condition && (
            <>
              <div>
                <dt data-testid="hdr-named-count">{nf(named)}</dt>
                <dd>name the condition (title, keywords or disease area)</dd>
              </div>
              <div>
                <dt>{nf(desc)}</dt>
                <dd>mention it only in their description</dd>
              </div>
            </>
          )}
          <div>
            <dt>{nf(omop)}</dt>
            <dd>conform to OMOP</dd>
          </div>
        </dl>
        <p className="small">
          <a href={`/sites/export?${withParams(sp, { go: undefined })}`} data-testid="hdr-csv">
            Download CSV (all {nf(f.rows.length)})
          </a>{" "}
          ·{" "}
          <a href="https://healthdatagateway.org/" target="_blank" rel="noreferrer">
            Open the HDR UK Gateway
          </a>
        </p>
      </section>

      <section className="card" aria-labelledby="hdr-tab-h">
        <h2 id="hdr-tab-h" className="sr-only">Datasets</h2>
        {f.rows.length > SHOWN && <p className="small muted">The first {SHOWN} are shown; the CSV has all {nf(f.rows.length)}.</p>}
        {f.rows.length === 0 && (
          <NoResults
            testid="hdr-none"
            what="datasets"
            tips={["Check the spelling, or try a broader condition (for example lung cancer instead of a subtype).", "Clear the filters on population, type, access or data standard.", "Keep datasets that mention the condition only in their description."]}
          />
        )}
        {f.rows.length > 0 && (
          <div className="table-scroll">
            <table className="si-table" data-testid="hdr-table">
              <thead>
                <tr>
                  <th>Dataset</th>
                  <th>Data custodian</th>
                  <th>Type</th>
                  <th>Coverage</th>
                  <th>Population</th>
                  <th>Data standard</th>
                  <th>Access</th>
                  <th>Updated</th>
                </tr>
              </thead>
              <tbody>
                {f.rows.slice(0, SHOWN).map((r) => (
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

function Row({ r, sp, ehden }: { r: HdrRow; sp: Params; ehden?: string[] }) {
  return (
    <tr data-testid="hdr-row">
      <td>
        <a href={hdrDatasetUrl(r.id)} target="_blank" rel="noreferrer" className="strong">
          {r.title}
        </a>
        <RowInfo
          title={r.title}
          facts={[
            r.subTypes.length > 0 && ["Areas", r.subTypes.join("; ")],
            r.areas.length > 0 && ["Coverage", r.areas.join(", ")],
            hdrPeriod(r) && ["Period", hdrPeriod(r)],
            r.periodicity && ["Updates", r.periodicity.toLowerCase()],
            r.publisher && ["Data custodian", r.publisher],
            r.holderRor && ["ROR", <RorLink key="ror" ror={r.holderRor} />, "hdr-ror"],
            ehden?.length && ["EHDEN", <EhdenBadge key="e" names={ehden} />],
          ]}
        />
        {r.match !== "any" && (
          <span className="si-place">
            <span className={`chip ${r.match === "named" ? "" : "muted"}`} data-testid="hdr-match">
              {r.match === "named" ? "Names it" : "In description"}
            </span>
          </span>
        )}
      </td>
      <td>
        {r.holderId && !sp.holder ? (
          <Link href={siteHref(`/sites?${withParams({ mode: "rwd", cat: "hdruk", go: "1", condition: sp.condition, holder: r.holderId }, {})}`)} title="All datasets of this custodian">
            {r.publisher}
          </Link>
        ) : (
          r.publisher || "not given"
        )}
      </td>
      <td className="small">{r.types.length ? r.types.slice(0, 3).join("; ") + (r.types.length > 3 ? ` and ${r.types.length - 3} more` : "") : "not given"}</td>
      <td className="small">
        {r.countries.length ? r.countries.slice(0, 4).join(", ") + (r.countries.length > 4 ? ` and ${r.countries.length - 4} more` : "") : <span className="muted">country not stated</span>}
      </td>
      <td className="small">
        {r.population !== null ? nf(r.population) : "not given"}
      </td>
      <td className="small" data-testid="hdr-std-cell">
        {hdrStandardLabel(r)}
      </td>
      <td className="small">
        {r.access || "not given"}
      </td>
      <td className="small si-nowrap">{r.updated || "not given"}</td>
    </tr>
  );
}

function HdrLimits() {
  return (
    <ul className="small">
      <li>
        The Gateway lists datasets as their custodians describe them; HDR UK does not check that the data matches. Listing says nothing about access terms,
        costs, timelines or a custodian&apos;s willingness to take part; open the dataset on the Gateway for its access conditions.
      </li>
      <li>
        A dataset &quot;names the condition&quot; when one of the disease&apos;s names stands in its title, keywords or disease area; &quot;in description&quot; when
        they appear only in its description (read for matching, not shown). Broad datasets (hospital records, primary care, trusted research environments) may
        hold the condition without naming it.
      </li>
      <li>
        The Gateway is mostly UK data; some custodians are data hubs or directories (for example SDEs, PIONEER, the Tissue Directory) that publish datasets held
        elsewhere. Only active datasets are listed; many databases are not on the Gateway.
      </li>
      <li>Contact details, named people and access text on the Gateway are not read or shown.</li>
    </ul>
  );
}
