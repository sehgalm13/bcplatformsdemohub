"use server";

import { allQuestions } from "@demo-hub/content";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/lib/db";
import { getEhds } from "@/lib/ehds";
import { STATUSES, loadEngagement, publishIssues, resetDemoEngagement } from "@/lib/readiness";
import { requireAdmin, requirePresenter } from "@/lib/session";
import { newLinkToken } from "@/lib/tokens";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const back = (id: string, q = "") => `/ehds/engagements/${id}${q ? `?${q}` : ""}`;

async function engagementOr404(id: string) {
  const e = await db.readinessEngagement.findUnique({ where: { id }, select: { id: true, demoKey: true } });
  if (!e) redirect("/ehds/engagements?error=missing");
  return e;
}

/** Client engagements only: the demo engagement is view-only, so slides and the hub always show the same results. */
async function editableEngagement(id: string) {
  const e = await engagementOr404(id);
  if (e.demoKey) redirect(back(id, "error=sample"));
  return e;
}

/** New client engagement. The client is an existing account (matched by name) or a new one; every activity starts as to-do. */
export async function createEngagement(f: FormData) {
  const by = await requirePresenter();
  const input = z
    .object({
      client: z.string().min(1).max(120),
      startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      leadExpert: z.string().min(1).max(120),
    })
    .safeParse({ client: str(f, "client"), startDate: str(f, "startDate"), leadExpert: str(f, "leadExpert") });
  if (!input.success) redirect("/ehds/engagements?error=input#new");
  const { client, startDate, leadExpert } = input.data;
  // The sample's fictional account is for demos only; client work never shares it.
  const sample = await db.readinessEngagement.findFirst({ where: { demoKey: { not: null } }, select: { account: { select: { name: true } } } });
  if (sample?.account.name === client || client === getEhds().demo.account) redirect("/ehds/engagements?error=input#new");
  const account = await db.account.upsert({ where: { name: client }, update: {}, create: { name: client, createdBy: by } });
  const plan = getEhds().plan;
  const e = await db.readinessEngagement.create({
    data: {
      accountId: account.id,
      title: "EHDS Readiness Assessment",
      startDate: new Date(`${startDate}T00:00:00Z`),
      leadExpert,
      createdBy: by,
      activities: { create: plan.weeks.flatMap((w) => w.activities.map((a) => ({ activityId: a.id, updatedBy: by }))) },
    },
  });
  redirect(back(e.id));
}

export async function updateEngagement(f: FormData) {
  await requirePresenter();
  const id = str(f, "id");
  const found = await engagementOr404(id);
  if (found.demoKey) redirect(back(id, "error=input"));
  const input = z
    .object({ status: z.enum(STATUSES), leadExpert: z.string().min(1).max(120), startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) })
    .safeParse({ status: str(f, "status"), leadExpert: str(f, "leadExpert"), startDate: str(f, "startDate") });
  if (!input.success) redirect(back(id, "error=input"));
  await db.readinessEngagement.update({
    where: { id },
    data: { status: input.data.status, leadExpert: input.data.leadExpert, startDate: new Date(`${input.data.startDate}T00:00:00Z`) },
  });
  revalidatePath(back(id));
  redirect(back(id, "saved=engagement"));
}

/** Save one domain: target, notes, and every question's maturity, evidence and validation. */
export async function saveDomain(f: FormData) {
  const by = await requirePresenter();
  const id = str(f, "id");
  await editableEngagement(id);
  const model = getEhds().model;
  const domain = model.domains.find((d) => d.id === str(f, "domainId"));
  if (!domain) redirect(back(id, "error=input"));
  const target = Number(str(f, "target"));
  const level = z.number().int().min(1).max(5);
  if (!level.safeParse(target).success) redirect(back(id, `tab=scoring&domain=${domain.id}&error=input`));

  await db.$transaction(async (tx) => {
    const e = await tx.readinessEngagement.findUniqueOrThrow({ where: { id }, select: { targets: true } });
    const targets = { ...(e.targets as Record<string, number>), [domain.id]: target };
    await tx.readinessEngagement.update({ where: { id }, data: { targets } });
    await tx.readinessDomainNote.upsert({
      where: { engagementId_domainId: { engagementId: id, domainId: domain.id } },
      update: { clientSummary: str(f, "clientSummary").slice(0, 2000), internalNotes: str(f, "internalNotes").slice(0, 4000), updatedBy: by },
      create: { engagementId: id, domainId: domain.id, clientSummary: str(f, "clientSummary").slice(0, 2000), internalNotes: str(f, "internalNotes").slice(0, 4000), updatedBy: by },
    });
    for (const q of domain.questions) {
      const raw = str(f, `m_${q.id}`);
      const maturity = raw ? Number(raw) : null;
      if (maturity !== null && !level.safeParse(maturity).success) continue;
      const evidence = str(f, `ev_${q.id}`).slice(0, 2000);
      // A question can only be validated once it has a score.
      const validated = f.get(`val_${q.id}`) === "on" && maturity !== null;
      await tx.readinessAnswer.upsert({
        where: { engagementId_questionId: { engagementId: id, questionId: q.id } },
        update: { maturity, evidence, validated, updatedBy: by },
        create: { engagementId: id, questionId: q.id, maturity, evidence, validated, updatedBy: by },
      });
    }
  });
  revalidatePath(back(id));
  redirect(back(id, `tab=scoring&domain=${domain.id}&saved=1`));
}

