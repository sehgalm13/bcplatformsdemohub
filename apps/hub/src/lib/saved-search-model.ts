import { parseDelimited } from "./partner-import-model";
import { isTicked } from "./tick-model";

/**
 * A saved Site Intelligence search: what it asked (`settingsOf`), what came out as it was that day (`SearchSnapshot`), what
 * changed between two versions, and the checks on Claude's summary. One shape for every mode, so the hub's page, the page
 * behind a link and the email show the same thing. Pure; unit-tested.
 */
export interface Cell {
  t: string;
  href?: string;
}
export interface SnapTable {
  id: string;
  title: string;
  /** All rows of the result; `rows` holds the first of them, in this order. */
  total: number;
  order: string;
  columns: { label: string; num?: true; email?: true }[];
  rows: (string | number | Cell)[][];
  /** Where each row stands on the map (latitude, longitude, and whether that is the place itself or its city); null when not known. */
  geo?: ([number, number, "site" | "city"] | null)[];
  /** Rows of another list that belong to each row (a hospital's studies), by their numbers there; only rows that are kept. */
  linked?: { table: string; rows: number[][] }[];
}
export interface Pair {
  label: string;
  value: string;
}
export interface SearchSnapshot {
  v: 1;
  /** "Studies and sites", or the real-world data source searched. */
  where: string;
  title: string;
  /** When the results were put together (ISO). */
  at: string;
  settings: Pair[];
  figures: Pair[];
  /** Sources that failed or were read in part: numbers may be too low. */
  gaps: string[];
  tables: SnapTable[];
  /** How to read the results. */
  notes: string[];
  sources: string[];
  /** What the other pages of the search found, and what could not be read (until January 2027: the other kind of search, run beside it for the project background). */
  beside?: { snapshots: SearchSnapshot[]; not: string[] };
}
export const ROWS_KEPT = 600;
/** Rows kept of each list of the pages after the first: enough for their dashboards. */
const ROWS_BESIDE = 300;
export const shortened = (s: SearchSnapshot, n = ROWS_BESIDE): SearchSnapshot => ({
  ...s,
  tables: s.tables.map((t) => ({ ...t, rows: t.rows.slice(0, n), ...(t.geo ? { geo: t.geo.slice(0, n) } : {}), ...(t.linked ? { linked: t.linked.map((l) => ({ ...l, rows: l.rows.slice(0, n).map((x) => x.filter((i) => i < n)) })) } : {}) })),
});
export const cellText = (c: string | number | Cell): string => (typeof c === "object" ? c.t : String(c));
/**
 * What a table cell shows of what was kept (the user's review, 29 December 2026): a partner is a tick, not its name again, and an
 * institution whose papers could not be counted a dash, not words. The kept words stay as the tooltip, so searches saved earlier read the same.
 */
export function shownCell(label: string, c: string | number | Cell): { t: string; title?: string; tick?: true } {
  const t = typeof c === "number" ? nf(c) : cellText(c);
  if (t === "not counted") return { t: "" };
  // "Names it: Names it (name or diagnosis)", as some sources' lists have it: said once.
  if (label !== PARTNER_COLUMN || !t) return { t: t.replace(/^([^:]{3,40}): (?=\1)/, "") };
  if (/(?:^|; )BC (?:direct data partner|data network): /.test(t)) return { t: "✓", title: t, tick: true };
  // Members of a network are said apart: membership does not show that a member's data is in it.
  if (/(?:^|; )Member of /.test(t)) return { t: "✓ Network member", title: t, tick: true };
  return { t: "To check", title: t };
}
export const PARTNER_COLUMN = "BC Platforms partner";
/** What a column's cells mean, behind an "i" in its heading. */
export function columnHint(label: string): string {
  if (label === PARTNER_COLUMN)
    return 'A tick: on BC Platforms\' lists of direct data partners or data networks. "Network member": a member of one of our data networks, which does not show that its data is in the network. "To check": only its name contains a network\'s name. Point at an entry for the names.';
  if (label.startsWith("Real-world papers"))
    return "Papers of the last five years on the disease with a word such as real-world or registry, from OpenAlex. They are counted by an institution's number in ROR, the public register of research organisations. A dash: the institution was not found there (often practices, private clinics and companies), or it is not among the 200 with the most studies. It does not mean zero.";
  return "";
}
export const nf = (n: number) => n.toLocaleString("en-GB");

