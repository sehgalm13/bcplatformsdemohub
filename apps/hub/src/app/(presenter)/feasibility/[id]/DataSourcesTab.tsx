import Link from "next/link";
import type { ReactNode } from "react";
import { ConfirmButton } from "@/components/feasibility/ConfirmButton";
import { FoldRow } from "@/components/feasibility/FoldRow";
import { T } from "@/components/feasibility/Term";
import { PickBox, Picks } from "@/components/feasibility/Picks";
import { InfoTip } from "@/components/sites/Info";
import { SoftForm } from "@/components/sites/SoftForm";
import { PartnerBadges } from "@/components/partners/PartnerBadges";
import type { StudyItem } from "@/lib/feasibility-model";
import { FIT_HELP, FIT_ITEMS, FIT_RATINGS, coverageMatrix, fitHints, fixLink, type CandidateData, type SnapRecord } from "@/lib/feasibility-public-model";
import { onLists, partnerMarks, sortMarks, type PartnerIndex } from "@/lib/partner-match-model";
import { pageOf } from "@/lib/site-intel-model";
import { parseRecordFilter, periodWords, RECORD_KEYS, RECORD_KINDS, recordCounts, recordRows, statedWords } from "@/lib/study-records-model";
import { rateCandidate, removeCandidate } from "../actions";
import { keepSource } from "../ranking-actions";

const STATE_TEXT = { declared: "Declared", "declared-no": "Declared as not", "not-stated": "Not stated", "not-checkable": "Not checkable" } as const;
const RATING_TEXT = { yes: "Yes", partly: "Partly", no: "No", unknown: "Unknown" } as const;
type Rating = keyof typeof RATING_TEXT;

export interface Candidate {
  id: string;
  key: string;
  name: string;
  source: string;
  country: string;
  data: CandidateData;
  fit: Record<string, string>;
  notes: string;
}

type Params = Record<string, string | string[] | undefined>;
const PAGE = 100;
const nf = (n: number) => n.toLocaleString("en-GB");
const said = (v: string) => (v === "not stated" ? <span className="muted">not stated</span> : v);

/**
 * The data sources of a study's search: those kept, with what their catalogue entries declare about the criteria and how fit
 * they look, then every record found, to tick. What is kept stands in the report.
 */
export function DataSourcesTab({ study, items, countries, biomarkerWords, records, notes, kept, sp, partnerIndex }: { study: { id: string; sample: boolean }; items: StudyItem[]; countries: string[]; biomarkerWords: string[]; /** As found on the day the hospitals were ranked. */ records: SnapRecord[]; /** Catalogues not read that day. */ notes: string[]; kept: Candidate[]; sp: Params; /** BC Platforms' partner lists, for the internal marks. */ partnerIndex: PartnerIndex | null }) {
  const readonly = study.sample;
  return (
    <Picks key={kept.map((c) => c.key).join()} start={kept.map((c) => c.key)} save={keepSource.bind(null, study.id)} readonly={readonly} refresh>
      {kept.length > 0 && <Kept studyId={study.id} items={items} countries={countries} biomarkerWords={biomarkerWords} sources={kept} readonly={readonly} partnerIndex={partnerIndex} />}
      {notes.length > 0 && <p className="issue-warning small">Not read that day: {notes.join("; ")}</p>}
      <Found study={study} records={records} sp={sp} partnerIndex={partnerIndex} />
    </Picks>
  );
}

