"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { logStudy } from "@/lib/feasibility";
import { candidateFromInstitution, type PublicSnapshot } from "@/lib/feasibility-public-model";
import { requirePresenter } from "@/lib/session";
import { currentRun, rankingOf, rankWords, storeKept } from "@/lib/study-keep";
import type { StudyRanking } from "@/lib/study-ranking-model";
import { institutionKey, keepRecord } from "@/lib/study-search-model";

/** The Ranking step of a study: whom to ask (hospitals of its ranking, data partners, others), and which data sources to keep. */

const text = (v: FormDataEntryValue | null, max: number) => String(v ?? "").trim().slice(0, max);
const back = (id: string, q: string) => `/feasibility/${id}?tab=ranking${q ? `&${q}` : ""}`;
const msg = (m: string) => `msg=${encodeURIComponent(m)}`;
const err = (m: string) => `error=${encodeURIComponent(m)}`;
const study = (id: string) => db.feasibilityStudy.findFirst({ where: { id, sample: false }, select: { id: true, sample: true, search: true } });

/** Puts hospitals of the ranking on the list of whom to ask. They are taken from the ranking as kept, never from the browser. */
async function add(s: NonNullable<Awaited<ReturnType<typeof study>>>, pick: (r: StudyRanking) => StudyRanking["rows"], by: string): Promise<number> {
  const run = await currentRun(s);
  const ranking = run && ((await db.feasibilityPublicRun.findUnique({ where: { id: run.id }, select: { ranking: true } }))?.ranking as unknown as StudyRanking | null);
  const rows = ranking ? pick(ranking) : [];
  if (!ranking || !rows.length) return 0;
  const keep = rows.map((h) => {
    const data = candidateFromInstitution(h, ranking.sourceLines);
    return { key: institutionKey(h.key), name: h.name, source: "Trial registries", country: h.country, data: { ...data, rank: rankWords(h, ranking) } };
  });
  await storeKept(s.id, keep, by);
  const cands = await db.feasibilityCandidate.findMany({ where: { studyId: s.id, key: { in: keep.map((k) => k.key) } }, select: { id: true } });
  const { count } = await db.feasibilityHospital.createMany({ data: cands.map((c) => ({ studyId: s.id, candidateId: c.id, addedBy: by })), skipDuplicates: true });
  if (count) await logStudy(s.id, by, "hospitals to ask", rows.map((h) => h.name).join("; "));
  return count;
}

/** Takes somebody off the list. A hospital that was rated or has notes stays with the study as found. */
async function take(id: string, hospitalId: string, by: string): Promise<boolean> {
  const h = await db.feasibilityHospital.findFirst({ where: { id: hospitalId, studyId: id, status: "not_sent" }, include: { candidate: true, partner: { select: { name: true } } } });
  if (!h) return false;
  await db.feasibilityHospital.delete({ where: { id: h.id } });
  if (h.candidate && !Object.keys(h.candidate.fit as object).length && !h.candidate.notes) await db.feasibilityCandidate.delete({ where: { id: h.candidate.id } });
  await logStudy(id, by, "taken off the list", h.candidate?.name ?? h.partner?.name ?? "");
  return true;
}

export interface Chosen {
  error?: string;
}
/** One tick in the ranking. The page is not drawn again: the browser shows the tick at once. */
export async function chooseHospital(id: string, key: string, on: boolean): Promise<Chosen> {
  const by = await requirePresenter();
  const s = await study(String(id));
  if (!s) return { error: "This study cannot be changed." };
  if (on) {
    if (await add(s, (r) => r.rows.filter((h) => h.key === key), by)) return {};
    const there = await db.feasibilityHospital.count({ where: { studyId: s.id, candidate: { key: institutionKey(String(key)) } } });
    return there ? {} : { error: "This hospital is no longer in the ranking. Reload the page." };
  }
  const h = await db.feasibilityHospital.findFirst({ where: { studyId: s.id, candidate: { key: institutionKey(String(key)) } }, select: { id: true } });
  if (!h || (await take(s.id, h.id, by))) return {};
  return { error: "It was sent the questions already, so it stays on the list." };
}

/** The first of the ranking at once. */
export async function chooseFirst(f: FormData) {
  const by = await requirePresenter();
  const id = text(f.get("id"), 40);
  const s = await study(id);
  const n = text(f.get("n"), 3) === "15" ? 15 : 10;
  const added = s ? await add(s, (r) => r.rows.slice(0, n), by) : 0;
  revalidatePath(`/feasibility/${id}`);
  redirect(back(id, msg(added ? `${added} hospital${added === 1 ? "" : "s"} chosen.` : `The first ${n} are chosen already.`)));
}

