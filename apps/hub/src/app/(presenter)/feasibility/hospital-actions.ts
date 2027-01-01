"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { loadStudy, logStudy } from "@/lib/feasibility";
import { countsInSheets, parseCountCell, parsePasted, type Metric } from "@/lib/feasibility-partner-model";
import { FIT_ITEMS, FIT_RATINGS } from "@/lib/feasibility-public-model";
import { answersFrom, approvedAsIs, askedOf, editedText, queryProblems, sameText, type QuestionSet } from "@/lib/hospital-questions-model";
import { checkText, hospitalStudy, newId, packOf, plainSet, queriesNow, setOf, writtenSet } from "@/lib/hospitals";
import { ProtocolAiError } from "@/lib/protocol-ai";
import { requirePresenter } from "@/lib/session";
import { readXlsx } from "@/lib/xlsx-lite";

/** What a feasibility study asks hospitals and data partners: the questions and queries, their approval, and what came back. The hub sends nothing. */

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const back = (id: string, q = "") => `/feasibility/${id}?tab=questions${q ? `&${q}` : ""}`;
const answers = (id: string, q = "") => `/feasibility/${id}?tab=answers${q ? `&${q}` : ""}`;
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

/** Sends the queries along with the questions, or only the questions. */
export async function withQueries(f: FormData) {
  const { by, s } = await open(f);
  const set = setOf(s.hospitalQuestions);
  if (!set) redirect(back(s.id));
  const no = str(f, "queries") === "no";
  await store(s.id, { ...set, noQueries: no });
  await logStudy(s.id, by, no ? "only the questions are sent" : "the queries are sent too");
  revalidatePath(`/feasibility/${s.id}`);
  redirect(`${back(s.id)}#queries`);
}

/** Freezes the questions, and the queries with them, as the next version: only what was approved can be sent. */
export async function approveQuestions(f: FormData) {
  const { by, s } = await open(f);
  const [l, set] = [await loadStudy(s.id), setOf(s.hospitalQuestions)];
  if (!set || !l) redirect(back(s.id));
  const now = queriesNow(s.items, s.studyTypes);
  const packs = await db.feasibilityPack.findMany({ where: { studyId: s.id }, orderBy: { version: "desc" } });
  let pack = packOf(packs, now);
  const last = set.versions.at(-1);
  if (approvedAsIs(set, pack)) redirect(back(s.id, msg(`Approved already, as version ${last!.n}.`)));
  const { problems } = await checkText(s, set.draft);
  if (!set.noQueries) problems.push(...queryProblems(s.items, l.blockers, s.secret).map((p) => p.text));
  if (problems.length) redirect(back(s.id, err(problems[0])));
  if (!set.noQueries && pack === null) {
    pack = (packs[0]?.version ?? 0) + 1;
    await db.feasibilityPack.create({ data: { studyId: s.id, version: pack, items: now.items as object, metrics: now.metrics as object, createdBy: by } });
  }
  const n = (last?.n ?? 0) + 1;
  await store(s.id, { ...set, versions: [...set.versions, { ...set.draft, n, at: new Date().toISOString(), by, ...(set.noQueries ? {} : { pack: pack! }) }] });
  await logStudy(s.id, by, "questions approved", `version ${n}${set.noQueries ? ", without queries" : `, with the queries (v${pack}, ${now.metrics.length} counts)`}: the customer agreed that hospitals are told this`);
  revalidatePath(`/feasibility/${s.id}`);
  redirect(back(s.id, msg(`Version ${n} approved. Download the emails below and send them from your mail app.`)));
}

