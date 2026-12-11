/**
 * EHDS content: schemas, loaders, cross-reference checks and the readiness scoring (pure).
 * Content lives in content/ehds/; see the header of each YAML file for its rules.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { parse } from "yaml";
import { z } from "zod";
import type { Issue } from "./lint";

const id = z.string().regex(/^[a-z0-9-]+$/);
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

// ---------- regulation.yaml (generated, verbatim) ----------
export const EhdsRegulationSchema = z
  .object({
    sources: z
      .array(z.object({ id, title: z.string().min(1), short: z.string().min(1), oj: z.string().min(1), url: z.string().url(), retrieved: isoDate }).strict())
      .min(1),
    excerpts: z
      .array(z.object({ id, source: id, ref: z.string().min(1), title: z.string().min(1), text: z.string().min(1) }).strict())
      .min(1),
  })
  .strict();
export type EhdsRegulation = z.infer<typeof EhdsRegulationSchema>;

// ---------- programme.yaml ----------
export const EhdsProgrammeSchema = z
  .object({
    bc: z
      .object({
        source: z.string().url(),
        retrieved: isoDate,
        statements: z.array(z.object({ id, text: z.string().min(1) }).strict()).min(1),
      })
      .strict(),
    offerings: z
      .array(
        z
          .object({
            id,
            name: z.string().min(1),
            status: z.enum(["available", "roadmap"]),
            summary: z.string().min(1),
            href: z.string().regex(/^\/(?!\/)/).optional(),
            refs: z.array(id).default([]),
          })
          .strict(),
      )
      .min(1),
    timeline: z
      .array(
        z
          .object({ date: isoDate, label: z.string().min(1), ref: id.optional(), bc: id.optional(), ai: z.boolean().default(false) })
          .strict()
          .refine((m) => Boolean(m.ref) !== Boolean(m.bc), "Each milestone cites exactly one of ref (regulation excerpt) or bc (BC statement)"),
      )
      .min(1),
  })
  .strict();
export type EhdsProgramme = z.infer<typeof EhdsProgrammeSchema>;

// ---------- readiness-model.yaml ----------
const QuestionSchema = z
  .object({
    id,
    text: z.string().min(1),
    plain: z.string().min(1),
    evidence: z.string().min(1),
    recommendation: z.string().min(1),
    refs: z.array(id).default([]),
    pre: z.boolean().default(false),
  })
  .strict();

export const ReadinessModelSchema = z
  .object({
    status: z.enum(["draft", "reviewed"]),
    reviewed_by: z.string().nullable(),
    reviewed_on: isoDate.nullable(),
    method: z.object({ summary: z.string().min(1), limits: z.array(z.string().min(1)).min(1), limit_refs: z.array(id).default([]) }).strict(),
    maturity: z.array(z.object({ level: z.number().int().min(1).max(5), name: z.string().min(1), text: z.string().min(1) }).strict()).length(5),
    pre_scale: z.array(z.object({ id, label: z.string().min(1), level: z.number().int().min(1).max(5).nullable() }).strict()).min(2),
    respondent_roles: z.array(z.object({ id, label: z.string().min(1) }).strict()).min(1),
    horizons: z.array(z.object({ id: z.enum(["now", "next", "later"]), label: z.string().min(1), text: z.string().min(1), min_priority: z.number().positive() }).strict()).length(3),
    default_target: z.number().int().min(1).max(5),
    groups: z.array(z.object({ id: z.enum(["ehds", "ai"]), name: z.string().min(1) }).strict()).length(2),
    domains: z
      .array(
        z
          .object({
            id,
            group: z.enum(["ehds", "ai"]),
            name: z.string().min(1),
            weight: z.number().int().min(1).max(3),
            milestone: isoDate.optional(),
            summary: z.string().min(1),
            refs: z.array(id).default([]),
            questions: z.array(QuestionSchema).min(1),
          })
          .strict(),
      )
      .min(1),
  })
  .strict()
  .refine((m) => m.status === "draft" || (m.reviewed_by && m.reviewed_on), "A reviewed model needs reviewed_by and reviewed_on");
export type ReadinessModel = z.infer<typeof ReadinessModelSchema>;
export type ReadinessDomain = ReadinessModel["domains"][number];
export type ReadinessQuestion = ReadinessDomain["questions"][number];
export type HorizonId = "now" | "next" | "later";

// ---------- engagement.yaml ----------
const RoleRef = z.object({ id, name: z.string().min(1), does: z.string().min(1) }).strict();
export const EngagementPlanSchema = z
  .object({
    name: z.string().min(1),
    weeks_total: z.literal(5),
    summary: z.string().min(1),
    bc_team: z.array(RoleRef).min(1),
    client_team: z.array(RoleRef).min(1),
    weeks: z
      .array(
        z
          .object({
            week: z.number().int().min(1).max(5),
            title: z.string().min(1),
            goal: z.string().min(1),
            domains: z.array(id).default([]),
            activities: z
              .array(
                z
                  .object({
                    id,
                    title: z.string().min(1),
                    bc: z.array(id).min(1),
                    client: z.array(id),
                    ai: z.boolean().default(false),
                    preassessment: z.boolean().default(false),
                  })
                  .strict(),
              )
              .min(1),
            deliverables: z.array(z.string().min(1)).min(1),
          })
          .strict(),
      )
      .length(5),
    outputs: z.array(z.object({ name: z.string().min(1), text: z.string().min(1) }).strict()).min(1),
  })
  .strict();
export type EngagementPlan = z.infer<typeof EngagementPlanSchema>;

// ---------- demo-engagement.yaml (fictional) ----------
export const DemoEngagementSchema = z
  .object({
    account: z.string().regex(/\(fictional\)$/, "The demo account name must end with (fictional)"),
    title: z.string().min(1),
    start_date: isoDate,
    status: z.enum(["planned", "week1", "week2", "week3", "week4", "week5", "closed"]),
    lead_expert: z.string().min(1),
    targets: z.record(id, z.number().int().min(1).max(5)).default({}),
    answers: z.record(id, z.object({ maturity: z.number().int().min(1).max(5), evidence: z.string().min(1) }).strict()),
    domain_notes: z.record(id, z.object({ client_summary: z.string().min(1), internal_notes: z.string().default("") }).strict()).default({}),
    pre_responses: z.array(z.object({ role: id, answers: z.record(id, id), comment: z.string().max(500).default("") }).strict()).default([]),
    activities_done_through_week: z.number().int().min(0).max(5),
    // Expert overrides of a recommendation's roadmap horizon (question id -> now / next / later).
    horizon_overrides: z.record(id, z.enum(["now", "next", "later"])).default({}),
  })
  .strict();
export type DemoEngagement = z.infer<typeof DemoEngagementSchema>;

// ---------- loading ----------
const ehdsPath = (root: string, file: string) => path.join(/*turbopackIgnore: true*/ root, "content", "ehds", file);
const read = (root: string, file: string) => parse(readFileSync(ehdsPath(root, file), "utf8"));