type Params = Record<string, string[]>;
export const paramsOf = (query: string): Params => {
  const out: Params = {};
  for (const [k, v] of new URLSearchParams(query)) (out[k] ??= []).push(v);
  return out;
};

/** What only decides how a page is shown, never what a search finds. */
const PAGE_ONLY = ["study", "edit", "again", "for", "refresh", "map", "page", "ptype", "shortlistError", "saved", "org", "which", "site", "person", "who", "ecountry", "eror", "esort", "_rsc"];
/** The address of a search without what only concerns the page. `view=studies` names a source in the real-world data mode and only a view elsewhere. */
export function cleanQuery(search: string): string {
  const p = new URLSearchParams(search.replace(/^\?/, ""));
  for (const k of PAGE_ONLY) p.delete(k);
  // The order by closeness belongs to a feasibility study.
  // An order only studies had, in addresses from before January 2027.
  if (p.get("sort") === "match") p.delete("sort");
  if (p.get("mode") !== "rwd" || p.get("cat") === "all") p.delete("view");
  for (const [k, v] of [...p]) if (!v.trim()) p.delete(k, v);
  return p.toString();
}

// ---------- the settings, in words ----------

export const SOURCE_NAMES: Record<string, string> = {
  all: "Real-world data sources",
  ema: "HMA-EMA catalogue: data sources",
  emaStudies: "HMA-EMA catalogue: studies",
  hdruk: "HDR UK Innovation Gateway",
  hdhfr: "French national catalogue (Health Data Hub)",
  hri: "Health-RI catalogue (Netherlands)",
  claims: "Claims and administrative data",
  bbmri: "BBMRI-ERIC Directory (biobanks)",
  erdri: "ERDRI (rare disease registries)",
  ern: "European Reference Networks (hospitals)",
  ehden: "EHDEN data partners (OMOP)",
};
/** Which search an address is: "sites", "epi", "studies", or a real-world data source's id. */
export function kindOf(p: Params): string {
  const mode = p.mode?.[0];
  if (mode === "epi" || mode === "studies") return mode;
  if (mode !== "rwd") return "sites";
  const cat = p.cat?.[0] ?? "ema";
  return cat === "ema" || !(cat in SOURCE_NAMES) ? (p.view?.[0] === "studies" ? "emaStudies" : "ema") : cat;
}
export const whereOf = (kind: string) => (kind === "sites" ? "Studies and sites" : kind === "epi" ? "Disease epidemiology" : kind === "studies" ? "Published studies" : SOURCE_NAMES[kind]);
/** These have no condition: they are lists of places. */
const NO_CONDITION = ["ern", "ehden", "claims"];

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
export function titleOf(p: Params): string {
  const kind = kindOf(p);
  if (NO_CONDITION.includes(kind)) return SOURCE_NAMES[kind];
  const c = p.condition?.[0]?.trim();
  return c ? cap(c) : "Any condition";
}

