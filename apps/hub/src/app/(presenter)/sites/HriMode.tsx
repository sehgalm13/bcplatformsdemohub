import Link from "next/link";
import type { ReactNode } from "react";
import { NO_RESULT_TIPS, NoResults, SourceNote } from "@/components/sites/SourceNote";
import { HRI_SOURCE_LINE, searchHri } from "@/lib/hri";
import { accessLabel, dutchTerms, hriDatasetUrl, hriHolderName, hriPeriod, HriQueryError, parseHriQuery, type HriQuery, type HriRow } from "@/lib/hri-model";
import type { ErnBadgeInfo } from "@/lib/ern-model";
import { EhdenBadge } from "./EhdenBadge";
import { ErnBadge } from "./ErnBadge";
import { ehdenPartnersByRor } from "@/lib/ehden";
import { ernMembersByRor } from "@/lib/ern";
import { SearchBox, searchSummary } from "@/components/sites/SearchBox";
import { choicesWith, isTicked, tickNote } from "@/lib/tick-model";
import { CountryPresets } from "@/components/sites/CountryPresets";
import { SubmitButton } from "@/components/sites/SubmitButton";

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

type Fetch = Awaited<ReturnType<typeof searchHri>>;

/**
 * Site Intelligence, real-world data mode, the Health-RI national health data catalogue of the
 * Netherlands: one row per dataset and its data holder (an organisation; people named as publishers are
 * never shown). The condition is also searched with the Dutch spellings shown on the page.
 */
