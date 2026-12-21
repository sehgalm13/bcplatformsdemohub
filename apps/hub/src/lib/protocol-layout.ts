/**
 * A protocol PDF's text as the extraction service returns it (Markdown per page, from PyMuPDF), made into
 * the study's protocol text with its sections and pages. Pure, unit-tested.
 *
 * - Headings become lines of their own (without "#" and "**"); table rows become "cell | cell" lines
 *   (separator rows, columns empty in every row and "<br>" inside cells removed).
 * - A table cut by a page break is joined (a repeated header row dropped only when identical); a paragraph
 *   cut by a page break is joined when the page ends mid-sentence and the next page starts in lower case.
 * - Sections come from the headings (table and figure captions are not sections); pages keep their offsets.
 * - Which sections Claude reads: `defaultSections` ticks design, population, criteria, exposure, outcomes,
 *   variables, follow-up and code lists; background, references, ethics and the like stay unticked.
 */

export interface ExtractPage {
  page: number;
  markdown: string;
}
export interface Extraction {
  tool: string;
  pageCount: number;
  pages: ExtractPage[];
  toc?: [number, string, number][];
}
export interface LayoutSection {
  title: string;
  level: number;
  page: number;
  start: number;
  end: number;
}
export interface LayoutPage {
  page: number;
  start: number;
  end: number;
  /** The page's first characters, to find it again after the text is edited. */
  opening: string;
}
export interface Layout {
  v: 2;
  tool: string;
  pageCount: number;
  pages: LayoutPage[];
  sections: LayoutSection[];
  tables: number;
  /** Indexes of the sections Claude reads; null means the defaults. */
  picks: number[] | null;
}

type Block = { kind: "heading"; level: number; text: string } | { kind: "para"; text: string } | { kind: "table"; rows: string[][] };

/** Inline Markdown to plain text: bold and italics markers, code spans, links, superscripts, escapes. */
export function inline(s: string): string {
  return s
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<sup>\s*([^<]*?)\s*<\/sup>/gi, (_, x: string) => (x ? `[${x}]` : ""))
    .replace(/<\/?[a-z][^>]*>/gi, "")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[([^\]]+)\]\((?:[^)]*)\)/g, "$1")
    .replace(/\*\*|__/g, "")
    .replace(/(^|[\s(])[*_]([^*_\s][^*_]*?)[*_](?=[\s).,;:]|$)/g, "$1$2")
    .replace(/`([^`]*)`/g, "$1")
    .replace(/\\([\\`*_{}[\]()#+\-.!|<>])/g, "$1")
    .replace(/[ \t]+/g, " ")
    .trim();
}

const SEPARATOR = /^\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?$/;
const PICTURE = /^\**\s*==>.*<==\s*\**$|^-{3,}\s*(Start|End) of picture text\s*-{3,}/i;

function cellsOf(line: string): string[] {
  const t = line.trim().replace(/^\|/, "").replace(/\|$/, "");
  return t.split("|").map(inline);
}

/**
 * Drops columns that are empty in every row (the converter sometimes adds one), and puts back a header cell
 * the converter shifted by one column: when a column holds only one cell and its neighbour is empty in that
 * row and filled in no other row where the first is, the two are one column.
 */
export function tidyTable(rows: string[][]): string[][] {
  const width = Math.max(...rows.map((r) => r.length));
  let grid = rows.map((r) => Array.from({ length: width }, (_, c) => (r[c] ?? "").trim()));
  const filled = (c: number) => grid.filter((r) => r[c] !== "").length;
  for (let c = 0; c < (grid[0]?.length ?? 0) - 1; c++) {
    const a = filled(c);
    const b = filled(c + 1);
    if (Math.min(a, b) !== 1 || grid.length < 3) continue;
    if (grid.some((r) => r[c] !== "" && r[c + 1] !== "")) continue;
    grid = grid.map((r) => [...r.slice(0, c), r[c] || r[c + 1], ...r.slice(c + 2)]);
    c--;
  }
  const keep = Array.from({ length: grid[0]?.length ?? 0 }, (_, c) => grid.some((r) => r[c] !== ""));
  return grid.map((r) => r.filter((_, c) => keep[c]));
}

