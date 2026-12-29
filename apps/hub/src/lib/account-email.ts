import "server-only";
import { readFileSync } from "node:fs";
import path from "node:path";
import { findRepoRoot } from "@demo-hub/content";
import { toPublicAccountPage } from "./account-page";
import { db } from "./db";
import { BAND_COLOR, emlDraft, leaveBehindEmail, LOGO_CID, LOGO_FILE, type EmailLink, type LeaveBehindEmail } from "./leave-behind-email";
import { flattenPng, hexRgb } from "./png-flatten";
import { publicReadiness } from "./readiness";

let logo: Buffer | null | undefined;
/**
 * The white logo from the brand folder, drawn on the band's teal so nothing in it is transparent (Outlook
 * fills transparent pixels of a pasted picture with white, which made the white logo a white box). Read
 * once; null if the file is missing (the band then says "BC Platforms").
 */
export function logoPng(): Buffer | null {
  if (logo === undefined) {
    try {
      logo = flattenPng(readFileSync(path.join(/*turbopackIgnore: true*/ findRepoRoot(), "packages", "tokens", "brand", LOGO_FILE)), hexRgb(BAND_COLOR));
    } catch {
      logo = null;
    }
  }
  return logo;
}

/**
 * The leave-behind email of a saved page, from the prospect page's allowlisted fields only. The copied
 * email and the preview carry the logo as a data URI; the Outlook draft as an inline attachment.
 */
export async function accountPageEmail(pageId: string, link: EmailLink | null): Promise<(LeaveBehindEmail & { eml: string }) | null> {
  const page = await db.accountPage.findUnique({ where: { id: pageId }, include: { account: { select: { name: true } }, feasibilityReport: { select: { customer: true } } } });
  if (!page) return null;
  const pub = toPublicAccountPage({
    accountName: page.account.name,
    storylineId: page.storylineId,
    headline: page.headline,
    summary: page.summary,
    nextSteps: page.nextSteps,
  });
  const readiness = page.engagementId ? await publicReadiness(page.engagementId) : null;
  const fr = page.feasibilityReport?.customer as { title: string; verdict: string; rationale: string; version: number; issuedAt: string } | undefined;
  const feasibility = fr ? { title: fr.title, verdict: fr.verdict, rationale: fr.rationale, version: fr.version, issuedAt: fr.issuedAt } : null;
  const png = logoPng();
  const email = leaveBehindEmail(pub, readiness, link, { feasibility, ...(png ? { logoSrc: `data:image/png;base64,${png.toString("base64")}` } : {}) });
  const draft = png ? emlDraft(leaveBehindEmail(pub, readiness, link, { feasibility, logoSrc: `cid:${LOGO_CID}` }), [{ cid: LOGO_CID, file: LOGO_FILE, png }]) : emlDraft(email);
  return { ...email, eml: draft };
}
