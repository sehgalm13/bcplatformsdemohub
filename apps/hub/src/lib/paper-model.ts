import { cellText, PARTNER_COLUMN, shownCell, type SnapTable } from "./saved-search-model";

/**
 * How a list of a saved search stands on an A4 page (Save as PDF): every column it has, none cut and none running over the
 * edge. Numbers and short words keep a column of their own; places, holders and long texts stand under the name. Pure; unit-tested.
 */

/** Said under the name without their heading: what they are is plain. */
const PLAIN = ["City", "Country", "Countries", "Region", "Journal", "Lead sponsor", "Study", "Holder", "Data holder", "Data custodian (publisher)", "Biobank", "Institution", "Institutions conducting", "Name in English"];
/** The longest text that keeps a column (characters); a column mostly short may hold a few longer ones. */
const SHORT = 36;
const MOSTLY = { average: 22, longest: 60 };
/** Under the name, or right after it when that is all there is and it is this short. */
const BESIDE = 45;
/** Columns beside the name that A4 has room for. */
export const MOST = 8;

export interface PaperColumns {
  /** Columns of their own, beside the first. */
  cols: number[];
  /** Under the name, those without a heading first. */
  under: { col: number; label?: string }[];
  /** The plain facts are short enough to follow the name on its line. */
  beside: boolean;
}

export function paperColumns(t: SnapTable): PaperColumns {
  const said = t.columns.map((c, j) => t.rows.map((r) => shownCell(c.label, r[j] ?? "").t.trim()));
  // A column nobody filled says nothing; our partners' one does, also when it is empty.
  const used = t.columns.map((c, j) => j).filter((j) => j > 0 && (t.columns[j].label === PARTNER_COLUMN || said[j].some(Boolean)));
  const longest = (j: number) => Math.max(0, ...said[j].map((s) => s.length));
  const short = (j: number) => longest(j) <= SHORT || (longest(j) <= MOSTLY.longest && said[j].reduce((n, s) => n + s.length, 0) / Math.max(1, said[j].length) <= MOSTLY.average);
  const own = used.filter((j) => t.columns[j].num || t.columns[j].label === PARTNER_COLUMN || (!PLAIN.includes(t.columns[j].label) && short(j)));
  // A list with hardly any other column (names and places) shows its short facts as columns.
  if (own.length <= 1) own.push(...used.filter((j) => !own.includes(j) && short(j)).slice(0, 3));
  own.sort((a, b) => a - b);
  const texts = own.filter((j) => !t.columns[j].num && t.columns[j].label !== PARTNER_COLUMN).sort((a, b) => longest(b) - longest(a));
  const moved = texts.slice(0, Math.max(0, own.length - MOST));
  const cols = own.filter((j) => !moved.includes(j));
  const under = used.filter((j) => !cols.includes(j)).map((col) => (PLAIN.includes(t.columns[col].label) ? { col } : { col, label: t.columns[col].label }));
  const plain = under.filter((u) => !u.label);
  return { cols, under: [...plain, ...under.filter((u) => u.label)], beside: plain.reduce((n, u) => n + longest(u.col) + 3, 0) <= BESIDE };
}

/** What stands under a row's name: a line of plain facts, then a line for each that needs its heading. */
export function underName(t: SnapTable, row: number, under: PaperColumns["under"]): { plain: string; more: { label: string; text: string }[] } {
  const text = (j: number) => cellText(t.rows[row][j] ?? "").trim();
  return {
    plain: under.filter((u) => !u.label).map((u) => text(u.col)).filter(Boolean).join(" · "),
    more: under.flatMap((u) => (u.label && text(u.col) ? [{ label: u.label, text: text(u.col) }] : [])),
  };
}
