"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import type { Prisma } from "@/generated/prisma/client";
import { requirePresenter, requireSignedIn } from "@/lib/session";
import { entriesBySearch, findSite, SHORTLIST_STATUS, shortlistKey, siteSnapshot, SiteQueryError, type SiteSnapshot } from "@/lib/site-intel-model";
import { rwdChangesFor, rwdResultFor } from "@/lib/rwd-shortlist";
import { leavesOpen, registryChangesFor, registrySites } from "@/lib/shortlist-check";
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

/** Longer than any search's address: cut shorter, a search would silently be another one. */
const ADDRESS_MAX = 8000;
/** The list the form names: a name typed in the box makes a new one, whichever list the menu shows. Says what is missing, before anything is searched. */
async function listFor(formData: FormData): Promise<{ id: string } | { name: string } | { error: string }> {
  const name = text(formData.get("newName"), 120);
  if (name) return { name };
  const id = text(formData.get("shortlist"), 40);
  if (!id || id === "new") return { error: "Give the new shortlist a name." };
  return (await db.siteShortlist.findUnique({ where: { id }, select: { id: true } })) ?? { error: "That shortlist no longer exists." };
}
/** Adds entries to a list, made now if it is new: all of it or nothing, and those already on the list stay as they are. */
async function addEntries(to: { id: string } | { name: string }, entries: Omit<Prisma.SiteShortlistEntryCreateManyInput, "shortlistId">[], search: { search?: string; rwdSearch?: string }, more: { purpose: string; createdBy: string }): Promise<{ id: string; added: number }> {
  return db.$transaction(async (tx) => {
    const { id } = "id" in to ? await tx.siteShortlist.update({ where: { id: to.id }, data: search, select: { id: true } }) : await tx.siteShortlist.create({ data: { name: to.name, ...search, ...more }, select: { id: true } });
    const { count } = await tx.siteShortlistEntry.createMany({ data: entries.map((e) => ({ ...e, shortlistId: id })), skipDuplicates: true });
    return { id, added: count };
  });
}

/** Adds the ticked institutions of a search to an existing or new shortlist. */
export async function addToShortlist(formData: FormData) {
  const username = await requirePresenter();
  const page = text(formData.get("search"), ADDRESS_MAX);
  const search = cleanSearch(page);
  const back = (msg: string, at = ""): never => redirect(`/sites?${page}&shortlistError=${encodeURIComponent(msg)}${at}`);
  const keys = new Set(formData.getAll("site").map(String).slice(0, TICKS_TOP));
  if (!keys.size) back("Tick at least one institution.", "#si-sites-h");
  const to = await listFor(formData);
  if ("error" in to) return back(to.error);
  const { sites } = await registrySites(search).catch((e) => {
    if (e instanceof SiteQueryError) back(e.message);
    throw e;
  });
  const entries = sites.filter((s) => keys.has(shortlistKey(s))).map((s) => ({ ...siteSnapshot(s), search, addedBy: username }));
  if (!entries.length) back("The ticked institutions are no longer in the result of the search. Tick them again.", "#si-sites-h");
  const { id, added } = await addEntries(to, entries, { search }, { purpose: text(formData.get("purpose"), 300), createdBy: username });
  revalidatePath("/sites/shortlists");
  redirect(`/sites/shortlists/${id}?added=${added}`);
}

