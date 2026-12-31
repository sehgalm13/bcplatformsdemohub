import Link from "next/link";
import { KeepForm, KeptMark } from "@/components/sites/KeepForm";
import { InfoTip } from "@/components/sites/Info";
import { SoftForm } from "@/components/sites/SoftForm";
import { TickAll } from "@/components/sites/TickAll";
import { PartnerBadges } from "@/components/partners/PartnerBadges";
import { toRecord } from "@/lib/feasibility-public";
import type { SnapRecord } from "@/lib/feasibility-public-model";
import { onLists, partnerMarks, sortMarks, type PartnerIndex } from "@/lib/partner-match-model";
import type { Overview } from "@/lib/rwd-overview";
import { pageOf } from "@/lib/site-intel-model";
import type { StudyHere } from "@/lib/study-place";
import { parseRecordFilter, periodWords, RECORD_KEYS, RECORD_KINDS, recordCounts, recordRows, statedWords } from "@/lib/study-records-model";

type Params = Record<string, string | string[] | undefined>;
const PAGE = 150;
const nf = (n: number) => n.toLocaleString("en-GB");
const said = (v: string) => (v === "not stated" ? <span className="muted">not stated</span> : v);

/**
 * Real-world data for a feasibility study: every record behind the search, one row each with what its catalogue states, to keep
 * the ones worth approaching. Only a study shows it: whether the criteria are covered is read record by record.
 */
export function RecordsView({ o, sp, study, partners, search, href }: { o: Overview; sp: Params; study: StudyHere; partners: PartnerIndex | null; /** The search itself, without the page's filters. */ search: string; href: (change: Params) => string }) {
  const f = parseRecordFilter(sp);
  const all = o.records.map(toRecord).filter((r): r is SnapRecord => !!r);
  const marks = new Map(all.map((r) => [r.key, sortMarks(partnerMarks(partners, { names: [r.title, r.holder], countries: r.meta.countries }))]));
  const rows = recordRows(all, f, (r) => marks.get(r.key)!.length > 0);
  const c = recordCounts(all, f);
  const pg = pageOf(rows.length, Number(typeof sp.page === "string" ? sp.page : 1), PAGE);
  const listed = recordRows(all, { ...f, find: "", country: "", source: "", omop: false, genomic: false, partners: false });
  const ours = listed.filter((r) => onLists(marks.get(r.key)!)).length;
  const filtered = rows.length !== listed.length;
  const stamp = `${search}|${RECORD_KEYS.map((k) => sp[k] ?? "").join("|")}|${pg.page}`;
  return (
    <section aria-label="Data sources">
      <SoftForm action="/sites" className="sx-panel si-refine sx-filters" testId="fr-filter" id="fr-filters" usual={{ kind: "data" }} key={stamp}>
        {[...new URLSearchParams(search)].map(([k, v]) => (
          <input key={`${k}:${v}`} type="hidden" name={k} value={v} />
        ))}
        <input type="hidden" name="study" value={study.id} />
        <input type="hidden" name="view" value="records" />
        <label className="si-refine-find">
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
        <div className="si-refine-checks">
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
          {partners && (
            <label className="chip">
              <input type="checkbox" name="partners" value="1" defaultChecked={f.partners} /> <span className="sx-partner-key" aria-hidden="true" /> Only our partners ({nf(ours)})
            </label>
          )}
        </div>
        <button type="submit" className="secondary" data-testid="fr-apply">
          Apply
        </button>
        {filtered && (
          <Link href={href({ ...Object.fromEntries(RECORD_KEYS.map((k) => [k, undefined])), kind: f.kind === "data" ? undefined : f.kind, weaker: f.weaker ? "1" : undefined })} prefetch={false} scroll={false}>
            Clear
          </Link>
        )}
      </SoftForm>
      <section className="card" aria-labelledby="fr-h" data-testid="fr-records">
        <div className="chart-head">
          <h2 id="fr-h">
            {f.kind === "studies" ? "Earlier real-world studies" : f.kind === "all" ? "Data sources and earlier studies" : "Data sources"} ({filtered ? `${nf(rows.length)} of ${nf(listed.length)}` : nf(rows.length)})
          </h2>
          <InfoTip
            title="What a row says"
            text={`What each catalogue entry declares; nothing here was checked with the holder, and a size is the whole source, never patients who meet the criteria. "Not stated" is silence, never a no. A weaker match does not name the disease itself: a general source, or the disease only in its description. Tick a row to keep it as a candidate of this study: its entry is then compared with the criteria.`}
          />
        </div>
        {rows.length === 0 ? (
          <p data-testid="fr-none">
            {listed.length ? "No record passes these filters. Clear them to see all." : `No ${f.kind === "studies" ? "earlier study" : "data source"} names the disease in the catalogues searched.${c.weaker && !f.weaker ? " Try the weaker matches." : ""}`}
          </p>
        ) : (
          <Table rows={rows.slice(pg.from, pg.to)} marks={marks} study={study} search={search} stamp={stamp} />
        )}
        {pg.pages > 1 && (
          <nav className="si-pager" aria-label="Pages of the data sources">
            <span className="small">
              Rows {nf(pg.from + 1)}–{nf(pg.to)} of {nf(rows.length)}
            </span>
            {pg.page > 1 && (
              <Link href={`${href({ page: String(pg.page - 1) })}#fr-h`} prefetch={false}>
                ← Previous {PAGE}
              </Link>
            )}
            {pg.page < pg.pages && (
              <Link href={`${href({ page: String(pg.page + 1) })}#fr-h`} prefetch={false}>
                Next {Math.min(PAGE, rows.length - pg.to)} →
              </Link>
            )}
          </nav>
        )}
      </section>
    </section>
  );
}

function Table({ rows, marks, study, search, stamp }: { rows: SnapRecord[]; marks: Map<string, ReturnType<typeof sortMarks>>; study: StudyHere; search: string; stamp: string }) {
  const table = (
    <div className="table-scroll">
      <table className="si-table fr-table">
        <thead>
          <tr>
            {!study.sample && (
              <th scope="col">
                <TickAll name="rec" label="Tick every row on this page" />
              </th>
            )}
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
          {rows.map((r) => (
            <tr key={r.key} data-testid="fr-row" data-key={r.key}>
              {!study.sample && <td className="fr-tick">{study.kept.has(r.key) ? <KeptMark /> : <input type="checkbox" name="rec" value={r.key} aria-label={`Pick ${r.title}`} />}</td>}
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
  );
  return study.sample ? (
    table
  ) : (
    <KeepForm study={study.id} search={search} name="rec" scope={`${study.id}|${search}|records`} rows={stamp} testId="fr-form">
      {table}
    </KeepForm>
  );
}