export const loadEhdsRegulation = (root: string) => EhdsRegulationSchema.parse(read(root, "regulation.yaml"));
export const loadEhdsProgramme = (root: string) => EhdsProgrammeSchema.parse(read(root, "programme.yaml"));
export const loadReadinessModel = (root: string) => ReadinessModelSchema.parse(read(root, "readiness-model.yaml"));
export const loadEngagementPlan = (root: string) => EngagementPlanSchema.parse(read(root, "engagement.yaml"));
export const loadDemoEngagement = (root: string) => DemoEngagementSchema.parse(read(root, "demo-engagement.yaml"));

export interface EhdsContent {
  regulation: EhdsRegulation;
  programme: EhdsProgramme;
  model: ReadinessModel;
  plan: EngagementPlan;
  demo: DemoEngagement;
}

export function loadEhds(root: string): EhdsContent {
  return {
    regulation: loadEhdsRegulation(root),
    programme: loadEhdsProgramme(root),
    model: loadReadinessModel(root),
    plan: loadEngagementPlan(root),
    demo: loadDemoEngagement(root),
  };
}

export const allQuestions = (m: ReadinessModel) => m.domains.flatMap((d) => d.questions.map((q) => ({ ...q, domain: d })));

/** Cross-file checks: every reference resolves, ids are unique, weeks run 1 to 5, the demo is complete. */
export function checkEhds(c: EhdsContent): Issue[] {
  const issues: Issue[] = [];
  const err = (file: string, message: string) => issues.push({ level: "error", rule: "ehds", message, file: `content/ehds/${file}` });
  const excerpt = new Set(c.regulation.excerpts.map((e) => e.id));
  const sources = new Set(c.regulation.sources.map((s) => s.id));
  for (const e of c.regulation.excerpts) if (!sources.has(e.source)) err("regulation.yaml", `${e.id}: unknown source ${e.source}`);
  const dup = (list: string[]) => list.filter((x, i) => list.indexOf(x) !== i);
  for (const d of dup(c.regulation.excerpts.map((e) => e.id))) err("regulation.yaml", `Duplicate excerpt id ${d}`);

  const bcIds = new Set(c.programme.bc.statements.map((s) => s.id));
  for (const o of c.programme.offerings) for (const r of o.refs) if (!excerpt.has(r)) err("programme.yaml", `${o.id}: unknown excerpt ${r}`);
  for (const m of c.programme.timeline) {
    if (m.ref && !excerpt.has(m.ref)) err("programme.yaml", `Milestone ${m.date}: unknown excerpt ${m.ref}`);
    if (m.bc && !bcIds.has(m.bc)) err("programme.yaml", `Milestone ${m.date}: unknown BC statement ${m.bc}`);
  }
  if (!c.programme.offerings.some((o) => o.status === "available")) err("programme.yaml", "No available offering");

  const m = c.model;
  for (const r of m.method.limit_refs) if (!excerpt.has(r)) err("readiness-model.yaml", `method: unknown excerpt ${r}`);
  for (const d of dup(m.domains.map((x) => x.id))) err("readiness-model.yaml", `Duplicate domain ${d}`);
  const qs = allQuestions(m);
  for (const d of dup(qs.map((q) => q.id))) err("readiness-model.yaml", `Duplicate question ${d}`);
  for (const d of m.domains) {
    for (const r of d.refs) if (!excerpt.has(r)) err("readiness-model.yaml", `${d.id}: unknown excerpt ${r}`);
    if (d.group === "ehds" && !d.questions.some((q) => q.pre)) err("readiness-model.yaml", `${d.id}: no pre-assessment question`);
  }
  for (const q of qs) for (const r of q.refs) if (!excerpt.has(r)) err("readiness-model.yaml", `${q.id}: unknown excerpt ${r}`);
  const mins = m.horizons.map((h) => h.min_priority);
  if (!(mins[0] > mins[1] && mins[1] > mins[2])) err("readiness-model.yaml", "Horizons must run now > next > later by min_priority");
  if (!m.pre_scale.some((p) => p.level === null)) err("readiness-model.yaml", "pre_scale needs a \"don't know\" option (level null)");

  const p = c.plan;
  if (p.weeks.map((w) => w.week).join() !== "1,2,3,4,5") err("engagement.yaml", "Weeks must be 1 to 5 in order");
  const bcRoles = new Set(p.bc_team.map((r) => r.id));
  const clientRoles = new Set(p.client_team.map((r) => r.id));
  const domainIds = new Set(m.domains.map((d) => d.id));
  const acts = p.weeks.flatMap((w) => w.activities);
  for (const d of dup(acts.map((a) => a.id))) err("engagement.yaml", `Duplicate activity ${d}`);
  for (const a of acts) {
    for (const r of a.bc) if (!bcRoles.has(r)) err("engagement.yaml", `${a.id}: unknown BC role ${r}`);
    for (const r of a.client) if (!clientRoles.has(r)) err("engagement.yaml", `${a.id}: unknown client role ${r}`);
  }
  for (const w of p.weeks) for (const d of w.domains) if (!domainIds.has(d)) err("engagement.yaml", `Week ${w.week}: unknown domain ${d}`);
  const covered = new Set(p.weeks.flatMap((w) => w.domains));
  for (const d of m.domains) if (d.group === "ehds" && !covered.has(d.id)) err("engagement.yaml", `Domain ${d.id} is not covered in any week`);
  if (!acts.some((a) => a.preassessment)) err("engagement.yaml", "No activity sends the pre-assessment");
  if (!acts.some((a) => a.ai)) err("engagement.yaml", "No activity covers the AI assessment");

  const demo = c.demo;
  const qIds = new Set(qs.map((q) => q.id));
  for (const q of qs) if (!demo.answers[q.id]) err("demo-engagement.yaml", `Missing answer for ${q.id}`);
  for (const k of Object.keys(demo.answers)) if (!qIds.has(k)) err("demo-engagement.yaml", `Answer for unknown question ${k}`);
  for (const k of Object.keys(demo.horizon_overrides)) if (!qIds.has(k)) err("demo-engagement.yaml", `Horizon override for unknown question ${k}`);
  for (const k of Object.keys(demo.targets)) if (!domainIds.has(k)) err("demo-engagement.yaml", `Target for unknown domain ${k}`);
  for (const k of Object.keys(demo.domain_notes)) if (!domainIds.has(k)) err("demo-engagement.yaml", `Note for unknown domain ${k}`);
  const roles = new Set(m.respondent_roles.map((r) => r.id));
  const preIds = new Set(m.pre_scale.map((x) => x.id));
  const preQs = new Set(qs.filter((q) => q.pre).map((q) => q.id));
  demo.pre_responses.forEach((r, i) => {
    if (!roles.has(r.role)) err("demo-engagement.yaml", `Response ${i + 1}: unknown role ${r.role}`);
    for (const [q, a] of Object.entries(r.answers)) {
      if (!preQs.has(q)) err("demo-engagement.yaml", `Response ${i + 1}: ${q} is not a pre-assessment question`);
      if (!preIds.has(a)) err("demo-engagement.yaml", `Response ${i + 1}: unknown answer ${a}`);
    }
  });

  if (m.status === "draft")
    issues.push({
      level: "warning",
      rule: "ehds-review",
      message: "The readiness model is DRAFT: a BC Platforms EHDS expert must review it before real engagements can publish results.",
      file: "content/ehds/readiness-model.yaml",
    });
  return issues;
}

