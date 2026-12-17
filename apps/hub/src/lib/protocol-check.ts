/**
 * Checks on what Claude proposes from a protocol (pure, unit-tested). Nothing reaches the consultant
 * unless it can be traced to the protocol's own words:
 * - every item's quote must occur in the stored protocol text (whitespace, line-break hyphenation,
 *   typographic quotes and dashes and case may differ); items whose quote is not found are dropped;
 * - every number in an item's values must appear in its quote; a number that does not is removed
 *   (and said so), the item stays;
 * - codes are checked for their system's format (LOINC also for its check digit) and marked as on the
 *   team's list or "AI-suggested, check";
 * - sentences of the protocol that no item quotes are listed, so nothing is silently left out.
 */

export const ITEM_KINDS = ["inclusion", "exclusion", "index", "arm", "outcome", "covariate", "period"] as const;
export type ItemKind = (typeof ITEM_KINDS)[number];
export const ITEM_DOMAINS = ["condition", "drug", "measurement", "procedure", "demographic", "observation", "death", "other"] as const;
export type ItemDomain = (typeof ITEM_DOMAINS)[number];
export const CODE_SYSTEMS = ["ICD-10", "ICD-10-CM", "ATC", "LOINC", "SNOMED CT", "OMOP"] as const;
export type CodeSystem = (typeof CODE_SYSTEMS)[number];

export interface ItemValues {
  minAge?: number;
  maxAge?: number;
  days?: number;
  months?: number;
  years?: number;
  /** A date or year as written in the quote (e.g. "2015", "2015-01-01"). */
  from?: string;
  to?: string;
}

/** One item as Claude proposes it (the structured output). */
export interface ProposedItem {
  kind: ItemKind;
  domain: ItemDomain;
  arm: string;
  wording: string;
  quote: string;
  values: ItemValues;
  codes: { system: CodeSystem; code: string }[];
  decision: string;
}

export type CodeOrigin = "team" | "ai" | "user";
export interface CheckedCode {
  system: CodeSystem;
  code: string;
  origin: CodeOrigin;
  /** "" when the format is right; else what is wrong. */
  problem: string;
}

export interface CheckedItem extends Omit<ProposedItem, "codes"> {
  codes: CheckedCode[];
  /** Where the quote sits in the stored text (for highlighting). */
  span: [number, number];
  /** Values removed because their number is not in the quote. */
  removed: string[];
}

export interface ItemCheck {
  items: CheckedItem[];
  dropped: { wording: string; quote: string; why: string }[];
}

// ---------- quote matching ----------

const FOLD: Record<string, string> = {
  "\u2018": "'", "\u2019": "'", "\u201A": "'", "\u201B": "'", "\u2032": "'",
  "\u201C": '"', "\u201D": '"', "\u201E": '"', "\u2033": '"',
  "\u2010": "-", "\u2011": "-", "\u2012": "-", "\u2013": "-", "\u2014": "-", "\u2212": "-",
  "\u2264": "<=", "\u2265": ">=", "\u00A0": " ", "\u202F": " ", "\u2009": " ",
  "\uFB01": "fi", "\uFB02": "fl", "\uFB00": "ff", "\uFB03": "ffi", "\uFB04": "ffl",
};

/**
 * The text folded for matching, with a map from each folded character back to its index in the
 * original. Folding: lower case, typographic quotes/dashes/ligatures to plain, every run of whitespace
 * to one space, and a hyphen at a line break joined ("eli-\ngible" -> "eligible").
 */
export function foldWithMap(text: string): { folded: string; map: number[] } {
  let folded = "";
  const map: number[] = [];
  let i = 0;
  let lastSpace = true;
  while (i < text.length) {
    const ch = text[i];
    // hyphen + line break (+ indentation) between letters: drop both
    if ((ch === "-" || ch === "\u00AD") && /[\p{L}]/u.test(text[i - 1] ?? "")) {
      const m = text.slice(i + 1).match(/^[ \t]*\r?\n[ \t]*/);
      if (m && /[\p{L}]/u.test(text[i + 1 + m[0].length] ?? "")) {
        i += 1 + m[0].length;
        continue;
      }
    }
    if (ch === "\u00AD") {
      i++;
      continue;
    }
    if (/\s/.test(ch) || ch === "\u00A0" || ch === "\u202F" || ch === "\u2009") {
      if (!lastSpace) {
        folded += " ";
        map.push(i);
        lastSpace = true;
      }
      i++;
      continue;
    }
    const rep = (FOLD[ch] ?? ch).toLowerCase();
    for (const c of rep) {
      folded += c;
      map.push(i);
    }
    lastSpace = false;
    i++;
  }
  return { folded, map };
}

/** Where `quote` occurs in `text` (folded matching), as [start, end) in the original text; null if not found. */
export function findQuote(text: string, quote: string, folded = foldWithMap(text)): [number, number] | null {
  const q = foldWithMap(quote).folded.trim();
  if (q.length < 8) return null; // too short to be a criterion
  const at = folded.folded.indexOf(q);
  if (at < 0) return null;
  const start = folded.map[at];
  const end = folded.map[at + q.length - 1] + 1;
  return [start, end];
}

// ---------- numbers ----------

const NUMBER_WORDS: Record<string, number> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12,
  fifteen: 15, eighteen: 18, twenty: 20, thirty: 30, sixty: 60, ninety: 90,
};
/** The numbers a quote states, as digits or as common number words. */
export function numbersIn(quote: string): Set<number> {
  const out = new Set<number>();
  for (const m of quote.matchAll(/\d+(?:[.,]\d+)?/g)) out.add(Number(m[0].replace(",", ".")));
  for (const w of quote.toLowerCase().match(/[a-z]+/g) ?? []) if (w in NUMBER_WORDS) out.add(NUMBER_WORDS[w]);
  return out;
}

