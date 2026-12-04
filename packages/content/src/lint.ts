import type { BannedTerms } from "./schemas";

export type Level = "error" | "warning";

export interface Issue {
  level: Level;
  rule: string;
  message: string;
  file?: string;
  line?: number;
}

function escapeRe(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function termRe(term: string) {
  return new RegExp(`(?<![\\w-])${escapeRe(term)}(?![\\w-])`, "gi");
}

/**
 * Text a prospect will see (account pages and leave-behind drafts): no pricing, no competitor
 * names and no other prospects' names.
 */
export function lintProspectText(
  text: string,
  opts: { banned: BannedTerms; otherAccountNames?: string[]; file?: string },
): Issue[] {
  const issues: Issue[] = [];
  text.split(/\r?\n/).forEach((line, i) => {
    const add = (rule: string, message: string) => issues.push({ level: "error", rule, message, file: opts.file, line: i + 1 });
    for (const term of opts.banned.competitors) if (termRe(term).test(line)) add("competitor", `Competitor mention "${term}"`);
    for (const src of opts.banned.pricing_patterns) if (new RegExp(src, "i").test(line)) add("pricing", "Pricing information");
    for (const name of opts.otherAccountNames ?? [])
      if (name.trim() && termRe(name).test(line)) add("other-prospect", `Mentions another prospect ("${name}")`);
  });
  return issues;
}
