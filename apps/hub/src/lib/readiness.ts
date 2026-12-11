import "server-only";
import {
  allQuestions,
  domainResults,
  gapRegister,
  groupScore,
  type EhdsContent,
  type HorizonId,
  type PreResponse,
  type ScoredAnswer,
} from "@demo-hub/content";
import { lintProspectText as lintText } from "@demo-hub/content";
import { z } from "zod";
import { getContent as contentForLint } from "./content";
import { db } from "./db";
import { getEhds } from "./ehds";

/**
 * EHDS Readiness Assessment engagements: loading, results and the fictional sample engagement.
 * Every function that writes takes the acting presenter's username for updatedBy/createdBy.
 */

export const STATUSES = ["planned", "week1", "week2", "week3", "week4", "week5", "closed"] as const;
export type EngagementStatus = (typeof STATUSES)[number];
export const STATUS_LABEL: Record<EngagementStatus, string> = {
  planned: "Planned",
  week1: "Week 1",
  week2: "Week 2",
  week3: "Week 3",
  week4: "Week 4",
  week5: "Week 5",
  closed: "Closed",
};
export const currentWeek = (s: string) => (s.startsWith("week") ? Number(s.slice(4)) : s === "closed" ? 6 : 0);

const Targets = z.record(z.string(), z.number().int().min(1).max(5)).catch({});
const Overrides = z.record(z.string(), z.enum(["now", "next", "later"])).catch({});
const Answers = z.record(z.string(), z.string()).catch({});

export const DEMO_KEY = "sample";

/** The sample engagement exists in every database (production included); created from YAML on first use. */
export async function ensureDemoEngagement(): Promise<string> {
  const found = await db.readinessEngagement.findUnique({ where: { demoKey: DEMO_KEY }, select: { id: true, status: true, startDate: true, leadExpert: true, horizonOverrides: true } });
  if (found) {
    // The sample's header is locked in the hub; keep it in line with the YAML (also after content changes).
    const d = getEhds().demo;
    const start = new Date(`${d.start_date}T00:00:00Z`);
    const stored = (found.horizonOverrides ?? {}) as Record<string, string>;
    const sameOverrides = Object.keys(stored).length === Object.keys(d.horizon_overrides).length && Object.entries(d.horizon_overrides).every(([k, v]) => stored[k] === v);
    if (found.status !== d.status || found.startDate.getTime() !== start.getTime() || found.leadExpert !== d.lead_expert || !sameOverrides)
      await db.readinessEngagement.update({ where: { id: found.id }, data: { status: d.status, startDate: start, leadExpert: d.lead_expert, horizonOverrides: d.horizon_overrides } });
    return found.id;
  }
  try {
    return await seedDemo(getEhds(), "system");
  } catch (e) {
    // Another request created it first.
    const again = await db.readinessEngagement.findUnique({ where: { demoKey: DEMO_KEY }, select: { id: true } });
    if (again) return again.id;
    throw e;
  }
}

/** Replace the sample engagement with a fresh copy of content/ehds/demo-engagement.yaml. */
export async function resetDemoEngagement(by: string): Promise<string> {
  await db.readinessEngagement.deleteMany({ where: { demoKey: DEMO_KEY } });
  return seedDemo(getEhds(), by);
}

async function seedDemo(c: EhdsContent, by: string): Promise<string> {
  const d = c.demo;
  const account = await db.account.upsert({ where: { name: d.account }, update: {}, create: { name: d.account, createdBy: by } });
  const acts = c.plan.weeks.flatMap((w) => w.activities.map((a) => ({ a, week: w.week })));
  const e = await db.readinessEngagement.create({
    data: {
      accountId: account.id,
      title: d.title,
      demoKey: DEMO_KEY,
      status: d.status,
      startDate: new Date(`${d.start_date}T00:00:00Z`),
      leadExpert: d.lead_expert,
      targets: d.targets,
      horizonOverrides: d.horizon_overrides,
      createdBy: by,
      answers: {
        create: Object.entries(d.answers).map(([questionId, a]) => ({ questionId, maturity: a.maturity, evidence: a.evidence, validated: true, updatedBy: by })),
      },
      notes: {
        create: Object.entries(d.domain_notes).map(([domainId, n]) => ({ domainId, clientSummary: n.client_summary, internalNotes: n.internal_notes, updatedBy: by })),
      },
      activities: {
        create: acts.map(({ a, week }) => ({ activityId: a.id, status: week <= d.activities_done_through_week ? "done" : "todo", updatedBy: by })),
      },
      responses: { create: d.pre_responses.map((r) => ({ role: r.role, answers: r.answers, comment: r.comment })) },
    },
  });
  return e.id;
}

export async function loadEngagement(id: string) {
  const e = await db.readinessEngagement.findUnique({
    where: { id },
    include: {
      account: { select: { id: true, name: true } },
      answers: true,
      notes: true,
      activities: true,
      responses: { orderBy: { submittedAt: "asc" } },
      links: { orderBy: { createdAt: "desc" }, include: { _count: { select: { responses: true } } } },
    },
  });
  return e;
}
export type LoadedEngagement = NonNullable<Awaited<ReturnType<typeof loadEngagement>>>;

