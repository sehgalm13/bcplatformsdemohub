import "server-only";
import {
  domainResults,
  gapRegister,
  groupScore,
  loadEhds,
  type EhdsContent,
  type EhdsRegulation,
  type ScoredAnswer,
} from "@demo-hub/content";
import { getContent } from "./content";
import { readOnce } from "./shared";

/**
 * EHDS content for the hub: regulation excerpts, programme, readiness model, 5-week plan and the
 * fictional demo engagement. Read from the repo on each request, like the rest of the content.
 */
export function getEhds(): EhdsContent {
  return readOnce("ehds", () => loadEhds(getContent().root));
}

export type Excerpt = EhdsRegulation["excerpts"][number] & { sourceShort: string; oj: string; url: string };

/** Excerpts by id, with their source, for citation chips. */
export function excerptMap(c: EhdsContent): Record<string, Excerpt> {
  const src = new Map(c.regulation.sources.map((s) => [s.id, s]));
  return Object.fromEntries(
    c.regulation.excerpts.map((e) => {
      const s = src.get(e.source)!;
      return [e.id, { ...e, sourceShort: s.short, oj: s.oj, url: s.url }];
    }),
  );
}

/** Results of the fictional demo engagement straight from its YAML (no database). */
export function demoResults(c: EhdsContent) {
  const answers: ScoredAnswer[] = Object.entries(c.demo.answers).map(([questionId, a]) => ({ questionId, maturity: a.maturity, validated: true }));
  const domains = domainResults(c.model, answers, c.demo.pre_responses, c.demo.targets);
  return {
    domains,
    gaps: gapRegister(c.model, answers, c.demo.targets, c.demo.horizon_overrides),
    ehdsScore: groupScore(domains, "ehds"),
    aiScore: groupScore(domains, "ai"),
    respondents: c.demo.pre_responses.length,
  };
}
