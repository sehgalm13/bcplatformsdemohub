import Link from "next/link";
import type { ReactNode } from "react";
import { NO_RESULT_TIPS, NoResults, SourceNote } from "@/components/sites/SourceNote";
import { ERDRI_SOURCE_LINE, searchErdri } from "@/lib/erdri";
import { ernMembersByRor } from "@/lib/ern";
import { BROAD_DISEASES, erdriMatchLabel, erdriRegistryUrl, ErdriQueryError, parseErdriQuery, type ErdriQuery, type ErdriRow } from "@/lib/erdri-model";
import type { ErnBadgeInfo } from "@/lib/ern-model";
import { ErnBadge } from "./ErnBadge";
import { SearchBox, searchSummary } from "@/components/sites/SearchBox";
import { choicesWith, isTicked, tickNote } from "@/lib/tick-model";
import { CountryChoices } from "@/components/sites/CountryChoices";
import { CountryPresets } from "@/components/sites/CountryPresets";
import { SubmitButton } from "@/components/sites/SubmitButton";

type Params = Record<string, string | string[] | undefined>;
type Fetch = Awaited<ReturnType<typeof searchErdri>>;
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

/**
 * Site Intelligence, real-world data mode, ERDRI.dor: rare disease registries in Europe with their
 * rare diseases (Orphacodes), holder, cases, recruitment, ERN membership and biobanks.
 */
