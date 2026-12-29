import tokens from "../../../../packages/tokens/tokens.json";
import { barsOf, dashFor, mentions, NOTHING, onPartnerList, placesOf, ranking, type Bar, type Dash } from "./dashboard-model";
import { CLINICAL_HEADINGS, forIt } from "./disease-overview-model";
import { escapeHtml as esc, longDate, LOGO_CID } from "./leave-behind-email";
import { STATUS_WORDS, type NeedStatus } from "./project-background-model";
import { cellText, nf, PARTNER_COLUMN, shownCell, type Cell, type Pair, type SearchSnapshot, type SnapTable } from "./saved-search-model";
import type { SearchEmailInput } from "./saved-search-email";
import { practiceNames, pipelineNames } from "./treatments-model";

/**
 * The saved search page as an email (the user's request, 29 December 2026: "super premium ... embed the entire saved search view
 * inside the email"): the page's own parts in its order, drawn with what every mail app keeps when it is pasted: tables, background
 * colours and inline styles, each text style on a span as well. No script, so nothing can be clicked to filter: the button and the
 * links under the lists open the live page. Charts are table cells with a width or a height, so they show where pictures are
 * blocked; only the logo and the map are pictures, and both travel inside the email (`cid:`). Pure; unit-tested.
 */

export const MAP_CID = "bc-search-map";
export const MAP_FILE = "map.png";
/** The width of a picture in the email (pixels); it is drawn at twice that. */
export const PICTURE_W = 718;

/** How much of the lists and charts is in the email: Gmail hides the end of a long one. */
export interface Level {
  /** Rows of the first list, of the second, of every other. */
  rows: [number, number, number];
  /** Rows of the lists of the search run beside; 0: its figures only. */
  beside: number;
  /** Bar charts of each of the first three lists, beside its years. */
  charts: number;
  clinical: boolean;
}
export const LEVELS: Level[] = [
  { rows: [12, 8, 6], beside: 5, charts: 3, clinical: true },
  { rows: [10, 6, 4], beside: 3, charts: 2, clinical: true },
  { rows: [8, 5, 3], beside: 3, charts: 1, clinical: true },
  { rows: [7, 4, 3], beside: 2, charts: 1, clinical: true },
  { rows: [5, 3, 2], beside: 1, charts: 1, clinical: true },
  { rows: [5, 3, 2], beside: 0, charts: 1, clinical: true },
  { rows: [5, 3, 2], beside: 0, charts: 1, clinical: false },
  { rows: [3, 2, 1], beside: 0, charts: 0, clinical: false },
];
export const rowsOf = (l: Level, i: number) => l.rows[Math.min(i, 2)];

