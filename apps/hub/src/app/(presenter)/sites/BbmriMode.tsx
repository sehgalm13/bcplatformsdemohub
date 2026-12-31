import { siteHref } from "@/lib/study-place";
import { StudyField } from "@/components/sites/StudyField";
import { InfoTip } from "@/components/sites/Info";
import { CountryMenu } from "@/components/sites/CountryMenu";
import { TickMenu } from "@/components/sites/TickMenu";
import { stepsAhead, tabSteps, trackedTab } from "@/lib/progress";
import { NamesLooked } from "@/components/sites/NamesLooked";
import Link from "next/link";
import type { ReactNode } from "react";
import { Info } from "@/components/sites/Info";
import { NO_RESULT_TIPS, NoResults, SourceNote, RowInfo, RorLink } from "@/components/sites/SourceNote";
import { BBMRI_SOURCE_LINE, searchBbmri } from "@/lib/bbmri";
import { BROAD_DIAGNOSES, bbmriAges, bbmriBiobankUrl, bbmriCollectionUrl, bbmriMatchLabel, BbmriQueryError, parseBbmriQuery, type BbmriQuery, type BbmriRow } from "@/lib/bbmri-model";
import { collectionIcd } from "@/lib/disease-names";
import { allNamesOf } from "@/lib/epi-fetch";
import { EhdenBadge } from "./EhdenBadge";
import { ehdenPartnersByRor } from "@/lib/ehden";
import { SearchBox, searchSummary } from "@/components/sites/SearchBox";
import { choicesWith, isTicked, tickedOf } from "@/lib/tick-model";
import { SubmitButton } from "@/components/sites/SubmitButton";
import { Carried } from "./SiShell";

/** As the steps of a running search name it. */
const SOURCE = "BBMRI-ERIC Directory (biobanks)";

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

type Fetch = Awaited<ReturnType<typeof searchBbmri>>;

/**
 * Site Intelligence, real-world data mode, BBMRI-ERIC Directory: one row per sample collection of a
 * European biobank, with its diagnoses (ICD-10 codes), samples, donors, materials and whether the biobank
 * is open to collaboration with commercial partners.
 */
