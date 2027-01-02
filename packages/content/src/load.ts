import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { parse } from "yaml";
import {
  BannedTermsSchema,
  CatalystFileSchema,
  HomeFileSchema,
  SiteSponsorsFileSchema,
  SiteTopicsFileSchema,
  type SiteSponsorsFile,
  type SiteTopicsFile,
  SiteAliasesFileSchema,
  type SiteAliasesFile,
  SiteClaimsFileSchema,
  SiteEpiFileSchema,
  FeasibilityTermsFileSchema,
  type FeasibilityTermsFile,
  FeasibilityGuidanceFileSchema,
  type FeasibilityGuidanceFile,
  FeasibilitySampleFileSchema,
  HospitalQuestionsFileSchema,
  type HospitalQuestionsFile,
  type FeasibilitySampleFile,
  type SiteClaimsFile,
  type SiteEpiFile,
  PatternsFileSchema,
  DetailedDiseasesFileSchema,
  UnifyFileSchema,
  RawStoryFileSchema,
  type RawStoryFile,
  PersonaFrontmatterSchema,
  StorylineSchema,
  type BannedTerms,
  type CatalystFile,
  type HomeFile,
  type PatternsFile,
  type DetailedDiseasesFile,
  type UnifyFile,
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
    banned: loadBannedTerms(root),
  };
}

export function loadHome(root = findRepoRoot()): HomeFile {
  return HomeFileSchema.parse(readYaml(contentPath(root, "home.yaml")));
}

export function loadSiteSponsors(root = findRepoRoot()): SiteSponsorsFile {
  return SiteSponsorsFileSchema.parse(readYaml(contentPath(root, "sites", "sponsors.yaml")));
}
export function loadSiteTopics(root = findRepoRoot()): SiteTopicsFile {
  return SiteTopicsFileSchema.parse(readYaml(contentPath(root, "sites", "topics.yaml")));
}

/** The alias list; `file` replaces content/sites/aliases.yaml (the e2e tests use a fictional one). */
export function loadSiteAliases(root = findRepoRoot(), file?: string): SiteAliasesFile {
  return SiteAliasesFileSchema.parse(readYaml(file ?? contentPath(root, "sites", "aliases.yaml")));
}

/** The curated claims list; `file` replaces content/sites/claims.yaml (the e2e tests use a fictional one). */
export function loadSiteClaims(root = findRepoRoot(), file?: string): SiteClaimsFile {
  return SiteClaimsFileSchema.parse(readYaml(file ?? contentPath(root, "sites", "claims.yaml")));
}

/** The disease epidemiology mapping (content/sites/epidemiology.yaml): each condition's codes in each public source. */
export function loadSiteEpidemiology(root = findRepoRoot(), file?: string): SiteEpiFile {
  return SiteEpiFileSchema.parse(readYaml(file ?? contentPath(root, "sites", "epidemiology.yaml")));
}

/** The feasibility workflow's code list and study types. */
export function loadFeasibilityTerms(root = findRepoRoot()): FeasibilityTermsFile {
  return FeasibilityTermsFileSchema.parse(readYaml(contentPath(root, "feasibility", "terms.yaml")));
}

/** Suggestions for settling feasibility blockers (researched playbook, references, code look-up). */
export function loadFeasibilityGuidance(root = findRepoRoot()): FeasibilityGuidanceFile {
  return FeasibilityGuidanceFileSchema.parse(readYaml(contentPath(root, "feasibility", "guidance.yaml")));
}

/** The questions every hospital is asked, and Claude's instructions for those of one study. */
export function loadHospitalQuestions(root = findRepoRoot()): HospitalQuestionsFile {
  return HospitalQuestionsFileSchema.parse(readYaml(contentPath(root, "feasibility", "hospital-questions.yaml")));
}
export function loadHospitalPrompt(root = findRepoRoot()): { version: string; text: string } {
  return versionedPrompt(root, "hospital-questions-prompt.md");
}

/** The fictional sample feasibility study. */
export function loadFeasibilitySample(root = findRepoRoot()): FeasibilitySampleFile {
  return FeasibilitySampleFileSchema.parse(readYaml(contentPath(root, "feasibility", "sample-study.yaml")));
}

/** The five readers of a protocol, each with its own task file in content/feasibility/reading/. */
export const READING_GROUP_IDS = ["eligibility", "exposure-arms", "outcomes", "covariates", "period-index"] as const;
export type ReadingGroupId = (typeof READING_GROUP_IDS)[number];

