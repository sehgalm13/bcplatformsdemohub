"use client";

import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { TipRow, useTooltip } from "@/components/charts/common";
import { barsOf, before, chosenRows, dashFor, isChosen, NOTHING, onPartnerList, ranking, sortedRows, toggled, type Bar, type Chosen, type Dash, type Facet, type Metric } from "@/lib/dashboard-model";
import { cellText, columnHint, PARTNER_COLUMN, shownCell, type SearchSnapshot, type SnapTable } from "@/lib/saved-search-model";
import { pointRegion, type MapDot, type MapLook } from "@/lib/site-map-model";
import { InfoTip } from "./Info";
import { Figures } from "./SavedHead";
import { SiteMap } from "./SiteMap";

const FIRST = 15;
const MORE = 50;
const nf = (n: number) => n.toLocaleString("en-GB");
/** An entity keeps its colour whatever is chosen. */
const SERIES = ["var(--bc-chart-series-1)", "var(--bc-chart-series-3)", "var(--bc-chart-series-2)"];

/** A figure at the top opens its list here. */
export const OPEN_LIST = "ss-open-list";
export interface OpenList {
  search: number;
  table: string;
  flag?: string;
}

/**
 * The results of a saved search as a dashboard (the user's request, 29 December 2026): one list at a time with its map and
 * charts; a click on a bar, a year, a dot or a chip narrows the others and the table under them. Everything was kept when the
 * search was saved: nothing is asked for.
 */
export function Dashboard({ searches }: { searches: SearchSnapshot[] }) {
  const [at, setAt] = useState({ search: 0, table: searches[0]?.tables[0]?.id ?? "" });
  const [asked, setAsked] = useState<{ flag: string; n: number } | null>(null);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const open = (e: Event) => {
      const d = (e as CustomEvent<OpenList>).detail;
      setAt({ search: d.search, table: d.table });
      setAsked((a) => (d.flag !== undefined ? { flag: d.flag, n: (a?.n ?? 0) + 1 } : null));
      box.current?.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
    };
    window.addEventListener(OPEN_LIST, open);
    return () => window.removeEventListener(OPEN_LIST, open);
  }, []);
  const s = searches[at.search] ?? searches[0];
  const t = s?.tables.find((x) => x.id === at.table) ?? s?.tables[0];
  if (!s) return null;
  return (
    <div className="db" ref={box}>
      {searches.length > 1 && (
        <div className="db-switch" role="tablist" aria-label="Searches">
          {searches.map((x, i) => (
            <button key={x.where} type="button" role="tab" aria-selected={i === at.search} onClick={() => setAt({ search: i, table: x.tables[0]?.id ?? "" })} data-testid={`db-search-${i}`}>
              {x.where}
            </button>
          ))}
        </div>
      )}
      {at.search > 0 && <Figures figures={s.figures} tables={s.tables} search={at.search} />}
      {s.tables.length > 1 && (
        <div className="db-tabs" role="tablist" aria-label="Results">
          {s.tables.map((x) => (
            <button
              key={x.id}
              type="button"
              role="tab"
              id={`ss-tab-${x.id}`}
              aria-selected={x.id === t?.id}
              aria-controls="ss-panel"
              onClick={() => {
                setAt({ ...at, table: x.id });
                setAsked(null);
              }}
            >
              {x.title}
            </button>
          ))}
        </div>
      )}
      {t ? <List key={`${at.search}:${t.id}:${asked ? `${asked.flag}${asked.n}` : ""}`} t={t} flag={asked?.flag} tabbed={s.tables.length > 1} /> : <p className="muted">This search found nothing.</p>}
    </div>
  );
}

