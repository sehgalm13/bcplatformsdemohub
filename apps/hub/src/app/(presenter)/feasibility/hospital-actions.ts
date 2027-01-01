"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { logStudy } from "@/lib/feasibility";
import { answersFrom, askedOf, editedText, sameText, type QuestionSet } from "@/lib/hospital-questions-model";
import { checkText, hospitalStudy, newId, plainSet, setOf, writtenSet } from "@/lib/hospitals";
import { ProtocolAiError } from "@/lib/protocol-ai";
import { requirePresenter } from "@/lib/session";
import { SiteQueryError } from "@/lib/site-intel-model";
import { firstRanked, storeKept } from "@/lib/study-keep";
import { queryIn } from "@/lib/study-search-model";

/** The questions of a feasibility study to hospitals: which hospitals, the text, its approval, and what came back. The hub sends nothing. */

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const back = (id: string, q = "") => `/feasibility/${id}?tab=hospitals${q ? `&${q}` : ""}`;
const msg = (m: string) => `msg=${encodeURIComponent(m)}`;
const err = (m: string) => `error=${encodeURIComponent(m)}`;
const count = (n: number, one: string, more = `${one}s`) => `${n} ${n === 1 ? one : more}`;

async function open(f: FormData) {
  const by = await requirePresenter();
  const s = await hospitalStudy(str(f, "id"));
  if (!s) redirect("/feasibility?error=missing");
  if (s.sample) redirect(back(s.id, err("The sample study is view-only.")));
  return { by, s };
}
const store = (id: string, set: QuestionSet) => db.feasibilityStudy.update({ where: { id }, data: { hospitalQuestions: set as object } });

/** Takes the first hospitals of the ranking: kept as candidates and put on the list. */
export async function takeFirst(f: FormData) {
  const { by, s } = await open(f);
  const n = str(f, "n") === "15" ? 15 : 10;
  const q = queryIn(s.search);
  if (!q) redirect(back(s.id, err("Search for the study first: the hospitals are ranked in its search.")));
  let found: Awaited<ReturnType<typeof firstRanked>>;
  try {
    found = await firstRanked(s.id, q, n);
  } catch (e) {
    console.error(`[feasibility] ranking for ${s.id}: ${e instanceof Error ? e.message : e}`);
    redirect(back(s.id, err(e instanceof SiteQueryError || (e instanceof Error && e.message.startsWith("Read the protocol")) ? (e as Error).message : "The hospitals could not be ranked just now. Try again, or choose from the kept ones.")));
  }
  await storeKept(s.id, found.keep, by);
  const cands = await db.feasibilityCandidate.findMany({ where: { studyId: s.id, key: { in: found.keep.map((k) => k.key) } }, select: { id: true } });
  const { count: added } = await db.feasibilityHospital.createMany({ data: cands.map((c) => ({ studyId: s.id, candidateId: c.id, addedBy: by })), skipDuplicates: true });
  if (added) await logStudy(s.id, by, "hospitals to ask", `the first ${n} of the ranking: ${added} added`);
  revalidatePath(`/feasibility/${s.id}`);
  const shared = found.sharing ? ` ${count(found.sharing, "more hospital shares", "more hospitals share")} the last one's rank: those with more studies on the disease were taken.` : "";
  redirect(back(s.id, msg(`${added ? `${count(added, "hospital")} added.` : `The first ${n} are on the list already.`}${shared}`)));
}

/** Puts kept institutions on the list. */
export async function takeKept(f: FormData) {
  const { by, s } = await open(f);
  const ids = f.getAll("cand").map(String).slice(0, 200);
  const cands = (await db.feasibilityCandidate.findMany({ where: { studyId: s.id, id: { in: ids } }, select: { id: true, name: true, data: true } })).filter((c) => (c.data as { kind?: string }).kind === "institution");
  if (!cands.length) redirect(back(s.id, err("Tick at least one hospital.")));
  await db.feasibilityHospital.createMany({ data: cands.map((c) => ({ studyId: s.id, candidateId: c.id, addedBy: by })), skipDuplicates: true });
  await logStudy(s.id, by, "hospitals to ask", cands.map((c) => c.name).join("; "));
  revalidatePath(`/feasibility/${s.id}`);
  redirect(back(s.id, msg(`${count(cands.length, "hospital")} added.`)));
}

/** Takes a hospital off the list, with what it answered; it stays a candidate. */
export async function dropHospital(f: FormData) {
  const { by, s } = await open(f);
  const h = await db.feasibilityHospital.findFirst({ where: { id: str(f, "h"), studyId: s.id }, select: { id: true, candidate: { select: { name: true } } } });
  if (h) {
    await db.feasibilityHospital.delete({ where: { id: h.id } });
    await logStudy(s.id, by, "hospital taken off the list", h.candidate.name);
    revalidatePath(`/feasibility/${s.id}`);
  }
  redirect(back(s.id, h ? msg(`${h.candidate.name} is off the list.`) : ""));
}

