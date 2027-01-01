"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { db } from "@/lib/db";
import { origin } from "@/lib/origin";
import { logoPng } from "@/lib/account-email";
import { emlDraft, LOGO_CID, LOGO_FILE } from "@/lib/leave-behind-email";
import { searchEmail, type SearchEmail } from "@/lib/saved-search-email";
import { MAP_CID, MAP_FILE, TITLE_CID, TITLE_FILE } from "@/lib/saved-search-email-html";
import { askAgain, foundOf } from "@/lib/search-run";
import { asOne, resultsQuery, STEPS, stepsOf } from "@/lib/search-steps";
import { versionStatus } from "@/lib/saved-search-model";
import { addMember, backgroundDue, buildVersion, diseaseOf, keptOverview, newSearch, paramsOf, searchFor, titleOf, touch, versionContent } from "@/lib/saved-search";
import { moveStudy } from "@/lib/study-basis";
import { presenterOrNull, requireAdmin, requirePresenter } from "@/lib/session";
import { linkTtlDays, newLinkToken } from "@/lib/tokens";

const text = (f: FormData, k: string, max: number) => String(f.get(k) ?? "").trim().slice(0, max);
const COMMENT_MAX = 4000;

export interface SaveState {
  error?: string;
}

/**
 * Saves a search from its Results page: every page with its settings and what it found, as it stands there. One that runs a saved
 * search again becomes its child (unless `alone`); when that was done for a feasibility study, the study then rests on the new one.
 */
export async function saveSearch(_: SaveState, formData: FormData): Promise<SaveState> {
  const me = await requirePresenter();
  const run = await db.searchRun.findFirst({ where: { id: text(formData, "run", 40), username: me } });
  if (!run) return { error: "This search is no longer there. Search again, then save it." };
  const found = await foundOf(run.id);
  if (found.length < STEPS.length || found.some((f) => f.state === "working")) return { error: "The results are still being put together. Try again in a moment." };
  const snapshot = asOne(found);
  if (!snapshot) return { error: "Studies and sites could not be read, so there is nothing to save yet. Try again on the page." };
  const comment = text(formData, "comment", COMMENT_MAX);
  const from = formData.get("alone") === "1" ? null : run.fromId;
  const parent = from ? await searchFor(me, from) : null;
  if (from && !parent) return { error: "The search it was run again from no longer exists, or it was not shared with you. Save it as a separate search." };
  const customer = parent?.customer ?? text(formData, "customer", 160);
  if (!customer) return { error: "Say which customer the search is for." };
  const steps = found.map((f) => ({ step: f.step, query: f.query }));
  const made = await newSearch({ query: steps[0].query, steps, snapshot, by: me, customer, comment, parentId: parent?.id });
  await db.searchRun.update({ where: { id: run.id }, data: { savedId: made.id, fromId: null, studyId: null } });
  after(() => buildVersion(made.versionId));
  revalidatePath("/sites/saved");
  if (parent && run.studyId) await toStudy(run.studyId, { id: made.id, title: titleOf(paramsOf(steps[0].query)), customer }, steps[0].query, me);
  redirect(`/sites/saved/${made.id}?v=1`);
}
/** Reads the pages that failed once more. */
export async function retryFound(formData: FormData) {
  const me = await requirePresenter();
  const run = await db.searchRun.findFirst({ where: { id: text(formData, "run", 40), username: me }, select: { id: true, condition: true, countries: true } });
  if (!run) redirect("/sites");
  await askAgain(run.id);
  redirect(`/sites?${resultsQuery(run)}`);
}
/** The study it was run again for rests on the new search from now on; back to the study's ranking. */
async function toStudy(study: string, saved: { id: string; title: string; customer: string }, query: string, me: string): Promise<never> {
  const moved = await moveStudy(study, saved, { number: 1, query }, me);
  revalidatePath(`/feasibility/${study}`);
  redirect(`/feasibility/${study}?tab=ranking&${moved ? `msg=${encodeURIComponent("The new search is saved, and the study rests on it now.")}` : `error=${encodeURIComponent("The new search is saved, but the study could not move to it: somebody was already sent the questions, or the search names no disease.")}`}`);
}