function Found({ study, records: all, sp, partnerIndex }: { study: { id: string }; records: SnapRecord[]; sp: Params; partnerIndex: PartnerIndex | null }) {
  const f = parseRecordFilter(sp);
  const marks = new Map(all.map((r) => [r.key, sortMarks(partnerMarks(partnerIndex, { names: [r.title, r.holder], countries: r.meta.countries }))]));
  const rows = recordRows(all, f, (r) => marks.get(r.key)!.length > 0);
  const c = recordCounts(all, f);
  const pg = pageOf(rows.length, Number(typeof sp.page === "string" ? sp.page : 1), PAGE);
  const listed = recordRows(all, { ...f, find: "", country: "", source: "", omop: false, genomic: false, partners: false });
  const ours = listed.filter((r) => onLists(marks.get(r.key)!)).length;
  const filtered = rows.length !== listed.length;
  const href = (change: Params) => {
    const p = new URLSearchParams({ tab: "ranking", view: "data" });
    for (const [k, v] of Object.entries({ ...Object.fromEntries(RECORD_KEYS.map((x) => [x, sp[x]])), ...change })) if (typeof v === "string" && v) p.set(k, v);
    return `/feasibility/${study.id}?${p}`;
  };
  return (
    <section className="card" aria-labelledby="fr-h" data-testid="fr-records">
      <div className="chart-head">
        <h2 id="fr-h">
          {f.kind === "studies" ? "Earlier real-world studies found" : f.kind === "all" ? "Data sources and earlier studies found" : "Data sources found"} ({filtered ? `${nf(rows.length)} of ${nf(listed.length)}` : nf(rows.length)})
        </h2>
        <InfoTip
          title="What a row says"
          text={`What each catalogue entry declares; nothing here was checked with the holder, and a size is the whole source, never patients who meet the criteria. "Not stated" is silence, never a no. A weaker match does not name the disease in its title or conditions. Tick a source to keep it: it is then compared with your criteria above and stands in the report.`}
        />
      </div>
      <SoftForm action={`/feasibility/${study.id}`} className="rs-filter" testId="fr-filter" usual={{ kind: "data" }} key={JSON.stringify(f)}>
        <input type="hidden" name="tab" value="ranking" />
        <input type="hidden" name="view" value="data" />
        <label>
          <span className="sr-only">Find</span>
          <input name="find" type="search" maxLength={80} defaultValue={f.find} placeholder="Name or holder" data-testid="fr-find" />
        </label>
        <label>
          <span className="sr-only">Kind of record</span>
          <select name="kind" defaultValue={f.kind} data-testid="fr-kind">
            {Object.entries(RECORD_KINDS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span className="sr-only">Country</span>
          <select name="country" defaultValue={f.country} data-testid="fr-country">
            <option value="">All {c.byCountry.length} countries</option>
            {c.byCountry.map((x) => (
              <option key={x.country} value={x.country}>
                {x.country} ({nf(x.n)})
              </option>
            ))}
          </select>
        </label>
        <label>
          <span className="sr-only">Catalogue</span>
          <select name="rsrc" defaultValue={f.source} data-testid="fr-source">
            <option value="">All catalogues</option>
            {c.bySource.map((x) => (
              <option key={x.source} value={x.source}>
                {x.label} ({nf(x.n)})
              </option>
            ))}
          </select>
        </label>
          <label className="chip">
            <input type="checkbox" name="omop" value="1" defaultChecked={f.omop} /> Only declaring OMOP
          </label>
          <label className="chip">
            <input type="checkbox" name="genomic" value="1" defaultChecked={f.genomic} /> Only with genetic or biomarker data
          </label>
          {c.weaker > 0 && (
            <label className="chip">
              <input type="checkbox" name="weaker" value="1" defaultChecked={f.weaker} data-testid="fr-weaker" /> Also weaker matches ({nf(c.weaker)})
            </label>
          )}
          {partnerIndex && (
            <label className="chip">
              <input type="checkbox" name="partners" value="1" defaultChecked={f.partners} /> <span className="sx-partner-key" aria-hidden="true" /> Only our partners ({nf(ours)})
            </label>
          )}
        <button type="submit" className="secondary" data-testid="fr-apply">
          Apply
        </button>
        {filtered && <Link href={href({ ...Object.fromEntries(RECORD_KEYS.map((k) => [k, undefined])), kind: f.kind === "data" ? undefined : f.kind, weaker: f.weaker ? "1" : undefined })}>Clear</Link>}
      </SoftForm>
      {rows.length === 0 ? (
        <p data-testid="fr-none">
          {listed.length ? "No record passes these filters. Clear them to see all." : `No ${f.kind === "studies" ? "earlier study" : "data source"} names the disease in the catalogues searched.${c.weaker && !f.weaker ? " Try the weaker matches." : ""}`}
        </p>
      ) : (
        <div className="table-scroll">
          <table className="si-table fr-table">
            <thead>
              <tr>
                <th scope="col">Keep</th>
                <th scope="col">Data source</th>
                <th scope="col">Catalogue</th>
                <th scope="col">Countries</th>
                <th scope="col">Declared size</th>
                <th scope="col">Data model</th>
                <th scope="col">Genetic or biomarker data</th>
                <th scope="col">Linked to other data</th>
                <th scope="col">Data period</th>
              </tr>
            </thead>
            <tbody>
              {rows.slice(pg.from, pg.to).map((r) => (
                <tr key={r.key} data-testid="fr-row" data-key={r.key}>
                  <td className="fr-tick">
                    <PickBox k={r.key} label={r.title} />
                  </td>
                  <td className="si-name">
                    {r.url ? (
                      <a href={r.url} target="_blank" rel="noreferrer">
                        {r.title}
                      </a>
                    ) : (
                      r.title
                    )}
                    {r.holder && <span className="si-place">{r.holder}</span>}
                    <PartnerBadges marks={marks.get(r.key)} block short />
                  </td>
                  <td className="small">
                    {r.sourceLabel}
                    {!r.strong && <span className="si-place si-flush">{r.matchLabel}</span>}
                  </td>
                  <td className="small">{r.meta.countries.length > 4 ? <span title={r.meta.countries.join(", ")}>{r.meta.countries.length} countries</span> : r.meta.countries.join(", ") || <span className="muted">not stated</span>}</td>
                  <td className="small">{said(r.size || "not stated")}</td>
                  <td className="small">{said(r.meta.dataModel ?? "not stated")}</td>
                  <td className="small">{said(statedWords(r.meta.genomic, "yes", "no"))}</td>
                  <td className="small">{said(statedWords(r.meta.linkage, "yes", "no"))}</td>
                  <td className="small si-nowrap">{r.source === "emaStudies" ? <span className="muted">a study</span> : said(periodWords(r.meta))}</td>
            </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {pg.pages > 1 && (
        <nav className="si-pager" aria-label="Pages of the data sources">
          <span className="small">
            {nf(pg.from + 1)}–{nf(pg.to)} of {nf(rows.length)}
          </span>
          {pg.page > 1 && <Link href={`${href({ page: String(pg.page - 1) })}#fr-h`}>← Previous {PAGE}</Link>}
          {pg.page < pg.pages && <Link href={`${href({ page: String(pg.page + 1) })}#fr-h`}>Next {Math.min(PAGE, rows.length - pg.to)} →</Link>}
        </nav>
      )}
    </section>
  );
}

/** What is kept, one row each: what its catalogue entry declares about the criteria, and how fit it looks. A row opens its ratings. */
function Kept({ studyId, items, countries, biomarkerWords, sources, readonly, partnerIndex }: { studyId: string; items: StudyItem[]; countries: string[]; biomarkerWords: string[]; sources: Candidate[]; readonly: boolean; partnerIndex: PartnerIndex | null }) {
  const mx = coverageMatrix(items, sources.map((c) => ({ id: c.id, title: c.name, data: c.data })), countries, biomarkerWords);
  const cellsOf = new Map(mx.rows.map((r) => [r.id, r.cells]));
  const name = (c: Candidate) => (
    <th scope="row" className="fc-name">
      {c.data.url ? (
        <a href={fixLink(c.data.url)} target="_blank" rel="noreferrer">
          {c.name}
        </a>
      ) : (
        c.name
      )}
      <span className="si-place">{[c.data.holder, c.data.sourceLabel].filter(Boolean).join(" · ")}</span>
      <PartnerBadges
        block
        short
        marks={sortMarks(partnerMarks(partnerIndex, { names: [c.name, c.data.holder], countries: c.data.meta?.countries ?? (c.country ? [c.country] : []) }))}
      />
    </th>
  );
  const row = (c: Candidate, span: number, cells: ReactNode) => (
    <FoldRow
      key={c.id}
      id={`cand-${c.id}`}
      label={c.name}
      span={span}
      testId="fz-candidate"
      cells={
        <>
          {name(c)}
          {cells}
          <td className="fc-fit">
            <Fit fit={c.fit} />
          </td>
        </>
      }
    >
      <Ratings studyId={studyId} c={c} hints={fitHints(c.data, mx, countries)} readonly={readonly} />
    </FoldRow>
  );
  return (
      <section className="card" data-testid="fz-matrix">
        <h2>
          Kept ({sources.length}), against your criteria{" "}
          <InfoTip title="Data sources and the criteria" text="What each source's own catalogue entry declares about each criterion. Point at a mark for its words; open a row to rate the source and add notes." />
        </h2>
          <div className="table-scroll">
            <table className="si-table fc-table">
              <thead>
                <tr>
                  <th scope="col">
                    <span className="sr-only">Open</span>
                  </th>
                  <th scope="col">Data source</th>
                  {mx.columns.map((c) => (
                    <th key={c.key} scope="col" title={c.label}>
                      <span className="fc-col">{c.label}</span>
                    </th>
                  ))}
                  <th scope="col">
                    <T>Fit for purpose</T>
                  </th>
                </tr>
              </thead>
              <tbody>
                {sources.map((c) =>
                  row(
                    c,
                    mx.columns.length + 2,
                    mx.columns.map((col, i) => {
                      const cell = cellsOf.get(c.id)?.[i];
                      return (
                        <td key={col.key} className="fc-cell" data-testid="fz-cell" title={cell ? `${STATE_TEXT[cell.state]}${cell.state === "declared" || cell.state === "declared-no" ? `: ${cell.text}` : ""}` : undefined}>
                          {cell && (
                            <>
                              <span className="fc-mark" data-state={cell.state} aria-hidden="true" />
                              <span className={cell.state === "not-stated" ? "muted" : undefined}>{cell.state === "declared" ? cell.text : STATE_TEXT[cell.state]}</span>
                            </>
                          )}
                        </td>
                      );
                    }),
                  ),
                )}
              </tbody>
            </table>
          </div>
        {mx.notCheckable.length > 0 && (
          <p className="small fc-not" data-testid="fz-not-checkable">
            <strong>No catalogue can show:</strong> {mx.notCheckable.join("; ")}. Only counts from the records can: that is what the queries ask.
          </p>
        )}
      </section>
  );
}

/** "5 yes, 1 partly, 1 unknown", or that nobody has rated it. */
function Fit({ fit }: { fit: Record<string, string> }) {
  if (!Object.keys(fit).length)
    return (
      <span className="fc-unrated" data-testid="fz-fit-summary">
        Not rated yet
      </span>
    );
  const of = (r: Rating) => FIT_ITEMS.filter((f) => (fit[f.id] ?? "unknown") === r).length;
  return (
    <span data-testid="fz-fit-summary" title={FIT_ITEMS.map((f) => `${f.label}: ${RATING_TEXT[(fit[f.id] ?? "unknown") as Rating].toLowerCase()}`).join("\n")}>
      {(["yes", "partly", "no", "unknown"] as const)
        .filter((r) => of(r))
        .map((r) => (
          <span key={r} className="fc-rating" data-rating={r}>
            {of(r)} {RATING_TEXT[r].toLowerCase()}
          </span>
        ))}
    </span>
  );
}

function Ratings({ studyId, c, hints, readonly }: { studyId: string; c: Candidate; hints: ReturnType<typeof fitHints>; readonly: boolean }) {
  const meta = !!c.data.meta;
  const rated = Object.keys(c.fit).length > 0;
  return (
    <>
      {(c.data.size || c.data.matchLabel || (meta && c.data.evidence.length > 0)) && (
        <p className="small">{[c.data.size && `Declared size: ${c.data.size}`, c.data.matchLabel, ...(meta ? c.data.evidence : [])].filter(Boolean).join(" · ")}</p>
      )}
      <form action={rateCandidate} className="fz-form fc-ratings">
        <input type="hidden" name="id" value={studyId} />
        <input type="hidden" name="candidateId" value={c.id} />
        <div className="fc-grid">
          {FIT_ITEMS.map((f) => {
            const saved = c.fit[f.id];
            const h = hints[f.id];
            return (
              <label key={f.id}>
                <span>
                  {f.label} <InfoTip title={f.label} text={`${f.group}. ${FIT_HELP[f.id]}`} />
                </span>
                <select name={`fit_${f.id}`} defaultValue={saved ?? h.rating} data-rating={saved ?? undefined} disabled={readonly} aria-label={`${f.label} for ${c.name}`}>
                  {FIT_RATINGS.map((r) => (
                    <option key={r} value={r}>
                      {RATING_TEXT[r]}
                    </option>
                  ))}
                </select>
                {meta && (
                  <small className="muted">
                    {h.why}
                    {!saved && " (suggested)"}
                  </small>
                )}
              </label>
            );
          })}
          <label className="fc-notes">
            <span>
              Notes <span className="muted">(internal)</span>
            </span>
            <input name="notes" defaultValue={c.notes} maxLength={2000} disabled={readonly} />
          </label>
        </div>
        {!meta && (
          <p className="small muted" data-testid="fz-no-meta">
            No catalogue entry to suggest ratings from: rate it from what the team knows.
          </p>
        )}
        {!readonly && (
          <div className="fz-inline">
            <button type="submit" data-testid="fz-rate">
              {rated || !meta ? "Save ratings" : "Save these ratings"}
            </button>
            <ConfirmButton className="linklike fc-remove" formAction={removeCandidate} confirm={`Remove "${c.name}" ? Its ratings and notesare removed with it.`}>
              Take it out
            </ConfirmButton>
          </div>
        )}
      </form>
      <p className="small muted fc-source">Source: {c.data.sourceLine}</p>
    </>
  );
}