function List({ t, flag, tabbed }: { t: SnapTable; flag?: string; tabbed: boolean }) {
  const d = useMemo(() => dashFor(t), [t]);
  const [c, setC] = useState<Chosen>(() => (flag && d.flags.some((f) => f.id === flag) ? { ...NOTHING, flags: [flag] } : NOTHING));
  const [by, setBy] = useState<{ col: number; down: boolean } | null>(null);
  const [n, setN] = useState(FIRST);
  const [metric, setMetric] = useState(0);
  const change = (next: Chosen) => {
    setC(next);
    setN(FIRST);
  };
  const rows = useMemo(() => sortedRows(t, chosenRows(t, d, c), by), [t, d, c, by]);
  // The map keeps the others in sight when one institution is chosen.
  const around = useMemo(() => chosenRows(t, d, c, "row"), [t, d, c]);
  const m = d.metrics[metric];
  const charts = t.rows.length >= 4 && (d.facets.length > 0 || !!m);
  const chips = [
    ...(c.row >= 0 ? [{ key: "row", label: cellText(t.rows[c.row][0]), off: () => change({ ...c, row: -1 }) }] : []),
    ...d.facets.flatMap((f) => (c.values[f.id] ?? []).map((v) => ({ key: `${f.id}:${v}`, label: `${f.title.replace("Studies by start year", "Start").replace("By year", "Year")}: ${v}`, off: () => change(toggled(c, f.id, v)) }))),
  ];
  const map = !!t.geo?.some(Boolean);
  // The map or the ranking leads, with short charts beside it; the others stand below.
  const lead = map || (!!m && d.facets.length > 0);
  const beside = lead ? d.facets.slice(0, map && d.facets.length > 2 ? 1 : 2) : [];
  const rest = d.facets.slice(beside.length);
  const facet = (f: Facet) => <FacetCard key={f.id} t={t} d={d} f={f} c={c} onPick={(v) => change(toggled(c, f.id, v))} />;
  const leading = m && (
    <Card
      title={d.metrics.length > 1 ? "Leading by" : `Leading by ${m.label.toLowerCase()}`}
      tools={
        d.metrics.length > 1 && (
          <div className="db-seg" role="group" aria-label="Ranked by">
            {d.metrics.map((x, i) => (
              <button key={x.id} type="button" aria-pressed={i === metric} onClick={() => setMetric(i)}>
                {x.label.replace(/^Real-world papers .*/, "Real-world papers")}
              </button>
            ))}
          </div>
        )
      }
      legend={m.parts?.map((p) => p.label)}
      testid="db-ranking"
    >
      <Bars bars={ranking(t, d, m, c)} series={m.parts?.map((p) => p.label)} chosen={(b) => b.row === c.row} any={c.row >= 0} onPick={(b) => change({ ...c, row: c.row === b.row ? -1 : b.row! })} unit={m.label.toLowerCase()} />
    </Card>
  );
  return (
    <div id="ss-panel" role={tabbed ? "tabpanel" : undefined} aria-labelledby={tabbed ? `ss-tab-${t.id}` : undefined} data-testid="db-panel">
      {(charts || t.rows.length > 5) && (d.flags.length > 0 || t.rows.length > 5 || isChosen(c)) && (
        <div className="db-filter">
          {t.rows.length > 5 && <input type="search" value={c.find} onChange={(e) => change({ ...c, find: e.target.value })} placeholder={`Find in ${t.title.toLowerCase()}`} aria-label={`Find in ${t.title}`} data-testid="db-find" />}
          {d.flags.map((f) => (
            <button key={f.id} type="button" className="db-chip" aria-pressed={c.flags.includes(f.id)} onClick={() => change({ ...c, flags: c.flags.includes(f.id) ? c.flags.filter((x) => x !== f.id) : [...c.flags, f.id] })}>
              {f.label} <span>{nf(chosenRows(t, d, { ...c, flags: [...new Set([...c.flags, f.id])] }).length)}</span>
            </button>
          ))}
          {chips.map((x) => (
            <button key={x.key} type="button" className="db-chip db-on" onClick={x.off} aria-label={`Remove ${x.label}`}>
              {x.label} <span aria-hidden="true">×</span>
            </button>
          ))}
          {isChosen(c) && (
            <button type="button" className="db-clear" onClick={() => change(NOTHING)} data-testid="db-clear">
              Clear all
            </button>
          )}
        </div>
      )}
      {charts && (
        <div className="db-grid" data-n={rest.length}>
          {lead && (
            <div className="db-lead" data-map={map || undefined}>
              {map ? <Places t={t} rows={around} c={c} metric={d.metrics[0]} onSelect={(row) => change({ ...c, row: c.row === row ? -1 : row })} /> : leading}
              <div className="db-side">
                {map && leading}
                {beside.map(facet)}
              </div>
            </div>
          )}
          {!lead && leading}
          {rest.map(facet)}
        </div>
      )}
      <Rows t={t} rows={rows} n={n} more={() => setN(n + MORE)} by={by} sort={(col) => setBy(by?.col === col ? (by.down === !!t.columns[col].num ? { col, down: !by.down } : null) : { col, down: !!t.columns[col].num })} chosen={isChosen(c)} />
    </div>
  );
}

function Card({ title, tools, legend, note, children, testid }: { title: string; tools?: ReactNode; legend?: string[]; note?: ReactNode; children: ReactNode; testid?: string }) {
  return (
    <section className="db-card" data-testid={testid}>
      <div className="db-card-head">
        <h3>{title}</h3>
        {tools}
        {legend && (
          <p className="db-legend">
            {legend.map((l, i) => (
              <span key={l}>
                <i style={{ background: SERIES[i] }} />
                {l}
              </span>
            ))}
          </p>
        )}
      </div>
      {children}
      {note && <p className="db-note">{note}</p>}
    </section>
  );
}