const YES = (word = "Yes") => ({ "1": word });
const LEFT_OUT = { "0": "Left out", "1": "Included" };
const CDM = { any: "Any", cdm: "A common data model", omop: "OMOP" };
/** Settings that only appear when they were used: the address's key, its name, and words for its values. */
const EXTRA: [key: string, label: string, words?: Record<string, string>][] = [
  ["terms", "Other terms"],
  ["names", "Names searched in papers"],
  ["q", "Name or place"],
  ["src", "From", { curated: "The curated list only", ema: "The HMA-EMA catalogue only", all: "The curated list and the HMA-EMA catalogue" }],
  ["cdm", "Data model", CDM],
  ["scdm", "Data model", CDM],
  ["std", "Data standard", { any: "Any", omop: "OMOP" }],
  ["genetic", "Genetic data", YES("Only sources that capture it")],
  ["biomarker", "Biomarker data", YES("Only sources that capture it")],
  ["minpop", "People at least"],
  ["minsamples", "Samples at least"],
  ["mindonors", "Donors at least"],
  ["mincases", "Cases at least"],
  ["materials", "Materials"],
  ["datacats", "Data categories"],
  ["access", "Access"],
  ["htypes", "Dataset types"],
  ["rtypes", "Registry types"],
  ["networks", "Networks"],
  ["full", "Membership", YES("Full members only")],
  ["ern", "ERN", YES("Only registries linked to a network")],
  ["commercial", "Commercial collaboration", YES("Open to it only")],
  ["pds", "Made available via the Health Data Hub", YES("Only these")],
  ["darwin", "DARWIN EU", YES("Its studies only")],
  ["sstatus", "Study status", { any: "Any", ongoing: "Planned or ongoing", finalised: "Finalised" }],
  ["general", "Sources without a disease focus", LEFT_OUT],
  ["outdated", "Outdated records", LEFT_OUT],
  ["desc", "Matches in the description only", LEFT_OUT],
  ["broad", "Broad collections and registries", LEFT_OUT],
  ["weak", "Weaker matches", YES("Counted")],
  ["holders", "Institutions", YES("Data holders only")],
  ["sources", "Sources"],
];
/** The filter over the hospital list and the map. */
const LIST: [key: string, label: string, words?: Record<string, string>][] = [
  ["region", "Region shown", { world: "World", europe: "Europe", americas: "Americas", apac: "Asia-Pacific" }],
  ["find", "Institutions named"],
  ["country", "Country shown"],
  ["design", "Institutions' study design", { observational: "Observational only", interventional: "Interventional only", both: "Both observational and interventional" }],
  ["recruiting", "Institutions", YES("Only recruiting now")],
  ["partners", "Institutions", YES("Only our partners")],
];
const STATUS: Record<string, string> = { any: "Any status" };

/** Every setting of a search in words. `words` gives names the address only has as ids (the status set, the topic). */
export function settingsOf(p: Params, words: { status?: Record<string, string>; topic?: (id: string) => string | undefined } = {}): Pair[] {
  const kind = kindOf(p);
  const one = (k: string) => p[k]?.[0]?.trim() ?? "";
  const many = (k: string) => (p[k] ?? []).flatMap((v) => v.split(",")).map((v) => v.trim()).filter(Boolean);
  const out: Pair[] = [];
  const add = (label: string, value: string) => value && out.push({ label, value });
  if (!NO_CONDITION.includes(kind)) add("Condition", one("condition") || "Any");
  add("Searched", whereOf(kind));
  add("Countries", kind === "hri" ? "Netherlands" : kind === "hdhfr" ? "France" : many("countries").join(", ") || "All");
  if (kind === "sites") {
    const types = new Set(many("types"));
    add("Study type", ["Observational", "Interventional"].filter((t) => isTicked(types, t.toUpperCase())).join(", "));
    const s = one("status") || "any";
    add("Study status", words.status?.[s] ?? STATUS[s] ?? s);
    add("Started", one("since") ? `${one("since")} or later` : "Any year");
    add("Topic", one("topic") ? (words.topic?.(one("topic")) ?? one("topic")) : "Any topic");
  } else {
    // A type may hold a comma ("Administrative healthcare records (e.g., claims)").
    add("Types", (p.types ?? []).join("; "));
    if (one("since")) add("Started", `${one("since")} or later`);
  }
  const extra = kind === "all" ? [...EXTRA.filter(([k]) => k !== "src"), ["src", "Institutions with evidence in", SOURCE_NAMES] as (typeof EXTRA)[number], ...LIST] : [...EXTRA, ...(kind === "sites" ? LIST : [])];
  for (const [key, label, w] of extra) {
    // Words the person typed may hold a comma; lists come as repeated keys.
    const v = (p[key] ?? []).map((x) => w?.[x] ?? (w && !/[a-z]/i.test(x) ? "" : x)).filter(Boolean).join(", ");
    add(label, v);
  }
  if (["holder", "inst", "ds", "biobank", "hospital", "source"].some((k) => one(k) && one(k) !== "1")) add("Narrowed to", "One institution or source");
  return out;
}