// ---------- scoring (pure) ----------
export interface ScoredAnswer {
  questionId: string;
  maturity: number | null;
  validated: boolean;
}
export interface PreResponse {
  role: string;
  answers: Record<string, string>;
}

export interface DomainResult {
  id: string;
  name: string;
  group: "ehds" | "ai";
  weight: number;
  milestone: string | null;
  target: number;
  /** Mean of expert-validated maturity, one decimal; null until a question is validated. */
  score: number | null;
  validated: number;
  questions: number;
  /** Mean of per-question medians from the pre-assessment; never mixed into `score`. */
  selfScore: number | null;
  /** Respondents who gave a scored answer (not "don't know") in this domain. */
  selfRespondents: number;
  gap: number | null;
  priority: number | null;
  horizon: HorizonId | null;
}

export interface GapItem {
  domainId: string;
  domainName: string;
  questionId: string;
  question: string;
  recommendation: string;
  refs: string[];
  maturity: number;
  target: number;
  gap: number;
  priority: number;
  horizon: HorizonId;
  milestone: string | null;
}

const round1 = (n: number) => Math.round(n * 10) / 10;
const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

export function horizonFor(model: ReadinessModel, priority: number): HorizonId | null {
  for (const h of model.horizons) if (priority >= h.min_priority) return h.id;
  return null;
}

