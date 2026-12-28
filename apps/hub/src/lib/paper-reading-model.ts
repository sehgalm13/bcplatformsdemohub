import { numbersIn, type CountUnit, type PeopleCount } from "./participants-model";

/** What Claude answers for one paper (`content/sites/participants-prompt.md`). */
export interface RawReading {
  id: string;
  groups: { n: number; unit: CountUnit; planned: boolean; quote: string }[];
}
export const UNITS = ["people", "pregnancies", "samples", "families"] as const satisfies readonly CountUnit[];

/** How a text is compared with a quote: typography, spaces, dashes and case evened out; letters and figures untouched. */
export const evenOut = (s: string) =>
  s
    .normalize("NFKC")
    .replace(/[\u2010-\u2015\u2212]/g, "-")
    .replace(/[\u2018\u2019\u201b\u02bc]/g, "'")
    .replace(/[\u201c\u201d\u201e]/g, '"')
    .replace(/[\u200b-\u200f\u2060-\u2063\ufeff]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();

/**
 * Claude's answer for one paper, checked against its title and abstract: a number is kept only when its quote stands
 * there word for word and holds that number. Null when nothing is left, or when the paper gives none. When one group of
 * several fails, all are dropped: the rest would look like the whole.
 */
export function checkReading(raw: RawReading, text: string): PeopleCount | null | "failed" {
  const whole = evenOut(text);
  const groups = raw.groups.slice(0, 6);
  if (!groups.length) return null;
  const good = groups.every((g) => Number.isInteger(g.n) && g.n > 0 && evenOut(g.quote).length > 3 && whole.includes(evenOut(g.quote)) && numbersIn(g.quote).includes(g.n));
  if (!good) return "failed";
  const said = [...new Set(groups.map((g) => g.quote.replace(/\s+/g, " ").trim()))].join(" … ");
  const units = groups.map((g) => g.unit);
  return {
    counts: groups.map((g) => g.n),
    said: said.length > 600 ? `${said.slice(0, 599)}…` : said,
    ...(units.some((u) => u !== "people") ? { units } : {}),
    ...(groups.every((g) => g.planned) ? { planned: true as const } : {}),
  };
}