export async function HriMode({ sp, conditions }: { sp: Params; conditions: string[] }) {
  let q: HriQuery | null = null;
  let error: string | null = null;
  try {
    q = parseHriQuery(sp);
  } catch (e) {
    if (e instanceof HriQueryError) error = e.message;
    else throw e;
  }
  const searched = !!q && sp.go === "1";
  const f = await searchHri(q ?? parseHriQuery({}));
  const access = new Set(q?.access ?? []);
  // Every value the copy holds (and any chosen one it does not), ticked when searched.
  const accessChoices = choicesWith(f.access, access);

  return (
    <>
      <SearchBox open={!searched || !!error} summary={searchSummary(q?.condition ?? "", ["Netherlands"])}>
      <form className="si-form" method="get" action="/sites" data-testid="hri-form">
        <input type="hidden" name="mode" value="rwd" />
        <input type="hidden" name="cat" value="hri" />
        <input type="hidden" name="go" value="1" />
        {q?.holder && <input type="hidden" name="holder" value={q.holder} />}
        <div className="si-row">
          <label>
            Condition <span className="muted small">(optional; also searched in Dutch)</span>
            <input name="condition" maxLength={120} defaultValue={q?.condition ?? ""} list="hri-conditions" placeholder="e.g. lung cancer" />
            <datalist id="hri-conditions">
              {conditions.map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
          </label>
          <label>
            Datasets that mention it only in their description
            <select name="desc" defaultValue={q?.description === false ? "0" : "1"} data-testid="hri-desc">
              <option value="1">Include</option>
              <option value="0">Leave out</option>
            </select>
          </label>
          <label>
            Individuals at least <span className="muted small">(optional)</span>
            <input name="minpop" type="number" min={0} step={1} defaultValue={q?.minIndividuals ?? ""} placeholder="e.g. 1000" />
          </label>
        </div>
        <fieldset className="si-types" data-testid="hri-access" data-need="access category">
          <legend>
            Access rights (as declared) <span className="muted small">({tickNote(access, accessChoices.map((a) => a.v))})</span>
          </legend>
          {accessChoices.map((a) => (
            <label key={a.v} className="chip">
              <input type="checkbox" name="access" value={a.v} defaultChecked={isTicked(access, a.v)} /> {a.v} <span className="muted small">({a.n})</span>
            </label>
          ))}
        </fieldset>
        <div className="si-actions">
          <SubmitButton label="Find datasets" hint={"The first search of a source can take a few seconds."} />
          <span className="muted small">Searches the hub&apos;s copy of the Health-RI national health data catalogue.</span>
        </div>
      </form>
      </SearchBox>

      {(error || (!searched && f.error)) && (
        <p className="card issue-error" role="alert" data-testid="si-error">
          {error ?? f.error}
        </p>
      )}
      {q && searched && <HriResults q={q} sp={sp} f={f} ehden={await ehdenPartnersByRor()} ern={await ernMembersByRor()} />}
      {!searched && <DataNote f={f} />}
      {!searched && !error && (
        <details className="card si-fold" data-testid="si-howto">
          <summary>How to use it</summary>
          <ol>
            <li>Enter the condition in English (or leave it empty). Common conditions are also searched with their Dutch spellings, which the results list.</li>
            <li>Datasets that name the condition in their title or keywords come first; those that mention it only in their description follow.</li>
            <li>Open a dataset in the Health-RI catalogue for its description, access conditions and how to request it.</li>
          </ol>
          <HriLimits />
        </details>
      )}
    </>
  );
}

function DataNote({ f, children }: { f: Fetch; children?: ReactNode }) {
  if (!f.readAt)
    return (
      <p className="card small issue-warning" data-testid="hri-data-note">
        {f.error}
      </p>
    );
  return (
    <SourceNote testid="hri-data-note" stamp={`Health-RI catalogue copy read on ${day(f.readAt)}`}>
      <p>
        The following results are per the hub&apos;s copy of the Health-RI national health data catalogue (the Netherlands), read on <strong>{day(f.readAt)}</strong> (
        {nf(f.read)} datasets). The copy is read again once a week.
      </p>
      {children}
    </SourceNote>
  );
}

function HriResults({ q, sp, f, ehden, ern }: { q: HriQuery; sp: Params; f: Fetch; ehden: Map<string, string[]>; ern: Map<string, ErnBadgeInfo> }) {
  const named = f.rows.filter((r) => r.match === "named").length;
  const desc = f.rows.filter((r) => r.match === "description").length;
  const nl = q.condition ? dutchTerms(q.condition) : [];
  return (
    <>
      <section className="card" data-testid="hri-summary" aria-labelledby="hri-sum-h">
        <div className="chart-head">
          <h2 id="hri-sum-h">Health-RI catalogue datasets{q.condition ? ` for ${q.condition}` : ""}</h2>
          <span className="si-source">Real data · public catalogue metadata · not the partner network</span>
        </div>
        <DataNote f={f}>
          <p>Named datasets first, then those that mention the condition only in their description; then by number of individuals.</p>
          {q.condition && (
            <p data-testid="hri-dutch">
              {nl.length ? (
                <>Also searched in Dutch (accents and plurals ignored): {nl.map((t) => `"${t.join(" ")}"`).join(", ")}.</>
              ) : (
                <>No Dutch spellings are known to the tool for this condition: only the words as typed are searched, so Dutch-only records may be missed.</>
              )}
            </p>
          )}
        </DataNote>
        {q.holder && (
          <p className="small" data-testid="hri-holder-note">
            Showing one data holder&apos;s datasets. <Link href={`/sites?${withParams(sp, { holder: undefined })}`}>All data holders</Link>
          </p>
        )}
        <dl className="si-kpis">
          <div>
            <dt data-testid="hri-count">{nf(f.rows.length)}</dt>
            <dd>datasets</dd>
          </div>
          {q.condition && (
            <>
              <div>
                <dt data-testid="hri-named-count">{nf(named)}</dt>
                <dd>name the condition (title or keywords)</dd>
              </div>
              <div>
                <dt>{nf(desc)}</dt>
                <dd>mention it only in their description</dd>
              </div>
            </>
          )}
          <div>
            <dt>{nf(f.rows.filter((r) => !hriHolderName(r)).length)}</dt>
            <dd>without a named organisation (a person is listed)</dd>
          </div>
        </dl>
        <p className="small">
          <a href={`/sites/export?${withParams(sp, { go: undefined })}`} data-testid="hri-csv">
            Download CSV (all {nf(f.rows.length)})
          </a>{" "}
          · Dataset links open catalogus.healthdata.nl
        </p>
      </section>

      <section className="card" aria-labelledby="hri-tab-h">
        <h2 id="hri-tab-h">Datasets</h2>
        {f.rows.length > SHOWN && <p className="small muted">First {SHOWN} of {nf(f.rows.length)} shown; the CSV has all.</p>}
        {f.rows.length === 0 && <NoResults testid="hri-none" what="datasets" tips={NO_RESULT_TIPS} />}
        {f.rows.length > 0 && (
          <div className="table-scroll">
            <table className="si-table" data-testid="hri-table">
              <thead>
                <tr>
                  <th>Dataset</th>
                  <th>Data holder</th>
                  <th>Individuals</th>
                  <th>Period</th>
                  <th>Access</th>
                </tr>
              </thead>
              <tbody>
                {f.rows.slice(0, SHOWN).map((r) => (
                  <Row
                    key={r.id}
                    r={r}
                    sp={sp}
                    ehden={r.holderRor ? ehden.get(r.holderRor.id) : undefined}
                    ern={r.holderRor ? ern.get(r.holderRor.id) : undefined}
                  />
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="card">
        <details className="si-fold" data-testid="si-limits">
          <summary>Limits: read before using the list</summary>
          <HriLimits />
        </details>
        <p className="small muted" data-testid="hri-attribution">
          Source: {HRI_SOURCE_LINE(f.readAt, f.fixture)} Data holder identifiers: ROR (Research Organization Registry), ror.org; data CC0.
        </p>
      </section>
    </>
  );
}

function Row({ r, sp, ehden, ern }: { r: HriRow; sp: Params; ehden?: string[]; ern?: ErnBadgeInfo }) {
  const holder = hriHolderName(r);
  return (
    <tr data-testid="hri-row">
      <td>
        <a href={hriDatasetUrl(r.id)} target="_blank" rel="noreferrer" className="strong">
          {r.title}
        </a>
        <span className="si-place">
          {r.match !== "any" && (
            <span className={`chip ${r.match === "named" ? "" : "muted"}`} data-testid="hri-match">
              {r.match === "named" ? "Names it" : "In description"}
            </span>
          )}
          {r.series && <span className="chip muted">Series of datasets</span>}
        </span>
        {r.keywords.length > 0 && <span className="si-place small muted">{r.keywords.slice(0, 6).join(" · ")}</span>}
      </td>
      <td>
        {holder && r.holderId && !sp.holder ? (
          <Link href={`/sites?${withParams({ mode: "rwd", cat: "hri", go: "1", condition: sp.condition, holder: r.holderId }, {})}`} title="All datasets of this holder">
            {holder}
          </Link>
        ) : holder ? (
          holder
        ) : (
          <span className="muted" data-testid="hri-no-holder">
            Not named (a person is listed)
          </span>
        )}
        {r.holderRor && r.holder && (
          <span className="si-place small" data-testid="hri-ror">
            ROR:{" "}
            <a href={r.holderRor.id} target="_blank" rel="noreferrer">
              {r.holderRor.name}
            </a>
          </span>
        )}
        <EhdenBadge names={ehden} />
        <ErnBadge info={ern} />
      </td>
      <td className="small" data-testid="hri-pop-cell">
        {r.individuals !== null ? nf(r.individuals) : <span className="muted">not given</span>}
      </td>
      <td className="small">
        {hriPeriod(r) || <span className="muted">not given</span>}
        {r.modified && <span className="si-place muted">updated {r.modified.slice(0, 7)}</span>}
      </td>
      <td className="small">{accessLabel(r)}</td>
    </tr>
  );
}

function HriLimits() {
  return (
    <ul className="small">
      <li>
        Datasets are described by their data holders and harvested by Health-RI; the figures are as declared and not checked here. Listing says nothing about
        access terms, costs, timelines or willingness to take part.
      </li>
      <li>
        Many entries are research projects registered by the researcher who leads them (most from the COVID-19 period). The catalogue then names a person as
        publisher: the tool never shows those names, so such datasets show no data holder.
      </li>
      <li>Many records are in Dutch only. The condition is matched in English as typed and with the Dutch spellings listed above.</li>
      <li>Contacts and emails in the catalogue are not read or shown.</li>
    </ul>
  );
}