const SHOWN = 8;
function FacetCard({ t, d, f, c, onPick }: { t: SnapTable; d: Dash; f: Facet; c: Chosen; onPick: (v: string) => void }) {
  const [all, setAll] = useState(false);
  const bars = barsOf(t, d, f, c);
  const picked = c.values[f.id] ?? [];
  if (f.kind === "years") {
    const old = before(t, f);
    return (
      <Card title={f.title} legend={d.series?.labels} testid={`db-${f.id}`} note={old && `Before ${old.year}: ${nf(old.n)}, not drawn.`}>
        <Years bars={bars} series={d.series?.labels} picked={picked} onPick={onPick} />
      </Card>
    );
  }
  // What is chosen stays in sight, wherever its bar ranks.
  const shown = all ? bars : bars.filter((b, i) => i < SHOWN || picked.includes(b.label));
  return (
    <Card title={f.title} testid={`db-${f.id}`}>
      <Bars bars={shown} chosen={(b) => picked.includes(b.label)} any={picked.length > 0} onPick={(b) => onPick(b.label)} unit={t.title.toLowerCase()} max={Math.max(1, ...bars.map((b) => b.n))} />
      {bars.length > SHOWN && (
        <button type="button" className="db-more" onClick={() => setAll(!all)}>
          {all ? "Show fewer" : `${nf(bars.length - SHOWN)} more`}
        </button>
      )}
    </Card>
  );
}

function Bars({ bars, series, chosen, any, onPick, unit, max }: { bars: Bar[]; series?: string[]; chosen: (b: Bar) => boolean; any: boolean; onPick: (b: Bar) => void; unit: string; max?: number }) {
  const tip = useTooltip();
  const top = max ?? Math.max(1, ...bars.map((b) => b.n));
  if (!bars.length) return <p className="muted small">None among those chosen.</p>;
  return (
    <div className="db-bars" ref={tip.ref} style={{ "--n": `${Math.max(3, nf(top).length)}ch` } as CSSProperties}>
      {bars.map((b) => {
        const parts = series ? (b.parts ?? []) : null;
        return (
          <button
            key={`${b.label}${b.row ?? ""}`}
            type="button"
            className="db-bar"
            aria-pressed={chosen(b)}
            data-dim={(any && !chosen(b)) || undefined}
            onClick={() => onPick(b)}
            {...tip.handlers(
              <>
                <TipRow value={nf(b.n)} label={unit} />
                {parts?.map((v, i) => <TipRow key={series![i]} value={nf(v)} label={series![i]} color={SERIES[i]} />)}
                <div>{b.label}</div>
              </>,
            )}
          >
            <span className="db-name">{b.label}</span>
            <span className="db-track">
              <span className="db-fill" style={{ width: `${(b.n / top) * 100}%` }}>
                {parts ? parts.map((v, i) => v > 0 && <i key={i} style={{ flexGrow: v, background: SERIES[i] }} />) : <i style={{ flexGrow: 1 }} />}
              </span>
            </span>
            <span className="db-n">{nf(b.n)}</span>
          </button>
        );
      })}
      {tip.node}
    </div>
  );
}

function Years({ bars, series, picked, onPick }: { bars: Bar[]; series?: string[]; picked: string[]; onPick: (v: string) => void }) {
  const tip = useTooltip();
  const top = Math.max(1, ...bars.map((b) => b.n));
  const every = Math.ceil(bars.length / 7);
  return (
    <div className="db-years" ref={tip.ref} style={{ gridTemplateColumns: `repeat(${bars.length}, minmax(0, 1fr))` }}>
      {bars.map((b, i) => (
        <button
          key={b.label}
          type="button"
          className="db-year"
          aria-label={`${b.label}: ${nf(b.n)}`}
          aria-pressed={picked.includes(b.label)}
          data-dim={(picked.length > 0 && !picked.includes(b.label)) || undefined}
          onClick={() => onPick(b.label)}
          {...tip.handlers(
            <>
              <TipRow value={nf(b.n)} label={b.label} />
              {series?.map((s, k) => <TipRow key={s} value={nf(b.parts?.[k] ?? 0)} label={s} color={SERIES[k]} />)}
            </>,
          )}
        >
          <span className="db-col">
            {/* The tallest one says its number; the others when pointed at. */}
            {b.n === top && <b>{nf(b.n)}</b>}
            {(series ? (b.parts ?? []) : [b.n]).map((v, k) => v > 0 && <i key={k} style={{ height: `max(3px, ${(v / top) * 100}% - ${(20 * v) / top}px)`, ...(series ? { background: SERIES[k] } : {}) }} />).reverse()}
          </span>
          <small>{(bars.length - 1 - i) % every === 0 ? b.label : ""}</small>
        </button>
      ))}
      {tip.node}
    </div>
  );
}