/** Writes the questions with Claude, or starts with the standard ones. */
export async function writeQuestions(f: FormData) {
  const { by, s } = await open(f);
  if (!s.items.length) redirect(back(s.id, err("Accept the criteria first: the questions come from them.")));
  let set: QuestionSet;
  try {
    set = str(f, "how") === "standard" ? plainSet(s) : await writtenSet(s, by);
  } catch (e) {
    if (e instanceof ProtocolAiError) redirect(back(s.id, err(e.message)));
    throw e;
  }
  await store(s.id, set);
  await logStudy(s.id, by, "hospital questions written", set.ai ? `${set.ai.model}, instructions v${set.ai.promptVersion}; ${set.ai.dropped.length} left out by the checks` : "the standard questions");
  revalidatePath(`/feasibility/${s.id}`);
  const out = set.ai?.dropped.length ?? 0;
  redirect(back(s.id, msg(`${count(set.draft.questions.length, "question")} ready to check.${out ? ` ${count(out, "line")} of Claude's did not pass the checks and ${out === 1 ? "was" : "were"} left out.` : ""}`)));
}

export interface EditState {
  at?: number;
  saved?: boolean;
  error?: string;
}
/** Saves the text as edited. Answers in place, so nothing typed is lost. */
export async function saveQuestions(_: EditState, f: FormData): Promise<EditState> {
  const by = await requirePresenter();
  const at = Date.now();
  const s = await hospitalStudy(str(f, "id"));
  const set = s && !s.sample ? setOf(s.hospitalQuestions) : null;
  if (!s || !set) return { at, error: "This text cannot be changed." };
  let raw: unknown;
  try {
    raw = JSON.parse(str(f, "text").slice(0, 40_000));
  } catch {
    return { at, error: "The text could not be read. Try again." };
  }
  const draft = editedText(raw, set.draft, newId);
  if (!sameText(draft, set.draft)) {
    await store(s.id, { ...set, draft });
    await logStudy(s.id, by, "hospital questions edited", `${draft.questions.length} questions`);
    revalidatePath(`/feasibility/${s.id}`);
  }
  return { at, saved: true };
}

/** Freezes the text as the next version: only an approved text can be sent. */
export async function approveQuestions(f: FormData) {
  const { by, s } = await open(f);
  const set = setOf(s.hospitalQuestions);
  if (!set) redirect(back(s.id));
  const last = set.versions.at(-1);
  if (sameText(set.draft, last)) redirect(back(s.id, msg(`Approved already, as version ${last!.n}.`)));
  const { problems } = await checkText(s, set.draft);
  if (problems.length) redirect(back(s.id, err(problems[0])));
  const n = (last?.n ?? 0) + 1;
  await store(s.id, { ...set, versions: [...set.versions, { ...set.draft, n, at: new Date().toISOString(), by }] });
  await logStudy(s.id, by, "hospital questions approved", `version ${n}: the customer agreed that hospitals are told this`);
  revalidatePath(`/feasibility/${s.id}`);
  redirect(back(s.id, msg(`Version ${n} approved. Download the drafts below and send them from your mail app.`)));
}

/** Notes that the email went to one hospital, or to all not written to yet; or takes that back. */
export async function markSent(f: FormData) {
  const { by, s } = await open(f);
  const one = str(f, "h");
  const n = setOf(s.hospitalQuestions)?.versions.at(-1)?.n;
  if (!n) redirect(back(s.id, err("Approve the questions first.")));
  const undo = str(f, "undo") === "1";
  const { count: done } = await db.feasibilityHospital.updateMany({
    where: { studyId: s.id, ...(one ? { id: one } : {}), ...(undo ? { status: "sent" } : one ? { status: { in: ["not_sent", "sent"] } } : { status: "not_sent" }) },
    data: undo ? { status: "not_sent", version: null, sentAt: null } : { status: "sent", version: n, sentAt: new Date() },
  });
  if (done) await logStudy(s.id, by, undo ? "hospital email not sent after all" : "hospital emails sent", `${count(done, "hospital")}${undo ? "" : `, version ${n}`}`);
  revalidatePath(`/feasibility/${s.id}`);
  redirect(back(s.id, msg(undo ? "Marked as not sent." : `${count(done, "hospital")} marked as sent.`)));
}

/** Saves what a hospital answered. Answers in place, so a number that cannot be read does not lose the rest. */
export async function saveAnswers(_: EditState, f: FormData): Promise<EditState> {
  const by = await requirePresenter();
  const at = Date.now();
  const s = await hospitalStudy(str(f, "id"));
  const set = s && !s.sample ? setOf(s.hospitalQuestions) : null;
  const h = s && (await db.feasibilityHospital.findFirst({ where: { id: str(f, "h"), studyId: s.id }, select: { id: true, version: true, candidate: { select: { name: true } } } }));
  if (!s || !set?.versions.length || !h) return { at, error: "This hospital cannot be changed." };
  const declined = str(f, "declined") === "1";
  const { answers, problems } = answersFrom((k) => String(f.get(k) ?? ""), askedOf(set, h));
  if (problems.length) return { at, error: problems.join(" ") };
  if (!declined && !Object.keys(answers).length) return { at, error: "Write at least one answer, or tick that it declined." };
  await db.feasibilityHospital.update({ where: { id: h.id }, data: { status: declined ? "declined" : "answered", version: h.version ?? set.versions.at(-1)!.n, answers: answers as object, notes: str(f, "notes").slice(0, 2000) } });
  await logStudy(s.id, by, declined ? "hospital declined" : "hospital's answers saved", h.candidate.name);
  revalidatePath(`/feasibility/${s.id}`);
  return { at, saved: true };
}
