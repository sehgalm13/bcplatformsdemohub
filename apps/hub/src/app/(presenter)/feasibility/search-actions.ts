"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { logStudy } from "@/lib/feasibility";
import { toInstitution, toRecord } from "@/lib/feasibility-public";
import { lineFor } from "@/lib/feasibility-public-model";
import { ranksOf, storeKept, withRank } from "@/lib/study-keep";
import { runOverview } from "@/lib/rwd-overview";
import { OverviewQueryError, parseOverviewQuery, sourceDef } from "@/lib/rwd-overview-model";
import { runSiteSearch, sourceLines } from "@/lib/site-intel";
import { parseSiteQuery, shortlistKey, SiteQueryError } from "@/lib/site-intel-model";
import { addMember, searchesOf, searchFor } from "@/lib/saved-search";
import { requirePresenter } from "@/lib/session";
import { keepHolder, keepRecord, keepSite, keptWords, paramsIn, plannedFrom, queryIn, searchIn, type Keep } from "@/lib/study-search-model";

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
      const rank = await ranksOf(id, q, found.result.sites);
      for (const s of found.result.sites) if (sites.has(shortlistKey(s))) keep.push(withRank(keepSite(toInstitution(s, found), lines), rank(s)));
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

  const { added, known, total } = await storeKept(id, keep, by);
  revalidatePath("/sites");
  revalidatePath(`/feasibility/${id}`);
  return { at, done: keptWords(added, known, total) };
}

export interface PlanState {
  error?: string;
}
/** "Plan feasibility study" on a saved search: a study for its customer that rests on it from now on. */
export async function planStudy(_: PlanState, form: FormData): Promise<PlanState> {
  const by = await requirePresenter();
  const saved = await searchFor(by, text(form.get("saved"), 40));
  const v = saved?.versions.find((x) => x.number === Number(form.get("version"))) ?? saved?.versions.at(-1);
  if (!saved || !v) return { error: "This saved search was deleted, or it is not shared with you." };
  const basis = basisFrom(saved, v);
  if (!basis) return { error: "This search names no disease, so a study cannot rest on it." };
  const [customer, title, lead] = [text(form.get("customer"), 120), text(form.get("title"), 200), text(form.get("lead"), 120)];
  if (!customer || title.length < 3 || !lead) return { error: "Every field is needed: the customer, a study title of 3 characters or more, and the lead." };
  // "jnj" is the account "JNJ".
  const account =
    (await db.account.findFirst({ where: { name: { equals: customer, mode: "insensitive" } }, select: { id: true } })) ??
    (await db.account.upsert({ where: { name: customer }, update: {}, create: { name: customer, createdBy: by } }));
  const s = await db.feasibilityStudy.create({ data: { accountId: account.id, title, lead, studyTypes: [], ...basis, createdBy: by } });
  // Whoever planned it keeps the search in their list, also when the study moves to another one later.
  await addMember(saved.id, by, true);
  await logStudy(s.id, by, "planned from a saved search", `${saved.title}, ${saved.customer}, run on ${v.createdAt.toISOString().slice(0, 10)}`);
  revalidatePath("/feasibility");
  revalidatePath(`/sites/saved/${saved.id}`);
  redirect(`/feasibility/${s.id}?tab=protocol&msg=${encodeURIComponent("The study is planned. Add the customer's protocol to go on.")}`);
}

/** For a study from before studies started with a saved search: the one it rests on from now on. */
export async function chooseBasis(form: FormData) {
  const by = await requirePresenter();
  const id = text(form.get("id"), 40);
  const saved = await searchFor(by, text(form.get("saved"), 40));
  const v = saved?.versions.at(-1);
  const moved = saved && v && (await moveStudy(id, saved, v, by));
  revalidatePath(`/feasibility/${id}`);
  redirect(`/feasibility/${id}?tab=ranking${moved ? "" : `&error=${encodeURIComponent("Choose a saved search that names a disease.")}`}`);
}