export function targetFor(model: ReadinessModel, targets: Record<string, number>, domainId: string) {
  return targets[domainId] ?? model.default_target;
}

/** One question's pre-assessment median across respondents ("don't know" excluded); null if none. */
export function selfMedian(model: ReadinessModel, responses: PreResponse[], questionId: string): { median: number | null; n: number } {
  const level = new Map(model.pre_scale.map((p) => [p.id, p.level]));
  const xs = responses.map((r) => level.get(r.answers[questionId] ?? "") ?? null).filter((v): v is number => v !== null);
  return { median: xs.length ? median(xs) : null, n: xs.length };
}

export function domainResults(
  model: ReadinessModel,
  answers: ScoredAnswer[],
  responses: PreResponse[],
  targets: Record<string, number>,
): DomainResult[] {
  const byQ = new Map(answers.map((a) => [a.questionId, a]));
  return model.domains.map((d) => {
    const vals = d.questions.map((q) => byQ.get(q.id)).filter((a): a is ScoredAnswer => Boolean(a && a.validated && a.maturity !== null)).map((a) => a.maturity!);
    const score = vals.length ? round1(vals.reduce((s, v) => s + v, 0) / vals.length) : null;
    const selfs = d.questions.filter((q) => q.pre).map((q) => selfMedian(model, responses, q.id));
    const selfVals = selfs.map((s) => s.median).filter((v): v is number => v !== null);
    const target = targetFor(model, targets, d.id);
    const gap = score === null ? null : round1(Math.max(0, target - score));
    const priority = gap === null ? null : round1(gap * d.weight);
    return {
      id: d.id,
      name: d.name,
      group: d.group,
      weight: d.weight,
      milestone: d.milestone ?? null,
      target,
      score,
      validated: vals.length,
      questions: d.questions.length,
      selfScore: selfVals.length ? round1(selfVals.reduce((s, v) => s + v, 0) / selfVals.length) : null,
      selfRespondents: Math.max(0, ...selfs.map((s) => s.n)),
      gap,
      priority,
      horizon: priority === null ? null : horizonFor(model, priority),
    };
  });
}

