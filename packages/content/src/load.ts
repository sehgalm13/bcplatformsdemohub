import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { parse } from "yaml";
import {
  BannedTermsSchema,
  CapabilitiesFileSchema,
  ClaimsFileSchema,
  PatternsFileSchema,
  PersonaFrontmatterSchema,
  StorylineSchema,
  type BannedTerms,
  type Capability,
  type Claim,
  type PatternsFile,
  type PersonaFrontmatter,
  type Storyline,
} from "./schemas";

/**
 * Walk up from `start` until the pnpm workspace root is found.
 * The hub reads content from the repo at request time (so editors see changes
 * without a rebuild); the ignore comments stop Next from tracing the whole repo.
 */
export function findRepoRoot(start = process.cwd()): string {
  if (process.env.DEMO_HUB_ROOT) return path.resolve(/*turbopackIgnore: true*/ process.env.DEMO_HUB_ROOT);
  let dir = path.resolve(/*turbopackIgnore: true*/ start);
  while (true) {
    if (existsSync(path.join(dir, "pnpm-workspace.yaml"))) return dir;
    const parent = path.dirname(dir);
    if (parent === dir) throw new Error(`Could not find repo root from ${start}`);
    dir = parent;
  }
}

function readYaml(file: string): unknown {
  return parse(readFileSync(file, "utf8"));
}

export function contentPath(root: string, ...parts: string[]) {
  return path.join(root, "content", ...parts);
}

export function loadClaims(root = findRepoRoot()): Claim[] {
  return ClaimsFileSchema.parse(readYaml(contentPath(root, "claims", "claims.yaml"))).claims;
}

export function loadCapabilities(root = findRepoRoot()): Capability[] {
  return CapabilitiesFileSchema.parse(readYaml(contentPath(root, "claims", "capabilities.yaml")))
    .capabilities;
}

export function loadBannedTerms(root = findRepoRoot()): BannedTerms {
  return BannedTermsSchema.parse(
    JSON.parse(readFileSync(contentPath(root, "rules", "banned-terms.json"), "utf8")),
  );
}

export function listStorylineFiles(root = findRepoRoot()): string[] {
  const dir = contentPath(root, "storylines");
  return readdirSync(dir)
    .filter((f) => f.endsWith(".yaml"))
    .map((f) => path.join(dir, f));
}

export function loadStoryline(file: string): Storyline {
  return StorylineSchema.parse(readYaml(file));
}

export function loadStorylines(root = findRepoRoot()): Storyline[] {
  return listStorylineFiles(root).map(loadStoryline);
}

export function splitFrontmatter(src: string): { data: unknown; body: string } {
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(src);
  if (!m) return { data: {}, body: src };
  return { data: parse(m[1]), body: src.slice(m[0].length) };
}

export type Persona = PersonaFrontmatter & { body: string };

export function loadPersonas(root = findRepoRoot()): Persona[] {
  const dir = contentPath(root, "personas");
  return readdirSync(dir)
    .filter((f) => f.endsWith(".md"))
    .map((f) => {
      const { data, body } = splitFrontmatter(readFileSync(path.join(dir, f), "utf8"));
      return { ...PersonaFrontmatterSchema.parse(data), body };
    });
}

export function loadContent(root = findRepoRoot()) {
  return {
    root,
    claims: loadClaims(root),
    capabilities: loadCapabilities(root),
    banned: loadBannedTerms(root),
  };
}

export function loadPatterns(root = findRepoRoot()): PatternsFile {
  return PatternsFileSchema.parse(readYaml(contentPath(root, "patterns", "patterns.yaml")));
}
