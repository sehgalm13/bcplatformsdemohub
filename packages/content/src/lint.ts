import type { BannedTerms, Capability, Claim } from "./schemas";

export type Level = "error" | "warning";

export interface Issue {
  level: Level;
  rule: string;
  message: string;
  file?: string;
  line?: number;
}

export interface LintOptions {
  claims: Claim[];
  capabilities: Capability[];
  banned: BannedTerms;
  /** TODO-CLAIM and TODO owners become errors. */
  strict?: boolean;
  /** "account-page" adds pricing, competitor and other-prospect checks. */
  mode?: "content" | "account-page";
  /** Names of other accounts; any mention is an error on an account page. */
  otherAccountNames?: string[];
  file?: string;
}

export const REF_RE = /\[\[(claim|cap):([a-z0-9-]+)\]\]/g;
export const SIMULATOR_LABEL = "Illustrative (synthetic data)";

const FIGURE_RE = /(?<![\w-])\d[\d,.]*(?:\s?%|\+|x\b)?/g;
const FIGURE_WORD_RE = /\b(hundreds|thousands|millions|billions|dozens)\b/gi;
const CERT_RE =
  /\b(ISO\s?(?:\/?\s?IEC\s?)?\d{4,5}|SOC\s?[123]|HITRUST|FedRAMP|certified|certification|accredited|compliant)\b/gi;
const ISO_DATE_RE = /\b\d{4}-\d{2}-\d{2}\b/g;
const ORDERED_LIST_RE = /^(\s*)\d+[.)]\s/;

function escapeRe(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function termRe(term: string) {
  return new RegExp(`(?<![\\w-])${escapeRe(term)}(?![\\w-])`, "gi");
}

/**
 * Prepare prose for scanning: drop code, HTML tag syntax (but keep comment text,
 * since Slidev speaker notes live in comments), link targets and dates.
 * Line count is preserved so issues point at the right line.
 */
function prepare(text: string): string[] {
  let inFence = false;
  return text.split(/\r?\n/).map((raw) => {
    if (/^\s*(```|~~~)/.test(raw)) {
      inFence = !inFence;
      return "";
    }
    if (inFence) return "";
    return raw
      .replace(REF_RE, " ")
      .replace(/`[^`]*`/g, " ")
      .replace(/<!--|-->/g, " ")
      .replace(/<[^>]+>/g, " ")
      .replace(/\]\([^)]*\)/g, "] ")
      .replace(ISO_DATE_RE, " ")
      .replace(ORDERED_LIST_RE, "$1");
  });
}

export function lintText(text: string, opts: LintOptions): Issue[] {
  const issues: Issue[] = [];
  const claimIds = new Set(opts.claims.map((c) => c.id));
  const capIds = new Set(opts.capabilities.map((c) => c.id));
  const add = (level: Level, rule: string, message: string, line?: number) =>
    issues.push({ level, rule, message, file: opts.file, line });

  // References must resolve.
  text.split(/\r?\n/).forEach((line, i) => {
    for (const m of line.matchAll(REF_RE)) {
      const [, kind, id] = m;
      const known = kind === "claim" ? claimIds.has(id) : capIds.has(id);
      if (!known) add("error", "unknown-ref", `Unknown ${kind} id "${id}"`, i + 1);
    }
  });

  const accountPage = opts.mode === "account-page";
  const strict = opts.strict || accountPage;

  prepare(text).forEach((line, i) => {
    const n = i + 1;
    let scan = line;
    for (const name of opts.banned.allowed_names) scan = scan.replace(termRe(name), " ");

    if (scan.includes("TODO-CLAIM")) {
      add(strict ? "error" : "warning", "todo-claim", "TODO-CLAIM marker: a claim entry is still needed", n);
      scan = scan.replaceAll("TODO-CLAIM", " ");
    }

    for (const m of scan.matchAll(CERT_RE)) {
      add("error", "unreferenced-certification", `Certification term "${m[0]}" must come from a claim`, n);
    }
    scan = scan.replace(CERT_RE, " ");
    for (const m of scan.matchAll(FIGURE_RE)) {
      add("error", "unreferenced-figure", `Figure "${m[0].trim()}" has no [[claim:id]] reference`, n);
    }
    for (const m of scan.matchAll(FIGURE_WORD_RE)) {
      add("error", "unreferenced-figure", `Quantity word "${m[0]}" needs a claim-backed number instead`, n);
    }
    for (const term of opts.banned.hype) {
      if (termRe(term).test(scan)) add("error", "hype-word", `Hype word "${term}"`, n);
    }
    for (const term of opts.banned.retired_products) {
      if (termRe(term).test(scan))
        add("error", "retired-product", `"${term}" is not a current product`, n);
    }

    if (accountPage) {
      for (const term of opts.banned.competitors) {
        if (termRe(term).test(scan)) add("error", "competitor", `Competitor mention "${term}"`, n);
      }
      for (const src of opts.banned.pricing_patterns) {
        if (new RegExp(src, "i").test(scan)) add("error", "pricing", "Pricing information", n);
      }
      for (const name of opts.otherAccountNames ?? []) {
        if (name.trim() && termRe(name).test(scan))
          add("error", "other-prospect", `Mentions another prospect ("${name}")`, n);
      }
    }
  });

  return issues;
}

const DAY = 24 * 60 * 60 * 1000;
export const CLAIM_GRACE_DAYS = 30;

/** Claim file health: expiry (30-day grace) and placeholder owners/sources. */
export function checkClaims(
  claims: Claim[],
  capabilities: Capability[],
  opts: { today?: Date; strict?: boolean; file?: string } = {},
): Issue[] {
  const today = opts.today ?? new Date();
  const issues: Issue[] = [];
  const seen = new Set<string>();
  const add = (level: Level, rule: string, message: string) =>
    issues.push({ level, rule, message, file: opts.file });

  for (const c of claims) {
    if (seen.has(c.id)) add("error", "duplicate-claim", `Duplicate claim id "${c.id}"`);
    seen.add(c.id);

    const due = new Date(`${c.review_by}T00:00:00Z`);
    const overdueDays = Math.floor((today.getTime() - due.getTime()) / DAY);
    if (overdueDays > CLAIM_GRACE_DAYS) {
      add("error", "claim-expired", `Claim "${c.id}" review_by ${c.review_by} is ${overdueDays} days overdue`);
    } else if (overdueDays > 0) {
      add(
        "warning",
        "claim-review-due",
        `Claim "${c.id}" review_by ${c.review_by} passed; fails in ${CLAIM_GRACE_DAYS - overdueDays} days`,
      );
    }
    for (const field of ["owner", "source"] as const) {
      if (/^TODO/i.test(c[field])) {
        add(opts.strict ? "error" : "warning", `todo-${field}`, `Claim "${c.id}" has placeholder ${field}`);
      }
    }
  }

  const capSeen = new Set<string>();
  for (const cap of capabilities) {
    if (capSeen.has(cap.id)) add("error", "duplicate-capability", `Duplicate capability id "${cap.id}"`);
    capSeen.add(cap.id);
    if (cap.claim && !seen.has(cap.claim)) {
      add("error", "unknown-ref", `Capability "${cap.id}" points to unknown claim "${cap.claim}"`);
    }
    if (cap.status === "available" && !cap.claim) {
      add("error", "capability-unsourced", `Available capability "${cap.id}" needs a claim`);
    }
  }
  return issues;
}