export async function ErdriMode({ sp, conditions }: { sp: Params; conditions: string[] }) {
  let q: ErdriQuery | null = null;
  let error: string | null = null;
  try {
    q = parseErdriQuery(sp);
  } catch (e) {
    if (e instanceof ErdriQueryError) error = e.message;
    else throw e;
  }
  const searched = !!q && sp.go === "1";
  const f = await searchErdri(q ?? parseErdriQuery({}));
  const chosen = new Set(q?.countries ?? []);
  const types = new Set(q?.types ?? []);
  // Every value the copy holds (and any chosen one it does not), ticked when searched.
  const countryChoices = choicesWith(f.countries, chosen);
  const typeChoices = choicesWith(f.types, types);

  return (
    <>
      <SearchBox open={!searched || !!error} summary={searchSummary(q?.condition ?? "", q?.countries ?? [])}>
      <form className="si-form" method="get" action="/sites" data-testid="erdri-form">
        <input type="hidden" name="mode" value="rwd" />
        <input type="hidden" name="cat" value="erdri" />
        <input type="hidden" name="go" value="1" />
        {q?.holder && <input type="hidden" name="holder" value={q.holder} />}
        <div className="si-row">
          <label>
            Rare disease or Orphacode <span className="muted small">(optional)</span>
            <input name="condition" maxLength={120} defaultValue={q?.condition ?? ""} list="erdri-conditions" placeholder="e.g. cystic fibrosis, ORPHA:586" />
            <datalist id="erdri-conditions">
              {conditions.map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
          </label>
          <label>
            Broad registries <span className="muted small">(more than {BROAD_DISEASES} diseases)</span>
            <select name="broad" defaultValue={q?.broad === false ? "0" : "1"} data-testid="erdri-broad">
              <option value="1">Include</option>
              <option value="0">Leave out</option>
            </select>
          </label>
          <label>
            Description-only matches
            <select name="desc" defaultValue={q?.description === false ? "0" : "1"} data-testid="erdri-desc">
              <option value="1">Include</option>
              <option value="0">Leave out</option>
            </select>
          </label>
          <label>
            Cases at least <span className="muted small">(optional)</span>
            <input name="mincases" type="number" min={0} step={1} defaultValue={q?.minCases ?? ""} placeholder="e.g. 100" />
          </label>
        </div>
        <fieldset className="si-types">
          <legend>Only registries</legend>
          <label className="chip">
            <input type="checkbox" name="ern" value="1" defaultChecked={q?.ernOnly} data-testid="erdri-ern" /> linked to a European Reference Network
          </label>
          <label className="chip">
            <input type="checkbox" name="biobank" value="1" defaultChecked={q?.biobank} data-testid="erdri-biobank" /> with a biobank
          </label>
        </fieldset>
        <fieldset className="si-types" data-testid="erdri-types" data-need="registry type">
          <legend>
            Registry types <span className="muted small">({tickNote(types, typeChoices.map((t) => t.v))})</span>
          </legend>
          {typeChoices.map((t) => (
            <label key={t.v} className="chip">
              <input type="checkbox" name="types" value={t.v} defaultChecked={isTicked(types, t.v)} /> {t.v} <span className="muted small">({t.n})</span>
            </label>
          ))}
        </fieldset>
        <fieldset className="si-countries" data-testid="erdri-countries" data-need="country">
          <legend>
            Countries <span className="muted small">({tickNote(chosen, countryChoices.map((c) => c.v))})</span>
          </legend>
        <CountryPresets />
          <CountryChoices choices={countryChoices} chosen={chosen} />
        </fieldset>
        <div className="si-actions">
          <SubmitButton label="Find registries" hint={"The first search of a source can take a few seconds."} />
          <span className="muted small">Searches the hub&apos;s copy of ERDRI.dor. Rare diseases are matched by their Orphanet names (or Orphacode).</span>
        </div>
      </form>
      </SearchBox>

      {error && (
        <p className="card issue-error" role="alert" data-testid="si-error">
          {error}
        </p>
      )}
      {q && searched && <ErdriResults q={q} sp={sp} f={f} ern={await ernMembersByRor()} />}
      {!searched && <DataNote f={f} />}
      {!searched && !error && (
        <details className="card si-fold" data-testid="si-howto">
          <summary>How to use it</summary>
          <ol>
            <li>Enter a rare disease (its Orphanet name, or an Orphacode such as ORPHA:586) or leave it empty; narrow by country, registry type, cases, ERN or biobank.</li>
            <li>
              Registries listing the disease among their Orphanet diseases come first, then those naming it in their name or medical area; national and other broad
              registries (more than {BROAD_DISEASES} diseases) follow.
            </li>
            <li>Open a registry in ERDRI for its full record and how to contact it.</li>
          </ol>
          <ErdriLimits />
        </details>
      )}
    </>
  );
}

function DataNote({ f, children }: { f: Fetch; children?: ReactNode }) {
  if (!f.readAt)
    return (
      <p className="card small issue-warning" data-testid="erdri-data-note">
        {f.loading}
      </p>
    );
  return (
    <SourceNote testid="erdri-data-note" stamp={`ERDRI copy read on ${day(f.readAt)}`}>
      <p>
        The following results are per the hub&apos;s copy of ERDRI.dor, read on <strong>{day(f.readAt)}</strong> ({nf(f.read)} registries). The copy is read again once a
        week.
      </p>
      {children}
    </SourceNote>
  );
}

function ErdriResults({ q, sp, f, ern }: { q: ErdriQuery; sp: Params; f: Fetch; ern: Map<string, ErnBadgeInfo> }) {
  const by = (k: ErdriRow["match"]) => f.rows.filter((r) => r.match === k).length;
  return (
    <>
      <section className="card" data-testid="erdri-summary" aria-labelledby="erdri-sum-h">
        <div className="chart-head">
          <h2 id="erdri-sum-h">Rare disease registries{q.condition ? ` for ${q.condition}` : ""}</h2>
          <span className="si-source">Real data · public registry metadata · not the partner network</span>
        </div>
        <DataNote f={f} />
        {q.holder && (
          <p className="small" data-testid="erdri-holder-note">
            Showing one data holder&apos;s registries. <Link href={`/sites?${withParams(sp, { holder: undefined })}`}>Show all holders</Link>
          </p>
        )}
        <dl className="si-kpis">
          <div>
            <dt data-testid="erdri-count">{nf(f.rows.length)}</dt>
            <dd>registries</dd>
          </div>
          {q.condition && (
            <>
              <div>
                <dt data-testid="erdri-orpha-count">{nf(by("orpha"))}</dt>
                <dd>list it among their rare diseases</dd>
              </div>
              <div>
                <dt>{nf(by("named"))}</dt>
                <dd>name it (name or medical area)</dd>
              </div>
              <div>
                <dt>{nf(by("broad"))}</dt>
                <dd>broad registries listing it</dd>
              </div>
            </>
          )}
          <div>
            <dt>{nf(f.rows.filter((r) => r.ern.length).length)}</dt>
            <dd>linked to an ERN</dd>
          </div>
        </dl>
        <p className="small">
          <a href={`/sites/export?${withParams(sp, { go: undefined })}`} data-testid="erdri-csv">
            Download CSV (all {nf(f.rows.length)})
          </a>{" "}
          ·{" "}
          <a href="https://eu-rd-platform.jrc.ec.europa.eu/erdridor/" target="_blank" rel="noreferrer">
            Open ERDRI.dor
          </a>
        </p>
      </section>

      <section className="card" aria-labelledby="erdri-tab-h">
        <h2 id="erdri-tab-h">Registries</h2>
        {f.rows.length > SHOWN && (
          <p className="small muted">
            First {SHOWN} of {nf(f.rows.length)} shown; the CSV has all.
          </p>
        )}
        {f.rows.length > 0 && (
          <div className="table-scroll">
            <table className="si-table" data-testid="erdri-table">
              <thead>
                <tr>
                  <th>Registry</th>
                  <th>Data holder</th>
                  <th>Cases</th>
                  <th>Recruitment</th>
                  <th>Networks and biobanks</th>
                </tr>
              </thead>
              <tbody>
                {f.rows.slice(0, SHOWN).map((r) => (
                  <Row key={r.id} r={r} sp={sp} ern={r.holderRor ? ern.get(r.holderRor.id) : undefined} />
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="card">
        <details className="si-fold" data-testid="si-limits">
          <summary>Limits: read before using the list</summary>
          <ErdriLimits />
        </details>
        <p className="small muted" data-testid="erdri-attribution">
          Source: {ERDRI_SOURCE_LINE(f.readAt, f.fixture)} Identifiers: ROR (Research Organization Registry), ror.org; data CC0.
        </p>
      </section>
    </>
  );
}

function Row({ r, sp, ern }: { r: ErdriRow; sp: Params; ern?: ErnBadgeInfo }) {
  const label = erdriMatchLabel(r);
  return (
    <tr data-testid="erdri-row">
      <td>
        <a href={erdriRegistryUrl(r.acronym, r.id)} target="_blank" rel="noreferrer" className="strong">
          {r.name}
        </a>
        {r.acronym && r.acronym !== r.name && <span className="muted small"> ({r.acronym})</span>}
        <span className="si-place small">
          {r.country}
          {r.area ? ` · ${r.area}` : ""}
          {r.types.length ? ` · ${r.types.join(", ")}` : ""}
        </span>
        {label && (
          <span className="si-place small">
            <span className={`chip ${r.match === "orpha" || r.match === "named" ? "" : "muted"}`} data-testid="erdri-match">
              {label}
            </span>
            {r.orphaHits.length > 0 && (
              <span className="muted">
                {" "}
                {r.orphaHits
                  .slice(0, 3)
                  .map((o) => `${o.name} (ORPHA:${o.code})`)
                  .join("; ")}
                {r.orphaHits.length > 3 ? ` and ${r.orphaHits.length - 3} more` : ""}
              </span>
            )}
          </span>
        )}
      </td>
      <td className="small">
        {r.holderId ? (
          <Link href={`/sites?${withParams({ mode: "rwd", cat: "erdri", go: "1", condition: sp.condition, holder: r.holderId }, {})}`} title="All registries of this holder">
            {r.institution || r.facility}
          </Link>
        ) : (
          <span className="muted">not given</span>
        )}
        {r.facility && r.institution && <span className="si-place">{r.facility}</span>}
        {r.department && <span className="si-place muted">{r.department}</span>}
        {r.city && <span className="si-place">{r.city}</span>}
        {r.holderRor && (
          <span className="si-place small" data-testid="erdri-ror">
            ROR:{" "}
            <a href={r.holderRor.id} target="_blank" rel="noreferrer">
              {r.holderRor.name}
            </a>
          </span>
        )}
        <ErnBadge info={ern} />
      </td>
      <td className="small" data-testid="erdri-cases-cell">
        {r.cases !== null ? nf(r.cases) : <span className="muted">not given</span>}
        {r.casesAt && <span className="si-place muted">as of {r.casesAt.slice(0, 7)}</span>}
      </td>
      <td className="small">
        {r.recruitStart ? `${r.recruitStart.slice(0, 4)}–${r.recruitEnd ? r.recruitEnd.slice(0, 4) : "open"}` : <span className="muted">start not given</span>}
        {r.scope && <span className="si-place muted">{r.scope}</span>}
      </td>
      <td className="small" data-testid="erdri-ern-cell">
        {r.ern.length ? r.ern.join(", ") : <span className="muted">no ERN</span>}
        {r.biobanks > 0 && <span className="si-place">{r.biobanks === 1 ? "A biobank" : `${r.biobanks} biobanks`}</span>}
        {r.cancers && <span className="si-place muted">Covers cancers</span>}
      </td>
    </tr>
  );
}

function ErdriLimits() {
  return (
    <>
      <ul className="small">
        <li>
          Registries describe themselves in ERDRI: diseases, cases and dates are as entered and not checked here. The case count is the registry&apos;s total, not the
          count for one disease.
        </li>
        <li>ERDRI lists registries that chose to register; many rare disease registries are not in it.</li>
        <li>A registry says nothing here about access, costs or willingness to take part in a study; ERDRI gives how to contact it.</li>
        <li>Rare diseases are matched by their Orphanet names: a common condition (such as lung cancer) appears only as a rare form.</li>
      </ul>
    </>
  );
}