/** Every validated question below its domain target, with its recommendation, most urgent first. */
export function gapRegister(
  model: ReadinessModel,
  answers: ScoredAnswer[],
  targets: Record<string, number>,
  overrides: Record<string, HorizonId> = {},
): GapItem[] {
  const byQ = new Map(answers.map((a) => [a.questionId, a]));
  const order: Record<HorizonId, number> = { now: 0, next: 1, later: 2 };
  const items: GapItem[] = [];
  for (const d of model.domains) {
    const target = targetFor(model, targets, d.id);
    for (const q of d.questions) {
      const a = byQ.get(q.id);
      if (!a || !a.validated || a.maturity === null || a.maturity >= target) continue;
      const gap = target - a.maturity;
      const priority = gap * d.weight;
      items.push({
        domainId: d.id,
        domainName: d.name,
        questionId: q.id,
        question: q.text,
        recommendation: q.recommendation,
        refs: q.refs,
        maturity: a.maturity,
        target,
        gap,
        priority,
        horizon: overrides[q.id] ?? horizonFor(model, priority) ?? "later",
        milestone: d.milestone ?? null,
      });
    }
  }
  return items.sort((x, y) => order[x.horizon] - order[y.horizon] || y.priority - x.priority || x.questionId.localeCompare(y.questionId));
}

/** Mean of the domain scores in a group (domains without a validated score are left out). */
export function groupScore(results: DomainResult[], group: "ehds" | "ai"): number | null {
  const xs = results.filter((r) => r.group === group && r.score !== null).map((r) => r.score!);
  return xs.length ? round1(xs.reduce((s, v) => s + v, 0) / xs.length) : null;
}

// ---------- client pre-assessment submissions (pure) ----------
export const PRE_COMMENT_MAX = 500;
export const PRE_RESPONSES_PER_LINK = 100;

export type PreSubmission = { role: string; answers: Record<string, string>; comment: string };

/**
 * Validates one client respondent's pre-assessment. Only known roles, only pre-assessment
 * questions, only answers from the plain-words scale, at least one answer, a short comment
 * without control characters. Anything else is rejected, never stored.
 */
export function validatePreSubmission(model: ReadinessModel, input: { role: unknown; answers: Record<string, unknown>; comment: unknown }): { ok: true; data: PreSubmission } | { ok: false; error: string } {
  const role = typeof input.role === "string" ? input.role : "";
  if (!model.respondent_roles.some((r) => r.id === role)) return { ok: false, error: "Please choose your role." };
  const preQuestions = new Set(allQuestions(model).filter((q) => q.pre).map((q) => q.id));
  const scale = new Set(model.pre_scale.map((p) => p.id));
  const answers: Record<string, string> = {};
  for (const [k, v] of Object.entries(input.answers)) {
    if (!preQuestions.has(k)) return { ok: false, error: "The form contains an unknown question." };
    if (typeof v !== "string" || !scale.has(v)) return { ok: false, error: "The form contains an unknown answer." };
    answers[k] = v;
  }
  if (!Object.keys(answers).length) return { ok: false, error: "Please answer at least one question." };
  const comment = typeof input.comment === "string" ? input.comment.trim() : "";
  if (comment.length > PRE_COMMENT_MAX) return { ok: false, error: `Please keep the comment under ${PRE_COMMENT_MAX} characters.` };
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/.test(comment)) return { ok: false, error: "The comment contains characters that are not allowed." };
  return { ok: true, data: { role, answers, comment } };
}