/** Everything computed from an engagement: domain results, gap register, group scores, progress. */
export function engagementResults(c: EhdsContent, e: LoadedEngagement) {
  const answers: ScoredAnswer[] = e.answers.map((a) => ({ questionId: a.questionId, maturity: a.maturity, validated: a.validated }));
  const responses: PreResponse[] = e.responses.map((r) => ({ role: r.role, answers: Answers.parse(r.answers) }));
  const targets = Targets.parse(e.targets);
  const overrides = Overrides.parse(e.horizonOverrides) as Record<string, HorizonId>;
  const domains = domainResults(c.model, answers, responses, targets);
  const qs = allQuestions(c.model);
  return {
    domains,
    gaps: gapRegister(c.model, answers, targets, overrides),
    ehdsScore: groupScore(domains, "ehds"),
    aiScore: groupScore(domains, "ai"),
    validated: answers.filter((a) => a.validated && a.maturity !== null && qs.some((q) => q.id === a.questionId)).length,
    questions: qs.length,
    responses,
    targets,
    overrides,
  };
}

/** Real engagements may not publish results while the model is DRAFT. Pre-assessment links are always allowed. */
export function publishBlocked(c: EhdsContent, e: { demoKey: string | null }): string | null {
  if (e.demoKey) return null;
  return c.model.status === "draft" ? "The readiness model is DRAFT. A BC Platforms EHDS expert must review it before results can be published to a real client." : null;
}

// ---------- outputs: publishing and the client-facing view ----------

export const PUBLISHABLE_STATUSES = ["week5", "closed"];

/** Why the results cannot be published yet (empty when they can). */
export function publishIssues(c: EhdsContent, e: LoadedEngagement, otherAccounts: string[]): string[] {
  const issues: string[] = [];
  const blocked = publishBlocked(c, e);
  if (blocked) issues.push(blocked);
  if (!PUBLISHABLE_STATUSES.includes(e.status)) issues.push("Results can be published from week 5 (readout) onwards.");
  const r = engagementResults(c, e);
  // One line per domain: what is still missing.
  for (const d of r.domains.filter((x) => x.group === "ehds")) {
    const missing: string[] = [];
    if (d.score === null) missing.push("no validated score yet");
    const note = e.notes.find((n) => n.domainId === d.id);
    if (!note?.clientSummary.trim()) missing.push("no summary for the client");
    if (missing.length) issues.push(`${d.name}: ${missing.join(" and ")}.`);
  }
  const banned = contentForLint().banned;
  for (const n of e.notes) {
    if (!n.clientSummary.trim()) continue;
    const name = c.model.domains.find((d) => d.id === n.domainId)?.name ?? n.domainId;
    for (const i of lintText(n.clientSummary, { banned, otherAccountNames: otherAccounts })) issues.push(`${name}: ${i.message}`);
  }
  return issues;
}

/** Exactly what a client may see of an engagement: an explicit allowlist. Null unless publishable. */
export interface PublicReadiness {
  title: string;
  ehdsScore: number | null;
  aiScore: number | null;
  domains: { name: string; group: "ehds" | "ai"; score: number | null; target: number; summary: string }[];
  roadmap: { horizon: string; domain: string; group: "ehds" | "ai"; recommendation: string; refs: string[] }[];
  limits: string[];
  sources: string[];
}

export async function publicReadiness(engagementId: string): Promise<PublicReadiness | null> {
  const e = await loadEngagement(engagementId);
  if (!e) return null;
  const c = getEhds();
  if (publishBlocked(c, e) || !PUBLISHABLE_STATUSES.includes(e.status)) return null;
  const r = engagementResults(c, e);
  const refLabel = new Map(c.regulation.excerpts.map((x) => [x.id, x.source === "aiact" ? `AI Act ${x.ref}` : x.ref]));
  const horizonLabel = new Map(c.model.horizons.map((h) => [h.id, h.label]));
  const group = new Map(c.model.domains.map((d) => [d.id, d.group]));
  return {
    // A fixed heading: the engagement title is internal free text and is not sent.
    title: "EHDS Readiness Assessment results",
    ehdsScore: r.ehdsScore,
    aiScore: r.aiScore,
    domains: r.domains.map((d) => ({
      name: d.name,
      group: d.group,
      score: d.score,
      target: d.target,
      summary: e.notes.find((n) => n.domainId === d.id)?.clientSummary ?? "",
    })),
    roadmap: r.gaps.map((g) => ({
      horizon: horizonLabel.get(g.horizon) ?? g.horizon,
      domain: g.domainName,
      group: group.get(g.domainId) ?? "ehds",
      recommendation: g.recommendation,
      refs: g.refs.map((id) => refLabel.get(id) ?? id),
    })),
    limits: c.model.method.limits,
    sources: c.regulation.sources.map((s) => `${s.short} (${s.oj})`),
  };
}