/** Notes that the email went to one hospital, or to all not written to yet; or takes that back. */
export async function markSent(f: FormData) {
  const { by, s } = await open(f);
  const one = str(f, "h");
  const last = setOf(s.hospitalQuestions)?.versions.at(-1);
  const n = last?.n;
  if (!n) redirect(back(s.id, err("Approve the questions first.")));
  const undo = str(f, "undo") === "1";
  const { count: done } = await db.feasibilityHospital.updateMany({
    where: { studyId: s.id, ...(one ? { id: one } : {}), ...(undo ? { status: "sent" } : one ? { status: { in: ["not_sent", "sent"] } } : { status: "not_sent" }) },
    data: undo ? { status: "not_sent", version: null, packVersion: null, sentAt: null } : { status: "sent", version: n, packVersion: last.pack ?? null, sentAt: new Date() },
  });
  if (done) await logStudy(s.id, by, undo ? "email not sent after all" : "emails sent", `${count(done, "email")}${undo ? "" : `, version ${n}`}`);
  revalidatePath(`/feasibility/${s.id}`);
  redirect((f.get("from") === "answers" ? answers : back)(s.id, msg(undo ? "Marked as not sent." : `${count(done, "email")} marked as sent.`)));
}

/** Saves what a hospital answered. Answers in place, so a number that cannot be read does not lose the rest. */
export async function saveAnswers(_: EditState, f: FormData): Promise<EditState> {
  const by = await requirePresenter();
  const at = Date.now();
  const s = await hospitalStudy(str(f, "id"));
  const set = s && !s.sample ? setOf(s.hospitalQuestions) : null;
  const h = s && (await db.feasibilityHospital.findFirst({ where: { id: str(f, "h"), studyId: s.id }, select: { id: true, version: true, candidate: { select: { name: true } }, partner: { select: { name: true } } } }));
  if (!s || !set?.versions.length || !h) return { at, error: "This hospital cannot be changed." };
  const declined = str(f, "declined") === "1";
  const { answers, problems } = answersFrom((k) => String(f.get(k) ?? ""), askedOf(set, h));
  if (problems.length) return { at, error: problems.join(" ") };
  if (!declined && !Object.keys(answers).length) return { at, error: "Write at least one answer, or tick that it declined." };
  await db.feasibilityHospital.update({ where: { id: h.id }, data: { status: declined ? "declined" : "answered", version: h.version ?? set.versions.at(-1)!.n, answers: answers as object, notes: str(f, "notes").slice(0, 2000) } });
  await logStudy(s.id, by, declined ? "declined" : "answers saved", h.candidate?.name ?? h.partner?.name ?? "");
  revalidatePath(`/feasibility/${s.id}`);
  return { at, saved: true };
}

async function asked(id: string, h: string) {
  const r = await db.feasibilityHospital.findFirst({ where: { id: h, studyId: id }, include: { candidate: { select: { name: true } }, partner: { select: { name: true } } } });
  return r && { ...r, name: r.candidate?.name ?? r.partner?.name ?? "" };
}