interface Dot extends MapDot {
  n: number;
}
function Places({ t, rows, c, metric, onSelect }: { t: SnapTable; rows: number[]; c: Chosen; metric?: Metric; onSelect: (row: number) => void }) {
  const col = (l: string) => t.columns.findIndex((x) => x.label === l);
  const look = useMemo(
    (): MapLook<Dot> => ({
      aria: "Map of the institutions of this search",
      size: (p) => p.n,
      unit: metric?.id === "Records" ? ["record", "records"] : ["study", "studies"],
      sized: metric?.id === "Records" ? "records the institution has in the sources" : "registered studies of this search the institution has",
      placed: "Placed by the registry's coordinates (often the city's), or at the institution's city.",
    }),
    [metric],
  );
  const dots = useMemo(() => {
    const [city, country, partner] = [col("City"), Math.max(col("Country"), col("Countries")), col(PARTNER_COLUMN)];
    return t.rows.map((r, i): Dot | null => {
      const g = t.geo?.[i];
      if (!g) return null;
      const p = partner >= 0 ? cellText(r[partner]) : "";
      return { key: String(i), name: cellText(r[0]), city: city >= 0 ? cellText(r[city]) : "", country: country >= 0 ? cellText(r[country]) : "", lat: g[0], lon: g[1], precision: g[2], region: pointRegion({ lat: g[0], lon: g[1] }), partner: p && onPartnerList(p) ? "direct" : "", partnerText: p, n: metric?.of(r) ?? 1 };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the columns are the table's own
  }, [t, metric]);
  const points = useMemo(() => rows.flatMap((i) => dots[i] ?? []), [rows, dots]);
  return (
    <section className="db-card db-map" aria-label="Map" data-testid="db-map">
      <SiteMap look={look} points={points} withoutPlace={rows.length - points.length} total={rows.length} more={0} region="world" given="world" goes={0} selected={c.row >= 0 ? String(c.row) : null} bring={null} onSelect={(k) => onSelect(Number(k))} />
    </section>
  );
}

function Rows({ t, rows, n, more, by, sort, chosen }: { t: SnapTable; rows: number[]; n: number; more: () => void; by: { col: number; down: boolean } | null; sort: (col: number) => void; chosen: boolean }) {
  const kept = t.total > t.rows.length ? ` of the first ${nf(t.rows.length)} kept (${nf(t.total)} in all)` : "";
  return (
    <section className="db-card db-rows">
      <p className="small muted ss-order" data-testid="db-count" aria-live="polite">
        {chosen ? `${nf(rows.length)} of ${nf(t.rows.length)}${t.total > t.rows.length ? ` kept, the first of ${nf(t.total)}` : ""}` : kept ? `The first ${nf(t.rows.length)} of ${nf(t.total)}` : `All ${nf(t.total)}`}
        {by ? "" : `, ${t.order}`}
      </p>
      <div className="table-scroll">
        <table data-testid={`ss-table-${t.id}`}>
          <thead>
            <tr>
              {t.columns.map((c, i) => (
                <th key={c.label} scope="col" className={c.num ? "ss-num" : undefined} aria-sort={by?.col === i ? (by.down ? "descending" : "ascending") : undefined}>
                  <button type="button" className="db-sort" onClick={() => sort(i)}>
                    {c.label}
                    <span aria-hidden="true">{by?.col === i ? (by.down ? "↓" : "↑") : ""}</span>
                  </button>
                  {columnHint(c.label) && (
                    <>
                      {" "}
                      <InfoTip title={c.label} text={columnHint(c.label)} testid="ss-column-i" />
                    </>
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.slice(0, n).map((i) => (
              <tr key={i}>
                {t.rows[i].map((cell, j) => {
                  const said = shownCell(t.columns[j]?.label ?? "", cell);
                  const inner =
                    typeof cell === "object" && cell.href ? (
                      <a href={cell.href} target="_blank" rel="noreferrer">
                        {cell.t}
                      </a>
                    ) : said.title ? (
                      <span className={said.tick ? "ss-tick" : undefined} title={said.title} aria-label={said.title}>
                        {said.t}
                      </span>
                    ) : (
                      said.t
                    );
                  return j === 0 ? (
                    <th key={j} scope="row">
                      {inner}
                    </th>
                  ) : (
                    <td key={j} className={t.columns[j]?.num ? "ss-num" : /^\d{4}(?:-\d\d){1,2}$/.test(said.t) ? "db-date" : undefined}>
                      {inner || <span className="muted">–</span>}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {rows.length === 0 && <p className="muted">No row fits what is chosen.</p>}
      {rows.length > n && (
        <button type="button" className="secondary ss-more" onClick={more} data-testid="ss-more">
          Show {nf(Math.min(MORE, rows.length - n))} more
        </button>
      )}
    </section>
  );
}
