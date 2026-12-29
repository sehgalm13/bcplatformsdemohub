"use client";

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { createPortal, flushSync } from "react-dom";
import { barsOf, before, dashFor, mentions, NOTHING, onPartnerList, placesOf, ranking, within, type Bar } from "@/lib/dashboard-model";
import type { DiseaseOverviewAnswer } from "@/lib/disease-overview";
import { paperColumns, underName } from "@/lib/paper-model";
import { STATUS_WORDS, type Background } from "@/lib/project-background-model";
import { cellText, PARTNER_COLUMN, shownCell, type SearchSnapshot, type SearchSummary, type SnapTable } from "@/lib/saved-search-model";
import { PaperDisease } from "./DiseasePanel";

export interface Paper {
  title: string;
  customer: string;
  /** "Searched on 29 December 2026", and the version when there are several. */
  searched: string;
  headline: string;
  searches: SearchSnapshot[];
  overview: DiseaseOverviewAnswer | null;
  background: Background | null;
  /** Shown only while there is no background. */
  summary: SearchSummary | null;
  comments: { id: string; body: string; by: string }[];
  /** The small print at the end. */
  notes: string[];
  about: string[];
  /** The name the browser gives the file. */
  file: string;
}

const nf = (n: number) => n.toLocaleString("en-GB");
const SERIES = ["var(--bc-chart-series-1)", "var(--bc-chart-series-3)", "var(--bc-chart-series-2)"];
const PREPARE = "bc-print-saved-search";
const key = (search: number, t: SnapTable) => `${search}:${t.id}`;
type Maps = Record<string, { png: string; placed: number; unit: string }>;

/** Asks for the print window once everything is drawn. */
export const PrintPage = () => (
  <button type="button" className="secondary" onClick={() => window.dispatchEvent(new Event(PREPARE))} data-testid="sv-print">
    Save as PDF
  </button>
);

/**
 * The whole saved search as a document for paper (the user's request, 29 December 2026: "shows all the contents and is formatted
 * perfectly with nothing flowing out of the tables"): not the screen's page squeezed onto A4 but one made for it, with every list
 * in full, every table of the treatments, the papers behind the overview and the search run beside. It is there only while
 * printing, by the button or by Ctrl+P, and stands outside the page, so that no style of the screen reaches it.
 */
export function PaperCopy({ paper }: { paper: Paper }) {
  const [on, setOn] = useState(false);
  const [maps, setMaps] = useState<Maps>({});
  const drawn = useRef<Promise<Maps> | null>(null);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // The maps take a moment, so they are drawn once, when the page has nothing else to do.
    const draw = () =>
      (drawn.current ??= (async () => {
        const out: Maps = {};
        const m = await import("./map-picture").catch(() => null);
        for (const [i, s] of paper.searches.entries())
          for (const t of s.tables) {
            const map = t.geo ? await m?.mapPicture(t).catch(() => null) : null;
            if (map) out[key(i, t)] = map;
          }
        setMaps(out);
        return out;
      })());
    const idle = "requestIdleCallback" in window ? window.requestIdleCallback(() => void draw(), { timeout: 8000 }) : 0;
    const title = document.title;
    const show = () => {
      document.title = paper.file;
      flushSync(() => setOn(true));
    };
    const hide = () => {
      document.title = title;
      setOn(false);
    };
    const print = async () => {
      await draw();
      show();
      await Promise.all([document.fonts?.ready, ...[...(root.current?.querySelectorAll("img") ?? [])].map((x) => x.decode().catch(() => null))]);
      window.print();
    };
    window.addEventListener(PREPARE, print);
    window.addEventListener("beforeprint", show);
    window.addEventListener("afterprint", hide);
    return () => {
      if (idle) window.cancelIdleCallback(idle);
      window.removeEventListener(PREPARE, print);
      window.removeEventListener("beforeprint", show);
      window.removeEventListener("afterprint", hide);
    };
  }, [paper]);
  return on ? createPortal(<Copy p={paper} maps={maps} root={root} />, document.body) : null;
}

