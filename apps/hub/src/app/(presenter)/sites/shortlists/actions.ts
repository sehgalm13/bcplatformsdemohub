"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requirePresenter, requireSignedIn } from "@/lib/session";
import { runSiteSearch } from "@/lib/site-intel";
import { findSite, parseSiteQuery, SHORTLIST_STATUS, shortlistChanges, shortlistKey, siteSnapshot, SiteQueryError, type SiteSnapshot } from "@/lib/site-intel-model";
import { rwdChangesFor, rwdResultFor } from "@/lib/rwd-shortlist";
import { rwdSiteKey, rwdSnapshot } from "@/lib/rwd-shortlist-model";

const text = (v: FormDataEntryValue | null, max: number) => String(v ?? "").trim().slice(0, max);

/** Re-runs a stored Site Intelligence search (the caches make this quick after the page has loaded it). */
async function resultFor(search: string) {
  const p = new URLSearchParams(search);
  const q = parseSiteQuery(Object.fromEntries([...new Set(p.keys())].map((k) => [k, p.getAll(k)])));
  if (!q) throw new SiteQueryError("The search behind this shortlist has no condition.");
  return runSiteSearch(q);
}

/** The overview search to keep with a shortlist: the search itself, not the table's filters. */
function cleanRwdSearch(search: string) {
  const p = new URLSearchParams(search);
  const out = new URLSearchParams();
  out.set("mode", "rwd");
  out.set("cat", "all");
  out.set("go", "1");
  for (const k of ["condition", "countries", "weak", "holders"]) for (const v of p.getAll(k)) if (v) out.append(k, v);
  return out.toString();
}

/** The query string of a search, without page-only parameters. */
function cleanSearch(search: string) {
  const p = new URLSearchParams(search);
  // Page-only parameters, including the institutions table's filters: the stored search is the search itself.
  for (const k of ["refresh", "sort", "map", "shortlistError", "page", "find", "country", "recruiting", "observational", "partners", "view"]) p.delete(k);
  return p.toString();
}

/** Adds the ticked institutions of a search to an existing or new shortlist. */
export async function addToShortlist(formData: FormData) {
  const username = await requirePresenter();
  const page = text(formData.get("search"), 2000);
  const search = cleanSearch(page);
  const keys = formData.getAll("site").map((k) => String(k)).slice(0, 300);
  if (!keys.length) redirect(`/sites?${page}&shortlistError=${encodeURIComponent("Tick at least one institution.")}#si-sites-h`);
  // A name typed in the box creates a new shortlist, whichever list the menu shows.
  let shortlistId = text(formData.get("newName"), 120) ? "new" : text(formData.get("shortlist"), 40);
  if (!shortlistId || shortlistId === "new") {
    const name = text(formData.get("newName"), 120);
    if (!name) redirect(`/sites?${page}&shortlistError=${encodeURIComponent("Give the new shortlist a name.")}`);
    const list = await db.siteShortlist.create({ data: { name, purpose: text(formData.get("purpose"), 300), search, createdBy: username } });
    shortlistId = list.id;
  } else if (!(await db.siteShortlist.findUnique({ where: { id: shortlistId } }))) {
    redirect(`/sites?${page}&shortlistError=${encodeURIComponent("That shortlist no longer exists.")}`);
  }
  const { result } = await resultFor(search);
  const chosen = result.sites.filter((s) => keys.includes(shortlistKey(s)));
  let added = 0;
  for (const s of chosen) {
    const snap = siteSnapshot(s);
    const exists = await db.siteShortlistEntry.findUnique({ where: { shortlistId_siteKey: { shortlistId, siteKey: snap.siteKey } } });
    if (exists) continue;
    await db.siteShortlistEntry.create({ data: { ...snap, shortlistId, addedBy: username } });
    added++;
  }
  await db.siteShortlist.update({ where: { id: shortlistId }, data: { search: search || undefined } });
  revalidatePath("/sites/shortlists");
  redirect(`/sites/shortlists/${shortlistId}?added=${added}`);
}

/** Adds the ticked institutions of an "All sources" overview to an existing or new shortlist. */
export async function addRwdToShortlist(formData: FormData) {
  const username = await requirePresenter();
  const page = text(formData.get("page"), 2000);
  const rwdSearch = cleanRwdSearch(page);
  const back = (msg: string) => redirect(`/sites?${page}&shortlistError=${encodeURIComponent(msg)}#ov-institutions`);
  const keys = formData.getAll("inst").map((k) => String(k)).slice(0, 300);
  if (!keys.length) back("Tick at least one institution.");
  let shortlistId = text(formData.get("newName"), 120) ? "new" : text(formData.get("shortlist"), 40);
  if (!shortlistId || shortlistId === "new") {
    const name = text(formData.get("newName"), 120);
    if (!name) back("Give the new shortlist a name.");
    const list = await db.siteShortlist.create({ data: { name, purpose: text(formData.get("purpose"), 300), rwdSearch, createdBy: username } });
    shortlistId = list.id;
  } else if (!(await db.siteShortlist.findUnique({ where: { id: shortlistId } }))) {
    back("That shortlist no longer exists.");
  }
  const { q, o, records } = await rwdResultFor(rwdSearch);
  let added = 0;
  for (const i of o.institutions.filter((x) => keys.includes(x.key))) {
    const snap = rwdSnapshot(i, q, records);
    const exists = await db.siteShortlistEntry.findUnique({ where: { shortlistId_siteKey: { shortlistId, siteKey: snap.siteKey } } });
    if (exists) continue;
    const { evidence, ...rest } = snap;
    await db.siteShortlistEntry.create({ data: { ...rest, evidence: JSON.parse(JSON.stringify(evidence)), shortlistId, addedBy: username } });
    added++;
  }
  await db.siteShortlist.update({ where: { id: shortlistId }, data: { rwdSearch } });
  revalidatePath("/sites/shortlists");
  redirect(`/sites/shortlists/${shortlistId}?added=${added}`);
}

