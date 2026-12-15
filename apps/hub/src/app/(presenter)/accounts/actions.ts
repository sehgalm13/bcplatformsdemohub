"use server";

import type { Issue } from "@demo-hub/content";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { lintAccountPage, parseNextSteps } from "@/lib/account-page";
import { getContent } from "@/lib/content";
import { db } from "@/lib/db";
import { requirePresenter } from "@/lib/session";
import { linkTtlDays, newLinkToken } from "@/lib/tokens";
import { accountPageEmail } from "@/lib/account-email";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();

export async function createAccount(formData: FormData) {
  const email = await requirePresenter();
  const name = str(formData, "name");
  if (!name) return;
  const account = await db.account.upsert({
    where: { name },
    update: {},
    create: { name, createdBy: email },
  });
  redirect(`/accounts/${account.id}`);
}

export async function addMeetingNote(formData: FormData) {
  const email = await requirePresenter();
  const accountId = str(formData, "accountId");
  const body = str(formData, "body");
  const date = str(formData, "meetingDate");
  if (!body || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return;
  await db.meetingNote.create({
    data: { accountId, body, meetingDate: new Date(`${date}T00:00:00Z`), author: email },
  });
  revalidatePath(`/accounts/${accountId}`);
}

export interface PageState {
  issues: Issue[];
  saved?: boolean;
}

export async function saveAccountPage(_prev: PageState, formData: FormData): Promise<PageState> {
  const email = await requirePresenter();
  const accountId = str(formData, "accountId");
  const pageId = str(formData, "pageId");
  const storylineId = str(formData, "storylineId");
  const headline = str(formData, "headline");
  const summary = str(formData, "summary");
  const nextSteps = parseNextSteps(str(formData, "nextSteps"));

  const issues: Issue[] = [];
  const err = (message: string) => issues.push({ level: "error", rule: "form", message });
  if (!getContent().storylines.some((s) => s.id === storylineId)) err("Choose a storyline");
  if (!headline) err("Headline is required");
  if (!summary) err("Summary is required");
  if (nextSteps.length === 0) err("Add at least one next step");
  nextSteps.forEach((s, i) => {
    if (!s.action || !s.owner || !s.date) err(`Next step ${i + 1} needs action | owner | date`);
  });

  const account = await db.account.findUnique({ where: { id: accountId } });
  if (!account) err("Account not found");
  const others = await db.account.findMany({ where: { id: { not: accountId } }, select: { name: true } });
  issues.push(...lintAccountPage({ headline, summary, nextSteps }, others.map((o) => o.name)));
  if (issues.length) return { issues };

  const data = { storylineId, headline, summary, nextSteps };
  if (pageId) {
    await db.accountPage.update({ where: { id: pageId, accountId }, data });
  } else {
    await db.accountPage.create({ data: { ...data, accountId, createdBy: email } });
  }
  revalidatePath(`/accounts/${accountId}`);
  return { issues: [], saved: true };
}

export interface LinkState {
  url?: string;
  expiresAt?: string;
  error?: string;
  /** The leave-behind as an email with this link: subject, formatted and plain text, and an Outlook draft (.eml). */
  email?: { subject: string; html: string; text: string; eml: string };
}

async function origin(): Promise<string> {
  if (process.env.HUB_PUBLIC_URL) return process.env.HUB_PUBLIC_URL.replace(/\/$/, "");
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}

/** Creates a link and returns it once. Only the hash is stored, so it cannot be shown again. */
export async function createAccessLink(_prev: LinkState, formData: FormData): Promise<LinkState> {
  const email = await requirePresenter();
  const pageId = str(formData, "pageId");
  const page = await db.accountPage.findUnique({ where: { id: pageId } });
  if (!page) return { error: "Save the account page first" };

  const { raw, hash } = newLinkToken();
  const expiresAt = new Date(Date.now() + linkTtlDays() * 24 * 60 * 60 * 1000);
  await db.accessToken.create({ data: { pageId, tokenHash: hash, expiresAt, createdBy: email } });
  revalidatePath(`/accounts/${page.accountId}`);
  const url = `${await origin()}/a/${raw}`;
  const expires = expiresAt.toISOString().slice(0, 10);
  // The email to send with it (formatted and plain text, and an Outlook draft): built here because the
  // link is known only now (only its hash is stored).
  const mail = await accountPageEmail(pageId, { url, expiresAt: expires });
  return { url, expiresAt: expires, ...(mail ? { email: mail } : {}) };
}

export async function revokeAccessLink(formData: FormData) {
  await requirePresenter();
  const tokenId = str(formData, "tokenId");
  const token = await db.accessToken.update({
    where: { id: tokenId },
    data: { revokedAt: new Date() },
    include: { page: true },
  });
  revalidatePath(`/accounts/${token.page.accountId}`);
}