/** Runs every page of a saved search again with the same settings, as a new search: the child of the old one. */
export async function runAgain(formData: FormData) {
  const me = await requirePresenter();
  const s = await searchFor(me, text(formData, "searchId", 40));
  const v = s?.versions.find((x) => x.number === Number(formData.get("version"))) ?? s?.versions.at(-1);
  if (!s || !v) redirect("/sites/saved");
  const steps = stepsOf(v) ?? undefined;
  const query = steps?.[0].query ?? v.query;
  const made = await newSearch({ query, steps, by: me, customer: s.customer, parentId: s.id });
  after(() => buildVersion(made.versionId));
  revalidatePath("/sites/saved");
  const study = text(formData, "study", 40);
  if (study) await toStudy(study, { id: made.id, title: s.title, customer: s.customer }, query, me);
  redirect(`/sites/saved/${made.id}?v=1`);
}

/** Starts the work on a version again for what it lacks: its results when they failed, Claude's summary, the overview of the disease, the project background (also when comments were added since). */
export async function tryAgain(formData: FormData) {
  const me = await requirePresenter();
  const s = await searchFor(me, text(formData, "searchId", 40));
  const v = s?.versions.find((x) => x.id === text(formData, "versionId", 40));
  if (!s || !v || !["failed", "done"].includes(versionStatus(v))) return;
  const full = await db.savedSearchVersion.findUniqueOrThrow({ where: { id: v.id }, select: { snapshot: true, summary: true, overview: true, background: true } });
  if ((full.summary || full.background) && (keptOverview(full) || !diseaseOf(v.query)) && !backgroundDue(full, s.comments.filter((c) => c.version <= v.number))) return;
  await db.savedSearchVersion.update({ where: { id: v.id }, data: { status: full.snapshot ? "summary" : "results", startedAt: new Date(), error: "" } });
  after(() => buildVersion(v.id));
  revalidatePath(`/sites/saved/${s.id}`);
}

export async function addComment(formData: FormData) {
  const me = await requirePresenter();
  const s = await searchFor(me, text(formData, "searchId", 40));
  const body = text(formData, "comment", COMMENT_MAX);
  const version = s?.versions.find((v) => v.number === Number(formData.get("version")));
  if (!s || !version || !body) return;
  await db.savedSearchComment.create({ data: { searchId: s.id, version: version.number, author: me, body } });
  await touch(s.id, me);
  revalidatePath(`/sites/saved/${s.id}`);
}

export async function renameCustomer(formData: FormData) {
  const me = await requirePresenter();
  const s = await searchFor(me, text(formData, "searchId", 40));
  const customer = text(formData, "customer", 160);
  if (!s || s.createdBy !== me || !customer) return;
  await db.savedSearch.update({ where: { id: s.id }, data: { customer } });
  revalidatePath(`/sites/saved/${s.id}`);
}

const isPng = (b: Buffer) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));

export interface Shared {
  error?: string;
  url?: string;
  expiresAt?: string;
  email?: SearchEmail & { eml: string };
}

/**
 * Shares one version: a private link (only its hash is stored, so this answer is the only place it is ever shown) and the email
 * that goes with it. The recipient's email address stays in the sender's browser: the hub is never told it.
 */