/** The counts a hospital or data partner returned: typed, pasted, or read from the Excel file it filled in. */
export async function saveCounts(f: FormData) {
  const { by, s } = await open(f);
  const h = await asked(s.id, str(f, "h"));
  const pack = await db.feasibilityPack.findFirst({ where: { studyId: s.id }, orderBy: { version: "desc" } });
  if (!h || !pack) redirect(answers(s.id, err("Approve the queries first.")));
  const here = (q: string) => answers(s.id, `view=counts&p=${h.id}&${q}`);
  const metrics = pack.metrics as unknown as Metric[];
  const file = f.get("file");
  let given = str(f, "paste");
  if (file instanceof File && file.size) {
    if (file.size > 2_000_000) redirect(here(err("This file is too large to be the one we sent.")));
    try {
      given = countsInSheets(readXlsx(Buffer.from(await file.arrayBuffer())).values(), metrics);
    } catch {
      redirect(here(err("This file could not be read. Is it the Excel file we sent? Its rows can also be pasted below.")));
    }
    if (!given) redirect(here(err("No counts of our queries are in this file. Its first column holds the keys: they must stay as we sent them.")));
  }
  const pasted = given ? parsePasted(given, metrics) : null;
  if (pasted?.problems.length) redirect(here(err(pasted.problems[0])));
  const bad: string[] = [];
  let n = 0;
  for (const m of metrics) {
    const raw = pasted ? (pasted.values.get(m.key) ?? null) : f.get(`m_${m.key}`) === null ? null : String(f.get(`m_${m.key}`));
    if (raw === null) continue;
    const v = parseCountCell(raw, m.kind);
    if (v === "bad") {
      bad.push(`"${m.label}": "${raw}" is not ${m.kind === "count" ? "a whole number or <10" : "a number"}`);
      continue;
    }
    if (v === null) {
      await db.feasibilityCount.deleteMany({ where: { hospitalId: h.id, metric: m.key } });
      continue;
    }
    const to = { value: v.value, small: v.small, packVersion: pack.version, enteredBy: by, enteredAt: new Date() };
    await db.feasibilityCount.upsert({ where: { hospitalId_metric: { hospitalId: h.id, metric: m.key } }, update: to, create: { hospitalId: h.id, metric: m.key, ...to } });
    n++;
  }
  const version = setOf(s.hospitalQuestions)?.versions.at(-1)?.n ?? null;
  await db.feasibilityHospital.update({
    where: { id: h.id },
    data: { countSource: str(f, "countSource").slice(0, 300) || h.countSource, dataAsOf: str(f, "dataAsOf").slice(0, 40) || h.dataAsOf, packVersion: h.packVersion ?? pack.version, ...(n && h.status !== "excluded" ? { status: "answered", version: h.version ?? version } : {}) },
  });
  await logStudy(s.id, by, "counts entered", `${h.name}: ${n} values${bad.length ? `, ${bad.length} refused` : ""}`);
  revalidatePath(`/feasibility/${s.id}`);
  redirect(here(bad.length ? err(`Saved ${n}; not saved: ${bad.slice(0, 3).join("; ")}`) : msg(`${h.name}: ${n} counts saved.`)));
}

/** What else is known of somebody asked: its approval steps, and whether it is left out (with the reason). */
export async function saveRequest(f: FormData) {
  const { by, s } = await open(f);
  const h = await asked(s.id, str(f, "h"));
  if (!h) redirect(answers(s.id));
  const out = str(f, "out") === "1";
  const reason = str(f, "reason").slice(0, 500);
  if (out && !reason) redirect(`${answers(s.id, err(`Say why ${h.name} is left out.`))}#hosp-${h.id}`);
  const governance = str(f, "governance")
    .split(/\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .slice(0, 12)
    .map((l) => {
      const [step, duration = ""] = l.split("|").map((x) => x.trim());
      return { step, duration };
    });
  // Back in: it stands again where what it gave puts it.
  const gave = Object.keys(h.answers as object).length > 0 || (await db.feasibilityCount.count({ where: { hospitalId: h.id } })) > 0;
  const status = out ? "excluded" : h.status === "excluded" ? (gave ? "answered" : h.sentAt ? "sent" : "not_sent") : h.status;
  await db.feasibilityHospital.update({ where: { id: h.id }, data: { status, reason, governance } });
  await logStudy(s.id, by, out ? "left out" : "request updated", `${h.name}${reason ? `: ${reason}` : ""}`);
  revalidatePath(`/feasibility/${s.id}`);
  redirect(`${answers(s.id, msg(`${h.name}: saved.`))}#hosp-${h.id}`);
}

/** How fit the records of whoever ran the queries are for the question. */
export async function rateAsked(f: FormData) {
  const { by, s } = await open(f);
  const h = await asked(s.id, str(f, "h"));
  if (!h) redirect(`/feasibility/${s.id}?tab=assessment`);
  const fit = Object.fromEntries(FIT_ITEMS.map((i) => [i.id, str(f, `fit_${i.id}`)]).filter(([, v]) => (FIT_RATINGS as readonly string[]).includes(v)));
  await db.feasibilityHospital.update({ where: { id: h.id }, data: { fit } });
  await logStudy(s.id, by, "records rated", h.name);
  revalidatePath(`/feasibility/${s.id}`);
  redirect(`/feasibility/${s.id}?tab=assessment&${msg("Ratings saved.")}#fit-${h.id}`);
}