const VALUE_LABEL: Record<keyof ItemValues, string> = { minAge: "minimum age", maxAge: "maximum age", days: "days", months: "months", years: "years", from: "from", to: "to" };

/** Keep only the values whose number appears in the quote; say which were removed. */
export function checkValues(values: ItemValues, quote: string): { values: ItemValues; removed: string[] } {
  const have = numbersIn(quote);
  const folded = foldWithMap(quote).folded;
  const out: ItemValues = {};
  const removed: string[] = [];
  for (const [k, v] of Object.entries(values) as [keyof ItemValues, number | string | undefined][]) {
    if (v === undefined || v === null || v === "") continue;
    const ok = typeof v === "number" ? have.has(v) : folded.includes(String(v).toLowerCase());
    if (ok) (out as Record<string, unknown>)[k] = v;
    else removed.push(`${VALUE_LABEL[k]} ${v} (not in the quote)`);
  }
  return { values: out, removed };
}

// ---------- codes ----------

/** LOINC's check digit (mod 10, as Luhn). */
export function loincCheckDigit(body: string): number {
  let sum = 0;
  const ds = body.split("").reverse().map(Number);
  ds.forEach((d, i) => {
    let x = i % 2 === 0 ? d * 2 : d;
    if (x > 9) x -= 9;
    sum += x;
  });
  return (10 - (sum % 10)) % 10;
}

export function codeProblem(system: CodeSystem, raw: string): string {
  const code = raw.trim().toUpperCase();
  switch (system) {
    case "ICD-10":
      return /^[A-Z]\d{2}(\.[0-9A-Z]{1,4})?$/.test(code) ? "" : "not an ICD-10 code (a letter, two digits, optionally a dot and more)";
    case "ICD-10-CM":
      return /^[A-Z]\d[0-9A-Z](\.[0-9A-Z]{1,4})?$/.test(code) ? "" : "not an ICD-10-CM code";
    case "ATC":
      return /^[A-Z](\d{2}([A-Z]([A-Z](\d{2})?)?)?)?$/.test(code) ? "" : "not an ATC code (e.g. L01EB or L01EB02)";
    case "LOINC": {
      const m = code.match(/^(\d{1,7})-(\d)$/);
      if (!m) return "not a LOINC code (digits, a hyphen and a check digit)";
      return loincCheckDigit(m[1]) === Number(m[2]) ? "" : "LOINC check digit does not match";
    }
    case "SNOMED CT":
      return /^\d{6,18}$/.test(code) ? "" : "not a SNOMED CT identifier (6 to 18 digits)";
    case "OMOP":
      return /^\d{1,12}$/.test(code) ? "" : "not an OMOP concept id (digits)";
  }
}

export interface TeamCodes {
  /** "ICD-10:C34" etc. */
  has(system: string, code: string): boolean;
}
/** The team list as a lookup: a code matches when it is on the list or under a listed category (C34.1 under C34). */
export function teamCodes(list: { system: string; code: string }[]): TeamCodes {
  const set = new Set(list.map((c) => `${c.system}:${c.code.toUpperCase()}`));
  return {
    has(system, code) {
      const c = code.toUpperCase();
      if (set.has(`${system}:${c}`)) return true;
      const cat = c.split(".")[0];
      return (system === "ICD-10" || system === "ICD-10-CM") && (set.has(`ICD-10:${cat}`) || set.has(`ICD-10-CM:${cat}`));
    },
  };
}

export function checkCodes(codes: { system: CodeSystem; code: string }[], team: TeamCodes, origin: "ai" | "user" = "ai"): CheckedCode[] {
  const seen = new Set<string>();
  const out: CheckedCode[] = [];
  for (const c of codes) {
    const code = c.code.trim().toUpperCase();
    const key = `${c.system}:${code}`;
    if (!code || seen.has(key)) continue;
    seen.add(key);
    const problem = codeProblem(c.system, code);
    out.push({ system: c.system, code, origin: !problem && team.has(c.system, code) ? "team" : origin, problem });
  }
  return out;
}

// ---------- the whole reading ----------

export function verifyItems(text: string, proposed: ProposedItem[], team: TeamCodes): ItemCheck {
  const folded = foldWithMap(text);
  const items: CheckedItem[] = [];
  const dropped: ItemCheck["dropped"] = [];
  for (const p of proposed) {
    const span = p.quote ? findQuote(text, p.quote, folded) : null;
    if (!span) {
      dropped.push({ wording: p.wording, quote: p.quote, why: p.quote && foldWithMap(p.quote).folded.trim().length < 8 ? "quote too short to check" : "quote not found in the protocol" });
      continue;
    }
    const { values, removed } = checkValues(p.values ?? {}, p.quote);
    items.push({ ...p, values, removed, span, codes: checkCodes(p.codes ?? [], team), arm: p.arm ?? "", decision: p.decision ?? "" });
  }
  return { items, dropped };
}

/** Sentences or list lines of the protocol that no quote covers (headings and short lines left out). */
export function uncoveredSentences(text: string, spans: [number, number][]): string[] {
  const out: string[] = [];
  const re = /[^\n.;]+[.;]?/g;
  for (const m of text.matchAll(re)) {
    const s = m[0].trim().replace(/^([-•*·]|\(?[0-9a-z]{1,3}[.)])\s+/i, "");
    if (s.split(/\s+/).length < 5) continue;
    const start = m.index!;
    const end = start + m[0].length;
    const len = m[0].trim().length;
    const overlap = spans.reduce((n, [a, b]) => n + Math.max(0, Math.min(b, end) - Math.max(a, start)), 0);
    const covered = overlap >= len * 0.5;
    if (!covered) out.push(s);
  }
  return out;
}
