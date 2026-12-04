/**
 * Usage: pnpm claims:check [--strict] [--today=YYYY-MM-DD]
 *
 * Fails on: unreferenced figures or certification terms, unknown claim/capability
 * references, hype words, retired product names, claims more than 30 days past review_by.
 * Warns on: TODO-CLAIM markers and placeholder owners/sources (errors with --strict).
 */
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import {
  checkClaims,
  lintText,
  listStorylineFiles,
  loadContent,
  loadPatterns,
  patternsProse,
  loadStoryline,
  splitFrontmatter,
  storylineProse,
  leaveBehindProse,
  type Issue,
} from "@demo-hub/content";
import { report } from "./report";

const args = process.argv.slice(2);
const strict = args.includes("--strict");
const todayArg = args.find((a) => a.startsWith("--today="))?.split("=")[1];
const today = todayArg ? new Date(`${todayArg}T00:00:00Z`) : new Date();

const { root, claims, capabilities, banned } = loadContent();
const rel = (f: string) => path.relative(root, f);
const base = { claims, capabilities, banned, strict };
const issues: Issue[] = [];

issues.push(...checkClaims(claims, capabilities, { today, strict, file: "content/claims/claims.yaml" }));

// Storylines: lint each prose field.
for (const file of listStorylineFiles(root)) {
  const s = loadStoryline(file);
  for (const { field, text } of storylineProse(s)) {
    for (const issue of lintText(text, { ...base, file: rel(file) })) {
      issues.push({ ...issue, line: undefined, message: `${field}: ${issue.message}` });
    }
  }
  // The leave-behind goes to the prospect: account-page rules (no TODO-CLAIM, pricing, competitors).
  for (const { field, text } of leaveBehindProse(s)) {
    for (const issue of lintText(text, { ...base, mode: "account-page", file: rel(file) })) {
      issues.push({ ...issue, line: undefined, message: `${field}: ${issue.message}` });
    }
  }
}

function walk(dir: string, exts: string[]): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap((name) => {
    const p = path.join(dir, name);
    if (statSync(p).isDirectory()) return walk(p, exts);
    return exts.some((e) => name.endsWith(e)) ? [p] : [];
  });
}

// Slide modules and hand-written decks (generated decks are checked via their sources).
const deckFiles = [
  ...walk(path.join(root, "decks/modules"), [".md"]),
  ...readdirSync(path.join(root, "decks"))
    .filter((f) => f.endsWith(".md"))
    .map((f) => path.join(root, "decks", f)),
];
for (const file of deckFiles) {
  const src = readFileSync(file, "utf8");
  const { data, body } = splitFrontmatter(src);
  if (data && typeof data === "object" && "generated_from" in data) continue;
  const offset = src.split("\n").length - body.split("\n").length;
  for (const issue of lintText(body, { ...base, file: rel(file) })) {
    issues.push({ ...issue, line: issue.line ? issue.line + offset : undefined });
  }
}

// Data access patterns (hub page and slide module).
{
  const file = "content/patterns/patterns.yaml";
  for (const { field, text } of patternsProse(loadPatterns(root))) {
    for (const issue of lintText(text, { ...base, file })) issues.push({ ...issue, line: undefined, message: `${field}: ${issue.message}` });
  }
}

// Hub content strings.
for (const file of walk(path.join(root, "apps/hub/content"), [".md", ".yaml", ".json"])) {
  issues.push(...lintText(readFileSync(file, "utf8"), { ...base, file: rel(file) }));
}

process.exit(report(`claims:check${strict ? " --strict" : ""}`, issues) > 0 ? 1 : 0);