// ---------- tables from a source's own list ----------

interface TableSpec {
  id: string;
  title: string;
  order: string;
  /** Columns kept, by the list's own names; the first one names the row. */
  keep: string[];
  /** The column with the row's address. */
  link?: string;
  /** Columns the email has room for. */
  email: string[];
  num?: string[];
}
const M = "Matches the condition";
const NAMED_FIRST = "those that name the condition first";
const SPECS: Record<string, TableSpec[]> = {
  ema: [{ id: "sources", title: "Data sources", order: NAMED_FIRST, keep: ["Data source", M, "Data holder", "Countries", "Data source types", "Population size", "Common data model"], link: "Link", email: ["Data source", "Data holder", "Countries", "Population size"], num: ["Population size"] }],
  emaStudies: [{ id: "studies", title: "Studies", order: "the latest start first", keep: ["Study", M, "Status", "Start", "Countries", "Institutions conducting", "Common data model"], link: "Link", email: ["Study", "Status", "Start", "Institutions conducting"] }],
  hdruk: [{ id: "datasets", title: "Datasets", order: NAMED_FIRST, keep: ["Dataset", M, "Data custodian (publisher)", "Dataset types", "Population size", "Data standards", "Access"], link: "Link", email: ["Dataset", "Data custodian (publisher)", "Population size", "Access"], num: ["Population size"] }],
  hdhfr: [{ id: "datasets", title: "Datasets", order: NAMED_FIRST, keep: ["Dataset", M, "Data holder", "Individuals", "Coverage", "Access rights"], link: "Catalogue address", email: ["Dataset", "Data holder", "Individuals"], num: ["Individuals"] }],
  hri: [{ id: "datasets", title: "Datasets", order: NAMED_FIRST, keep: ["Dataset", M, "Data holder", "Individuals", "Start", "End", "Access rights"], link: "Catalogue address", email: ["Dataset", "Data holder", "Individuals", "Access rights"], num: ["Individuals"] }],
  bbmri: [{ id: "collections", title: "Sample collections", order: NAMED_FIRST, keep: ["Collection", M, "Biobank", "Country", "Samples", "Donors", "Materials", "Open to commercial collaboration"], link: "Directory link", email: ["Collection", "Biobank", "Country", "Samples"], num: ["Samples", "Donors"] }],
  erdri: [{ id: "registries", title: "Registries", order: "those that list the disease first", keep: ["Registry", "Match", "Institution", "Country", "Cases", "ERNs"], link: "ERDRI link", email: ["Registry", "Institution", "Country", "Cases"], num: ["Cases"] }],
  ern: [{ id: "hospitals", title: "Member hospitals", order: "those in more of the chosen networks first", keep: ["Hospital", "Country", "City", "Networks", "Membership"], link: "Website", email: ["Hospital", "Country", "Networks"] }],
  ehden: [{ id: "partners", title: "Data partners", order: "by country", keep: ["Data partner", "Country", "Region"], email: ["Data partner", "Country"] }],
  claims: [{ id: "databases", title: "Databases", order: "the chosen countries first", keep: ["Database", "Name in English", "Countries", "Holder", "Population size (EMA, declared)", "Access and use (quoted)"], link: "Website", email: ["Database", "Name in English", "Countries", "Holder"], num: ["Population size (EMA, declared)"] }],
  epi: [
    { id: "statistics", title: "Statistics", order: "by source and area", keep: ["Source", "Statistic", "Area", "Year", "Value", "Unit", "Sex", "Flags"], email: ["Statistic", "Area", "Year", "Value", "Unit"], num: ["Value"] },
    { id: "orphanet", title: "Rare disease estimates (Orphanet)", order: "as Orphanet lists them", keep: ["Type", "Area", "Class", "Mean value per 100 000 (when inside its class)", "Qualification"], email: ["Type", "Area", "Class"] },
  ],
  studies: [{ id: "studies", title: "Published studies", order: "studies about the condition itself first", keep: ["Study", "About", "Countries named", "What the study says (quoted)", "Quoted from", "Journal", "Year"], link: "Link", email: ["Study", "What the study says (quoted)", "Year"] }],
};

