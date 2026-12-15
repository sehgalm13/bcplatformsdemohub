import "server-only";
import { toPublicAccountPage } from "./account-page";
import { db } from "./db";
import { emlDraft, leaveBehindEmail, type EmailLink, type LeaveBehindEmail } from "./leave-behind-email";
import { publicReadiness } from "./readiness";

/** The leave-behind email of a saved page, from the prospect page's allowlisted fields only. */
export async function accountPageEmail(pageId: string, link: EmailLink | null): Promise<(LeaveBehindEmail & { eml: string }) | null> {
  const page = await db.accountPage.findUnique({ where: { id: pageId }, include: { account: { select: { name: true } } } });
  if (!page) return null;
  const pub = toPublicAccountPage({
    accountName: page.account.name,
    storylineId: page.storylineId,
    headline: page.headline,
    summary: page.summary,
    nextSteps: page.nextSteps,
  });
  const readiness = page.engagementId ? await publicReadiness(page.engagementId) : null;
  const email = leaveBehindEmail(pub, readiness, link);
  return { ...email, eml: emlDraft(email) };
}
