"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { logStudy } from "@/lib/feasibility";
import { addMember, searchFor } from "@/lib/saved-search";
import { requirePresenter } from "@/lib/session";
import { basisFrom, moveStudy } from "@/lib/study-basis";

/** The saved Site Intelligence search a feasibility study starts from and rests on. */

const text = (v: FormDataEntryValue | null, max: number) => String(v ?? "").trim().slice(0, max);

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