function Copy({ p, maps, root }: { p: Paper; maps: Maps; root: React.RefObject<HTMLDivElement | null> }) {
  const [first, ...beside] = p.searches;
  const settings = first.settings.filter((s) => s.label !== "Condition");
  const parts = [
    ...(p.comments.length ? [["paper-comments", "Comments"]] : []),
    ...(p.overview ? [["paper-disease", "Disease overview"]] : []),
    ...(p.background ? [["paper-background", "Project background"]] : p.summary ? [["paper-background", "Summary"]] : []),
    ...p.searches.flatMap((s, i) => s.tables.map((t) => [`paper-${i}-${t.id}`, i ? `${t.title} (${s.where.toLowerCase()})` : t.title])),
  ];
  return (
    <div className="paper" ref={root} data-testid="paper">
      <header className="pp-head">
        {/* eslint-disable-next-line @next/next/no-img-element -- a small file of the hub itself, printed as it is */}
        <img src="/brand/bc-platforms-logo-white.png" alt="BC Platforms" />
        <h1>{p.title}</h1>
        <p>
          For <strong>{p.customer}</strong> | {p.searched}
        </p>
      </header>
      {p.headline && <p className="pp-answer">{p.headline}</p>}
      <p className="pp-asked">
        {settings.map((s) => (
          <span key={s.label}>
            {s.label}: <strong>{s.value}</strong>
          </span>
        ))}
      </p>
      <Tiles s={first} />
      <nav className="pp-parts" aria-label="In this document">
        <strong>In this document</strong>
        {parts.map(([id, label]) => (
          <a key={id} href={`#${id}`}>
            {label}
          </a>
        ))}
      </nav>
      {p.comments.length > 0 && (
        <section id="paper-comments">
          <h2>Comments</h2>
          {p.comments.map((c) => (
            <div key={c.id} className="pp-comment">
              <p>{c.body}</p>
              <small>{c.by}</small>
            </div>
          ))}
        </section>
      )}
      {p.overview && (
        <section id="paper-disease">
          <PaperDisease a={p.overview} />
        </section>
      )}
      {p.background ? <Project b={p.background} p={p} /> : p.summary && <Summary s={p.summary} />}
      <Results s={first} at={0} maps={maps} title="Results" afresh={!!(p.overview || p.background || p.summary)} />
      {beside.map((s, i) => (
        <Results key={s.where} s={s} at={i + 1} maps={maps} afresh title={`Also searched: ${s.where.charAt(0).toLowerCase()}${s.where.slice(1)}`} tiles />
      ))}
      <footer className="pp-about">
        <h2>About this document</h2>
        <ul>
          {p.notes.map((n) => (
            <li key={n}>{n}</li>
          ))}
        </ul>
        {p.about.map((n) => (
          <p key={n}>{n}</p>
        ))}
      </footer>
    </div>
  );
}

const Tiles = ({ s }: { s: SearchSnapshot }) => (
  <ul className="pp-tiles" style={{ "--cols": s.figures.length > 7 ? Math.ceil(s.figures.length / 2) : Math.max(4, s.figures.length) } as CSSProperties}>
    {s.figures.map((f) => {
      const [n, ...more] = f.value.split(" ");
      return (
        <li key={f.label}>
          <strong>{n}</strong>
          {more.length > 0 && <small> {more.join(" ")}</small>}
          <span>{f.label}</span>
        </li>
      );
    })}
  </ul>
);

const Out = ({ href, children }: { href?: string; children: ReactNode }) => (href ? <a href={href}>{children}</a> : <>{children}</>);