export async function setActivity(f: FormData) {
  const by = await requirePresenter();
  const id = str(f, "id");
  await editableEngagement(id);
  const activityId = str(f, "activityId");
  const status = z.enum(["todo", "done", "skipped"]).safeParse(str(f, "status"));
  const known = getEhds().plan.weeks.some((w) => w.activities.some((a) => a.id === activityId));
  if (!status.success || !known) redirect(back(id, "error=input"));
  await db.readinessActivity.upsert({
    where: { engagementId_activityId: { engagementId: id, activityId } },
    update: { status: status.data, updatedBy: by },
    create: { engagementId: id, activityId, status: status.data, updatedBy: by },
  });
  revalidatePath(back(id));
  redirect(back(id));
}

/** Override (or clear) the roadmap horizon of one recommendation. */
export async function setHorizon(f: FormData) {
  await requirePresenter();
  const id = str(f, "id");
  await editableEngagement(id);
  const questionId = str(f, "questionId");
  const horizon = str(f, "horizon");
  if (!allQuestions(getEhds().model).some((q) => q.id === questionId) || !["", "now", "next", "later"].includes(horizon)) redirect(back(id, "error=input"));
  await db.$transaction(async (tx) => {
    const e = await tx.readinessEngagement.findUniqueOrThrow({ where: { id }, select: { horizonOverrides: true } });
    const o = { ...(e.horizonOverrides as Record<string, string>) };
    if (horizon) o[questionId] = horizon;
    else delete o[questionId];
    await tx.readinessEngagement.update({ where: { id }, data: { horizonOverrides: o } });
  });
  revalidatePath(back(id));
  redirect(back(id, "tab=results"));
}

/** Admins only: replace the sample engagement with a fresh copy from content/ehds/demo-engagement.yaml. */
export async function resetDemo() {
  const admin = await requireAdmin();
  const id = await resetDemoEngagement(admin.username);
  redirect(back(id, "saved=reset"));
}

export type PreLinkState = { url?: string; expiresAt?: string; error?: string };

async function hubOrigin(): Promise<string> {
  if (process.env.HUB_PUBLIC_URL) return process.env.HUB_PUBLIC_URL.replace(/\/$/, "");
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}

/** A private pre-assessment link for client staff, shown once. Blocked for real engagements while the model is DRAFT. */
export async function createPreLink(_prev: PreLinkState, f: FormData): Promise<PreLinkState> {
  const by = await requirePresenter();
  const id = str(f, "id");
  const e = await db.readinessEngagement.findUnique({ where: { id }, select: { id: true, demoKey: true, status: true } });
  if (!e) return { error: "Engagement not found." };
  if (e.demoKey) return { error: "Pre-assessment links are for active client engagements, not the demo engagement." };
  if (e.status === "closed") return { error: "The engagement is closed." };
  const days = Number(str(f, "days") || 30);
  if (!Number.isInteger(days) || days < 1 || days > 60) return { error: "Choose between 1 and 60 days." };
  const { raw, hash } = newLinkToken();
  const expiresAt = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
  await db.preAssessmentLink.create({ data: { engagementId: id, tokenHash: hash, expiresAt, createdBy: by } });
  revalidatePath(back(id));
  return { url: `${await hubOrigin()}/q/${raw}`, expiresAt: expiresAt.toISOString().slice(0, 10) };
}

export async function revokePreLink(f: FormData) {
  await requirePresenter();
  const id = str(f, "id");
  await db.preAssessmentLink.updateMany({ where: { id: str(f, "linkId"), engagementId: id, revokedAt: null }, data: { revokedAt: new Date() } });
  revalidatePath(back(id));
  redirect(back(id, "tab=pre"));
}

/** Publish the results to the client's leave-behind page (created if the account has none). */
export async function publishResults(f: FormData) {
  const by = await requirePresenter();
  const id = str(f, "id");
  const e = await loadEngagement(id);
  if (!e) redirect("/ehds/engagements?error=missing");
  const c = getEhds();
  const others = (await db.account.findMany({ select: { name: true } })).map((a) => a.name).filter((n) => n !== e.account.name);
  if (publishIssues(c, e, others).length) redirect(back(id, "tab=report&error=publish"));
  const page = await db.accountPage.findFirst({ where: { accountId: e.account.id }, orderBy: { createdAt: "asc" } });
  if (page) await db.accountPage.update({ where: { id: page.id }, data: { engagementId: id } });
  else
    await db.accountPage.create({
      data: {
        accountId: e.account.id,
        storylineId: "ehds-readiness",
        engagementId: id,
        createdBy: by,
        headline: "Your EHDS readiness results",
        summary: `The results of the EHDS Readiness Assessment that BC Platforms carried out with ${e.account.name}: readiness by domain, the phased roadmap and the complimentary AI readiness assessment.`,
        nextSteps: [
          { action: "Agree owners for the roadmap items marked Now", owner: `${e.account.name} EHDS readiness owner`, date: "To be agreed" },
          { action: "Proposal for the next phase", owner: "BC Platforms engagement lead", date: "To be agreed" },
        ],
      },
    });
  revalidatePath(back(id));
  redirect(back(id, "tab=report&saved=published"));
}

export async function unpublishResults(f: FormData) {
  await requirePresenter();
  const id = str(f, "id");
  await db.accountPage.updateMany({ where: { engagementId: id }, data: { engagementId: null } });
  revalidatePath(back(id));
  redirect(back(id, "tab=report&saved=unpublished"));
}
