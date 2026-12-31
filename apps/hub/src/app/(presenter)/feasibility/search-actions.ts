"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { logStudy } from "@/lib/feasibility";
import { siteKey, toInstitution, toRecord } from "@/lib/feasibility-public";
import { lineFor, type CandidateData } from "@/lib/feasibility-public-model";
import { runOverview } from "@/lib/rwd-overview";
import { OverviewQueryError, parseOverviewQuery, sourceDef } from "@/lib/rwd-overview-model";
import { runSiteSearch, sourceLines } from "@/lib/site-intel";
import { parseSiteQuery, shortlistKey, SiteQueryError } from "@/lib/site-intel-model";
import { searchesOf } from "@/lib/saved-search";
import { requirePresenter } from "@/lib/session";
import { joined, keepHolder, keepRecord, keepSite, keptWords, paramsIn, queryIn, searchIn, type Keep } from "@/lib/study-search-model";

/** Changing a study from Site Intelligence working for it (`/sites?study=…`): its own search, and what is kept from any search. */

const TICKS_TOP = 1000;
const text = (v: FormDataEntryValue | null, max: number) => String(v ?? "").trim().slice(0, max);
const editable = (id: string) => db.feasibilityStudy.findFirst({ where: { id, sample: false }, select: { id: true } });

export interface KeepState {
  /** Changes with every answer. */
  at?: number;
  done?: string;
  error?: string;
}

/** Keeps the ticked rows of a search as candidates of the study. The rows are taken from the search itself, never from the browser. */
export async function keepForStudy(_: KeepState, form: FormData): Promise<KeepState> {
  const by = await requirePresenter();
  const at = Date.now();
  const id = text(form.get("study"), 40);
  if (!(await editable(id))) return { at, error: "This study cannot be changed." };
  const params = paramsIn(text(form.get("search"), 4000));
  const ticked = (name: string) => new Set(form.getAll(name).map(String).slice(0, TICKS_TOP));
  const [sites, holders, records] = [ticked("site"), ticked("inst"), ticked("rec")];
  if (!sites.size && !holders.size && !records.size) return { at, error: "Tick at least one row." };

  const keep: Keep[] = [];
  try {
    if (sites.size) {
      const q = parseSiteQuery(params);
      if (!q) return { at, error: "The search names no condition." };
      const found = await runSiteSearch(q);
      const lines = sourceLines(found.fetched);
      for (const s of found.result.sites) if (sites.has(shortlistKey(s))) keep.push(keepSite(toInstitution(s, found), lines));
    }
    if (holders.size || records.size) {
      const q = parseOverviewQuery(params);
      const o = await runOverview({ ...q, weak: true, holdersOnly: false });
      for (const r of o.records) if (records.has(`${r.source}:${r.id}`)) keep.push(keepRecord(toRecord(r)!, o.sourceLines));
      for (const i of o.institutions) {
        if (!holders.has(i.key)) continue;
        const from = i.sources.filter((s) => s.strong > 0 || (q.weak && s.weak > 0));
        const evidence = from.map((s) => {
          const [d, n] = [sourceDef(s.source), s.strong + (q.weak ? s.weak : 0)];
          return `${n} ${n === 1 ? d.unit[0] : d.unit[1]}${s.source === "emaStudies" ? " it conducted" : ""} (${d.short})`;
        });
        const line = [...new Set(from.map((s) => lineFor(s.source, o.sourceLines)))].join(" ");
        keep.push(keepHolder({ key: i.key, name: i.name, ror: i.ror?.id ?? null, city: i.city, countries: i.countries, evidence }, line));
      }
    }
  } catch (e) {
    if (e instanceof SiteQueryError || e instanceof OverviewQueryError) return { at, error: e.message };
    throw e;
  }
  if (!keep.length) return { at, error: "These rows are no longer in the search: run it again." };

  const run = await db.feasibilityPublicRun.findFirst({ where: { studyId: id }, orderBy: { ranAt: "desc" }, select: { id: true } });
  const there = new Map((await db.feasibilityCandidate.findMany({ where: { studyId: id, key: { in: keep.map((k) => k.key) } }, select: { id: true, key: true, data: true } })).map((c) => [c.key, c]));
  const writes = keep.map((k) => () => {
    const old = there.get(k.key);
    // An institution known from the other search gains its evidence; its ratings and notes stay.
    if (old) return db.feasibilityCandidate.update({ where: { id: old.id }, data: { data: joined(old.data as unknown as CandidateData, k.data) as object } });
    return db.feasibilityCandidate.create({ data: { studyId: id, runId: run?.id ?? null, key: k.key, name: k.name.slice(0, 300), source: k.source, country: k.country, data: k.data as object, addedBy: by } });
  });
  for (let i = 0; i < writes.length; i += 10) await Promise.all(writes.slice(i, i + 10).map((w) => w()));
  const added = keep.length - there.size;
  if (added) await logStudy(id, by, "candidates kept", keep.filter((k) => !there.has(k.key)).map((k) => k.name).join("; "));
  const total = await db.feasibilityCandidate.count({ where: { studyId: id } });
  revalidatePath("/sites");
  revalidatePath(`/feasibility/${id}`);
  return { at, done: keptWords(added, there.size, total) };
}

/** Makes a search the study's own: what the assessment and the report rest on. The page then keeps its results as a dated run. */
export async function makeStudySearch(form: FormData) {
  const by = await requirePresenter();
  const id = text(form.get("study"), 40);
  const search = searchIn(paramsIn(text(form.get("search"), 4000)));
  const q = queryIn(search);
  if (q && (await editable(id))) {
    await db.feasibilityStudy.update({ where: { id }, data: { search, condition: q.condition, countries: q.countries } });
    await logStudy(id, by, "study's search changed", decodeURIComponent(search.replace(/\+/g, " ")));
    revalidatePath(`/feasibility/${id}`);
  }
  redirect(`/sites?study=${id}&${search}`);
}

/** Links a saved Site Intelligence search from before the protocol to the study, or takes the link off. Only one's own searches can be linked. */
export async function linkSavedSearch(form: FormData) {
  const by = await requirePresenter();
  const id = text(form.get("study"), 40);
  const savedSearchId = text(form.get("saved"), 40) || null;
  if (await editable(id)) {
    const saved = savedSearchId ? (await searchesOf(by)).find((s) => s.id === savedSearchId) : null;
    if (saved || !savedSearchId) {
      await db.feasibilityStudy.update({ where: { id }, data: { savedSearchId } });
      await logStudy(id, by, saved ? "saved search linked" : "saved search link taken off", saved ? `${saved.title}, ${saved.customer}` : "");
      revalidatePath(`/feasibility/${id}`);
    }
  }
  redirect(`/feasibility/${id}?tab=overview`);
}