/** One page's Markdown as blocks. */
export function blocksOf(markdown: string): Block[] {
  const out: Block[] = [];
  let table: string[][] | null = null;
  let para: string[] = [];
  const endPara = () => {
    if (para.length) out.push({ kind: "para", text: inline(para.join(" ")) });
    para = [];
  };
  const endTable = () => {
    if (table && table.length) out.push({ kind: "table", rows: tidyTable(table) });
    table = null;
  };
  for (const raw of markdown.split("\n")) {
    const line = raw.trimEnd();
    if (PICTURE.test(line.trim())) continue;
    if (/^\s*\|.*\|\s*$/.test(line)) {
      endPara();
      if (SEPARATOR.test(line.trim())) continue;
      (table ??= []).push(cellsOf(line));
      continue;
    }
    endTable();
    const h = line.match(/^\s*(#{1,6})\s+(.*)$/);
    if (h) {
      endPara();
      const text = inline(h[2]);
      if (text) out.push({ kind: "heading", level: h[1].length, text });
      continue;
    }
    if (!line.trim()) {
      endPara();
      continue;
    }
    // list items start their own block
    if (/^\s*([-*•]|\d{1,2}[.)]|[a-z][.)])\s+/.test(line)) endPara();
    para.push(line.trim());
  }
  endPara();
  endTable();
  return out.filter((b) => b.kind !== "para" || b.text);
}

const SENTENCE_END = /[.!?:;)\]"”’]$/;

/** Joins a page's blocks to the previous page's where the page break cut a table or a paragraph. */
function joinPages(pages: { page: number; blocks: Block[] }[]) {
  for (let i = 1; i < pages.length; i++) {
    const prev = pages[i - 1].blocks;
    const cur = pages[i].blocks;
    const last = prev[prev.length - 1];
    const first = cur[0];
    if (!last || !first) continue;
    if (last.kind === "table" && first.kind === "table" && last.rows[0]?.length === first.rows[0]?.length) {
      const rows = first.rows[0].join("|") === last.rows[0].join("|") ? first.rows.slice(1) : first.rows;
      (first as { cont?: boolean }).cont = true;
      first.rows = rows;
    } else if (last.kind === "para" && first.kind === "para" && !SENTENCE_END.test(last.text) && /^[a-z]/.test(first.text)) {
      (first as { cont?: boolean }).cont = true;
    }
  }
}

const isCaption = (t: string) => /^(table|figure|fig\.|tabelle|tableau)\s*[A-Z]?\d/i.test(t);

/** The extraction made into the protocol text, its sections and pages. */
export function fromExtraction(x: Extraction): { text: string; layout: Layout } {
  const pages = x.pages.map((p) => ({ page: p.page, blocks: blocksOf(p.markdown) }));
  joinPages(pages);
  let text = "";
  let tables = 0;
  const outPages: LayoutPage[] = [];
  const heads: { title: string; level: number; page: number; start: number }[] = [];
  for (const p of pages) {
    const start = text.length;
    for (const b of p.blocks) {
      const cont = (b as { cont?: boolean }).cont;
      if (b.kind === "table") {
        if (!cont) tables++;
        const body = b.rows.map((r) => r.join(" | ")).join("\n");
        if (!body) continue;
        text += text ? (cont ? "\n" : "\n\n") : "";
        text += body;
      } else if (b.kind === "para") {
        text += text ? (cont ? " " : "\n\n") : "";
        text += b.text;
      } else {
        text += text ? "\n\n" : "";
        if (!isCaption(b.text)) heads.push({ title: b.text, level: b.level, page: p.page, start: text.length });
        text += b.text;
      }
    }
    outPages.push({ page: p.page, start, end: text.length, opening: text.slice(start, start + 60).trim() });
  }
  const sections = sectionEnds(heads, text.length);
  return { text, layout: { v: 2, tool: x.tool, pageCount: x.pageCount, pages: outPages, sections, tables, picks: null } };
}

function sectionEnds(heads: { title: string; level: number; page: number; start: number }[], length: number): LayoutSection[] {
  return heads.map((h, i) => {
    const next = heads.slice(i + 1).find((n) => n.level <= h.level);
    return { ...h, end: next ? next.start : length };
  });
}

/** Too little text for the number of pages: a scan without a text layer. */
export function looksScanned(text: string, pageCount: number): boolean {
  return text.replace(/\s+/g, "").length < 40 * Math.max(1, pageCount);
}

// ---------- which sections Claude reads ----------

const WANTED =
  /design|data ?sources?|setting|population|eligib|inclusion|exclusion|selection|exposure|treatment|comparator|cohort|index|outcome|end ?points?|variable|covariate|confounder|definition|follow[- ]?up|period|window|look[- ]?back|wash[- ]?out|code list|codes|synopsis|abstract|study title|objective|research question|subgroup|biomarker/i;
const STRONG = /eligib|inclusion|exclusion|population|exposure|outcome|end ?points?|covariate|code list|synopsis/i;
const UNWANTED =
  /background|introduction|rationale|reference|bibliograph|ethic|administrative|amendment|abbreviation|glossary|signature|approval|publication|dissemination|safety reporting|adverse event|quality (control|assurance)|data management|archiv|funding|conflict|contact|responsible part|milestone|timeline|statistic|sample size|analysis|limitation|contents/i;