const C = tokens.color;
const CHART = tokens.chart;
/** The brand's font and the first that every computer has. In the email hundreds of times, so in as few letters as it takes. */
const FONT = tokens.font.sans.split(", ").map((x) => x.replace(/"/g, "")).filter((x) => !/Variable|Helvetica|sans/.test(x)).join(",");
/** A colour `share` strong on white (an email cannot mix colours itself). */
const tint = (hex: string, share: number) => `#${[1, 3, 5].map((i) => Math.round(parseInt(hex.slice(i, i + 2), 16) * share + 255 * (1 - share)).toString(16).padStart(2, "0")).join("")}`;
const BAR = tint(C.brand, 0.72);
const SERIES: Record<string, string> = { Interventional: CHART["series-1"], Observational: CHART["series-3"] };
const LINE = C["border-soft"];

/** A long title is cut in the email only; the link has it whole. */
export const cut = (s: string, n = 120) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);
const f = (size: number, color: string = C.ink, weight = 400) => `font-family:${FONT};font-size:${size}px;${weight === 400 ? "" : `font-weight:${weight};`}color:${color}`;
const sp = (style: string, inner: string) => `<span style="${style}">${inner}</span>`;
/** The font stands on the span: mail editors reset a paragraph's own when it is pasted (Outlook did). */
const p = (inner: string, style = f(13), margin = "0 0 12px", line = 1.5) => `<p style="margin:${margin};line-height:${line}">${sp(style, inner)}</p>`;
/** A table's cell keeps its font, so there it is said once. */
const cell = (size: number, color: string = C.ink, weight = 400) => `font:${weight === 400 ? "" : `${weight} `}${size}px/1.4 ${FONT};color:${color}`;
const T = 'role="presentation" cellpadding="0" cellspacing="0" border="0"';
const BARE = 'cellpadding="0" cellspacing="0" width="100%"';
const h = (level: 2 | 3, text: string, margin: string) => `<h${level} style="margin:${margin};line-height:1.35;${f(level === 2 ? 16 : 14, C.ink, 700)}">${sp(f(level === 2 ? 16 : 14, C.ink, 700), text)}</h${level}>`;
const SMALL = f(12, C.muted);
const ul = (items: string[], size = 13) => `<ul style="margin:0 0 4px;padding:0 0 0 20px">${items.map((x) => `<li style="margin:0 0 7px;line-height:1.5">${sp(f(size), x)}</li>`).join("")}</ul>`;
const space = (n: number) => `<div style="font-size:1px;line-height:${n}px">&nbsp;</div>`;
const gap = (n: number) => `<tr><td height="${n}" style="height:${n}px;font-size:1px;line-height:${n}px;">&nbsp;</td></tr>`;
/** A white card on the pale ground. */
const card = (inner: string, look = `background:${C.paper};border:1px solid ${LINE};`, bg = C.paper) => `<tr><td bgcolor="${bg}" style="${look}border-radius:14px;padding:18px 20px 16px;">${inner}</td></tr>${gap(14)}`;
const cardHead = (title: string, sub = "") => h(2, esc(title), sub ? "0 0 2px" : "0 0 12px") + (sub ? p(esc(sub), SMALL, "0 0 14px") : "");
/** Cells side by side, `n` in a row, with room between them. */
const grid = (cells: string[], n: number, room: number, look = "") => {
  const w = Math.floor((100 - (n - 1) * room) / n);
  if (n === 1 && !look) return cells.join("");
  const rows: string[] = [];
  for (let i = 0; i < cells.length; i += n) {
    const row = Array.from({ length: n }, (_, k) => cells[i + k]);
    rows.push(`<tr>${row.map((c, k) => `${k ? `<td width="${room}%" style="font-size:1px;">&nbsp;</td>` : ""}<td width="${w}%" valign="top"${c !== undefined && look ? ` ${look}` : ""}>${c ?? "&nbsp;"}</td>`).join("")}</tr>`);
  }
  return `<table ${T} width="100%" style="border-collapse:separate;">${rows.join(gap(12))}</table>`;
};
const button = (href: string, text: string, bg: string, color: string) => {
  const style = `${f(13, color, 700)};`;
  return `<table ${T}><tr><td bgcolor="${bg}" style="background:${bg};border-radius:9px;"><a href="${esc(href)}" target="_blank" style="display:inline-block;padding:9px 18px;text-decoration:none;${style}">${sp(`${style}text-decoration:none;`, esc(text))}</a></td></tr></table>`;
};
const a = (href: string, inner: string) => `<a href="${esc(href)}" style="color:${C.brand}">${inner}</a>`;

// ---------- figures ----------

/** "4 (and 48 weaker)": the number large, the rest small. */
const figures = (list: Pair[], big: boolean) =>
  grid(
    list.map((x) => {
      const [n, ...more] = x.value.split(" ");
      const num = f(big ? 20 : 16, n === "0" ? C.muted : C.brand, 700);
      return `${sp(num, esc(n))}${more.length ? sp(f(12, C.muted), ` ${esc(more.join(" "))}`) : ""}<br>${sp(SMALL, esc(x.label))}`;
    }),
    3,
    2,
    `bgcolor="${big ? C.paper : C["brand-50"]}" style="${big ? `background:${C.paper};border:1px solid ${LINE};` : `background:${C["brand-50"]};`}border-radius:12px;padding:${big ? "13px 14px" : "10px 12px"};"`,
  );

// ---------- charts ----------

const legend = (labels: string[]) => p(labels.map((l) => `${sp(`color:${SERIES[l] ?? BAR};`, "&#9632;")} ${esc(l)}`).join(" &nbsp; "), f(12, C.muted), "0 0 4px");
const chartHead = (title: string, labels?: string[]) => h(3, esc(title), "0 0 6px") + (labels ? legend(labels) : "");
/** One bar, its parts by type where there are some, as long as its share of the longest. */
function bar(b: Bar, max: number, height: number, labels?: string[]): string {
  const parts = (labels && b.parts ? b.parts.map((n, k) => ({ n, color: SERIES[labels[k]] ?? BAR })) : [{ n: b.n, color: BAR }]).filter((x) => x.n > 0);
  const sum = parts.reduce((t, x) => t + x.n, 0);
  const line = `height="${height}" style="font-size:1px;line-height:${height}px">&nbsp;`;
  return `<table cellpadding="0" cellspacing="0" width="${Math.max(1, Math.round((b.n / max) * 100))}%"><tr>${parts.map((x) => `<td${parts.length > 1 ? ` width="${Math.round((x.n / sum) * 100)}%"` : ""} bgcolor="${x.color}" ${line}</td>`).join("")}</tr></table>`;
}
/** Names with a bar under each: room for the name at any width. */
function bars(title: string, list: Bar[], left: number): string {
  const max = Math.max(1, ...list.map((b) => b.n));
  const rows = list.map((b) => `<tr><td style="padding:6px 8px 3px 0;${cell(13)}">${esc(cut(b.label, 44))}</td><td align="right" valign="bottom" style="padding:6px 0 3px;${cell(13, C.ink, 700)}">${nf(b.n)}</td></tr><tr><td colspan="2" align="left">${bar(b, max, 7)}</td></tr>`);
  return `${chartHead(title)}<table ${BARE}>${rows.join("")}</table>${left > 0 ? p(`${nf(left)} more`, f(12, C.muted), "6px 0 0") : ""}`;
}
const YEARS = 12;
const TALL = 96;
/** The latest years as columns, by type where the list has one. */
function years(title: string, all: Bar[], labels?: string[]): string {
  const list = all.slice(-YEARS);
  const max = Math.max(1, ...list.map((b) => b.n));
  const block = (n: number, color: string) => (n > 0 ? `<tr><td height="${Math.max(2, Math.round((n / max) * TALL))}" bgcolor="${color}" style="font-size:1px;line-height:1px">&nbsp;</td></tr>` : "");
  const col = (b: Bar) => `<td valign="bottom" align="center" style="padding:0 2px;${cell(11, C.ink, 700)}">${b.n ? nf(b.n) : ""}<table ${BARE}>${labels && b.parts ? [...b.parts.keys()].reverse().map((i) => block(b.parts![i], SERIES[labels[i]] ?? BAR)).join("") : block(b.n, BAR)}</table></td>`;
  const w = Math.floor(100 / list.length);
  return `${chartHead(title, labels)}<table ${T} width="100%"><tr>${list.map(col).join("")}</tr><tr>${list.map((b) => `<td width="${w}%" align="center" style="padding-top:3px;${cell(11, C.muted)}">${list.length > 8 ? `&#39;${b.label.slice(2)}` : b.label}</td>`).join("")}</tr></table>${all.slice(0, -YEARS).some((b) => b.n) ? p(`The latest ${YEARS} years`, f(12, C.muted), "4px 0 0") : ""}`;
}
/** The charts of a list, as on the page: the years, and the columns whose values repeat. Who leads is told by the bars in the list itself. */
function charts(t: SnapTable, d: Dash, most: number): string[] {
  if (t.rows.length < 4) return [];
  const TOP = 6;
  const out: string[] = [];
  let facets = 0;
  for (const x of d.facets) {
    const list = barsOf(t, d, x, NOTHING);
    if (x.kind === "years") out.push(years(x.title, list, d.series?.labels));
    else if (facets++ < most) out.push(bars(x.title, list.slice(0, TOP), list.length - TOP));
  }
  return out;
}

// ---------- lists ----------

/** What stands under a row's name rather than in a column of its own: narrow enough for a phone. */
const UNDER = ["City", "Country", "Countries", "Type", "Study type", "Lead sponsor", "Journal", "Holder", "Biobank", "Match", "Matches the condition"];

function table(t: SnapTable, n: number, d: Dash): string {
  const all = t.columns.map((c, j) => ({ ...c, j }));
  const under = all.filter((c) => c.j > 0 && UNDER.includes(c.label) && (c.email || c.label === "City"));
  const cols = all.filter((c) => c.email && !under.includes(c));
  // Rows in the order of a number carry it as a bar: the chart of who leads and the list are one.
  const m = d.metrics.find((x) => t.order === `most ${x.label.toLowerCase()} first`);
  const top = m && t.rows.length >= 4 ? new Map(ranking(t, d, m, NOTHING, t.rows.length).map((b) => [b.row, b])) : null;
  const max = top ? Math.max(1, ...[...top.values()].map((b) => b.n)) : 1;
  const labels = m?.parts?.map((x) => x.label);
  const at = (num?: true) => (num ? ' align="right"' : "");
  const pad = (k: number) => (k ? "9px 0 9px 12px" : "9px 0");
  const date = (c: string | number | Cell) => (/^\d{4}-\d{2}/.test(cellText(c)) ? "white-space:nowrap;" : "");
  const name = (r: SnapTable["rows"][number], i: number) => {
    const c = r[0];
    const text = esc(cut(cellText(c), 120) || "–");
    const more = under.map((x) => cut(shownCell(x.label, r[x.j] ?? "").t, 70)).filter(Boolean).join(" · ");
    const b = top?.get(i);
    return `${typeof c === "object" && c.href ? a(c.href, text) : text}${more ? `<br>${sp(`${f(12, C.muted)};font-weight:400`, esc(more))}` : ""}${b ? `${space(4)}${bar(b, max, 5, labels)}` : ""}`;
  };
  return `${top && labels ? legend(labels) : ""}<table ${BARE} style="border-collapse:collapse"><tr>${cols
    .map((c, k) => `<th${c.num ? ' align="right"' : ' align="left"'} valign="bottom" style="padding:${pad(k)};border-bottom:2px solid ${C["brand-200"]};${cell(12, C["brand-700"], 700)}">${esc(c.label)}</th>`)
    .join("")}</tr>${t.rows
    .slice(0, n)
    .map(
      (r, i) =>
        `<tr>${cols
          .map((c, k) => {
            const said = shownCell(c.label, r[c.j] ?? "");
            const look = k === 0 ? cell(13, C.ink, 600) : cell(13, said.tick ? C.partner : !said.t || said.t === "0" ? C.muted : C.ink);
            return `<td${at(c.num)} valign="top" style="padding:${pad(k)};border-bottom:1px solid ${LINE};${date(r[c.j] ?? "")}${look}">${k === 0 ? name(r, i) : esc(cut(said.t, 70) || "–")}</td>`;
          })
          .join("")}</tr>`,
    )
    .join("")}</table>`;
}
export const shown = (t: SnapTable, n: number) => (t.total > n ? `First ${n} of ${nf(t.total)}, ${t.order}` : `All ${nf(t.total)}, ${t.order}`);

function listCard(t: SnapTable, n: number, most: number, url: string): string {
  const d = dashFor(t);
  // A list that stands here whole needs no charts, and charts stand in pairs.
  const all = t.total > n ? charts(t, d, most) : [];
  const drawn = all.length > 1 ? all.slice(0, all.length - (all.length % 2)) : all;
  const side = drawn.length ? `${grid(drawn, Math.min(2, drawn.length), 5)}${space(18)}` : "";
  return card(`${cardHead(t.title, `${shown(t, n)}.`)}${side}${table(t, n, d)}${t.total > n ? p(a(url, `See all ${nf(t.total)} in the live version`), f(13, C.brand, 700), "14px 0 0") : ""}`);
}

// ---------- the disease ----------

function disease(i: SearchEmailInput, clinical: boolean): string {
  const o = i.overview;
  const text = o?.text.state === "ready" ? o.text.data : null;
  const m = o?.medicines.state === "ready" ? o.medicines.data : null;
  const care = o?.care?.state === "ready" ? o.care.data : null;
  const failed = !!m && !!(m.eu.failed || m.us.failed);
  const tile = (n: number, label: string, sub: string, names: string[]) =>
    `<tr><td width="32%" valign="top" bgcolor="${C["brand-50"]}" style="padding:12px 14px;border-bottom:3px solid ${C.paper};line-height:1.4">${sp(f(20, C.brand, 700), nf(n))} ${sp(f(12, C.ink, 700), esc(label))}${sub ? `<br>${sp(f(12, C.muted), esc(sub))}` : ""}</td><td valign="top" bgcolor="${C["brand-50"]}" style="padding:15px 14px 12px 4px;border-bottom:3px solid ${C.paper};line-height:1.5">${sp(f(13), esc(names.join(" · ")))}</td></tr>`;
  const counted = m ? [m.eu.failed ? "EMA's list could not be read" : `${m.treats.filter((x) => forIt(x.eu)).length} in the EU (EMA)`, m.us.failed ? "FDA's list could not be read" : `${m.treats.filter((x) => forIt(x.us)).length} in the US (FDA)`].join(", ") : "";
  const practice = care ? practiceNames(care) : [];
  const developing = care ? pipelineNames(care) : [];
  const tiles = [
    ...(m && (m.treats.length || failed || text || care) ? [tile(m.treats.length, m.sorted ? "approved for it" : "medicines whose official indication names it", m.treats.length || failed ? counted : "", m.treats.length ? m.treats.map((x) => x.name) : failed ? [] : ["None on EMA's or the FDA's list"])] : []),
    ...(practice.length ? [tile(practice.length, m?.treats.length ? "also used in practice" : "used in practice", "", practice)] : []),
    ...(developing.length ? [tile(developing.length, "in development", "", developing)] : []),
  ];
  if (!text && !tiles.length) return "";
  const from = [text && "written by Claude (AI) from reviews and guidelines in PubMed", m && "approved medicines from EMA's and FDA's own lists", (practice.length || developing.length) && "other treatments found by Claude in papers, on ClinicalTrials.gov and on web pages"].filter(Boolean).join("; ");
  const label = (t: string) => p(esc(t), f(13, C.brand, 700), "0 0 4px");
  return card(
    [
      cardHead("Disease overview"),
      text ? `${clinical ? label("In plain language") : ""}${p(esc(text.plain.map((x) => x.text).join(" ")), f(14), "0 0 16px")}` : "",
      text && clinical && text.clinical.length
        ? `${label("Clinical summary")}<table ${T} width="100%">${[...text.clinical]
            .sort((x, y) => CLINICAL_HEADINGS.indexOf(x.heading as never) - CLINICAL_HEADINGS.indexOf(y.heading as never))
            .map((x) => `<tr><td width="24%" valign="top" style="padding:7px 14px 7px 0;border-top:1px solid ${LINE};${cell(13, C.muted, 600)}">${esc(x.heading)}</td><td valign="top" style="padding:7px 0;border-top:1px solid ${LINE};font:13px/1.5 ${FONT};color:${C.ink}">${esc(x.points.map((y) => y.text).join(" "))}</td></tr>`)
            .join("")}</table>${space(16)}`
        : "",
      tiles.length ? `${label("Treatments")}<table ${BARE}>${tiles.join("")}</table>` : "",
      p(esc(`For orientation, not medical advice: ${from}. The sources of every sentence are in the live version.`), f(12, C.muted), "14px 0 0"),
    ].join(""),
  );
}

// ---------- the project background ----------

/** Two beside each other; the last of an odd number has the whole width. */
function research(cells: string[]): string {
  const look = `style="border:1px solid ${LINE};border-radius:12px;padding:13px 14px 7px;"`;
  const even = cells.length - (cells.length % 2);
  return [even ? grid(cells.slice(0, even), 2, 3, look) : "", cells.length > even ? grid(cells.slice(even), 1, 0, look) : ""].filter(Boolean).join(space(12));
}

const PILL: Record<NeedStatus, [mark: string, color: string]> = { answered: ["&#10003;&nbsp;", C.ok], partly: ["", C.brand], open: ["", C.roadmap] };

function background(i: SearchEmailInput, searches: SearchSnapshot[], by: string): string {
  const b = i.background!;
  const places = placesOf(searches);
  /** Names lead to their own public page: the registry's record, the organisation's entry. */
  const linked = (t: string) =>
    mentions(t, places)
      .map((x) => {
        const first = x.to && searches[x.to.search].tables.find((y) => y.id === x.to!.table)?.rows[x.to.row]?.[0];
        return typeof first === "object" && first.href ? a(first.href, esc(x.text)) : esc(x.text);
      })
      .join("");
  const said = i.overview?.text.state === "ready";
  const need = (n: (typeof b.needs)[number], k: number) => {
    const [mark, color] = PILL[n.status];
    const num = b.needs.length > 1 ? `<td width="32" valign="top"><table ${T}><tr><td width="22" height="22" align="center" bgcolor="${C.brand}" style="background:${C.brand};border-radius:11px;">${sp(f(12, C["brand-ink"], 700), String(k + 1))}</td></tr></table></td>` : "";
    return `<tr><td style="border-top:1px solid ${C.border};padding:18px 0 14px;"><table ${T} width="100%"><tr>${num}<td valign="top">${h(3, esc(n.need), "0")}</td><td width="130" align="right" valign="top"><table ${T}><tr><td bgcolor="${tint(color, 0.1)}" style="border-radius:20px;padding:4px 12px;white-space:nowrap;${cell(12, color, 700)}">${mark}${esc(STATUS_WORDS[n.status])}</td></tr></table></td></tr></table>${space(10)}${n.found.length ? ul(n.found.map(linked)) : ""}${
      n.open ? `<table ${T} width="100%"><tr><td bgcolor="${C["brand-50"]}" style="background:${C["brand-50"]};border-left:3px solid ${C["brand-200"]};padding:11px 16px;line-height:1.5">${sp(f(13, C.brand, 700), "What stays open:")} ${sp(f(13), esc(n.open))}</td></tr></table>` : ""
    }</td></tr>`;
  };
  return card(
    [
      cardHead("Project background"),
      !said && b.disease.length ? p(esc(b.disease.join(" "))) : "",
      b.customer.length ? `<table ${T} width="100%"><tr><td style="border-left:4px solid ${C["brand-highlight"]};padding:2px 0 2px 16px;">${p(esc(`What ${i.customer} wants`), f(13, C.brand, 700), "0 0 3px")}${p(esc(b.customer.join(" ")), f(14), "0")}</td></tr></table>${space(18)}` : "",
      b.needs.length ? `<table ${T} width="100%">${b.needs.map(need).join("")}</table>` : "",
      b.research.length
        ? `<div style="border-top:1px solid ${C.border};font-size:1px;line-height:16px">&nbsp;</div>${h(3, `What our research shows${b.needs.length ? " beyond that" : ""}`, "0 0 10px")}${research(b.research.map((r) => `${p(esc(r.heading), f(13, C.brand, 700), "0 0 5px")}${r.points.map((x) => p(linked(x), f(13), "0 0 7px")).join("")}`))}${space(16)}`
        : "",
      b.clarify.length
        ? `<table ${T} width="100%"><tr><td bgcolor="${tint(C["highlight-100"], 0.55)}" style="background:${tint(C["highlight-100"], 0.55)};border-radius:12px;padding:15px 20px 10px;">${h(3, esc(`To settle with ${i.customer}`), "0 0 8px")}<ol style="margin:0;padding:0 0 0 20px;">${b.clarify.map((x) => `<li style="margin:0 0 6px;line-height:1.5">${sp(f(13), esc(x))}</li>`).join("")}</ol></td></tr></table>`
        : "",
      p(esc(by), f(12, C.muted), "14px 0 0"),
    ].join(""),
  );
}

// ---------- the whole email ----------

export interface EmailWords {
  subject: string;
  greeting: string;
  intro: string;
  backgroundBy: string;
  summaryBy: string;
  confidential: string;
}

export function emailHtml(i: SearchEmailInput, l: Level, w: EmailWords): string {
  const s = i.snapshot;
  const searches = [s, ...(s.beside?.snapshots ?? [])];
  const b = i.background;
  const live = `${i.link.url}#results`;
  const headline = b?.headline || i.summary?.headline || "";
  const quiet = C["brand-100"];
  const first = s.tables[0];
  const onLists = first && first.columns.some((c) => c.label === PARTNER_COLUMN) ? first.rows.some((r) => onPartnerList(cellText(r[first.columns.findIndex((c) => c.label === PARTNER_COLUMN)] ?? ""))) : false;

  const hero = `<tr><td bgcolor="${C.brand}" style="background:${C.brand};border-radius:16px 16px 0 0;padding:20px 22px 22px;">${
    i.pictures?.logo ? `<img src="cid:${LOGO_CID}" width="159" height="24" alt="BC Platforms" style="display:block;border:0;${f(14, C["brand-ink"], 700)}">` : p("BC Platforms", f(14, C["brand-ink"], 700), "0")
  }<h1 style="margin:18px 0 2px;line-height:1.2;${f(26, C["brand-ink"], 700)}">${sp(f(26, C["brand-ink"], 700), esc(s.title))}</h1>${p(`For <b>${esc(i.customer)}</b> &nbsp;|&nbsp; Searched on ${longDate(s.at.slice(0, 10))}`, f(13, quiet), "0")}${
    headline ? p(esc(headline), f(16, C["brand-ink"], 600), "18px 0 0") : ""
  }${p(s.settings.filter((x) => x.label !== "Condition").map((x) => `${esc(x.label)}: <b>${esc(cut(x.value, 160))}</b>`).join(" &nbsp;·&nbsp; "), f(12, quiet), "16px 0 20px", 1.7)}${button(i.link.url, "Open the interactive version", C.paper, C.brand)}${p(`No account is needed. The link works until ${longDate(i.link.expiresAt)}.`, f(12, quiet), "10px 0 0")}</td></tr><tr><td height="5" bgcolor="${C["brand-highlight"]}" style="height:5px;font-size:1px;line-height:5px;">&nbsp;</td></tr>${gap(14)}`;

  const map = i.pictures?.map
    ? card(
        `${cardHead("Where they are", `${nf(i.pictures.map.placed)} of ${nf(first.total)} institutions. A larger dot has more ${i.pictures.map.unit}.`)}${a(live, `<img src="cid:${MAP_CID}" width="${PICTURE_W}" alt="Map of the institutions" style="display:block;width:100%;max-width:${PICTURE_W}px;height:auto;border:0;border-radius:10px;">`)}${
          onLists ? p(`${sp(`color:${C.partner};font-size:16px;`, "&#9679;")} On BC Platforms&#39; partner lists`, f(12, C.muted), "10px 0 0") : ""
        }`,
      )
    : "";

  const beside = (x: SearchSnapshot) =>
    `<tr><td style="padding:14px 4px 12px;">${h(2, esc(`Also searched: ${x.where}`), "0 0 2px")}${p(esc(`For the same disease and countries, on ${longDate(x.at.slice(0, 10))}.`), SMALL, "0")}</td></tr>${card(figures(x.figures, false))}${
      l.beside && x.tables.length
        ? card(`${x.tables.map((t, k) => `${h(3, esc(t.title), k ? "22px 0 0" : "0")}${p(esc(`${shown(t, l.beside)}.`), SMALL, "0 0 2px")}${table(t, l.beside, dashFor(t))}`).join("")}${p(a(live, "See these lists in the live version"), f(13, C.brand, 700), "14px 0 0")}`)
        : ""
    }`;

  const body = [
    hero,
    `<tr><td>${figures(s.figures, true)}</td></tr>${gap(14)}`,
    i.comments.length
      ? card(
          `${cardHead("Comments")}${i.comments
            .map((c, k) => `<table ${T} width="100%"><tr><td style="${k ? `border-top:1px solid ${LINE};padding:12px 0 0;` : ""}">${p(esc(c.body).replace(/\r?\n/g, "<br>"), f(14), "0 0 4px")}${p(esc(`${c.author}, ${longDate(c.at.slice(0, 10))}`), SMALL, k < i.comments.length - 1 ? "0 0 12px" : "0")}</td></tr></table>`)
            .join("")}`,
        )
      : "",
    disease(i, l.clinical),
    b ? background(i, searches, w.backgroundBy) : "",
    // The background says the same for the customer's own questions: never both.
    !b && i.summary ? card(`${cardHead("Summary")}${i.summary.overview ? p(esc(i.summary.overview), f(14)) : ""}${i.summary.sections.map((x) => h(3, esc(x.heading), "12px 0 6px") + ul(x.points.map(esc))).join("")}${p(esc(w.summaryBy), f(12, C.muted), "10px 0 0")}`) : "",
    `<tr><td style="padding:14px 4px 12px;">${h(2, "Results", "0 0 2px")}${p(esc(`${s.where}, as they were on ${longDate(s.at.slice(0, 10))}`), SMALL, "0")}</td></tr>`,
    s.gaps.length ? card(`${p("Not read in full, so numbers may be too low", f(13, C.roadmap, 700), "0 0 6px")}${ul(s.gaps.map(esc))}`, `background:${tint(C.roadmap, 0.06)};border:1px solid ${tint(C.roadmap, 0.3)};`, tint(C.roadmap, 0.06)) : "",
    map,
    ...s.tables.map((t, n) => listCard(t, rowsOf(l, n), n < 3 ? l.charts : 0, live)),
    ...searches.slice(1).map(beside),
    card(`${h(3, "How to read the results", "0 0 6px")}${ul(s.notes.map(esc), 12)}${p(esc(`Sources: ${[...new Set(searches.flatMap((x) => x.sources))].join(" ")}`), f(12, C.muted), "12px 0 0")}`),
    `<tr><td style="padding:4px 6px 0;">${p(esc(w.confidential), f(12, C.muted), "0")}</td></tr>`,
  ];
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(w.subject)}</title></head>
<body style="margin:0;padding:16px;background:${C.paper};">${p(esc(w.greeting), f(14))}${p(esc(w.intro), f(14), "0 0 16px")}
<table ${T} width="100%" style="border-collapse:separate;"><tr><td align="center" bgcolor="${C.surface}" style="background:${C.surface};padding:14px 10px 20px;"><table ${T} width="760" align="center" style="width:100%;max-width:760px;border-collapse:separate;text-align:left;">
${body.join("\n")}
</table></td></tr></table></body></html>`;
}