/** Adds the ticked institutions of an "All sources" overview to an existing or new shortlist. */
export async function addRwdToShortlist(formData: FormData) {
  const username = await requirePresenter();
  const page = text(formData.get("page"), ADDRESS_MAX);
  const rwdSearch = cleanRwdSearch(page);
  const back = (msg: string): never => redirect(`/sites?${page}&shortlistError=${encodeURIComponent(msg)}#ov-institutions`);
  const keys = new Set(formData.getAll("inst").map(String).slice(0, TICKS_TOP));
  if (!keys.size) back("Tick at least one institution.");
  const to = await listFor(formData);
  if ("error" in to) return back(to.error);
  const { q, o, records } = await rwdResultFor(rwdSearch).catch((e) => {
    if (e instanceof OverviewQueryError) back(e.message);
    throw e;
  });
  const entries = o.institutions
    .filter((x) => keys.has(x.key))
    .map((i) => {
      const { evidence, ...rest } = rwdSnapshot(i, q, records);
      return { ...rest, evidence: JSON.parse(JSON.stringify(evidence)), search: rwdSearch, addedBy: username };
    });
  if (!entries.length) back("The ticked institutions are no longer in the result of the search. Tick them again.");
  const { id, added } = await addEntries(to, entries, { rwdSearch }, { purpose: text(formData.get("purpose"), 300), createdBy: username });
  revalidatePath("/sites/shortlists");
  redirect(`/sites/shortlists/${id}?added=${added}`);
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
  const { count } = await db.siteShortlist.updateMany({ where: { id }, data: { ...(name ? { name } : {}), purpose: text(formData.get("purpose"), 300), accountId } });
  if (!count) redirect(`/sites/shortlists?error=${encodeURIComponent("That shortlist was deleted meanwhile.")}`);
  revalidatePath(`/sites/shortlists/${id}`);
  redirect(`/sites/shortlists/${id}?saved=1`);
}

export async function updateEntry(formData: FormData) {
  await requirePresenter();
  const id = text(formData.get("id"), 40);
  const status = text(formData.get("status"), 20);
  if (!(Object.hasOwn(SHORTLIST_STATUS, status))) return;
  const entry = await db.siteShortlistEntry.findUnique({ where: { id } });
  if (!entry) return;
  await db.siteShortlistEntry.updateMany({ where: { id }, data: { status, notes: text(formData.get("notes"), 2000) } });
  revalidatePath(`/sites/shortlists/${entry.shortlistId}`);
}

export async function removeEntry(formData: FormData) {
  await requirePresenter();
  const id = text(formData.get("id"), 40);
  const entry = await db.siteShortlistEntry.findUnique({ where: { id } });
  if (!entry) return;
  await db.siteShortlistEntry.deleteMany({ where: { id } });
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
  const rwdRuns: ({ group: typeof list.entries } & Awaited<ReturnType<typeof rwdResultFor>>)[] = [];
  const siteRuns: ({ group: typeof list.entries } & Awaited<ReturnType<typeof registrySites>>)[] = [];
  try {
    for (const [search, group] of entriesBySearch(list.entries, list, "rwd")) rwdRuns.push({ group, ...(await rwdResultFor(search)) });
    for (const [search, group] of entriesBySearch(list.entries, list, "registry")) siteRuns.push({ group, ...(await registrySites(search)) });
  } catch (e) {
    console.error("[shortlist] figures not recorded", e);
    redirect(notRecorded(id));
  }
  if (rwdRuns.some((r) => r.incomplete.length) || siteRuns.some((r) => leavesOpen(r.group, r).length)) redirect(notRecorded(id));
  // All of them or none: a list half recorded would compare two days with each other.
  const writes: Prisma.PrismaPromise<unknown>[] = [];
  for (const { group, q, o, records } of rwdRuns) {
    const byKey = new Map(o.institutions.map((i) => [rwdSiteKey(i.key), i]));
    for (const e of group) {
      const i = byKey.get(e.siteKey);
      if (!i) continue;
      const snap = rwdSnapshot(i, q, records);
      writes.push(db.siteShortlistEntry.updateMany({ where: { id: e.id }, data: { studyKeys: snap.studyKeys, studies: snap.studies, evidence: JSON.parse(JSON.stringify(snap.evidence)) } }));
    }
  }
  for (const { group, sites } of siteRuns) {
    for (const e of group) {
      const s = findSite(e as SiteSnapshot, sites);
      if (!s) continue;
      const snap = siteSnapshot(s);
      writes.push(
        db.siteShortlistEntry.updateMany({
          where: { id: e.id },
          data: { studyKeys: snap.studyKeys, studies: snap.studies, recruiting: snap.recruiting, papers: snap.papers, rorId: snap.rorId ?? e.rorId },
        }),
      );
    }
  }
  await db.$transaction([...writes, db.siteShortlist.updateMany({ where: { id }, data: { checkedAt: new Date(), changeCount: 0, changesCheckedAt: new Date() } })]);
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
  await db.siteShortlist.deleteMany({ where: { id } });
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