export async function BbmriMode({ sp, conditions }: { sp: Params; conditions: string[] }) {
  let q: BbmriQuery | null = null;
  let error: string | null = null;
  try {
    q = parseBbmriQuery(sp);
  } catch (e) {
    if (e instanceof BbmriQueryError) error = e.message;
    else throw e;
  }
  const searched = !!q && sp.go === "1";
  const f = await trackedTab(sp, searched, SOURCE, allNamesOf(q?.condition ?? ""), () => searchBbmri(q ?? parseBbmriQuery({})));
  const chosen = new Set(q?.countries ?? []);
  const mats = new Set(q?.materials ?? []);
  const cats = new Set(q?.dataCategories ?? []);
  // Every value the copy holds (and any chosen one it does not), ticked when searched.
  const matChoices = choicesWith(f.choices.materials, mats);
  const catChoices = choicesWith(f.choices.dataCategories, cats);
  const countryChoices = choicesWith(f.choices.countries, chosen);

  return (
    <>
      <SearchBox key={JSON.stringify(sp)} open={!searched || !!error} summary={searchSummary(q?.condition ?? "", q?.countries ?? [])}>
      <form className="si-form" method="get" action="/sites" data-testid="bbmri-form" data-follow="" data-steps={stepsAhead(tabSteps(SOURCE))}>
        <StudyField />
        <input type="hidden" name="mode" value="rwd" />
        <input type="hidden" name="cat" value="bbmri" />
        <input type="hidden" name="go" value="1" />
        <Carried sp={sp} own={["go", "condition", "countries"]} />
        {q?.biobank && <input type="hidden" name="biobank" value={q.biobank} />}
        <div className="si-row">
          <label>
            Condition <span className="muted small">(optional)</span>
            <input name="condition" maxLength={120} defaultValue={q?.condition ?? ""} list="bbmri-conditions" placeholder="e.g. lung cancer" />
            <datalist id="bbmri-conditions">
              {conditions.map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
          </label>
          <label>
            <span>
              Weaker matches <InfoTip title="Weaker matches" text="Broad collections, and collections that mention the condition only in their description." />
            </span>
            <select name="broad" defaultValue={q?.broad === false ? "0" : "1"} data-testid="bbmri-broad">
              <option value="1">Include</option>
              <option value="0">Leave out</option>
            </select>
          </label>
          <label>
            Samples at least <span className="muted small">(optional)</span>
            <input name="minsamples" type="number" min={0} step={1} defaultValue={q?.minSamples ?? ""} placeholder="e.g. 500" />
          </label>
          <label>
            Donors at least <span className="muted small">(optional)</span>
            <input name="mindonors" type="number" min={0} step={1} defaultValue={q?.minDonors ?? ""} placeholder="e.g. 200" />
          </label>
        </div>
        <div className="si-row sx-menus">
          <CountryMenu testid="bbmri-countries" chosen={chosen} choices={countryChoices} />
          <TickMenu testid="bbmri-materials" legend="Materials" need="material" noun="materials" ticked={tickedOf(mats, matChoices.map((t) => t.v))} total={matChoices.length}>
<div className="chips">
            {matChoices.map((t) => (
              <label key={t.v} className="chip">
                <input type="checkbox" name="materials" value={t.v} defaultChecked={isTicked(mats, t.v)} /> {t.v} <span className="muted small">({t.n})</span>
              </label>
            ))}
          
</div>
          </TickMenu>
          <TickMenu testid="bbmri-datacats" legend="Data available" need="kind of data" noun="kinds of data" ticked={tickedOf(cats, catChoices.map((t) => t.v))} total={catChoices.length}>
<div className="chips">
            {catChoices.map((t) => (
              <label key={t.v} className="chip">
                <input type="checkbox" name="datacats" value={t.v} defaultChecked={isTicked(cats, t.v)} /> {t.v} <span className="muted small">({t.n})</span>
              </label>
            ))}
          
</div>
          </TickMenu>
        </div>
        <fieldset className="si-types">
          <legend>Collaboration</legend>
          <label className="chip">
            <input type="checkbox" name="commercial" value="1" defaultChecked={q?.commercial} data-testid="bbmri-commercial" /> Only collections open to collaboration with commercial partners
          </label>
        </fieldset>
        <div className="si-actions">
          <SubmitButton label="Find collections" hint={"The first search of a source can take a few seconds."} />
{!searched && (
<Info title="How to use it" testid="si-howto">
<p>Searches the hub&apos;s copy of the BBMRI-ERIC Directory.</p>
{f.readAt && <DataNote f={f} bare />}
          <ol>
            <li>Enter the condition (or leave it empty); narrow by country, materials, data available, size or openness to commercial collaboration.</li>
            <li>Collections are matched by their name, their ICD-10 diagnoses (codes for common conditions) and keywords; broad collections are shown apart.</li>
            <li>Open a collection in the Directory for its full description, access conditions and contacts.</li>
          </ol>
<h3>Read before using the list</h3>
<BbmriLimits />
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
      {q && searched && <BbmriResults q={q} sp={sp} f={f} ehden={await ehdenPartnersByRor()} />}
      {!searched && !f.readAt && <DataNote f={f} />}
    </>
  );
}

function DataNote({ f, children, bare }: { f: Fetch; bare?: boolean; children?: ReactNode }) {
  if (!f.readAt)
    return (
      <p className="card small issue-warning" data-testid="bbmri-data-note">
        {f.loading}
      </p>
    );
  return (
    <SourceNote bare={bare} testid="bbmri-data-note" stamp={`BBMRI-ERIC Directory copy read on ${day(f.readAt)}`}>
      <p>
        The following results are per the hub&apos;s copy of the BBMRI-ERIC Directory, read on <strong>{day(f.readAt)}</strong> ({nf(f.read)} active collections in{" "}
        {nf(f.biobanks)} biobanks). The copy is read again once a week.
      </p>
      {children}
    </SourceNote>
  );
}

function BbmriResults({ q, sp, f, ehden }: { q: BbmriQuery; sp: Params; f: Fetch; ehden: Map<string, string[]> }) {
  const by = (k: BbmriRow["match"]) => f.rows.filter((r) => r.match === k).length;
  const icd = q.condition ? collectionIcd(allNamesOf(q.condition)) : [];
  const biobanks = new Set(f.rows.map((r) => r.biobankId)).size;
  return (
    <>
      <section className="sx-sum" data-testid="bbmri-summary" aria-labelledby="bbmri-sum-h">
        <div className="chart-head">
          <h2 id="bbmri-sum-h">BBMRI-ERIC collections</h2>
<DataNote f={f}>
          <NamesLooked condition={q.condition} />
          <p>Collections that name the condition come first (those with it in their own name before those that list it among other diagnoses), then ICD-10 blocks, broad collections (more than {BROAD_DIAGNOSES} diagnoses) and description-only matches; then by number of samples.</p>
          {q.condition && (
            <p data-testid="bbmri-icd">
              {icd.length
                ? `Also matched by ICD-10 category ${icd.join(", ")} in the collections' diagnoses.`
                : "No ICD-10 category is known to the tool for this condition: collections are matched by words only."}
            </p>
          )}
<h3>Read before using the list</h3>
<div data-testid="si-limits">
<BbmriLimits />
</div>
<h3>Source</h3>
<p className="small muted" data-testid="bbmri-attribution">
  Source: {BBMRI_SOURCE_LINE(f.readAt, f.fixture)} Biobank identifiers: ROR (Research Organization Registry), ror.org; data CC0.
</p>
</DataNote>
          <span className="si-source">Real data</span>
        </div>
        {q.biobank && (
          <p className="small" data-testid="bbmri-biobank-note">
            Showing one biobank&apos;s collections. <Link href={siteHref(`/sites?${withParams(sp, { biobank: undefined })}`)}>All biobanks</Link>
          </p>
        )}
        <dl className="si-kpis">
          <div>
            <dt data-testid="bbmri-count">{nf(f.rows.length)}</dt>
            <dd>
              {f.rows.length === 1 ? "collection" : "collections"} in {nf(biobanks)} {biobanks === 1 ? "biobank" : "biobanks"}
            </dd>
          </div>
          {q.condition && (
            <div>
              <dt data-testid="bbmri-named-count">{nf(by("named"))}</dt>
              <dd>name it (collection name, ICD-10 category or diagnosis)</dd>
            </div>
          )}
          {q.condition && (
            <div>
              <dt>{nf(by("block") + by("broad") + by("description"))}</dt>
              <dd>in an ICD-10 block, a broad collection or the description only</dd>
            </div>
          )}
          <div>
            <dt data-testid="bbmri-commercial-count">{nf(f.rows.filter((r) => r.commercial === true).length)}</dt>
            <dd>open to collaboration with commercial partners</dd>
          </div>
        </dl>
        <p className="small">
          <a href={`/sites/export?${withParams(sp, { go: undefined })}`} data-testid="bbmri-csv">
            Download CSV (all {nf(f.rows.length)})
          </a>{" "}
          ·{" "}
          <a href="https://directory.bbmri-eric.eu/ERIC/directory/" target="_blank" rel="noreferrer">
            Open the BBMRI-ERIC Directory
          </a>
        </p>
      </section>

      <section className="card" aria-labelledby="bbmri-tab-h">
        <h2 id="bbmri-tab-h" className="sr-only">Collections</h2>
        {f.rows.length > SHOWN && <p className="small muted">First {SHOWN} of {nf(f.rows.length)} shown; the CSV has all.</p>}
        {f.rows.length === 0 && <NoResults testid="bbmri-none" what="collections" tips={NO_RESULT_TIPS} />}
        {f.rows.length > 0 && (
          <div className="table-scroll">
            <table className="si-table" data-testid="bbmri-table">
              <thead>
                <tr>
                  <th>Collection</th>
                  <th>Biobank</th>
                  <th>Samples / donors</th>
                  <th>Diagnoses (ICD-10)</th>
                  <th>Materials and data</th>
                  <th>Commercial collaboration</th>
                </tr>
              </thead>
              <tbody>
                {f.rows.slice(0, SHOWN).map((r) => (
                  <Row key={r.id} r={r} sp={sp} ehden={r.ror ? ehden.get(r.ror.id) : undefined} />
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

    </>
  );
}

function Row({ r, sp, ehden }: { r: BbmriRow; sp: Params; ehden?: string[] }) {
  const label = bbmriMatchLabel(r);
  return (
    <tr data-testid="bbmri-row">
      <td>
        <a href={bbmriCollectionUrl(r.id)} target="_blank" rel="noreferrer" className="strong">
          {r.name}
        </a>
        {r.acronym && r.acronym !== r.name ? <span className="muted"> ({r.acronym})</span> : null}
        <RowInfo
          title={r.name}
          facts={[
            r.partOf && ["Part of", r.partOf],
            r.types.length > 0 && ["Kind of collection", r.types.join("; ")],
            bbmriAges(r) && ["Ages", bbmriAges(r)],
            ["Biobank", <a key="b" href={bbmriBiobankUrl(r.biobankId)} target="_blank" rel="noreferrer">{r.biobank} in the Directory</a>],
            r.juridical && r.juridical !== r.biobank && ["Legal entity", r.juridical],
            [r.city, r.country].some(Boolean) && ["Place", [r.city, r.country].filter(Boolean).join(", ")],
            r.ror && ["ROR", <RorLink key="ror" ror={r.ror} />, "bbmri-ror"],
            ehden?.length && ["EHDEN", <EhdenBadge key="e" names={ehden} />],
            r.quality.length > 0 && ["Quality marks", r.quality.join("; ")],
          ]}
        />
        {label && (
          <span className="si-place">
            <span className={`chip ${r.match === "named" ? "" : "muted"}`} data-testid="bbmri-match">
              {label}
            </span>
          </span>
        )}
      </td>
      <td>
        {!sp.biobank ? (
          <Link href={siteHref(`/sites?${withParams({ mode: "rwd", cat: "bbmri", go: "1", condition: sp.condition, biobank: r.biobankId }, {})}`)} title="All collections of this biobank">
            {r.biobank}
          </Link>
        ) : (
          r.biobank
        )}
      </td>
      <td className="small" data-testid="bbmri-size-cell">
        {r.samples !== null ? `${nf(r.samples)} ${r.samples === 1 ? "sample" : "samples"}` : "samples not given"}
        {r.donors !== null && <span className="si-place muted">{nf(r.donors)} {r.donors === 1 ? "donor" : "donors"}</span>}
      </td>
      <td className="small" data-testid="bbmri-icd-cell">
        {r.icd.length === 0 ? <span className="muted">none listed</span> : r.icd.length > 8 ? `${r.icd.slice(0, 6).join(", ")} and ${r.icd.length - 6} more` : r.icd.join(", ")}
      </td>
      <td className="small">
        {r.materials.slice(0, 4).join("; ") || <span className="muted">not given</span>}
        {r.materials.length > 4 ? ` and ${r.materials.length - 4} more` : ""}
        {r.dataCategories.length > 0 && (
          <span className="si-place muted">
            {r.dataCategories.slice(0, 3).join("; ")}
            {r.dataCategories.length > 3 ? ` and ${r.dataCategories.length - 3} more` : ""}
          </span>
        )}
      </td>
      <td className="small" data-testid="bbmri-commercial-cell">
        {r.commercial === null ? "not given" : r.commercial ? "yes" : "no"}
      </td>
    </tr>
  );
}

function BbmriLimits() {
  return (
    <ul className="small">
      <li>
        The Directory lists collections as biobanks declared them through their national nodes. Listing says nothing about current availability, access terms,
        costs or timelines; &quot;open to commercial collaboration&quot; is the biobank&apos;s own answer. Open a collection in the Directory for its access
        conditions.
      </li>
      <li>
        A collection &quot;names&quot; the condition when it is in its name, its ICD-10 diagnoses (by code for common conditions, else by words) or its keywords.
        Collections listing more than {BROAD_DIAGNOSES} diagnoses are shown as broad; sub-collections are listed with the collection they are part of, so samples
        can be counted twice.
      </li>
      <li>
        Diagnoses are shown as ICD-10 codes only (ICD-10 terms are © WHO under a non-commercial research licence). Withdrawn collections and biobanks are left
        out. Contact persons are not read or shown.
      </li>
    </ul>
  );
}