export async function shareSearch(formData: FormData): Promise<Shared> {
  const me = await presenterOrNull();
  if (!me) return { error: "You are signed out. Sign in again to share." };
  const s = await searchFor(me, text(formData, "searchId", 40));
  const number = Number(formData.get("version"));
  if (!s) return { error: "This saved search no longer exists." };
  const v = await db.savedSearchVersion.findUnique({ where: { searchId_number: { searchId: s.id, number } } });
  const { snapshot, summary, overview, background } = v ? versionContent(v) : { snapshot: null, summary: null, overview: null, background: null };
  if (!v || !snapshot) return { error: "The results of this version are not ready yet." };
  const colleague = text(formData, "username", 120);
  if (colleague) {
    if (!(await db.presenter.findFirst({ where: { username: colleague, disabledAt: null } }))) return { error: "That hub user no longer exists." };
    await addMember(s.id, colleague, false);
  }
  const forName = text(formData, "name", 120);
  const { raw, hash } = newLinkToken();
  const expires = new Date(Date.now() + linkTtlDays() * 24 * 60 * 60 * 1000);
  const link = await db.savedSearchLink.create({ data: { searchId: s.id, version: number, tokenHash: hash, forName, createdBy: me, expiresAt: expires } });
  const url = `${await origin()}/s/${raw}`;
  const expiresAt = expires.toISOString().slice(0, 10);
  // The title and the map as the sender's browser drew them, taken only as what they must be: pictures.
  const drawn = (k: string) => {
    const data = /^data:image\/png;base64,([A-Za-z0-9+/]+=*)$/.exec(text(formData, k, 3_000_000))?.[1];
    const png = data ? Buffer.from(data, "base64") : null;
    return png && isPng(png) ? png : null;
  };
  const [map, title] = [drawn("map"), drawn("title")];
  const placed = Number(formData.get("placed"));
  const wide = Math.round(Number(formData.get("titleWidth")));
  const logo = logoPng();
  const pictures = [...(logo ? [{ cid: LOGO_CID, file: LOGO_FILE, png: logo }] : []), ...(title && wide > 0 && wide <= 700 ? [{ cid: TITLE_CID, file: TITLE_FILE, png: title }] : []), ...(map && placed > 0 ? [{ cid: MAP_CID, file: MAP_FILE, png: map }] : [])];
  const email = searchEmail({
    to: forName,
    customer: s.customer,
    snapshot,
    summary,
    overview,
    background,
    comments: s.comments.filter((c) => c.version <= number && c.createdAt <= link.createdAt).map((c) => ({ author: c.author, at: c.createdAt.toISOString(), body: c.body })),
    link: { url, expiresAt },
    pictures: { logo: !!logo, ...(pictures.some((x) => x.cid === TITLE_CID) ? { title: { w: wide } } : {}), ...(pictures.some((x) => x.cid === MAP_CID) ? { map: { placed, unit: formData.get("unit") === "records" ? "records" : "studies" } } : {}) },
  });
  // Copied, the pictures stand in the email itself; in the Outlook draft they are inline attachments.
  const html = pictures.reduce((h, x) => h.replaceAll(`cid:${x.cid}"`, `data:image/png;base64,${x.png.toString("base64")}"`), email.html);
  revalidatePath(`/sites/saved/${s.id}`);
  return { url, expiresAt, email: { ...email, html, eml: emlDraft(email, pictures) } };
}

export async function switchOffLink(formData: FormData) {
  const me = await requirePresenter();
  const s = await searchFor(me, text(formData, "searchId", 40));
  const link = s?.links.find((l) => l.id === text(formData, "linkId", 40));
  if (!s || !link) return;
  await db.savedSearchLink.update({ where: { id: link.id }, data: { revokedAt: new Date() } });
  revalidatePath(`/sites/saved/${s.id}`);
}

/** Deletes a saved search with its versions, comments and links: by the person who saved it, or an admin. */
export async function deleteSearch(formData: FormData) {
  const me = await requirePresenter();
  const s = await searchFor(me, text(formData, "searchId", 40));
  if (!s) redirect("/sites/saved");
  if (s.createdBy !== me) await requireAdmin();
  await db.savedSearch.delete({ where: { id: s.id } });
  revalidatePath("/sites/saved");
  redirect("/sites/saved?deleted=1");
}
