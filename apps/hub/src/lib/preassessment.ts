import "server-only";
import { PRE_RESPONSES_PER_LINK, validatePreSubmission } from "@demo-hub/content";
import { db } from "./db";
import { getEhds } from "./ehds";
import { clientFacingBlocked } from "./readiness";
import { hashToken, isWellFormedToken } from "./tokens";

/**
 * The client pre-assessment behind /q/[token]. Public route: the link token is the only credential.
 * Unknown, expired, revoked or blocked links all look the same to the visitor. Every attempt with a
 * known token is logged (no IP, no user agent).
 */
export type PreLink = { linkId: string; engagementId: string; organisation: string };

export async function resolvePreLink(raw: string, logView: boolean): Promise<PreLink | null> {
  if (!isWellFormedToken(raw)) return null;
  const link = await db.preAssessmentLink.findUnique({
    where: { tokenHash: hashToken(raw) },
    include: { engagement: { select: { id: true, demoKey: true, status: true, account: { select: { name: true } } } } },
  });
  if (!link) return null;
  const blocked = clientFacingBlocked(getEhds(), link.engagement) !== null || link.engagement.status === "closed";
  const outcome = link.revokedAt ? "revoked" : link.expiresAt < new Date() ? "expired" : blocked ? "rejected" : "view";
  if (logView || outcome !== "view") await db.preAssessmentLog.create({ data: { linkId: link.id, outcome } });
  if (outcome !== "view") return null;
  return { linkId: link.id, engagementId: link.engagement.id, organisation: link.engagement.account.name };
}

export async function submitPreAssessment(
  raw: string,
  input: { role: unknown; answers: Record<string, unknown>; comment: unknown },
): Promise<{ ok: true } | { ok: false; error: string; unavailable?: boolean }> {
  const link = await resolvePreLink(raw, false);
  if (!link) return { ok: false, error: "This link is not available.", unavailable: true };
  const count = await db.preAssessmentResponse.count({ where: { linkId: link.linkId } });
  if (count >= PRE_RESPONSES_PER_LINK) {
    await db.preAssessmentLog.create({ data: { linkId: link.linkId, outcome: "rejected" } });
    return { ok: false, error: "This link has reached its limit of responses. Please contact your BC Platforms team." };
  }
  const v = validatePreSubmission(getEhds().model, input);
  if (!v.ok) {
    await db.preAssessmentLog.create({ data: { linkId: link.linkId, outcome: "rejected" } });
    return v;
  }
  await db.$transaction([
    db.preAssessmentResponse.create({ data: { engagementId: link.engagementId, linkId: link.linkId, ...v.data } }),
    db.preAssessmentLog.create({ data: { linkId: link.linkId, outcome: "submitted" } }),
  ]);
  return { ok: true };
}