/** One of BC Platforms' data partners from the uploaded lists, the only source of partners. */
export async function choosePartner(f: FormData) {
  const by = await requirePresenter();
  const id = text(f.get("id"), 40);
  const s = await study(id);
  const p = await db.dataPartner.findFirst({ where: { id: text(f.get("partnerId"), 40), list: { in: ["direct", "network"] } }, select: { id: true, name: true } });
  if (!s || !p) redirect(back(id, err("Choose a data partner from the list.")));
  await db.feasibilityHospital.upsert({ where: { studyId_partnerId: { studyId: id, partnerId: p.id } }, update: {}, create: { studyId: id, partnerId: p.id, addedBy: by } });
  await logStudy(id, by, "data partner to ask", p.name);
  revalidatePath(`/feasibility/${id}`);
  redirect(back(id, `${msg(`${p.name} chosen.`)}#others`));
}

/** A hospital nobody finds in a registry: as typed, without a rank. */
export async function chooseOther(f: FormData) {
  const by = await requirePresenter();
  const id = text(f.get("id"), 40);
  const s = await study(id);
  const [name, city, country] = [text(f.get("name"), 200), text(f.get("city"), 100), text(f.get("country"), 80)];
  if (!s || name.length < 3 || !country) redirect(back(id, `${err("Write the hospital's name and its country.")}#others`));
  const key = `own:${name.toLowerCase()}|${country.toLowerCase()}`;
  const data = { kind: "institution" as const, title: name, holder: [city, country].filter(Boolean).join(", "), url: "", size: "", sourceLabel: "Added by hand", matchLabel: "Trial experience", meta: null, evidence: [], sourceLine: "" };
  await storeKept(id, [{ key, name, source: "Added by hand", country, data }], by);
  const c = await db.feasibilityCandidate.findUniqueOrThrow({ where: { studyId_key: { studyId: id, key } }, select: { id: true } });
  await db.feasibilityHospital.createMany({ data: [{ studyId: id, candidateId: c.id, addedBy: by }], skipDuplicates: true });
  await logStudy(id, by, "hospital added by hand", `${name}, ${country}`);
  revalidatePath(`/feasibility/${id}`);
  redirect(back(id, `${msg(`${name} chosen.`)}#others`));
}

/** An institution kept before the ranking existed: now asked too. */
export async function chooseKept(f: FormData) {
  const by = await requirePresenter();
  const id = text(f.get("id"), 40);
  const c = (await study(id)) && (await db.feasibilityCandidate.findFirst({ where: { id: text(f.get("candidate"), 40), studyId: id }, select: { id: true, name: true } }));
  if (c) {
    await db.feasibilityHospital.createMany({ data: [{ studyId: id, candidateId: c.id, addedBy: by }], skipDuplicates: true });
    await logStudy(id, by, "hospitals to ask", c.name);
  }
  revalidatePath(`/feasibility/${id}`);
  redirect(back(id, "#others"));
}

/** Takes somebody off the list, from the Ranking step or from the questions. */
export async function dropAsked(f: FormData) {
  const by = await requirePresenter();
  const id = text(f.get("id"), 40);
  const done = (await study(id)) && (await take(id, text(f.get("h"), 40), by));
  revalidatePath(`/feasibility/${id}`);
  redirect(`/feasibility/${id}?tab=${f.get("from") === "questions" ? "questions" : "ranking"}&${done ? msg("Taken off the list.") : err("It was sent the questions already, so it stays on the list.")}`);
}

/** One tick among the data sources: kept with the study, or taken out again. */
export async function keepSource(id: string, key: string, on: boolean): Promise<Chosen> {
  const by = await requirePresenter();
  const s = await study(String(id));
  if (!s) return { error: "This study cannot be changed." };
  if (!on) {
    const c = await db.feasibilityCandidate.findFirst({ where: { studyId: s.id, key: String(key) } });
    if (c && (Object.keys(c.fit as object).length || c.notes)) return { error: "It was rated or has notes: open the row to take it out with them." };
    if (c) {
      await db.feasibilityCandidate.delete({ where: { id: c.id } });
      await logStudy(s.id, by, "data source taken out", c.name);
    }
    return {};
  }
  const run = await currentRun(s);
  const snap = run && ((await db.feasibilityPublicRun.findUnique({ where: { id: run.id }, select: { snapshot: true } }))?.snapshot as unknown as PublicSnapshot);
  const rec = snap?.rwd.records.find((r) => r.key === key);
  if (!snap || !rec) return { error: "This data source is no longer listed. Reload the page." };
  await storeKept(s.id, [keepRecord(rec, snap.rwd.sourceLines)], by);
  await logStudy(s.id, by, "data source kept", rec.title);
  return {};
}

/** Ranks the hospitals again: after a failure, or by criteria that changed since somebody was asked. */
export async function rankAgain(f: FormData) {
  const by = await requirePresenter();
  const id = text(f.get("id"), 40);
  const s = await study(id);
  if (s) await rankingOf(s, by, true);
  revalidatePath(`/feasibility/${id}`);
  redirect(back(id, ""));
}
