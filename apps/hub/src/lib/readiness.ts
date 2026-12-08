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
import { z } from "zod";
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
  const found = await db.readinessEngagement.findUnique({ where: { demoKey: DEMO_KEY }, select: { id: true } });
  if (found) return found.id;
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

/** Real engagements may not send client links or publish results while the model is DRAFT. */
export function clientFacingBlocked(c: EhdsContent, e: { demoKey: string | null }): string | null {
  if (e.demoKey) return null;
  return c.model.status === "draft" ? "The readiness model is DRAFT. A BC Platforms EHDS expert must review it before client links or published results can be used with a real client." : null;
}