export async function createShortlist(formData: FormData) {
  const username = await requirePresenter();
  const name = text(formData.get("name"), 120);
  if (!name) redirect(`/sites/shortlists?error=${encodeURIComponent("Give the shortlist a name.")}`);
  const list = await db.siteShortlist.create({ data: { name, purpose: text(formData.get("purpose"), 300), createdBy: username } });
  redirect(`/sites/shortlists/${list.id}`);
}

export async function updateShortlist(formData: FormData) {
  await requirePresenter();
  const id = text(formData.get("id"), 40);
  const name = text(formData.get("name"), 120);
  const accountId = text(formData.get("accountId"), 40) || null;
  if (accountId && !(await db.account.findUnique({ where: { id: accountId } }))) redirect(`/sites/shortlists/${id}`);
  await db.siteShortlist.update({
    where: { id },
    data: { ...(name ? { name } : {}), purpose: text(formData.get("purpose"), 300), accountId },
  });
  revalidatePath(`/sites/shortlists/${id}`);
  redirect(`/sites/shortlists/${id}?saved=1`);
}

export async function updateEntry(formData: FormData) {
  await requirePresenter();
  const id = text(formData.get("id"), 40);
  const status = text(formData.get("status"), 20);
  if (!(status in SHORTLIST_STATUS)) return;
  const entry = await db.siteShortlistEntry.update({ where: { id }, data: { status, notes: text(formData.get("notes"), 2000) } });
  revalidatePath(`/sites/shortlists/${entry.shortlistId}`);
}

export async function removeEntry(formData: FormData) {
  await requirePresenter();
  const id = text(formData.get("id"), 40);
  const entry = await db.siteShortlistEntry.delete({ where: { id } });
  revalidatePath(`/sites/shortlists/${entry.shortlistId}`);
}

/** Takes the current registry figures as the new snapshot for every institution still found. */
export async function acceptChanges(formData: FormData) {
  await requirePresenter();
  const id = text(formData.get("id"), 40);
  const list = await db.siteShortlist.findUnique({ where: { id }, include: { entries: true } });
  if (!list || (!list.search && !list.rwdSearch)) redirect(`/sites/shortlists/${id}`);
  const rwdEntries = list.entries.filter((e) => e.kind === "rwd");
  if (list.rwdSearch && rwdEntries.length) {
    const { q, o, records } = await rwdResultFor(list.rwdSearch);
    const byKey = new Map(o.institutions.map((i) => [rwdSiteKey(i.key), i]));
    for (const e of rwdEntries) {
      const i = byKey.get(e.siteKey);
      if (!i) continue;
      const snap = rwdSnapshot(i, q, records);
      await db.siteShortlistEntry.update({ where: { id: e.id }, data: { studyKeys: snap.studyKeys, studies: snap.studies, evidence: JSON.parse(JSON.stringify(snap.evidence)) } });
    }
  }
  const { result } = list.search ? await resultFor(list.search) : { result: { sites: [] } };
  for (const e of list.entries.filter((x) => x.kind !== "rwd" && list.search)) {
    const s = findSite(e as SiteSnapshot, result.sites);
    if (!s) continue;
    const snap = siteSnapshot(s);
    await db.siteShortlistEntry.update({
      where: { id: e.id },
      data: { studyKeys: snap.studyKeys, studies: snap.studies, recruiting: snap.recruiting, papers: snap.papers, rorId: snap.rorId ?? e.rorId },
    });
  }
  await db.siteShortlist.update({ where: { id }, data: { checkedAt: new Date(), changeCount: 0, changesCheckedAt: new Date() } });
  revalidatePath(`/sites/shortlists/${id}`);
  revalidatePath("/sites/shortlists");
  redirect(`/sites/shortlists/${id}?accepted=1`);
}

export async function deleteShortlist(formData: FormData) {
  const username = await requirePresenter();
  const me = await requireSignedIn();
  const id = text(formData.get("id"), 40);
  const list = await db.siteShortlist.findUnique({ where: { id } });
  if (!list) redirect("/sites/shortlists");
  if (list.createdBy !== username && !me.isAdmin) redirect(`/sites/shortlists/${id}?error=${encodeURIComponent("Only its author or an admin can delete a shortlist.")}`);
  await db.siteShortlist.delete({ where: { id } });
  revalidatePath("/sites/shortlists");
  redirect("/sites/shortlists?deleted=1");
}

/**
 * Re-runs every shortlist's stored search (one after the other; the registries' 12-hour caches make
 * repeated searches quick) and records how many of its sites changed. Nothing else is touched: the
 * snapshots change only when someone records the figures on the shortlist's own page.
 */
export async function checkAllShortlists() {
  await requirePresenter();
  const lists = await db.siteShortlist.findMany({ where: { OR: [{ search: { not: "" } }, { rwdSearch: { not: "" } }] }, include: { entries: true } });
  let failed = 0;
  for (const l of lists) {
    try {
      const reg = l.entries.filter((e) => e.kind !== "rwd");
      const changes = l.search && reg.length ? shortlistChanges(reg as SiteSnapshot[], (await resultFor(l.search)).result.sites) : [];
      const rwd = await rwdChangesFor(l);
      await db.siteShortlist.update({ where: { id: l.id }, data: { changeCount: changes.length + rwd.length, changesCheckedAt: new Date() } });
    } catch {
      failed++;
    }
  }
  revalidatePath("/sites/shortlists");
  redirect(`/sites/shortlists?checked=${lists.length - failed}${failed ? `&failed=${failed}` : ""}`);
}

