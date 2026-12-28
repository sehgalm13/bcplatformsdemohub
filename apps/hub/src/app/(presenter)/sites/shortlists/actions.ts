"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requirePresenter, requireSignedIn } from "@/lib/session";
import { entriesBySearch, findSite, SHORTLIST_STATUS, shortlistKey, siteSnapshot, SiteQueryError, type SiteSnapshot } from "@/lib/site-intel-model";
import { rwdChangesFor, rwdResultFor } from "@/lib/rwd-shortlist";
import { registryChangesFor, registrySites } from "@/lib/shortlist-check";
import { OverviewQueryError } from "@/lib/rwd-overview-model";
import { rwdSiteKey, rwdSnapshot } from "@/lib/rwd-shortlist-model";

const text = (v: FormDataEntryValue | null, max: number) => String(v ?? "").trim().slice(0, max);

/** More than anyone ticks by hand: the header box over several pages of 150. */
const TICKS_TOP = 5000;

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
  for (const k of ["refresh", "sort", "map", "shortlistError", "page", "find", "country", "recruiting", "observational", "design", "partners", "view", "region", "ptype", "names"]) p.delete(k);
  return p.toString();
}

/** Adds the ticked institutions of a search to an existing or new shortlist. */
export async function addToShortlist(formData: FormData) {
  const username = await requirePresenter();
  const page = text(formData.get("search"), 2000);
  const search = cleanSearch(page);
  const keys = formData.getAll("site").map((k) => String(k)).slice(0, TICKS_TOP);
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
  const { sites } = await registrySites(search).catch((e) => {
    if (e instanceof SiteQueryError) redirect(`/sites?${page}&shortlistError=${encodeURIComponent(e.message)}`);
    throw e;
  });
  const chosen = sites.filter((s) => keys.includes(shortlistKey(s)));
  let added = 0;
  for (const s of chosen) {
    const snap = siteSnapshot(s);
    const exists = await db.siteShortlistEntry.findUnique({ where: { shortlistId_siteKey: { shortlistId, siteKey: snap.siteKey } } });
    if (exists) continue;
    await db.siteShortlistEntry.create({ data: { ...snap, search, shortlistId, addedBy: username } });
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
  const keys = formData.getAll("inst").map((k) => String(k)).slice(0, TICKS_TOP);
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
  const { q, o, records } = await rwdResultFor(rwdSearch).catch((e) => {
    if (e instanceof OverviewQueryError) back(e.message);
    throw e;
  });
  let added = 0;
  for (const i of o.institutions.filter((x) => keys.includes(x.key))) {
    const snap = rwdSnapshot(i, q, records);
    const exists = await db.siteShortlistEntry.findUnique({ where: { shortlistId_siteKey: { shortlistId, siteKey: snap.siteKey } } });
    if (exists) continue;
    const { evidence, ...rest } = snap;
    await db.siteShortlistEntry.create({ data: { ...rest, evidence: JSON.parse(JSON.stringify(evidence)), search: rwdSearch, shortlistId, addedBy: username } });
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
  const entry = await db.siteShortlistEntry.findUnique({ where: { id } });
  if (!entry) return;
  await db.siteShortlistEntry.update({ where: { id }, data: { status, notes: text(formData.get("notes"), 2000) } });
  revalidatePath(`/sites/shortlists/${entry.shortlistId}`);
}

export async function removeEntry(formData: FormData) {
  await requirePresenter();
  const id = text(formData.get("id"), 40);
  const entry = await db.siteShortlistEntry.findUnique({ where: { id } });
  if (!entry) return;
  await db.siteShortlistEntry.delete({ where: { id } });
  revalidatePath(`/sites/shortlists/${entry.shortlistId}`);
}

const notRecorded = (id: string) =>
  `/sites/shortlists/${id}?error=${encodeURIComponent("Not recorded: a source could not be read in full just now, so the figures would be too low. Check for changes again later.")}`;

/** Takes the current registry figures as the new snapshot for every institution still found. */
export async function acceptChanges(formData: FormData) {
  await requirePresenter();
  const id = text(formData.get("id"), 40);
  const list = await db.siteShortlist.findUnique({ where: { id }, include: { entries: true } });
  if (!list) redirect("/sites/shortlists");
  // Each entry is compared with the search it was added from, as on the shortlist's page.
  // Every search is run first: figures from a source that could not be read in full are never recorded.
  const rwdRuns = [];
  for (const [search, group] of entriesBySearch(list.entries, list, "rwd")) rwdRuns.push({ group, ...(await rwdResultFor(search)) });
  const siteRuns = [];
  for (const [search, group] of entriesBySearch(list.entries, list, "registry")) siteRuns.push({ group, ...(await registrySites(search)) });
  if ([...rwdRuns, ...siteRuns].some((r) => r.incomplete.length)) redirect(notRecorded(id));
  for (const { group, q, o, records } of rwdRuns) {
    const byKey = new Map(o.institutions.map((i) => [rwdSiteKey(i.key), i]));
    for (const e of group) {
      const i = byKey.get(e.siteKey);
      if (!i) continue;
      const snap = rwdSnapshot(i, q, records);
      await db.siteShortlistEntry.update({ where: { id: e.id }, data: { studyKeys: snap.studyKeys, studies: snap.studies, evidence: JSON.parse(JSON.stringify(snap.evidence)) } });
    }
  }
  for (const { group, sites } of siteRuns) {
    for (const e of group) {
      const s = findSite(e as SiteSnapshot, sites);
      if (!s) continue;
      const snap = siteSnapshot(s);
      await db.siteShortlistEntry.update({
        where: { id: e.id },
        data: { studyKeys: snap.studyKeys, studies: snap.studies, recruiting: snap.recruiting, papers: snap.papers, rorId: snap.rorId ?? e.rorId },
      });
    }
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
  const lists = await db.siteShortlist.findMany({ where: { entries: { some: {} } }, include: { entries: true } });
  let failed = 0;
  for (const l of lists) {
    try {
      const { changes, incomplete } = await registryChangesFor(l);
      const { changes: rwd, incomplete: rwdIncomplete } = await rwdChangesFor(l);
      if (incomplete.length || rwdIncomplete.length) {
        failed++;
        continue;
      }
      await db.siteShortlist.update({ where: { id: l.id }, data: { changeCount: changes.length + rwd.length, changesCheckedAt: new Date() } });
    } catch {
      failed++;
    }
  }
  revalidatePath("/sites/shortlists");
  redirect(`/sites/shortlists?checked=${lists.length - failed}${failed ? `&failed=${failed}` : ""}`);
}