/** The sections ticked by default; a subsection follows its parent unless its own title says otherwise. */
export function defaultSections(sections: LayoutSection[]): number[] {
  const picked: boolean[] = [];
  sections.forEach((s, i) => {
    const wanted = WANTED.test(s.title) && (!UNWANTED.test(s.title) || STRONG.test(s.title));
    const unwanted = UNWANTED.test(s.title) && !STRONG.test(s.title);
    // nearest enclosing section
    let parent = -1;
    for (let j = i - 1; j >= 0; j--) if (sections[j].level < s.level && sections[j].end >= s.end) { parent = j; break; }
    picked[i] = wanted || (!unwanted && parent >= 0 && picked[parent]);
  });
  return picked.flatMap((p, i) => (p ? [i] : []));
}

export const picksOf = (l: Layout) => l.picks ?? defaultSections(l.sections);

/** The [start, end) ranges Claude reads: the picked sections, merged; the whole text when nothing is picked. */
export function pickedRanges(text: string, layout: Layout | null): [number, number][] {
  if (!layout || !layout.sections.length) return [[0, text.length]];
  const ranges = picksOf(layout)
    .map((i) => layout.sections[i])
    .filter(Boolean)
    .map((s) => [s.start, Math.min(s.end, text.length)] as [number, number])
    .sort((a, b) => a[0] - b[0]);
  const merged: [number, number][] = [];
  for (const r of ranges) {
    const last = merged[merged.length - 1];
    if (last && r[0] <= last[1]) last[1] = Math.max(last[1], r[1]);
    else merged.push([...r]);
  }
  return merged.length ? merged : [[0, text.length]];
}

/** The text Claude reads: the picked sections in order, separated by a blank line. */
export function selectedText(text: string, layout: Layout | null): string {
  return pickedRanges(text, layout)
    .map(([a, b]) => text.slice(a, b).trim())
    .join("\n\n");
}

/** Page and innermost section of a position in the text. */
export function whereIs(offset: number, layout: Layout | null): { page: number | null; section: string } {
  if (!layout) return { page: null, section: "" };
  const page = [...layout.pages].reverse().find((p) => p.start <= offset)?.page ?? null;
  let best: LayoutSection | null = null;
  for (const s of layout.sections) if (s.start <= offset && offset < s.end && (!best || s.level >= best.level)) best = s;
  return { page, section: best?.title ?? "" };
}

export function whereLabel(offset: number, layout: Layout | null): string {
  const w = whereIs(offset, layout);
  return [w.page ? `p. ${w.page}` : "", w.section].filter(Boolean).join(" · ");
}

/**
 * After the text is edited: sections and pages found again by their heading lines and openings, in order.
 * What cannot be found is left out (a section loses its place; a page merges into the one before).
 */
export function relocate(text: string, layout: Layout): Layout {
  const oldPicks = new Set(picksOf(layout).map((i) => layout.sections[i]?.title + "\u0000" + i));
  let at = 0;
  const heads: { title: string; level: number; page: number; start: number; was: number }[] = [];
  layout.sections.forEach((s, i) => {
    const re = new RegExp(`(^|\\n)${s.title.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}[ \\t]*(\\n|$)`, "g");
    re.lastIndex = at;
    const m = re.exec(text);
    if (!m) return;
    const start = m.index + m[1].length;
    heads.push({ title: s.title, level: s.level, page: s.page, start, was: i });
    at = start + s.title.length;
  });
  let pat = 0;
  const pages: LayoutPage[] = [];
  for (const p of layout.pages) {
    const i = p.opening ? text.indexOf(p.opening, pat) : -1;
    if (i < 0 && pages.length) continue;
    // the first page found starts the text (anything added above it belongs to it)
    const start = pages.length ? i : 0;
    if (pages.length) pages[pages.length - 1].end = start;
    pages.push({ ...p, start, end: text.length });
    pat = start + 1;
  }
  const sections = sectionEnds(heads, text.length);
  const picks = layout.picks === null ? null : heads.flatMap((h, j) => (oldPicks.has(h.title + "\u0000" + h.was) ? [j] : []));
  return { ...layout, pages, sections, picks };
}

/** The layout stored on a study (`protocolPages`), when it is one (older studies hold cited passages instead). */
export function layoutOf(stored: unknown): Layout | null {
  return stored && typeof stored === "object" && !Array.isArray(stored) && (stored as { v?: number }).v === 2 ? (stored as Layout) : null;
}
