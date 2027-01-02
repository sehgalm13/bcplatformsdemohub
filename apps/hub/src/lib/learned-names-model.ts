import { diseaseNames, isShortForm, naming, spellings } from "./disease-names";

/** The rules for the names of a disease that Claude gathers (pure, unit-tested; `learned-names.ts`). */
export interface Learned {
  /** The usual full name. */
  name: string;
  /** Other full names of exactly the same disease. */
  names: string[];
  /** Usual short forms: understood when typed, never looked for in texts, where three letters mean many things. */
  short: string[];
  /** The same disease in French and Dutch, for the two national catalogues, and its ICD-10 categories, for records that name it by code only. */
  french?: string[];
  dutch?: string[];
  icd10?: string[];
}
const even = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/['’´`]s\b/g, "").replace(/[^a-z0-9]+/g, " ").trim();
export const searchable = {
  key: even,
  /** Whether names can be looked for at all: not for a search in a registry's own language, a code or a single letter. */
  disease: (t: string) => t.length >= 3 && t.length <= 120 && !/["()[\]{}|:]|\b(?:AND|OR|NOT)\b/.test(t) && /\p{L}{2}/u.test(t),
};
/** More would make every registry's question longer without finding more. */
export const MAX_NAMES = 10;

/** Claude's answer with only names that can be searched: one spelling each, none the hub has, no short forms, commas or opposites. What was typed is among them when it is not the usual name. */
export function standing(said: Learned, typed: string, team: string[][]): Learned {
  const clean = (s: string) => s.replace(/\s+/g, " ").trim();
  const name = clean(said.name);
  // The team's own name of the disease stays the first.
  const known = diseaseNames(name, team);
  const first = known[0];
  const seen = new Set([...known, name].flatMap(spellings).map(even));
  const names: string[] = [];
  for (const n of [...(known.some((k) => even(k) === even(name)) ? [] : [name]), ...(isShortForm(typed) || typed === typed.toUpperCase() ? [] : [typed]), ...said.names].map(clean)) {
    if (n.length < 5 || n.length > 110 || /[,;:()[\]{}"|]/.test(n) || isShortForm(n) || naming([first], n) === "other" || spellings(n).map(even).some((x) => seen.has(x))) continue;
    spellings(n).map(even).forEach((x) => seen.add(x));
    names.push(n);
  }
  const short = [...new Set([...said.short, ...(typed === typed.toUpperCase() ? [typed] : [])].map(clean).filter((s) => /^[A-Z][A-Za-z0-9-]{1,9}$/.test(s) && /[A-Z].*[A-Z]/.test(s)))].slice(0, 4);
  const few = (l: string[] = []) => [...new Set(l.map(clean).filter((n) => n.length >= 3 && n.length <= 80 && !/[,;:()[\]{}"|]/.test(n)))].slice(0, 4);
  const icd10 = [...new Set((said.icd10 ?? []).map((c) => c.trim().toUpperCase()).filter((c) => /^[A-TV-Z]\d{2}(?:\.\d)?$/.test(c)))].slice(0, 5);
  return { name: first, names: names.slice(0, MAX_NAMES), short, french: few(said.french), dutch: few(said.dutch), icd10 };
}

/** The team's groups with what was gathered for them, and a group of its own for every other disease. */
export function withLearned(team: string[][], learned: Learned[]): { all: string[][]; gathered: Set<string>; /** The disease a short form or a wider word was gathered for, by what was typed. */ shorts: Map<string, string> } {
  const gathered = new Set<string>();
  const shorts = new Map<string, string>();
  const owner = new Map(team.flatMap((g, i) => g.flatMap((n) => spellings(n).map((s) => [even(s), i] as const))));
  const all = team.map((g) => [...g]);
  for (const l of learned) {
    const at = owner.get(even(l.name));
    const group = at === undefined ? [l.name] : all[at];
    for (const n of l.names) {
      // A name that another group has belongs there.
      const o = owner.get(even(n));
      if (o !== undefined || group.some((x) => even(x) === even(n))) continue;
      group.push(n);
      gathered.add(even(n));
      if (at !== undefined) spellings(n).forEach((s) => owner.set(even(s), at));
    }
    // Typed, a short form finds its disease; it is never looked for itself.
    for (const s of l.short) if (!owner.has(even(s)) && !shorts.has(even(s))) shorts.set(even(s), group[0]);
    if (at === undefined) {
      group.forEach((n) => spellings(n).forEach((s) => owner.set(even(s), all.length)));
      all.push(group);
    }
  }
  return { all, gathered, shorts };
}
