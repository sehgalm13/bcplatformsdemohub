/**
 * Checks on what Claude proposes from a protocol (pure, unit-tested). Nothing reaches the consultant
 * unless it can be traced to the protocol's own words:
 * - every item's quote must occur in the stored protocol text (whitespace, line-break hyphenation,
 *   typographic quotes and dashes and case may differ); items whose quote is not found are dropped;
 * - every number in an item's values must appear in its quote; a number that does not is removed
 *   (and said so), the item stays;
 * - codes are checked for their system's format (LOINC also for its check digit); every code Claude
 *   gives is "AI-suggested" until a person confirms it (there is no team code list);
 * - sentences of the protocol that no item quotes are listed, so nothing is silently left out.
 */

export const ITEM_KINDS = ["inclusion", "exclusion", "index", "arm", "outcome", "covariate", "period"] as const;
export type ItemKind = (typeof ITEM_KINDS)[number];
export const ITEM_DOMAINS = ["condition", "drug", "measurement", "procedure", "demographic", "observation", "death", "other"] as const;
export type ItemDomain = (typeof ITEM_DOMAINS)[number];
export const CODE_SYSTEMS = ["ICD-10", "ICD-10-CM", "ATC", "LOINC", "SNOMED CT", "OMOP"] as const;
export type CodeSystem = (typeof CODE_SYSTEMS)[number];

/** An example per code system, for input placeholders. */
export const CODE_EXAMPLE: Record<string, string> = {
  "ICD-10": "C34, C34.1",
  "ICD-10-CM": "C34.90",
  ATC: "L01EB02",
  LOINC: "21667-1",
  "SNOMED CT": "a SNOMED CT concept ID (digits)",
  OMOP: "an OMOP concept ID (digits)",
};

export interface ItemValues {
  minAge?: number;
  maxAge?: number;
  days?: number;
  months?: number;
  years?: number;
  /** A date or year as written in the quote (e.g. "2015", "2015-01-01"). */
  from?: string;
  to?: string;
  /** Fields the team marked as not applying to this item ("window", "minAge", …): not asked for again. */
  skip?: string[];
}

/** One item as Claude proposes it (the structured output). */
export interface ProposedItem {
  kind: ItemKind;
  domain: ItemDomain;
  arm: string;
  wording: string;
  quote: string;
  values: ItemValues;
  codes: { system: CodeSystem; code: string; meaning?: string }[];
  decision: string;
  /** The time window as the protocol states it ("within 365 days before the index date"), or "". */
  window?: string;
  /** The passage that states the window when it is not in `quote` (for example one look-back for all covariates). */
  windowQuote?: string;
}

/**
 * ai: suggested by Claude, not confirmed yet ("AI-suggested"); checked: suggested by Claude and confirmed by
 * a person ("AI-suggested, manually confirmed"); user: typed by a person ("Manually entered").
 */
export type CodeOrigin = "ai" | "checked" | "user";
/**
 * A stored origin as it is shown today. Codes saved before December 2026 may say "team" (the team code
 * list, now removed) or "protocol" (printed in the protocol): both were given by Claude and nobody
 * ticked them, so they are AI-suggested until checked.
 */
export function codeOrigin(o: unknown): CodeOrigin {
  return o === "user" || o === "checked" ? o : "ai";
}
export interface CheckedCode {
  system: CodeSystem;
  code: string;
  origin: CodeOrigin;
  /** "" when the format is right; else what is wrong. */
  problem: string;
  /** What the code stands for, in Claude's words ("Infliximab"), to compare with the code system's own browser; absent when not known. */
  meaning?: string;
}

/**
 * A code's meaning as Claude gave it, made safe to show: one line, at most 120 characters, no web addresses
 * or emails (links come only from the hub's own look-up), "" when nothing useful is left.
 */
export function cleanMeaning(m: unknown): string {
  if (typeof m !== "string") return "";
  const t = m
    .replace(/https?:\/\/[^\s)]+|www\.[^\s)]+|[^\s(]+@[^\s)]+/gi, "")
    .replace(/[(\[]\s*(see|at|via|from|contact)?\s*[)\]]/gi, "")
    .replace(/,?\s*\b(see|contact|at|via)\s*$/i, "")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^[-–—:;,.\s]+|[-–—:;,.\s]+$/g, "");
  if (!t || /^(n\/?a|none|unknown|not sure)$/i.test(t)) return "";
  return t.length > 120 ? `${t.slice(0, 119).trimEnd()}…` : t;
}