function Project({ b, p }: { b: Background; p: Paper }) {
  const places = placesOf(p.searches);
  const linked = (t: string) =>
    mentions(t, places).map((x, i) => {
      const cell = x.to && p.searches[x.to.search]?.tables.find((y) => y.id === x.to!.table)?.rows[x.to.row]?.[0];
      return (
        <Out key={i} href={typeof cell === "object" ? cell.href : undefined}>
          {x.text}
        </Out>
      );
    });
  const told = p.overview?.text.state === "ready";
  return (
    <section id="paper-background">
      <h2>Project background</h2>
      {!told && b.disease.length > 0 && <p>{b.disease.join(" ")}</p>}
      <div className="pp-want">
        <h3>What {p.customer} wants</h3>
        <p>{b.customer.length ? b.customer.join(" ") : b.needs.length ? "Each point stands below." : "The comments do not say yet what is wanted."}</p>
      </div>
      {b.needs.map((n, i) => (
        <div key={n.need} className="pp-need">
          <h3>
            <span>
              {b.needs.length > 1 && `${i + 1}. `}
              {n.need}
            </span>
            <em data-status={n.status}>{STATUS_WORDS[n.status]}</em>
          </h3>
          {n.found.length > 0 && (
            <ul>
              {n.found.map((t) => (
                <li key={t}>{linked(t)}</li>
              ))}
            </ul>
          )}
          {n.open && (
            <p className="pp-open">
              <strong>What stays open:</strong> {n.open}
            </p>
          )}
        </div>
      ))}
      {b.research.length > 0 && (
        <>
          <h3 className="pp-sub">What our research shows{b.needs.length > 0 && " beyond that"}</h3>
          <div className="pp-research">
            {b.research.map((r) => (
              <div key={r.heading}>
                <h4>{r.heading}</h4>
                {r.points.map((t) => (
                  <p key={t}>{linked(t)}</p>
                ))}
              </div>
            ))}
          </div>
        </>
      )}
      {b.clarify.length > 0 && (
        <div className="pp-clarify">
          <h3>To settle with {p.customer}</h3>
          <ol>
            {b.clarify.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ol>
        </div>
      )}
    </section>
  );
}

const Summary = ({ s }: { s: SearchSummary }) => (
  <section id="paper-background">
    <h2>Summary</h2>
    {s.overview && <p>{s.overview}</p>}
    {s.sections.map((x) => (
      <div key={x.heading} className="pp-need">
        <h3>{x.heading}</h3>
        <ul>
          {x.points.map((t) => (
            <li key={t}>{t}</li>
          ))}
        </ul>
      </div>
    ))}
  </section>
);

function Results({ s, at, maps, title, tiles, afresh }: { s: SearchSnapshot; at: number; maps: Maps; title: string; tiles?: true; /** On a page of its own: much stands before it. */ afresh: boolean }) {
  return (
    <section className="pp-results">
      <h2 data-afresh={afresh || undefined}>{title}</h2>
      {s.gaps.length > 0 && (
        <p className="pp-gaps">
          <strong>Numbers may be too low:</strong> {s.gaps.join(" ")}
        </p>
      )}
      {tiles && <Tiles s={s} />}
      {s.tables.length === 0 && <p>This search found nothing.</p>}
      {s.tables.map((t) => (
        <List key={t.id} t={t} id={`paper-${at}-${t.id}`} map={maps[key(at, t)]} />
      ))}
    </section>
  );
}

const LEADING = 8;
function List({ t, id, map }: { t: SnapTable; id: string; map?: Maps[string] }) {
  const d = dashFor(t);
  const charts = t.rows.length >= 4;
  const m = charts ? d.metrics[0] : undefined;
  if (!t.rows.length)
    return (
      <div className="pp-list" id={id}>
        <div className="pp-list-head">
          <h3>{t.title}</h3>
          <p>None found.</p>
        </div>
      </div>
    );
  const { cols, under, beside } = paperColumns(t);
  const partner = t.columns.findIndex((c) => c.label === PARTNER_COLUMN);
  const ours = partner >= 0 && t.rows.some((r) => onPartnerList(cellText(r[partner] ?? "")));
  return (
    <div className="pp-list" id={id}>
      <div className="pp-list-head">
        <h3>{t.title}</h3>
        <p>
          {t.total > t.rows.length ? `The first ${nf(t.rows.length)} of ${nf(t.total)}` : `All ${nf(t.total)}`}, {t.order}
        </p>
      </div>
      {charts && map && (
        <figure className="pp-map">
          {/* eslint-disable-next-line @next/next/no-img-element -- drawn in this window a moment ago */}
          <img src={map.png} alt={`Map: ${t.title}`} />
          <figcaption>
            {ours && (
              <span>
                <i style={{ background: "var(--bc-color-partner)" }} /> On BC Platforms&apos; partner lists
              </span>
            )}
            <span>
              {nf(map.placed)} of {nf(t.total)} on the map. A larger dot has more {map.unit}.
            </span>
          </figcaption>
        </figure>
      )}
      {charts && (m || d.facets.length > 0) && (
        <div className="pp-charts">
          {m && (
            <Chart title={`Leading by ${within(m.label)}`} legend={m.parts?.map((x) => x.label)}>
              <Bars bars={ranking(t, d, m, NOTHING, LEADING)} split={!!m.parts} />
            </Chart>
          )}
          {d.facets.map((f) => {
            const all = barsOf(t, d, f, NOTHING);
            const old = f.kind === "years" ? before(t, f) : null;
            return f.kind === "years" ? (
              <Chart key={f.id} title={f.title} legend={d.series?.labels} wide={all.length > 13} note={old ? `Before ${old.year}: ${nf(old.n)}, not drawn.` : ""}>
                <Years bars={all} split={!!d.series} />
              </Chart>
            ) : (
              <Chart key={f.id} title={f.title} note={all.length > LEADING ? `and ${nf(all.length - LEADING)} more` : ""}>
                <Bars bars={all.slice(0, LEADING)} />
              </Chart>
            );
          })}
        </div>
      )}
      <table data-testid={`pp-table-${id}`} data-numbers={cols.every((j) => t.columns[j].num || j === partner) || undefined}>
        <thead>
          <tr>
            <th scope="col">{t.columns[0].label}</th>
            {cols.map((j) => (
              <th key={j} scope="col" data-num={t.columns[j].num || undefined} data-partner={j === partner || undefined}>
                {/* "Real-world" and "2022-2026" stay whole. */}
                {t.columns[j].label.replace(/-/g, "\u2011")}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {t.rows.map((r, i) => {
            const name = r[0];
            const more = underName(t, i, under);
            return (
              <tr key={i}>
                <th scope="row">
                  <Out href={typeof name === "object" ? name.href : undefined}>{cellText(name) || "–"}</Out>{" "}
                  {more.plain && <small data-beside={beside || undefined}>{more.plain}</small>}
                  {more.more.map((x) => (
                    <small key={x.label}>
                      {x.label}: {x.text}
                    </small>
                  ))}
                </th>
                {cols.map((j) => {
                  const said = shownCell(t.columns[j].label, r[j] ?? "");
                  return (
                    <td key={j} data-num={t.columns[j].num || undefined} data-tick={said.tick || undefined} data-partner={j === partner || undefined} data-whole={/^\d{4}(?:-\d\d){1,2}$/.test(said.t) || said.t.length <= (cols.length <= 5 ? 14 : 8) || undefined}>
                      {said.t || "–"}
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

const Chart = ({ title, legend, wide, note, children }: { title: string; legend?: string[]; wide?: boolean; note?: string; children: ReactNode }) => (
  <figure className="pp-chart" data-wide={wide || undefined}>
    <figcaption>
      <strong>{title}</strong>
      {legend?.map((l, i) => (
        <span key={l}>
          <i style={{ background: SERIES[i] }} /> {l}
        </span>
      ))}
    </figcaption>
    {children}
    {note && <small>{note}</small>}
  </figure>
);

function Bars({ bars, split }: { bars: Bar[]; split?: boolean }) {
  const top = Math.max(1, ...bars.map((b) => b.n));
  return (
    <div className="pp-bars">
      {bars.map((b) => (
        <div key={`${b.label}${b.row ?? ""}`}>
          <span>{b.label}</span>
          <span className="pp-track">
            <span style={{ width: `${(b.n / top) * 100}%` }}>{split && b.parts ? b.parts.map((v, i) => v > 0 && <i key={i} style={{ flexGrow: v, background: SERIES[i] }} />) : <i style={{ flexGrow: 1 }} />}</span>
          </span>
          <b>{nf(b.n)}</b>
        </div>
      ))}
    </div>
  );
}

function Years({ bars, split }: { bars: Bar[]; split: boolean }) {
  const top = Math.max(1, ...bars.map((b) => b.n));
  return (
    <div className="pp-years">
      {bars.map((b) => (
        <div key={b.label}>
          <div>
            {b.n > 0 && <b>{nf(b.n)}</b>}
            {(split && b.parts ? b.parts : [b.n]).map((v, k) => v > 0 && <i key={k} style={{ height: `${(v / top) * 24}mm`, ...(split ? { background: SERIES[k] } : {}) }} />).reverse()}
          </div>
          <small>{b.label}</small>
        </div>
      ))}
    </div>
  );
}
