import "server-only";
import { lintProspectText } from "@demo-hub/content";
import { db } from "./db";
import { getContent } from "./content";
export { parseNextSteps } from "./account-page";

/**
 * Text that reaches the customer report passes the account-page rules: no pricing, competitors or
 * other customers' names. Returns the problems in words (empty when clean).
 */
export async function lintCustomerText(fields: Record<string, string>, accountId: string): Promise<string[]> {
  const others = await db.account.findMany({ where: { id: { not: accountId } }, select: { name: true } });
  const opts = { banned: getContent().banned, otherAccountNames: others.map((o) => o.name) };
  return Object.entries(fields).flatMap(([label, text]) => lintProspectText(text, opts).map((i) => `${label}: ${i.message}`));
}

export async function lintPublicAssessment(a: { rationale: string; approach: string; limits: string; nextSteps: { action: string }[] }, accountId: string) {
  return lintCustomerText(
    { Rationale: a.rationale, "Sources and countries to approach": a.approach, Limits: a.limits, ...Object.fromEntries(a.nextSteps.map((s, i) => [`Next step ${i + 1}`, s.action])) },
    accountId,
  );
}