export interface CheckedItem extends Omit<ProposedItem, "codes" | "window" | "windowQuote"> {
  codes: CheckedCode[];
  window: string;
  windowQuote: string;
  /** Where the window's own passage sits, when it has one. */
  windowSpan?: [number, number];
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
  // The decimal point of British journals ("12·4").
  "·": ".",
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
export function foldWithMap(text: string, breakHyphen: "join" | "keep" = "join"): { folded: string; map: number[] } {
  let folded = "";
  const map: number[] = [];
  let i = 0;
  let lastSpace = true;
  while (i < text.length) {
    const ch = text[i];
    // hyphen + line break (+ indentation) between letters: joined ("with-\nin" -> "within"), or with
    // "keep" the hyphen stays ("with-in"), as a reader may quote it either way
    if ((ch === "-" || ch === "\u00AD") && /[\p{L}]/u.test(text[i - 1] ?? "")) {
      const m = text.slice(i + 1).match(/^[ \t]*\r?\n[ \t]*/);
      if (m && /[\p{L}]/u.test(text[i + 1 + m[0].length] ?? "")) {
        if (breakHyphen === "keep" && ch === "-") {
          folded += "-";
          map.push(i);
        }
        i += 1 + m[0].length;
        continue;
      }
    }
    // soft hyphens, zero-width characters and control characters PDF text extraction leaves behind
    if (ch === "\u00AD" || /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u200B-\u200D\u2060\uFEFF]/.test(ch)) {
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
  for (const f of [folded, () => foldWithMap(text, "keep")]) {
    const ff = typeof f === "function" ? f() : f;
    const at = ff.folded.indexOf(q);
    if (at < 0) continue;
    return [ff.map[at], ff.map[at + q.length - 1] + 1];
  }
  return null;
}

// ---------- dates ----------

const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const MON = "(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\\.?";
const pad = (n: number) => String(n).padStart(2, "0");
const monthOf = (w: string) => MONTHS.findIndex((m) => m.startsWith(w.toLowerCase().replace(".", "").slice(0, 3))) + 1;
const validDay = (y: number, m: number, d: number) => m >= 1 && m <= 12 && d >= 1 && d <= new Date(Date.UTC(y, m, 0)).getUTCDate();

/**
 * The dates a quote states, as ISO strings (YYYY-MM-DD, and YYYY-MM for a month and year): "1 January 2015",
 * "January 1, 2015", "2015-01-01", "01.01.2015" (day first) and "June 2025". The same date in another notation,
 * never a conversion (slashed dates are left out: day and month order is ambiguous).
 */
export function datesIn(quote: string): Set<string> {
  const out = new Set<string>();
  const q = quote.replace(/\s+/g, " ");
  const add = (y: number, m: number, d?: number) => {
    if (d === undefined) {
      if (m >= 1 && m <= 12) out.add(`${y}-${pad(m)}`);
    } else if (validDay(y, m, d)) out.add(`${y}-${pad(m)}-${pad(d)}`);
  };
  for (const m of q.matchAll(new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)? (?:of )?${MON},? (\\d{4})\\b`, "gi"))) add(+m[3], monthOf(m[2]), +m[1]);
  for (const m of q.matchAll(new RegExp(`\\b${MON} (\\d{1,2})(?:st|nd|rd|th)?,? (\\d{4})\\b`, "gi"))) add(+m[3], monthOf(m[1]), +m[2]);
  for (const m of q.matchAll(/\b(\d{4})-(\d{2})-(\d{2})\b/g)) add(+m[1], +m[2], +m[3]);
  for (const m of q.matchAll(/\b(\d{1,2})\.(\d{1,2})\.(\d{4})\b/g)) add(+m[3], +m[2], +m[1]);
  for (const m of q.matchAll(new RegExp(`\\b${MON} (\\d{4})\\b`, "gi"))) add(+m[2], monthOf(m[1]));
  return out;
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

const VALUE_LABEL: Record<Exclude<keyof ItemValues, "skip">, string> = { minAge: "minimum age", maxAge: "maximum age", days: "days", months: "months", years: "years", from: "from", to: "to" };

/** Keep only the values whose number appears in the quote; say which were removed. */
export function checkValues(values: ItemValues, quote: string): { values: ItemValues; removed: string[] } {
  const have = numbersIn(quote);
  const folded = foldWithMap(quote).folded;
  const dates = datesIn(quote);
  const out: ItemValues = {};
  const removed: string[] = [];
  for (const [k, v] of Object.entries(values) as [Exclude<keyof ItemValues, "skip">, number | string | undefined][]) {
    if ((k as string) === "skip") continue;
    if (v === undefined || v === null || v === "") continue;
    const ok = typeof v === "number" ? have.has(v) : folded.includes(String(v).toLowerCase()) || dates.has(String(v).trim());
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

export function checkCodes(codes: { system: CodeSystem; code: string; meaning?: string }[], origin: CodeOrigin = "ai"): CheckedCode[] {
  const seen = new Set<string>();
  const out: CheckedCode[] = [];
  for (const c of codes) {
    const code = c.code.trim().toUpperCase();
    const key = `${c.system}:${code}`;
    if (!code || seen.has(key)) continue;
    seen.add(key);
    const problem = codeProblem(c.system, code);
    const meaning = cleanMeaning(c.meaning);
    out.push({ system: c.system, code, origin, problem, ...(meaning ? { meaning } : {}) });
  }
  return out;
}

/**
 * Where a code is printed in the protocol text as a whole code (a hint for checking it) (C34 is not found in "C34.1"; a sentence's
 * full stop after it is fine); -1 when it is not.
 */
export function codeInText(text: string, code: string): number {
  const c = code.trim();
  if (!c) return -1;
  const re = new RegExp(`(?<![A-Za-z0-9.\\-])${c.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![A-Za-z0-9]|[.\\-][A-Za-z0-9])`, "i");
  return text.search(re);
}

// ---------- the whole reading ----------

export function verifyItems(text: string, proposed: ProposedItem[]): ItemCheck {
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
    // Every code Claude gives, even one copied from the protocol, is AI-suggested until a person checks it.
    const codes = checkCodes(p.codes ?? []);
    const w = checkWindow(text, folded, p.window ?? "", p.windowQuote ?? "", p.quote);
    if (w.removed) removed.push(w.removed);
    items.push({ ...p, values, removed, span, codes, arm: p.arm ?? "", decision: p.decision ?? "", window: w.window, windowQuote: w.windowQuote, ...(w.windowSpan ? { windowSpan: w.windowSpan } : {}) });
  }
  return { items, dropped };
}

/**
 * A window is kept only when its passage is in the protocol (its own `windowQuote`, else the item's quote)
 * and every number it states is in that passage or the item's quote; otherwise it is removed, and said so.
 */
export function checkWindow(text: string, folded: ReturnType<typeof foldWithMap>, window: string, windowQuote: string, quote: string): { window: string; windowQuote: string; windowSpan?: [number, number]; removed?: string } {
  const w = window.trim();
  const wq = windowQuote.trim();
  if (!w) return { window: "", windowQuote: "" };
  let windowSpan: [number, number] | undefined;
  if (wq) {
    const found = findQuote(text, wq, folded);
    if (!found) return { window: "", windowQuote: "", removed: `window "${w}" (its passage is not in the protocol)` };
    windowSpan = found;
  }
  const have = new Set([...numbersIn(quote), ...numbersIn(wq)]);
  const missing = [...numbersIn(w)].filter((n) => !have.has(n));
  if (missing.length) return { window: "", windowQuote: "", removed: `window "${w}" (${missing.join(", ")} not in the quote)` };
  return { window: w, windowQuote: wq, ...(windowSpan ? { windowSpan } : {}) };
}

/**
 * Sentences or list lines of the protocol that no quote covers (headings and short lines left out); with
 * `within`, only those inside these ranges (the sections Claude reads).
 */
export function uncoveredSentences(text: string, spans: [number, number][], within?: [number, number][]): string[] {
  const out: string[] = [];
  const re = /[^\n.;]+[.;]?/g;
  for (const m of text.matchAll(re)) {
    const s = m[0].trim().replace(/^([-•*·]|\(?[0-9a-z]{1,3}[.)])\s+/i, "");
    if (s.split(/\s+/).length < 5) continue;
    const start = m.index!;
    const end = start + m[0].length;
    if (within && !within.some(([a, b]) => start >= a && start < b)) continue;
    const len = m[0].trim().length;
    const overlap = spans.reduce((n, [a, b]) => n + Math.max(0, Math.min(b, end) - Math.max(a, start)), 0);
    const covered = overlap >= len * 0.5;
    if (!covered) out.push(s);
  }
  return out;
}

const LIST_START = /^(\(?[0-9]{1,2}(\.[0-9]{1,2})*[.)]|\(?[a-z][.)]|\(?[ivx]{1,4}[.)]|[-•*·▪◦o–]\s|[A-Z][A-Za-z ]{0,40}:\s)/;
const isCaps = (s: string) => /[A-Z]/.test(s) && !/[a-z]/.test(s);

/**
 * Text cited from a PDF keeps the printed lines: every line of the page ends where the PDF's column
 * ended, so it fills a third of the box. Lines that are a paragraph wrapped by the PDF are joined with a
 * space; real breaks stay: blank lines, short lines (headings, "Page 1 of 74"), list items, lines in
 * capitals, a sentence end followed by a capital, and a hyphen at a line end (kept as it was, so a quote
 * with "first-line" or "treat-ment" still matches). Only the line breaks change, so quotes still match.
 */
export function reflowPdfText(text: string): string {
  return text
    .split(/\n[ \t]*\n/)
    .map((para) => {
      const lines = para.split("\n").map((l) => l.replace(/\s+$/, ""));
      const longest = Math.max(...lines.map((l) => l.trim().length));
      const wrapAt = Math.max(30, Math.round(longest * 0.6));
      let out = lines[0] ?? "";
      for (let i = 1; i < lines.length; i++) {
        const prev = lines[i - 1].trim();
        const next = lines[i].trim();
        const join =
          prev.length >= wrapAt &&
          next.length > 0 &&
          !prev.endsWith("-") &&
          !LIST_START.test(next) &&
          !isCaps(prev) &&
          !isCaps(next) &&
          !(/[.!?:;]["')\]]?$/.test(prev) && /^["'(\[]?[A-Z0-9]/.test(next));
        out += join ? ` ${next}` : `\n${lines[i]}`;
      }
      return out;
    })
    .join("\n\n");
}
