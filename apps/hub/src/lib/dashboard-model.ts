import { cellText, PARTNER_COLUMN, shownCell, type Pair, type SearchSnapshot, type SnapTable } from "./saved-search-model";

/**
 * The results of a saved search as an interactive dashboard (the user's request, 29 December 2026): which charts a table gives,
 * worked out from its columns, and how a click on one filters the others and the table. It works on what was kept, so searches saved
 * earlier get it too; nothing is counted that is not in the kept rows. Pure; unit-tested.
 */
export type Row = SnapTable["rows"][number];
export interface Facet {
  id: string;
  title: string;
  /** "years": columns in order of time; "bars": ranked. */
  kind: "bars" | "years";
  /** The values of a row; several when the column lists several. */
  of: (r: Row) => string[];
}
export interface Flag {
  id: string;
  label: string;
  of: (r: Row) => boolean;
}
/** Numbers the rows are ranked by; `parts` are columns that add up to it. */
export interface Metric {
  id: string;
  label: string;
  of: (r: Row) => number | null;
  parts?: { label: string; of: (r: Row) => number }[];
}
export interface Dash {
  facets: Facet[];
  flags: Flag[];
  metrics: Metric[];
  /** Splits the columns of years: a row belongs to one series. */
  series?: { labels: string[]; of: (r: Row) => string };
}

