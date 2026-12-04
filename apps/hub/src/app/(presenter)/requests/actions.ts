"use server";

import { REQUEST_STATUSES, StorylineRequestSchema, checkRequestChoices } from "@demo-hub/content";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getContent } from "@/lib/content";
import { db } from "@/lib/db";
import { requireAdmin, requireSignedIn, requirePresenter } from "@/lib/session";

export interface RequestFormState {
  errors: string[];
  saved?: boolean;
}

const MAX_BYTES = 60_000;

/** Save a draft (loose) or submit (full validation + checked against the synthetic data). */
export async function saveRequest(_prev: RequestFormState, formData: FormData): Promise<RequestFormState> {
  const username = await requirePresenter();
  const me = await requireSignedIn();
  const id = String(formData.get("id") ?? "");
  const intent = formData.get("intent") === "submit" ? "submit" : "draft";
  const raw = String(formData.get("payload") ?? "");
  if (raw.length > MAX_BYTES) return { errors: ["The form is too large to save."] };

  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return { errors: ["The form could not be read. Please try again."] };
  }
  const title = String((data as { meeting?: { title?: unknown } })?.meeting?.title ?? "").trim() || "Untitled request";

  if (id) {
    const existing = await db.storylineRequest.findUnique({ where: { id } });
    if (!existing) return { errors: ["Request not found."] };
    if (existing.status !== "draft") return { errors: ["Only drafts can be edited. Withdraw the request to edit it."] };
    if (existing.createdBy !== username && !me.isAdmin) return { errors: ["Only the author or an admin can edit this request."] };
  }

  if (intent === "submit") {
    const parsed = StorylineRequestSchema.safeParse(data);
    if (!parsed.success) return { errors: [...new Set(parsed.error.issues.map(friendly))] };
    const problems = checkRequestChoices(parsed.data, getContent().synthetic);
    if (problems.length) return { errors: problems };
    data = parsed.data;
  }

  const fields = {
    title: title.slice(0, 200),
    data: data as object,
    status: intent === "submit" ? "submitted" : "draft",
    ...(intent === "submit" ? { submittedAt: new Date() } : {}),
  };
  const saved = id
    ? await db.storylineRequest.update({ where: { id }, data: fields })
    : await db.storylineRequest.create({ data: { ...fields, createdBy: username } });

  revalidatePath("/requests");
  if (intent === "submit" || !id) redirect(`/requests/${saved.id}${intent === "submit" ? "?submitted=1" : ""}`);
  return { errors: [], saved: true };
}

/** The author takes a submitted request back to draft to edit it. */
export async function withdrawRequest(formData: FormData) {
  const username = await requirePresenter();
  const id = String(formData.get("id") ?? "");
  const r = await db.storylineRequest.findUnique({ where: { id } });
  if (!r || r.createdBy !== username || r.status !== "submitted") return;
  await db.storylineRequest.update({ where: { id }, data: { status: "draft" } });
  revalidatePath(`/requests/${id}`);
}

export async function deleteDraft(formData: FormData) {
  const username = await requirePresenter();
  const id = String(formData.get("id") ?? "");
  const r = await db.storylineRequest.findUnique({ where: { id } });
  if (!r || r.createdBy !== username || r.status !== "draft") return;
  await db.storylineRequest.delete({ where: { id } });
  revalidatePath("/requests");
  redirect("/requests");
}

/** Admins move requests along: in progress, done (with the storyline id), declined (with a note). */
export async function setRequestStatus(formData: FormData) {
  await requireAdmin();
  const id = String(formData.get("id") ?? "");
  const status = String(formData.get("status") ?? "");
  if (!(REQUEST_STATUSES as readonly string[]).includes(status)) return;
  const storylineId = String(formData.get("storylineId") ?? "").trim();
  await db.storylineRequest.update({
    where: { id },
    data: {
      status,
      storylineId: /^[a-z0-9-]+$/.test(storylineId) ? storylineId : null,
      reviewNote: String(formData.get("reviewNote") ?? "").slice(0, 2000),
    },
  });
  revalidatePath(`/requests/${id}`);
  revalidatePath("/requests");
}

/** Field names as they appear on the form. */
const FIELD: Record<string, string> = {
  "meeting.title": "1 Meeting: working title",
  "meeting.prospect": "1 Meeting: prospect",
  "meeting.kind": "1 Meeting: storyline type",
  "meeting.duration_minutes": "1 Meeting: meeting length",
  situation: "2 Their situation",
  priorities: "3 Priorities",
  buying_group: "4 Who is in the room",
  "question.indication": "5 Feasibility question: indication",
  "question.countries": "5 Feasibility question: countries",
  known_limits: "7 Known limits",
  "next_step.description": "8 Next step",
  "next_step.owners": "8 Next step: owners",
  "next_step.date": "8 Next step: target date",
  claims_needed: "9 Claims needed",
  open_questions: "10 Still to confirm",
};

/** Turn a validation issue into a sentence a presenter can act on. */
function friendly(i: { path: PropertyKey[]; message: string; code?: string; minimum?: unknown; maximum?: unknown; origin?: string }): string {
  const key = i.path.filter((p) => typeof p === "string").join(".");
  const field = FIELD[key] ?? FIELD[String(i.path[0])] ?? key;
  const min = Number(i.minimum);
  const max = Number(i.maximum);
  if (i.code === "too_small" && i.origin === "string") return min <= 1 ? `${field}: required.` : `${field}: write at least ${min} characters.`;
  if (i.code === "too_small" && i.origin === "array") return min <= 1 ? `${field}: add at least one.` : `${field}: add at least ${min}.`;
  if (i.code === "too_big" && i.origin === "array") return `${field}: at most ${max}.`;
  if (i.code === "too_small" || i.code === "too_big") return `${field}: between the allowed limits, please.`;
  return `${field}: please check this field.`;
}
