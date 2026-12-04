/**
 * Usage: pnpm content:validate
 * Schema-validates all content and checks storylines against the demo principles.
 */
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import {
  PERSONAS,
  assembleDeck,
  checkStoryline,
  findRepoRoot,
  listStorylineFiles,
  loadBannedTerms,
  loadCapabilities,
  loadClaims,
  loadPatterns,
  loadPersonas,
  loadStoryline,
  loadSyntheticConfig,
  type Issue,
} from "@demo-hub/content";
import { report } from "./report";

const root = findRepoRoot();
const rel = (f: string) => path.relative(root, f);
const issues: Issue[] = [];

function attempt<T>(file: string, fn: () => T): T | undefined {
  try {
    return fn();
  } catch (e) {
    const msg = e && typeof e === "object" && "issues" in e
      ? (e as { issues: { path: PropertyKey[]; message: string }[] }).issues
          .map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`)
          .join("; ")
      : String(e);
    issues.push({ level: "error", rule: "schema", message: msg, file });
    return undefined;
  }
}

const claims = attempt("content/claims/claims.yaml", () => loadClaims(root));
const capabilities = attempt("content/claims/capabilities.yaml", () => loadCapabilities(root));
attempt("content/rules/banned-terms.json", () => loadBannedTerms(root));
const personas = attempt("content/personas", () => loadPersonas(root));

// Data access patterns: products must be known capabilities; hybrid rules must be consistent.
const patterns = attempt("content/patterns/patterns.yaml", () => loadPatterns(root));
if (patterns && capabilities) {
  const file = "content/patterns/patterns.yaml";
  const err = (message: string) => issues.push({ level: "error", rule: "pattern", message, file });
  const ids = new Set<string>();
  for (const p of patterns.patterns) {
    if (ids.has(p.id)) err(`Duplicate pattern id "${p.id}"`);
    ids.add(p.id);
    for (const c of p.products) if (!capabilities.some((x) => x.id === c)) err(`${p.id}: unknown capability "${c}"`);
    const usesWho = p.steps.some((s) => s.who !== "all");
    if (usesWho && !p.nodes.every((n) => n.mode)) err(`${p.id}: steps use who: pooled/code, so every node needs a mode`);
    if (p.rules_editable && !usesWho) err(`${p.id}: rules_editable needs steps with who: pooled or code`);
  }
}

if (personas) {
  for (const p of PERSONAS) {
    if (!personas.some((x) => x.id === p))
      issues.push({ level: "warning", rule: "persona-missing", message: `No persona file for ${p}`, file: "content/personas" });
  }
}

for (const file of listStorylineFiles(root)) {
  const s = attempt(rel(file), () => loadStoryline(file));
  if (!s) continue;
  if (path.basename(file, ".yaml") !== s.id)
    issues.push({ level: "error", rule: "id", message: `File name must match id "${s.id}"`, file: rel(file) });
  issues.push(...checkStoryline(s, { root, file: rel(file) }));

  if (claims && capabilities && !issues.some((i) => i.rule === "module-missing" && i.file === rel(file))) {
    const deckFile = path.join(root, "decks", `${s.id}.md`);
    const expected = assembleDeck(s, { root, claims, capabilities, countries: loadSyntheticConfig(root).countries });
    if (!existsSync(deckFile) || readFileSync(deckFile, "utf8") !== expected) {
      issues.push({
        level: "error",
        rule: "deck-stale",
        message: `decks/${s.id}.md is missing or out of date. Run: pnpm deck:assemble ${s.id}`,
        file: rel(file),
      });
    }
  }
}

process.exit(report("content:validate", issues) > 0 ? 1 : 0);