const text = (r: Row, i: number) => cellText(r[i] ?? "").trim();
/** "≥ 10,784,312" and "1,000 planned" as numbers; null when a cell holds none. */
export function numberIn(s: string): number | null {
  const m = /\d[\d,]*(?:\.\d+)?/.exec(s);
  return m ? Number(m[0].replace(/,/g, "")) : null;
}
const year = (s: string) => /\b(?:19|20)\d\d\b/.exec(s)?.[0];
const list = (sep: RegExp) => (s: string) => [...new Set(s.split(sep).map((x) => x.trim()).filter(Boolean))];
/** The lists of the sources' own files are parted by semicolons; a name may hold a comma. */
const either = (s: string) => list(s.includes(";") ? /;/ : /, /)(s);
const one = (s: string) => (s ? [s] : []);
/** "Broad registry: lists it (1 of 60)" is a broad registry. */
const kindOnly = (s: string) => one(s.split(/[:(]/)[0].trim());

/** The registries word a phase differently: "Therapeutic exploratory (Phase II)" is phase 2. */
export function phaseOf(s: string): string[] {
  const n = [...s.matchAll(/phase\s*(1|2|3|4|IV|I{1,3})\b/gi)].map((m) => ({ I: "1", II: "2", III: "3", IV: "4" })[m[1].toUpperCase()] ?? m[1]);
  return n.length ? [`Phase ${[...new Set(n)].sort().join("/")}`] : one(s);
}
/** One word for the states of a study that four registries word in a dozen ways; the table keeps their own. */
export function stateOf(s: string): string[] {
  const t = s.toLowerCase();
  if (!t) return [];
  if (/terminat|withdrawn|suspend|halt|stopped|abort|revoked/.test(t)) return ["Stopped early"];
  if (/not yet|planned|pending/.test(t)) return ["Not yet recruiting"];
  if (/^recruiting$|recruiting ongoing|, recruiting$|by invitation/.test(t) && !/not recruiting/.test(t)) return ["Recruiting"];
  if (/study complete|^completed|^ended|^finali[sz]ed/.test(t)) return ["Completed"];
  if (/not recruiting|recruitment ended|recruiting complete|^ongoing/.test(t)) return ["Running, no longer recruiting"];
  return [s];
}

type Rule = { title: string; values: (s: string) => string[]; none?: string };
/** Columns that make a chart, by their name in the table. */
const CHARTED: Record<string, Rule> = {
  Country: { title: "Country", values: one },
  Countries: { title: "Country", values: either },
  "Countries named": { title: "Country named", values: either },
  Type: { title: "Study type", values: one },
  Phase: { title: "Phase", values: phaseOf, none: "No phase given" },
  Status: { title: "Status", values: stateOf, none: "Not given" },
  "Lead sponsor": { title: "Lead sponsor", values: one },
  "Study type": { title: "Study type", values: list(/, /), none: "Not stated" },
  Journal: { title: "Journal", values: one },
  "Found in": { title: "Found in", values: (s) => list(/, /)(s.replace(/ \([\d,]+\)/g, "")) },
  Match: { title: "How it matches", values: kindOnly },
  "Matches the condition": { title: "How it matches", values: kindOnly },
  Holder: { title: "Holder", values: one },
  "Data holder": { title: "Holder", values: one },
  "Data custodian (publisher)": { title: "Custodian", values: one },
  Biobank: { title: "Biobank", values: one },
  Institution: { title: "Institution", values: one },
  "Institutions conducting": { title: "Conducted by", values: list(/; /) },
  "Data source types": { title: "Type of source", values: list(/; /) },
  "Dataset types": { title: "Type of dataset", values: either },
  "Common data model": { title: "Common data model", values: one, none: "Not given" },
  "Data model": { title: "Data model", values: one, none: "Not stated" },
  Kind: { title: "Kind of database", values: one },
  Access: { title: "Access", values: one, none: "Not given" },
  "Access rights": { title: "Access", values: one, none: "Not given" },
  Coverage: { title: "Coverage", values: one },
  Materials: { title: "Material", values: either },
  "Open to commercial collaboration": { title: "Open to commercial collaboration", values: one, none: "Not given" },
  Networks: { title: "Network", values: (s) => list(/; |, /)(s.replace(/^ERN: /, "").replace(/; ERN: /g, "; ")) },
  ERNs: { title: "Network", values: either },
  Membership: { title: "Membership", values: one },
  Region: { title: "Region", values: one },
  Source: { title: "Source", values: one },
  Area: { title: "Area", values: one },
  About: { title: "About", values: one },
  "Quoted from": { title: "Quoted from", values: one },
  "Also a trial site in this search": { title: "Also a trial site here", values: (s) => one(s.startsWith("Yes") ? "Yes" : s.startsWith("Part of") ? "Part of a trial site" : s) },
};
const YEARS = ["Start", "Year"];
/** At most this many charts beside the map and the ranking: more would be a wall. */
const CHARTS = 4;
/** On our lists: a tick or a membership, not a name that only looks like one. */
export const onPartnerList = (s: string) => s.split("; ").some((x) => x && !x.startsWith("Name includes"));

export function dashFor(t: SnapTable): Dash {
  const at = (label: string) => t.columns.findIndex((c) => c.label === label);
  const facets: Facet[] = [];
  const add = (label: string, kind: Facet["kind"], rule: Rule) => {
    const i = at(label);
    if (i < 1) return;
    const of = (r: Row) => {
      const v = rule.values(text(r, i));
      return v.length ? v : rule.none ? [rule.none] : [];
    };
    // A chart of one value, or of values that hardly repeat, tells nothing.
    const values = new Map<string, number>();
    let filled = 0;
    for (const r of t.rows) {
      const v = of(r);
      if (v.length) filled++;
      for (const x of v) values.set(x, (values.get(x) ?? 0) + 1);
    }
    if (values.size < 2 || filled < t.rows.length * 0.3) return;
    if (kind === "bars" && values.size > 6 && Math.max(...values.values()) < 2) return;
    facets.push({ id: label, title: rule.title, kind, of });
  };
  for (const label of YEARS) add(label, "years", { title: label === "Start" ? "Studies by start year" : "By year", values: (s) => one(year(s) ?? "") });
  // A type that already colours the years needs no chart of its own.
  const split = facets.length > 0 && at("Type") > 0;
  const types = split ? [...new Set(t.rows.map((r) => text(r, at("Type"))))].filter(Boolean) : [];
  const series = split && types.length > 1 && types.length <= 3 ? { labels: types.sort((a, b) => rank(a) - rank(b) || a.localeCompare(b)), of: (r: Row) => text(r, at("Type")) } : undefined;
  for (const c of t.columns) if (CHARTED[c.label] && facets.length < CHARTS && !(series && c.label === "Type")) add(c.label, "bars", CHARTED[c.label]);

  const num = (label: string) => (r: Row) => (typeof r[at(label)] === "number" ? (r[at(label)] as number) : numberIn(text(r, at(label))));
  const parts = ["Interventional", "Observational"].filter((l) => at(l) > 0).map((l) => ({ label: l, of: (r: Row) => num(l)(r) ?? 0 }));
  const metrics = t.columns
    .filter((c, i) => i > 0 && c.num && !["Interventional", "Observational", "Sites here"].includes(c.label))
    .map((c): Metric => ({ id: c.label, label: c.label, of: num(c.label), ...(c.label === "Studies" && parts.length === 2 ? { parts } : {}) }))
    // Units differ from row to row in a table of statistics: nothing to rank.
    .filter((m) => {
      const n = t.rows.map((r) => m.of(r) ?? 0).filter((x) => x > 0);
      // Where everybody has the same number nobody leads.
      return at("Unit") < 0 && n.length >= 3 && Math.max(...n) > Math.min(...n);
    })
    .slice(0, 4);
  const flags: Flag[] = [];
  for (const label of ["Recruiting now", "Recruiting"]) if (at(label) > 0) flags.push({ id: label, label: "Recruiting now", of: (r) => (num(label)(r) ?? 0) > 0 });
  if (at("Observational") > 0) flags.push({ id: "Observational", label: "With observational studies", of: (r) => (num("Observational")(r) ?? 0) > 0 });
  if (at(PARTNER_COLUMN) > 0) flags.push({ id: PARTNER_COLUMN, label: "Our partners", of: (r) => onPartnerList(text(r, at(PARTNER_COLUMN))) });
  return { facets, flags, metrics, ...(series ? { series } : {}) };
}
const rank = (type: string) => (type === "Interventional" ? 0 : type === "Observational" ? 1 : 2);

// ---------- what is chosen ----------

export interface Chosen {
  /** Values by facet; a row fits when it has one of them. */
  values: Record<string, string[]>;
  flags: string[];
  find: string;
}
export const NOTHING: Chosen = { values: {}, flags: [], find: "" };
export const isChosen = (c: Chosen) => !!c.find.trim() || c.flags.length > 0 || Object.values(c.values).some((v) => v.length > 0);

const plain = (s: string) => s.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
/** The rows that fit, by their number in the table. `but`: a facet left out, so that its own chart still shows what else could be chosen. */
export function chosenRows(t: SnapTable, d: Dash, c: Chosen, but = ""): number[] {
  const words = plain(c.find).split(/\s+/).filter(Boolean);
  const facets = d.facets.filter((f) => f.id !== but && c.values[f.id]?.length);
  const flags = d.flags.filter((f) => c.flags.includes(f.id));
  const out: number[] = [];
  t.rows.forEach((r, i) => {
    if (facets.some((f) => !f.of(r).some((v) => c.values[f.id].includes(v)))) return;
    if (flags.some((f) => !f.of(r))) return;
    if (words.length) {
      const all = plain(r.map(cellText).join(" "));
      if (words.some((w) => !all.includes(w))) return;
    }
    out.push(i);
  });
  return out;
}
export const toggled = (c: Chosen, facet: string, value: string): Chosen => {
  const now = c.values[facet] ?? [];
  return { ...c, values: { ...c.values, [facet]: now.includes(value) ? now.filter((v) => v !== value) : [...now, value] } };
};

export interface Bar {
  label: string;
  n: number;
  /** By series, when the chart is split. */
  parts?: number[];
  /** The table's row it stands for (ranking only). */
  row?: number;
}
/** The bars of a facet over the rows that fit everything else; every value of the table keeps its place, with 0 when none is left. */
export function barsOf(t: SnapTable, d: Dash, f: Facet, c: Chosen): Bar[] {
  const all = new Map<string, Bar>();
  const empty = (label: string): Bar => ({ label, n: 0, ...(f.kind === "years" && d.series ? { parts: d.series.labels.map(() => 0) } : {}) });
  for (const r of t.rows) for (const v of f.of(r)) if (!all.has(v)) all.set(v, empty(v));
  for (const i of chosenRows(t, d, c, f.id)) {
    const r = t.rows[i];
    for (const v of f.of(r)) {
      const b = all.get(v)!;
      b.n++;
      const s = d.series && b.parts ? d.series.labels.indexOf(d.series.of(r)) : -1;
      if (s >= 0) b.parts![s]++;
    }
  }
  if (f.kind === "bars") return [...all.values()].sort((a, b) => b.n - a.n || a.label.localeCompare(b.label));
  // Every year between the first and the last, so that a gap is seen as one; a lone very old year does not stretch the axis.
  const years = [...all.keys()].map(Number).sort((a, b) => a - b);
  const from = Math.max(years[0], years[years.length - 1] - 24);
  const out: Bar[] = [];
  for (let y = from; y <= years[years.length - 1]; y++) out.push(all.get(String(y)) ?? empty(String(y)));
  return out;
}
/** Years before the axis begins, which `barsOf` leaves out: said beside the chart. */
export function before(t: SnapTable, f: Facet): { year: string; n: number } | null {
  const years = t.rows.flatMap((r) => f.of(r)).map(Number);
  if (!years.length) return null;
  const from = Math.max(...years) - 24;
  const n = years.filter((y) => y < from).length;
  return n ? { year: String(from), n } : null;
}
/** "Population size (EMA, declared)" within a sentence. */
export const within = (label: string) => label.charAt(0).toLowerCase() + label.slice(1);
/** The leading rows by a metric among those that fit. */
export function ranking(t: SnapTable, d: Dash, m: Metric, c: Chosen, top = 10): Bar[] {
  return chosenRows(t, d, c)
    .map((i) => ({ i, r: t.rows[i], n: m.of(t.rows[i]) ?? 0 }))
    .filter((x) => x.n > 0)
    .sort((a, b) => b.n - a.n)
    .slice(0, top)
    .map(({ i, r, n }) => ({ label: cellText(r[0]), n, row: i, ...(m.parts ? { parts: m.parts.map((p) => p.of(r)) } : {}) }));
}

/** Rows in the order of a column; numbers as numbers, the empty ones last. */
export function sortedRows(t: SnapTable, rows: number[], by: { col: number; down: boolean } | null): number[] {
  if (!by) return rows;
  const num = !!t.columns[by.col]?.num;
  const key = (i: number) => {
    const s = cellText(t.rows[i][by.col] ?? "").trim();
    return num ? numberIn(s) : s || null;
  };
  return [...rows].sort((a, b) => {
    const x = key(a);
    const y = key(b);
    if (x === null || y === null) return x === y ? a - b : x === null ? 1 : -1;
    const d = typeof x === "number" ? x - (y as number) : x.localeCompare(y as string, "en", { numeric: true, sensitivity: "base" });
    return (by.down ? -d : d) || a - b;
  });
}

// ---------- one row, and what belongs to it ----------

export interface Related {
  table: SnapTable;
  rows: number[];
}
export interface Detail {
  name: string;
  href?: string;
  facts: { label: string; text: string; title?: string }[];
  related: Related[];
}
/** Everything kept about one row: its columns, and the rows of the other lists that belong to it, in either direction (a hospital's studies, a study's hospitals). */
export function detailOf(t: SnapTable, row: number, tables: SnapTable[]): Detail {
  const r = t.rows[row];
  const first = r[0];
  const by = new Map<string, Set<number>>();
  const add = (table: string, rows: number[]) => rows.length && by.set(table, new Set([...(by.get(table) ?? []), ...rows]));
  for (const l of t.linked ?? []) add(l.table, l.rows[row] ?? []);
  for (const other of tables) for (const l of other.linked ?? []) if (l.table === t.id) add(other.id, l.rows.flatMap((x, i) => (x.includes(row) ? [i] : [])));
  return {
    name: cellText(first),
    ...(typeof first === "object" && first.href ? { href: first.href } : {}),
    facts: t.columns.flatMap((c, i) => {
      if (i === 0) return [];
      const said = shownCell(c.label, r[i] ?? "");
      return said.t ? [{ label: c.label, text: said.t, ...(said.title ? { title: said.title } : {}) }] : [];
    }),
    related: tables.flatMap((x) => (by.has(x.id) ? [{ table: x, rows: [...by.get(x.id)!].filter((i) => i < x.rows.length).sort((a, b) => a - b) }] : [])),
  };
}
/** What a row says beside its name in a short list: the columns the email shows, numbers with their word. */
export function inShort(t: SnapTable, row: number, most = 4): string {
  return t.columns
    .flatMap((c, i) => {
      const said = i > 0 && c.email ? shownCell(c.label, t.rows[row][i] ?? "") : { t: "" };
      return !said.t || said.t === "0" || said.tick ? [] : [c.num ? `${said.t} ${c.label.toLowerCase()}` : said.t];
    })
    .slice(0, most)
    .join(" · ");
}

// ---------- a list to take along ----------

/** The rows shown, in their order, as a file for Excel: every column, the links, where it comes from. A cell never starts a formula. */
export function listCsv(s: Pick<SearchSnapshot, "title" | "where" | "at" | "sources">, t: SnapTable, rows: number[]): string {
  const cell = (v: string) => {
    const x = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
    return /[",\n\r]/.test(x) ? `"${x.replace(/"/g, '""')}"` : x;
  };
  const link = rows.some((i) => typeof t.rows[i][0] === "object");
  const lines = [
    [`${s.title}: ${t.title}, ${rows.length === t.total ? "all" : `${rows.length} of ${t.total}`}, from ${s.where}, searched on ${s.at.slice(0, 10)}`],
    ...s.sources.map((x) => [`Source: ${x}`]),
    [...t.columns.map((c) => c.label), ...(link ? ["Link"] : [])],
    ...rows.map((i) => {
      const r = t.rows[i];
      const first = r[0];
      return [...t.columns.map((_, k) => cellText(r[k] ?? "")), ...(link ? [typeof first === "object" ? (first.href ?? "") : ""] : [])];
    }),
  ];
  return `\ufeff${lines.map((l) => l.map(cell).join(",")).join("\r\n")}\r\n`;
}

// ---------- names in a text that lead to their row ----------

export interface Place {
  search: number;
  table: string;
  row: number;
}
const GENERIC = /^(?:hospital|clinic|research|university|unknown|institute|registry|practice)s?$/i;
/** Every institution, sponsor, data source and study number of the results, longest first; the first list that has a name wins. */
export function placesOf(searches: SearchSnapshot[]): [string, Place][] {
  const out = new Map<string, Place>();
  const put = (name: string, p: Place, least: number) => {
    const n = name.trim();
    if (n.length >= least && !GENERIC.test(n) && !out.has(n)) out.set(n, p);
  };
  searches.forEach((s, search) =>
    s.tables.forEach((t) => {
      const ids = t.columns.findIndex((c) => c.label === "Study");
      t.rows.forEach((r, row) => {
        const p = { search, table: t.id, row };
        if (t.id === "papers") return;
        if (ids > 0) for (const id of cellText(r[ids] ?? "").split(", ")) put(id, p, 8);
        else put(cellText(r[0]), p, 6);
      });
    }),
  );
  return [...out].sort((a, b) => b[0].length - a[0].length);
}
/** A text in pieces: the names found in it (each once, whole words only) with where they lead. */
export function mentions(text: string, places: [string, Place][]): { text: string; to?: Place }[] {
  const hits: { from: number; to: number; at: Place }[] = [];
  const inWord = (c: string | undefined) => !!c && /[\p{L}\d]/u.test(c);
  for (const [name, at] of places) {
    // The first place where it stands by itself: not inside another word, nor inside a longer name.
    for (let i = text.indexOf(name); i >= 0; i = text.indexOf(name, i + 1)) {
      if (inWord(text[i - 1]) || inWord(text[i + name.length]) || hits.some((h) => i < h.to && i + name.length > h.from)) continue;
      hits.push({ from: i, to: i + name.length, at });
      break;
    }
  }
  const out: { text: string; to?: Place }[] = [];
  let from = 0;
  for (const h of hits.sort((a, b) => a.from - b.from)) {
    if (h.from > from) out.push({ text: text.slice(from, h.from) });
    out.push({ text: text.slice(h.from, h.to), to: h.at });
    from = h.to;
  }
  if (from < text.length) out.push({ text: text.slice(from) });
  return out;
}

// ---------- the figures at the top ----------

/** Where a figure of the search leads in the dashboard: a list, and what to choose there. */
export function figureTarget(f: Pair, tables: SnapTable[]): { table: string; flag?: string } | null {
  const has = (id: string) => tables.some((t) => t.id === id);
  const first = tables[0];
  if (f.label === "Institutions recruiting now" && has("hospitals")) return { table: "hospitals", flag: "Recruiting now" };
  if (f.label.startsWith("On BC Platforms' partner lists") && first && first.columns.some((c) => c.label === PARTNER_COLUMN)) return { table: first.id, flag: PARTNER_COLUMN };
  const same = tables.find((t) => t.title === f.label);
  return same ? { table: same.id } : null;
}