const CSV_GUARD = /^'(?=[=+\-@\t\r])/;
/**
 * The tables of a source's own list as its CSV gives it (the same rows as on the page), its source lines, and its match kinds
 * counted. The lines above a table are plain text with commas, so a table begins where its first column's name begins a line.
 */
export function tablesFromCsv(kind: string, csv: string): { tables: SnapTable[]; sources: string[]; matches: Pair[] } {
  const text = csv.replace(/^\ufeff/, "");
  const specs = SPECS[kind] ?? [];
  const tables: SnapTable[] = [];
  let matches: Pair[] = [];
  let head = text.length;
  for (const [i, s] of specs.entries()) {
    // The epidemiology list holds two tables: Orphanet's starts with its own name.
    const first = kind === "epi" && i === 1 ? "Orphanet,Type," : kind === "studies" ? "PubMed,About," : `${s.keep[0]},`;
    const at = text.startsWith(first) ? 0 : text.indexOf(`\n${first}`) + 1;
    if (at === 0 && !text.startsWith(first)) continue;
    head = Math.min(head, at);
    const next = i + 1 < specs.length && kind === "epi" ? text.indexOf("\nOrphanet,Type,", at) : -1;
    const [names, ...body] = parseDelimited(text.slice(at, next < 0 ? undefined : next));
    const col = (n: string) => names.indexOf(n);
    const kept = s.keep.filter((n) => col(n) >= 0);
    const clean = (r: string[], n: string) => (r[col(n)] ?? "").replace(CSV_GUARD, "").trim();
    const link = s.link ? col(s.link) : -1;
    if (!body.length) continue;
    tables.push({
      id: s.id,
      title: s.title,
      total: body.length,
      order: s.order,
      columns: kept.map((n) => ({ label: n, ...(s.num?.includes(n) ? { num: true as const } : {}), ...(s.email.includes(n) ? { email: true as const } : {}) })),
      rows: body.slice(0, ROWS_KEPT).map((r) =>
        kept.map((n, j) => {
          const t = clean(r, n);
          const href = j === 0 && link >= 0 ? (r[link] ?? "").trim() : "";
          return href.startsWith("https://") || href.startsWith("http://") ? { t, href } : /^\d{4,}$/.test(t) && s.num?.includes(n) ? nf(Number(t)) : t;
        }),
      ),
    });
    const match = col(M) >= 0 ? col(M) : col("Match");
    if (match >= 0) {
      const by = new Map<string, number>();
      // "Broad registry: lists it (1 of 60 Orphanet diseases)" counts as "Broad registry".
      for (const r of body) {
        const how = (r[match] ?? "").split(/[:(]/)[0].trim();
        if (how) by.set(how, (by.get(how) ?? 0) + 1);
      }
      matches = [...by].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([label, n]) => ({ label, value: nf(n) }));
    }
  }
  const lines = text.slice(0, head).split("\n");
  return { tables, sources: lines.filter((l) => /^#? ?Source: /.test(l)).map((l) => l.replace(/^#? ?Source: /, "").trim()), matches };
}

// ---------- what changed between two versions ----------

export interface Change {
  label: string;
  from: string;
  to: string;
}
/** Settings and figures that differ. A setting used in one version only is "not set" in the other. */
export function changesBetween(before: SearchSnapshot, after: SearchSnapshot): { settings: Change[]; figures: Change[] } {
  const diff = (a: Pair[], b: Pair[], none: string): Change[] => {
    const join = (l: Pair[], label: string) => l.filter((x) => x.label === label).map((x) => x.value).join(", ");
    return [...new Set([...a, ...b].map((x) => x.label))]
      .map((label) => ({ label, from: join(a, label) || none, to: join(b, label) || none }))
      .filter((c) => c.from !== c.to);
  };
  return { settings: diff(before.settings, after.settings, "not set"), figures: diff(before.figures, after.figures, "–").filter((c) => c.from !== "–" && c.to !== "–") };
}

// ---------- Claude's summary ----------

export interface RawSearchSummary {
  headline: string;
  overview: string;
  sections: { heading: string; points: { text: string; names: string[] }[] }[];
}
export interface SearchSummary {
  headline: string;
  overview: string;
  sections: { heading: string; points: string[] }[];
  /** Sentences left out because a number or a name in them is not in the results. */
  dropped: number;
}
export interface StoredSearchSummary extends SearchSummary {
  at: string;
  model: string;
  promptVersion: string;
}
export const SUMMARY_HEADINGS = ["Leading institutions", "BC Platforms partners", "Studies", "Study papers", "Sponsors", "Data sources", "Statistics", "What to be careful about"] as const;

/** Rows of a table Claude reads: enough for a summary, never the whole list. */
const ROWS_FOR_CLAUDE: Record<string, number> = { hospitals: 60, institutions: 60, studies: 60 };
/**
 * What Claude reads. The customer's name is never sent: it is not in the snapshot, and where the comment has it, it is replaced.
 */
export function forClaude(s: SearchSnapshot, comment: string, customer: string): string {
  const hide = customer.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return JSON.stringify({
    searched: s.where,
    date: s.at.slice(0, 10),
    settings: s.settings,
    figures: s.figures,
    gaps: s.gaps,
    tables: tablesForClaude(s, (id) => ROWS_FOR_CLAUDE[id] ?? 30),
    comment: hide ? comment.replace(new RegExp(hide, "gi"), "the customer") : comment,
  });
}

const opening = (s: string) => fold(s).split(" ").slice(0, 5).join(" ");
/**
 * Claude's answers to a numbered list, each with the item it is about. An answer counts only when it repeats the opening words
 * of its item: numbers alone once slipped by a row, which put one medicine's fact under another (29 December 2026).
 */
export function answersFor<T extends { n: number; start: string }>(items: { n: number; text: string }[], answers: T[]): Map<number, T> {
  const by = new Map(items.map((i) => [i.n, opening(i.text)]));
  const out = new Map<number, T>();
  for (const a of answers) {
    const said = opening(a.start);
    const fits = (n: number) => !!said && !out.has(n) && (by.get(n) === said || (said.length > 12 && by.get(n)!.startsWith(said)));
    const same = by.has(a.n) && fits(a.n) ? [a.n] : [...by.keys()].filter(fits);
    if (same.length === 1) out.set(same[0], a);
  }
  return out;
}

/** The first rows of each table, as Claude reads them. */
export const tablesForClaude = (s: SearchSnapshot, rows: (id: string) => number) =>
  s.tables.map((t) => {
    const first = t.rows.slice(0, rows(t.id)).map((r) => r.map(cellText));
    return { title: t.title, total: t.total, shown: first.length, order: t.order, columns: t.columns.map((c) => c.label), rows: first };
  });

export const fold = (s: string) => s.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[’‘]/g, "'").replace(/[^\p{L}\p{N}]+/gu, " ").toLowerCase().trim();
/** Numbers as written, thousands evened out: "1,234", "1 234" and "1234" are one; "12.5" stays apart from "125". */
const numbersIn = (s: string): string[] =>
  (s.replace(/(\d)[\u00a0\u202f ](?=\d{3}(?!\d))/g, "$1").match(/\d+(?:[.,]\d+)*/g) ?? []).map((n) => n.replace(/,(?=\d{3}(?!\d))/g, "").replace(",", "."));

/**
 * What a sentence may say: every number stands in what Claude was given (one that names an institution, sponsor or record may use
 * only the numbers of its own rows and those outside the tables), and every name stands there too.
 */
export function grounding(given: string, tables: { total: number; rows: string[][] }[], outside: unknown): { right: (s: string) => boolean; somewhere: (s: string) => boolean; known: (names: string[]) => boolean } {
  const all = new Set(numbersIn(given.replace(/\\"/g, '"')));
  const general = numbersIn(JSON.stringify(outside));
  const rows = new Map<string, string[]>();
  for (const r of tables.flatMap((t) => t.rows)) {
    const name = fold(r[0] ?? "");
    if (name.length > 5) rows.set(name, [...(rows.get(name) ?? []), ...r]);
  }
  const text = ` ${fold(given)} `;
  return {
    right: (s) => {
      const said = ` ${fold(s)} `;
      const own = [...rows].filter(([name]) => said.includes(` ${name} `)).flatMap(([, r]) => r);
      const allowed = own.length ? new Set([...general, ...numbersIn(own.join(" ; "))]) : all;
      return numbersIn(s).every((n) => allowed.has(n));
    },
    /** Every number stands in the data, perhaps with another row. */
    somewhere: (s) => numbersIn(s).every((n) => all.has(n)),
    known: (names) => names.every((n) => !fold(n) || text.includes(` ${fold(n)} `)),
  };
}

/**
 * Claude's summary with only what the results hold: a sentence or point with a number that is not in what Claude was given, or
 * a point naming something that is not there, is left out (whole, never repaired) and counted. A sentence that names an
 * institution, sponsor or record may use only the numbers of its own rows (and the search's main figures), so one hospital is
 * never given another's number. Null when nothing is left.
 */
export function checkSearchSummary(raw: RawSearchSummary, given: string): SearchSummary | null {
  const g = JSON.parse(given) as { tables: { total: number; rows: string[][] }[] } & Record<string, unknown>;
  const { right, known } = grounding(given, g.tables, { ...g, tables: g.tables.map((t) => t.total) });
  let dropped = 0;
  const keep = (ok: boolean) => ok || (dropped++, false);
  // A full stop inside a name ("St. Mary's", "e.g.") does not end a sentence: the next word must follow a longer one.
  const overview = raw.overview.trim().split(/(?<=[\p{L}\p{N})%]{3}[.!?])\s+(?=\p{Lu})/u).filter((s) => keep(right(s))).join(" ");
  const headline = keep(right(raw.headline)) ? raw.headline.trim() : "";
  const order = (h: string) => SUMMARY_HEADINGS.indexOf(h as (typeof SUMMARY_HEADINGS)[number]);
  const sections = raw.sections
    .filter((s) => order(s.heading) >= 0)
    .sort((a, b) => order(a.heading) - order(b.heading))
    .map((s) => ({
      heading: s.heading,
      points: s.points.filter((p) => p.text.trim() && keep(right(p.text) && known(p.names))).map((p) => p.text.trim()),
    }))
    .filter((s) => s.points.length > 0);
  if (!headline && !overview && !sections.length) return null;
  return { headline, overview, sections, dropped };
}

// ---------- names ----------

/** Work on a version that has not ended after this long was interrupted (a restart). */
export const STALE_MS = 16 * 60 * 1000;
export type VersionStatus = "results" | "summary" | "done" | "failed";
export const versionStatus = (v: { status: string; startedAt: Date }, now = Date.now()): VersionStatus =>
  v.status === "done" || v.status === "failed" ? v.status : now - v.startedAt.getTime() > STALE_MS ? "failed" : v.status === "summary" ? "summary" : "results";

// ---------- running a search again ----------

/** Registries change every day: after so many days a search is better run again before a study rests on it. */
export const OLD_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;
/** Whole days since, by the calendar (UTC). */
export const daysSince = (at: Date, now = new Date()): number => Math.max(0, Math.floor(now.getTime() / DAY_MS) - Math.floor(at.getTime() / DAY_MS));
export const agoWords = (days: number): string => (days === 0 ? "today" : days === 1 ? "yesterday" : `${days} days ago`);

/** What is said where a page found nothing. */
export const nothingSaid = (s: Pick<SearchSnapshot, "where">) =>
  s.where === "Disease epidemiology" ? "No official statistic of how common this disease is was found for these countries." : "Nothing was found on this page for this disease and these countries.";
