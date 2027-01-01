"use client";

import { useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";
import { TipRow, useTooltip } from "@/components/charts/common";
import { barsOf, before, chosenRows, dashFor, detailOf, inShort, isChosen, listCsv, NOTHING, onPartnerList, ranking, sortedRows, toggled, within, type Bar, type Chosen, type Dash, type Facet, type Metric } from "@/lib/dashboard-model";
import { cellText, columnHint, PARTNER_COLUMN, shownCell, type SearchSnapshot, type SnapTable } from "@/lib/saved-search-model";
import { pointRegion, type MapDot, type MapLook } from "@/lib/site-map-model";
import { InfoTip } from "./Info";
import { Name } from "./Mention";
import { OPEN_LIST, type OpenList } from "./open-list";
import { Figures } from "./SavedHead";
import { SiteMap } from "./SiteMap";

const FIRST = 15;
const MORE = 50;
const nf = (n: number) => n.toLocaleString("en-GB");
/** An entity keeps its colour whatever is chosen. */
const SERIES = ["var(--bc-chart-series-1)", "var(--bc-chart-series-3)", "var(--bc-chart-series-2)"];

/**
 * The results of a saved search as a dashboard (the user's request, 29 December 2026): one list at a time with its map and
 * charts; a click on a bar, a year, a dot or a chip narrows the others and the table under them. Everything was kept when the
 * search was saved: nothing is asked for.
 */
export function Dashboard({ searches, whole }: { searches: SearchSnapshot[]; /** The first search's figures and gaps too: on a saved search they stand in its head. */ whole?: boolean }) {
  /** `n` counts what was asked for, so the same figure asked for again starts afresh, with nothing narrowed. */
  const [at, setAt] = useState<OpenList & { n: number }>({ search: 0, table: searches[0]?.tables[0]?.id ?? "", n: 0 });
  const box = useRef<HTMLDivElement>(null);
  const go = (to: OpenList) => setAt((a) => ({ ...to, n: a.n + 1 }));
  useEffect(() => {
    const open = (e: Event) => {
      const d = (e as CustomEvent<OpenList>).detail;
      go(d);
      // A row brings its own card into view.
      if (d.row === undefined) box.current?.scrollIntoView({ behavior: calm() ? "auto" : "smooth", block: "start" });
    };
    window.addEventListener(OPEN_LIST, open);
    return () => window.removeEventListener(OPEN_LIST, open);
  }, []);
  const s = searches[at.search] ?? searches[0];
  const t = s?.tables.find((x) => x.id === at.table) ?? s?.tables[0];
  // The disease and countries are the same on every page; what else was set belongs to this one.
  const own = (whole || s !== searches[0] ? (s?.settings ?? []) : []).filter((x) => !["Condition", "Searched", "Countries"].includes(x.label) && !/^Any\b|^Observational, Interventional$/.test(x.value));
  if (!s) return null;
  return (
    <div className="db" ref={box}>
      {searches.length > 1 && (
        <div className="db-switch" role="tablist" aria-label="Searches" onKeyDown={arrows}>
          {searches.map((x, i) => (
            <button key={x.where} type="button" role="tab" aria-selected={x === s} tabIndex={x === s ? 0 : -1} onClick={() => go({ search: i, table: x.tables[0]?.id ?? "" })} data-testid={`db-search-${i}`}>
              {x.where}
            </button>
          ))}
        </div>
      )}
      {(whole || s !== searches[0]) && s.figures.length > 1 && <Figures figures={s.figures} tables={s.tables} search={at.search} />}
      {own.length > 0 && <p className="small muted db-own">{own.map((x) => `${x.label}: ${x.value}`).join(" · ")}</p>}
      {(whole || s !== searches[0]) && s.gaps.length > 0 && (
        <div className="issue-warning ss-gaps">
          Not read in full, so numbers may be too low:
          <ul>
            {s.gaps.map((g) => (
              <li key={g}>{g}</li>
            ))}
          </ul>
        </div>
      )}
      {s.tables.length > 1 && (
        <div className="db-tabs" role="tablist" aria-label="Results" onKeyDown={arrows}>
          {s.tables.map((x) => (
            <button key={x.id} type="button" role="tab" id={`ss-tab-${x.id}`} aria-selected={x === t} tabIndex={x === t ? 0 : -1} aria-controls="ss-panel" onClick={() => go({ search: at.search, table: x.id })}>
              {x.title}
            </button>
          ))}
        </div>
      )}
      {t ? <List key={`${at.search}:${t.id}:${at.n}`} s={s} t={t} flag={at.flag} open={at.row} go={(table, row) => go({ search: at.search, table, row })} /> : <p className="card db-none">{s.where === "Disease epidemiology" ? "No official statistic of how common this disease is was found for these countries." : "Nothing was found on this page for this disease and these countries."}</p>}
    </div>
  );
}
const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
/** The arrow keys go from tab to tab. */
function arrows(e: KeyboardEvent<HTMLDivElement>) {
  const d = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
  if (!d) return;
  const tabs = [...e.currentTarget.querySelectorAll<HTMLButtonElement>("[role=tab]")];
  const next = tabs[(tabs.indexOf(document.activeElement as HTMLButtonElement) + d + tabs.length) % tabs.length];
  e.preventDefault();
  next?.focus();
  next?.click();
}

function List({ s, t, flag, open, go }: { s: SearchSnapshot; t: SnapTable; flag?: string; open?: number; go: (table: string, row: number) => void }) {
  const d = useMemo(() => dashFor(t), [t]);
  const [c, setC] = useState<Chosen>(() => (flag && d.flags.some((f) => f.id === flag) ? { ...NOTHING, flags: [flag] } : NOTHING));
  const [row, setRow] = useState(open !== undefined && t.rows[open] ? open : -1);
  const [by, setBy] = useState<{ col: number; down: boolean } | null>(null);
  const [n, setN] = useState(FIRST);
  const [metric, setMetric] = useState(0);
  const card = useRef<HTMLDivElement>(null);
  const change = (next: Chosen) => {
    setC(next);
    setN(FIRST);
  };
  const pick = (i: number) => setRow(row === i ? -1 : i);
  // The card of a chosen row comes into view when it is not.
  useEffect(() => {
    const el = card.current;
    if (row < 0 || !el) return;
    const b = el.getBoundingClientRect();
    if (b.top < 60 || b.top > window.innerHeight * 0.6) el.scrollIntoView({ behavior: calm() ? "auto" : "smooth", block: "start" });
  }, [row]);
  const rows = useMemo(() => sortedRows(t, chosenRows(t, d, c), by), [t, d, c, by]);
  const m = d.metrics[metric];
  const charts = t.rows.length >= 4 && (d.facets.length > 0 || !!m);
  const map = charts && !!t.geo?.some(Boolean);
  const chips = d.facets.flatMap((f) => (c.values[f.id] ?? []).map((v) => ({ key: `${f.id}:${v}`, label: `${f.kind === "years" ? (f.id === "Start" ? "Start" : "Year") : f.title}: ${v}`, off: () => change(toggled(c, f.id, v)) })));
  // The map or the ranking leads, with short charts beside it; the others stand below.
  const lead = map || (!!m && d.facets.length > 0);
  const beside = lead ? d.facets.slice(0, map && d.facets.length > 2 ? 1 : 2) : [];
  const rest = d.facets.slice(beside.length);
  const facet = (f: Facet) => <FacetCard key={f.id} t={t} d={d} f={f} c={c} onPick={(v) => change(toggled(c, f.id, v))} />;
  const leading = m && (
    <Card
      title={d.metrics.length > 1 ? "Leading by" : `Leading by ${within(m.label)}`}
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
      <Bars bars={ranking(t, d, m, c)} series={m.parts?.map((p) => p.label)} chosen={(b) => b.row === row} any={row >= 0} onPick={(b) => pick(b.row!)} unit={m.label.toLowerCase()} />
    </Card>
  );
  const detail = row >= 0 && (
    <div className="db-detail-at" ref={card}>
      <DetailCard key={row} s={s} t={t} row={row} close={() => setRow(-1)} go={go} />
    </div>
  );
  return (
    <div id="ss-panel" role="tabpanel" aria-label={t.title} data-testid="db-panel">
      {(t.rows.length > 5 || (charts && (d.flags.length > 0 || isChosen(c)))) && (
        <div className="db-filter">
          {t.rows.length > 5 && <input type="search" value={c.find} onChange={(e) => change({ ...c, find: e.target.value })} placeholder={`Find in ${t.title.toLowerCase()}`} aria-label={`Find in ${t.title}`} data-testid="db-find" />}
          {d.flags.map((f) => (
            <button key={f.id} type="button" className="db-chip" aria-pressed={c.flags.includes(f.id)} onClick={() => change({ ...c, flags: c.flags.includes(f.id) ? c.flags.filter((x) => x !== f.id) : [...c.flags, f.id] })}>
              {f.label} <span>{nf(chosenRows(t, d, { ...c, flags: [...new Set([...c.flags, f.id])] }).length)}</span>
            </button>
          ))}
          {chips.map((x) => (
            <button key={x.key} type="button" className="db-chip db-on" onClick={x.off} aria-label={`Remove ${x.label}`}>
              <em>{x.label}</em> <span aria-hidden="true">×</span>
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
              {map ? <Places t={t} rows={rows} row={row} metric={d.metrics[0]} onSelect={pick} /> : leading}
              <div className="db-side" data-detail={(map && row >= 0) || undefined}>
                {map && row >= 0 ? (
                  detail
                ) : (
                  <>
                    {map && leading}
                    {beside.map(facet)}
                  </>
                )}
              </div>
            </div>
          )}
          {!lead && leading}
          {rest.map(facet)}
        </div>
      )}
      {!map && detail}
      <Rows s={s} t={t} rows={rows} row={row} n={n} more={() => setN(n + MORE)} by={by} sort={(col) => setBy(by?.col === col ? (by.down === !!t.columns[col].num ? { col, down: !by.down } : null) : { col, down: !!t.columns[col].num })} narrowed={isChosen(c)} onPick={pick} />
    </div>
  );
}

const Out = ({ href, name }: { href: string; name: string }) => (
  <a className="db-out" href={href} target="_blank" rel="noreferrer" aria-label={`Open ${name} at its source`} title="Open at its source">
    <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
      <path d="M6.5 3.5h-3v9h9v-3M9 3.5h3.5V7M12.3 3.7 7.5 8.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  </a>
);

const LISTED = 6;
/** One institution, study or source with what belongs to it: a hospital's studies and papers, a study's hospitals; each leads on. */
function DetailCard({ s, t, row, close, go }: { s: SearchSnapshot; t: SnapTable; row: number; close: () => void; go: (table: string, row: number) => void }) {
  const d = useMemo(() => detailOf(t, row, s.tables), [t, row, s]);
  const [at, setAt] = useState(0);
  const [all, setAll] = useState(false);
  const r = d.related[at];
  return (
    <section className="db-card db-detail" aria-label={d.name} data-testid="db-detail">
      <div className="db-detail-head">
        <h3>
          {d.name} {d.href && <Out href={d.href} name={d.name} />}
        </h3>
        <button type="button" className="db-x" onClick={close} aria-label="Close" data-testid="db-detail-close">
          ×
        </button>
      </div>
      <dl>
        {d.facts.map((f) => (
          <div key={f.label} title={f.title}>
            <dt>{f.label.replace(/^Participants, .*/, "Participants")}</dt>
            <dd>{f.text}</dd>
          </div>
        ))}
      </dl>
      {r && (
        <>
          <div className="db-seg" role="group" aria-label="What belongs to it">
            {d.related.map((x, i) => (
              <button
                key={x.table.id}
                type="button"
                aria-pressed={i === at}
                onClick={() => {
                  setAt(i);
                  setAll(false);
                }}
              >
                {x.table.title} {nf(x.rows.length)}
              </button>
            ))}
          </div>
          <ul className="db-related">
            {r.rows.slice(0, all ? undefined : LISTED).map((i) => {
              const first = r.table.rows[i][0];
              const name = cellText(first);
              return (
                <li key={i}>
                  <span>
                    <Name open={() => go(r.table.id, i)}>{name}</Name>{" "}
                    {typeof first === "object" && first.href && <Out href={first.href} name={name} />}
                  </span>
                  <small>{inShort(r.table, i)}</small>
                </li>
              );
            })}
          </ul>
          {r.rows.length > LISTED && !all && (
            <button type="button" className="db-more" onClick={() => setAll(true)}>
              Show all {nf(r.rows.length)}
            </button>
          )}
        </>
      )}
    </section>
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
function Places({ t, rows, row, metric, onSelect }: { t: SnapTable; rows: number[]; row: number; metric?: Metric; onSelect: (row: number) => void }) {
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
      <SiteMap look={look} points={points} withoutPlace={rows.length - points.length} total={rows.length} more={0} region="world" given="world" goes={0} selected={row >= 0 ? String(row) : null} bring={row >= 0 ? { key: String(row), n: row + 1 } : null} onSelect={(k) => onSelect(Number(k))} />
    </section>
  );
}

function Rows({ s, t, rows, row, n, more, by, sort, narrowed, onPick }: { s: SearchSnapshot; t: SnapTable; rows: number[]; row: number; n: number; more: () => void; by: { col: number; down: boolean } | null; sort: (col: number) => void; narrowed: boolean; onPick: (row: number) => void }) {
  const kept = t.rows.length;
  const save = () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([listCsv(s, t, rows)], { type: "text/csv;charset=utf-8" }));
    a.download = `${s.title} - ${t.title}.csv`.replace(/[\\/:*?"<>|]+/g, " ");
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  };
  return (
    <section className="db-card db-rows">
      <div className="db-rows-head">
        <h3>{t.title}</h3>
        <p className="small muted ss-order" data-testid="db-count" aria-live="polite">
          {narrowed ? `${nf(rows.length)} of ${nf(kept)}` : t.total > kept ? `The first ${nf(kept)} of ${nf(t.total)}` : `All ${nf(t.total)}`}
          {by ? "" : `, ${t.order}`}
          {narrowed && t.total > kept && ` (the first of ${nf(t.total)} are kept here)`}
        </p>
        {rows.length > 0 && (
          <button type="button" className="secondary db-save" onClick={save} data-testid="db-save">
            Download {narrowed ? "these" : "the list"} (Excel)
          </button>
        )}
      </div>
      <div className="table-scroll">
        <table data-testid={`ss-table-${t.id}`}>
          <thead>
            <tr>
              {t.columns.map((c, i) => (
                <th key={c.label} scope="col" data-minor={(i > 0 && !c.email) || undefined} className={c.num ? "ss-num" : undefined} aria-sort={by?.col === i ? (by.down ? "descending" : "ascending") : undefined}>
                  <button type="button" className="db-sort" onClick={() => sort(i)}>
                    {c.label}
                    <span aria-hidden="true">{by?.col === i ? (by.down ? " ↓" : " ↑") : ""}</span>
                  </button>
                  {columnHint(c.label) && <InfoTip title={c.label} text={columnHint(c.label)} testid="ss-column-i" />}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.slice(0, n).map((i) => (
              <tr
                key={i}
                data-on={i === row || undefined}
                onClick={(e) => {
                  // Anywhere in the row that is not a link of its own, and not while text is being marked.
                  if (!(e.target as Element).closest("a, button") && !window.getSelection()?.toString()) onPick(i);
                }}
              >
                {t.rows[i].map((cell, j) => {
                  const said = shownCell(t.columns[j]?.label ?? "", cell);
                  const num = !!t.columns[j]?.num;
                  const inner = said.title ? (
                    <span className={said.tick ? "ss-tick" : undefined} title={said.title} aria-label={said.title}>
                      {said.t}
                    </span>
                  ) : (
                    said.t
                  );
                  return j === 0 ? (
                    <th key={j} scope="row">
                      <Name on={i === row} open={() => onPick(i)}>
                        {inner}
                      </Name>{" "}
                      {typeof cell === "object" && cell.href && <Out href={cell.href} name={cell.t} />}
                    </th>
                  ) : (
                    <td key={j} data-minor={!t.columns[j]?.email || undefined} data-none={!said.t || (num && said.t === "0") || undefined} className={num ? "ss-num" : /^\d{4}(?:-\d\d){1,2}$/.test(said.t) ? "db-date" : undefined}>
                      {inner || "–"}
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