/** The shared reading rules and each reader's task (each versioned by its first line). */
export function loadReadingPrompts(root = findRepoRoot()): { common: { version: string; text: string }; groups: Record<ReadingGroupId, { version: string; text: string }> } {
  const groups = {} as Record<ReadingGroupId, { version: string; text: string }>;
  for (const id of READING_GROUP_IDS) groups[id] = versionedPrompt(root, `reading/${id}.md`);
  return { common: versionedPrompt(root, "reading-prompt.md"), groups };
}

function versionedPrompt(root: string, file: string, area: "feasibility" | "sites" = "feasibility"): { version: string; text: string } {
  const raw = readFileSync(contentPath(root, area, file), "utf8");
  const m = raw.match(/^<!--\s*version:\s*([\w.-]+)\s*-->\n/);
  if (!m) throw new Error(`content/${area}/${file} must start with <!-- version: N -->`);
  return { version: m[1], text: raw.slice(m[0].length).trim() };
}
/** The instructions Claude suggests ways to settle a blocker with (versioned by its first line). */
export function loadSuggestPrompt(root = findRepoRoot()): { version: string; text: string } {
  return versionedPrompt(root, "suggest-prompt.md");
}
/** The instructions Claude reads the number of participants of a paper with (versioned by its first line; a new version reads every paper again). */
export function loadParticipantsPrompt(root = findRepoRoot()): { version: string; text: string } {
  return versionedPrompt(root, "participants-prompt.md", "sites");
}
/** The instructions Claude writes the summary of a saved Site Intelligence search with (versioned by its first line). */
export function loadSearchSummaryPrompt(root = findRepoRoot()): { version: string; text: string } {
  return versionedPrompt(root, "search-summary-prompt.md", "sites");
}
/** Claude's instructions for the project background of a saved search: writing it, checking it (each versioned by its first line). */
export function loadBackgroundPrompts(root = findRepoRoot()): Record<"write" | "check", { version: string; text: string }> {
  return { write: versionedPrompt(root, "project-background-prompt.md", "sites"), check: versionedPrompt(root, "project-background-check-prompt.md", "sites") };
}
/** Claude's instructions for the disease overview of Site Intelligence: writing it, checking it, sorting the medicines, looking for the other treatments and checking those (each versioned by its first line). */
export function loadDiseasePrompts(root = findRepoRoot()): Record<"overview" | "check" | "medicines" | "treatments" | "treatmentsCheck" | "figures" | "figuresCheck" | "names" | "namesCheck", { version: string; text: string }> {
  return {
    overview: versionedPrompt(root, "disease-overview-prompt.md", "sites"),
    check: versionedPrompt(root, "disease-check-prompt.md", "sites"),
    medicines: versionedPrompt(root, "disease-medicines-prompt.md", "sites"),
    treatments: versionedPrompt(root, "disease-treatments-prompt.md", "sites"),
    treatmentsCheck: versionedPrompt(root, "disease-treatments-check-prompt.md", "sites"),
    figures: versionedPrompt(root, "disease-figures-prompt.md", "sites"),
    figuresCheck: versionedPrompt(root, "disease-figures-check-prompt.md", "sites"),
    names: versionedPrompt(root, "disease-names-prompt.md", "sites"),
    namesCheck: versionedPrompt(root, "disease-names-check-prompt.md", "sites"),
  };
}
/** The instructions Claude says what AI-suggested codes stand for with (versioned by its first line). */
export function loadExplainPrompt(root = findRepoRoot()): { version: string; text: string } {
  return versionedPrompt(root, "explain-prompt.md");
}
/** The instructions Claude writes the study at a glance with (summary, medicines, gaps, design parts). */
export function loadSummaryPrompt(root = findRepoRoot()): { version: string; text: string } {
  return versionedPrompt(root, "summary-prompt.md");
}

export function loadCatalyst(root = findRepoRoot()): CatalystFile {
  return CatalystFileSchema.parse(readYaml(contentPath(root, "catalyst", "catalyst.yaml")));
}

/** The diseases of the uploaded detailed synthetic patients (names, areas, OHDSI concept numbers, ICD-10). */
export function loadDetailedDiseases(root = findRepoRoot()): DetailedDiseasesFile {
  return DetailedDiseasesFileSchema.parse(readYaml(contentPath(root, "synthea", "diseases.yaml")));
}

export function loadRawStory(root = findRepoRoot()): RawStoryFile {
  return RawStoryFileSchema.parse(readYaml(contentPath(root, "unify", "raw-story.yaml")));
}

export function loadUnify(root = findRepoRoot()): UnifyFile {
  return UnifyFileSchema.parse(readYaml(contentPath(root, "unify", "unify.yaml")));
}

export function loadPatterns(root = findRepoRoot()): PatternsFile {
  return PatternsFileSchema.parse(readYaml(contentPath(root, "patterns", "patterns.yaml")));
}
