"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { Prisma } from "@/generated/prisma/client";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/lib/db";
import { feasibilityGuidance, feasibilityTerms, loadStudy, logStudy, storedCodes, type Proposal, type StoredReading, type StoredSuggestion } from "@/lib/feasibility";
import { checkSuggestion, type PlaybookItem } from "@/lib/feasibility-guidance-model";
import { STUDY_TYPES, asAskedOf, nextStepsFromRows, parseCodeLines, type StudyType } from "@/lib/feasibility-model";
import { freezeItems, packMetrics, parseCountCell, parsePasted, type Metric } from "@/lib/feasibility-partner-model";
import { FIT_ITEMS, FIT_RATINGS, candidateFromInstitution, candidateFromRecord, candidateKeyOf, selectionChanges, shownPicks, type PublicSnapshot } from "@/lib/feasibility-public-model";
import { runPublicSearch } from "@/lib/feasibility-public";
import { draftReports } from "@/lib/feasibility-report";
import { codeKey, customerQuestions, parseView, questionKey, type QuestionsSent } from "@/lib/feasibility-settle-model";
import { customerStrings, sameReport, type PublicFeasibility } from "@/lib/feasibility-report-model";
import { lintCustomerText, lintPublicAssessment, parseNextSteps } from "@/lib/feasibility-text";
import { ProtocolAiError, aiConfigured, citeSections, explainCodes, readProtocol, suggestSettle } from "@/lib/protocol-ai";
import { ExtractError, JOB_STALE_MS, extractConfigured, extractPdf } from "@/lib/protocol-extract";
import { defaultSections, fromExtraction, layoutOf, looksScanned, picksOf, relocate, selectedText } from "@/lib/protocol-layout";
import { CODE_SYSTEMS, ITEM_DOMAINS, ITEM_KINDS, checkCodes, cleanMeaning, codeProblem, findQuote, verifyItems, type CheckedItem, type CodeOrigin, type CodeSystem, type ItemValues } from "@/lib/protocol-check";
import { READING_GROUPS, groupLabel, groupOfKind, isGroupId, mergeProposals, orderProposals, type GroupRun } from "@/lib/protocol-reading";
import type { ReadingGroupId } from "@demo-hub/content";
import { ALL_COUNTRIES } from "@/lib/site-intel-model";
import { requireAdmin, requirePresenter } from "@/lib/session";
import { NETWORK_FILE_MAX, importNetworkList, importNetworkMembers } from "@/lib/partner-network";
import { MembersImportError, membersMessage } from "@/lib/partner-match-model";
import { PartnerImportError, importMessage, isPartnerList } from "@/lib/partner-import-model";
import { startSummary, summaryJob, summaryOf } from "@/lib/study-summary";

/** The longest protocol text kept (about 250 pages). */
const MAX_TEXT = 1_000_000;
const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const back = (id: string, tab: string, q = "") => `/feasibility/${id}?tab=${tab}${q ? `&${q}` : ""}`;
const msg = (m: string) => `msg=${encodeURIComponent(m)}`;
const err = (m: string) => `error=${encodeURIComponent(m)}`;
/** Next steps from the row inputs (or, from older forms, "action | owner | date" lines). */
const nextStepsOf = (f: FormData) =>
  f.getAll("ns_action").length
    ? nextStepsFromRows(f.getAll("ns_action").map(String), f.getAll("ns_owner").map(String), f.getAll("ns_date").map(String))
    : parseNextSteps(str(f, "nextSteps"));

/** Studies other than the fictional sample can be changed. */
async function editable(id: string) {
  const s = await db.feasibilityStudy.findUnique({ where: { id }, select: { id: true, sample: true, protocolText: true, reading: true, protocolPages: true, protocolExtract: true, summary: true } });
  if (!s) redirect("/feasibility?error=missing");
  if (s.sample) redirect(back(id, "overview", err("The sample study is view-only.")));
  return s;
}

/** Deletes a study and everything in it (items, points, runs, candidates, packs, partners, counts, reports, log). */
export async function deleteStudy(f: FormData) {
  const by = await requirePresenter();
  const id = str(f, "id");
  const s = await db.feasibilityStudy.findUnique({ where: { id }, select: { title: true, sample: true } });
  if (!s) redirect("/feasibility");
  if (s.sample) redirect(back(id, "overview", err("The sample study cannot be deleted.")));
  await db.feasibilityStudy.delete({ where: { id } });
  console.log(`[feasibility] study ${id} deleted by ${by}`);
  revalidatePath("/feasibility");
  redirect(`/feasibility?${msg(`Deleted: ${s.title.slice(0, 120)}.`)}`);
}

export async function createStudy(f: FormData) {
  const by = await requirePresenter();
  const input = z
    .object({ customer: z.string().min(1).max(120), title: z.string().min(3).max(200), lead: z.string().min(1).max(120) })
    .safeParse({ customer: str(f, "customer"), title: str(f, "title"), lead: str(f, "lead") });
  if (!input.success) redirect(`/feasibility?${err("Every field is needed: the customer, a study title of 3 characters or more, and the lead.")}#new`);
  const account = await db.account.upsert({ where: { name: input.data.customer }, update: {}, create: { name: input.data.customer, createdBy: by } });
  const s = await db.feasibilityStudy.create({ data: { accountId: account.id, title: input.data.title, lead: input.data.lead, studyTypes: [], countries: [], createdBy: by } });
  await logStudy(s.id, by, "created", input.data.title);
  redirect(back(s.id, "protocol"));
}

/** Keep pending proposals in step with the text: those whose quote is no longer in it are dropped, spans move. */
function rescope(reading: StoredReading | null, text: string): StoredReading | null {
  if (!reading) return null;
  const proposals: Proposal[] = [];
  for (const p of reading.proposals) {
    if (p.status !== "pending") {
      proposals.push(p);
      continue;
    }
    const span = findQuote(text, p.quote);
    if (span) proposals.push({ ...p, span });
    else reading.dropped.push({ wording: p.wording, quote: p.quote, why: "quote no longer in the protocol text after an edit" });
  }
  return { ...reading, proposals };
}

export async function saveProtocol(f: FormData) {
  const by = await requirePresenter();
  const id = str(f, "id");
  const s = await editable(id);
  const text = String(f.get("protocolText") ?? "").replace(/\r\n/g, "\n").slice(0, MAX_TEXT);
  // An extracted PDF's sections and pages are found again in the edited text.
  const layout = layoutOf(s.protocolPages);
  const reading = text !== s.protocolText ? rescope(s.reading as unknown as StoredReading | null, text) : (s.reading as unknown as StoredReading | null);
  await db.feasibilityStudy.update({
    where: { id },
    data: {
      protocolRef: str(f, "protocolRef").slice(0, 200),
      protocolText: text,
      ...(text !== s.protocolText && !s.protocolText ? { protocolSource: "paste" } : {}),
      ...(text !== s.protocolText && layout ? { protocolPages: (text.trim() ? relocate(text, layout) : Prisma.DbNull) as object } : {}),
      reading: (reading ?? undefined) as object | undefined,
    },
  });
  await logStudy(id, by, "protocol saved", `${text.length} characters`);
  revalidatePath(`/feasibility/${id}`);
  const next = aiConfigured() ? " Next: read it with Claude (step 2)." : " Next: add the items by hand on the Criteria step.";
  redirect(back(id, "protocol", msg(`Saved.${text.trim().length >= 40 ? next : ""}`)));
}

/** Protocol sentences no item covers that need no item (titles, background): marked as checked, so they stop being listed. */
export async function checkUncovered(f: FormData) {
  const by = await requirePresenter();
  const id = str(f, "id");
  await editable(id);
  const l = await loadStudy(id);
  if (!l || !l.uncovered.length) redirect(`${back(id, "protocol", msg("Nothing left to check."))}#proposals`);
  await db.feasibilityStudy.update({ where: { id }, data: { uncoveredChecked: [...new Set([...l.study.uncoveredChecked, ...l.uncovered])] } });
  await logStudy(id, by, "uncovered sentences checked", `${l.uncovered.length} marked as needing no item`);
  revalidatePath(`/feasibility/${id}`);
  redirect(`${back(id, "protocol", msg(`${l.uncovered.length} sentence${l.uncovered.length === 1 ? "" : "s"} marked as needing no item.`))}#proposals`);
}

/** Record that the questions email went to the customer, with the questions it held. */
export async function markQuestionsSent(f: FormData) {
  const by = await requirePresenter();
  const id = str(f, "id");
  await editable(id);
  const l = await loadStudy(id);
  const open = l ? customerQuestions(l.items, {}, () => "", l.questions) : [];
  if (!open.length) redirect(criteria(id, "questions", err("There are no open questions for the customer.")));
  const sent: QuestionsSent = { at: new Date().toISOString(), by, keys: open.map(questionKey) };
  await db.feasibilityStudy.update({ where: { id }, data: { questionsSent: sent as object } });
  await logStudy(id, by, "questions email recorded as sent", `${open.length} question${open.length === 1 ? "" : "s"}`);
  revalidatePath(`/feasibility/${id}`);
  redirect(criteria(id, "decisions", msg(`Recorded: the email with ${open.length} question${open.length === 1 ? "" : "s"} was sent today. When the customer replies, write each answer here, under "Waiting for the customer".`)));
}

export async function saveStudyTypes(f: FormData) {
  const by = await requirePresenter();
  const id = str(f, "id");
  await editable(id);
  const types = f.getAll("studyTypes").map(String).filter((t): t is (typeof STUDY_TYPES)[number] => (STUDY_TYPES as readonly string[]).includes(t));
  await db.feasibilityStudy.update({ where: { id }, data: { studyTypes: types } });
  await logStudy(id, by, "study type saved", types.join(", ") || "none");
  revalidatePath(`/feasibility/${id}`);
  redirect(`${back(id, "protocol", msg(types.length ? "Study type saved." : "No study type chosen: the criteria cannot be ready without one."))}#fz-types`);
}

/** The PDF extraction job's record on the study (`protocolExtract`). */
export interface ExtractJob {
  status: "running" | "done" | "failed";
  file: string;
  startedAt: string;
  finishedAt?: string;
  pages?: number;
  sections?: number;
  tables?: number;
  picked?: number;
  error?: string;
}

/** Runs after the upload's answer is sent: extracts the PDF and stores its text and layout on the study. */
async function extractJob(id: string, by: string, file: string, pdf: Buffer, startedAt: string) {
  const t0 = Date.now();
  const mine = async () => ((await db.feasibilityStudy.findUnique({ where: { id }, select: { protocolExtract: true } }))?.protocolExtract as unknown as ExtractJob | null)?.startedAt === startedAt;
  try {
    const x = await extractPdf(pdf, file);
    const { text, layout } = fromExtraction(x);
    if (looksScanned(text, x.pageCount)) throw new ExtractError("This PDF has no text layer (a scanned document?). Paste the text instead.");
    if (!(await mine())) return;
    const s = await db.feasibilityStudy.findUniqueOrThrow({ where: { id }, select: { reading: true } });
    const picked = defaultSections(layout.sections).length;
    const job: ExtractJob = { status: "done", file, startedAt, finishedAt: new Date().toISOString(), pages: x.pageCount, sections: layout.sections.length, tables: layout.tables, picked };
    await db.feasibilityStudy.update({
      where: { id },
      data: {
        protocolText: text.slice(0, MAX_TEXT),
        protocolSource: `pdf:${file}`,
        protocolPages: layout as object,
        protocolExtract: job as object,
        reading: (rescope(s.reading as unknown as StoredReading | null, text) ?? undefined) as object | undefined,
      },
    });
    await logStudy(id, by, "PDF text extracted", `${file}; ${x.pageCount} pages, ${layout.sections.length} sections, ${layout.tables} tables; ${x.tool}; ${Math.round((Date.now() - t0) / 1000)} s`);
  } catch (e) {
    if (!(await mine().catch(() => false))) return;
    const error = e instanceof ExtractError ? e.message : "Extracting the text failed. Upload again, or paste the text.";
    await db.feasibilityStudy.update({ where: { id }, data: { protocolExtract: { status: "failed", file, startedAt, finishedAt: new Date().toISOString(), error } as object } }).catch(() => {});
    await logStudy(id, by, "PDF extraction failed", `${file}: ${error}`).catch(() => {});
  }
  revalidatePath(`/feasibility/${id}`);
}

export async function uploadProtocolPdf(f: FormData) {
  const by = await requirePresenter();
  const id = str(f, "id");
  const s = await editable(id);
  const file = f.get("pdf");
  if (!(file instanceof File) || !file.size) redirect(back(id, "protocol", err("Choose a PDF file.")));
  if (file.size > 20 * 1024 * 1024 || !/pdf$/i.test(file.type || file.name)) redirect(back(id, "protocol", err("The file must be a PDF of 20 MB or less.")));
  const name = file.name.replace(/[\r\n]/g, " ").slice(0, 160);
  if (extractConfigured()) {
    // Extracted on BC Platforms' own server (no AI). Runs after this answer is sent.
    const job = s.protocolExtract as unknown as ExtractJob | null;
    if (job?.status === "running" && Date.now() - Date.parse(job.startedAt) < JOB_STALE_MS) redirect(back(id, "protocol", err(`The text of ${job.file} is still being extracted. Wait for it to finish.`)));
    const pdf = Buffer.from(await file.arrayBuffer());
    const startedAt = new Date().toISOString();
    await db.feasibilityStudy.update({ where: { id }, data: { protocolExtract: { status: "running", file: name, startedAt } as object } });
    await logStudy(id, by, "PDF uploaded for extraction", name);
    after(() => extractJob(id, by, name, pdf, startedAt));
    revalidatePath(`/feasibility/${id}`);
    redirect(`${back(id, "protocol", msg(`Extracting the text from ${name}. This page updates by itself when it is done.`))}#fz-extract`);
  }
  // Without the extraction service: Claude cites the study sections from the PDF.
  let out: Awaited<ReturnType<typeof citeSections>>;
  try {
    out = await citeSections(Buffer.from(await file.arrayBuffer()));
  } catch (e) {
    redirect(back(id, "protocol", err(e instanceof ProtocolAiError ? e.message : "Reading the PDF failed.")));
  }
  await db.feasibilityStudy.update({
    where: { id },
    data: { protocolText: out.text, protocolSource: `pdf:${name}`, protocolPages: out.pages, reading: (rescope(s.reading as unknown as StoredReading | null, out.text) ?? undefined) as object | undefined },
  });
  await logStudy(id, by, "PDF read (cited sections)", `${name}; ${out.pages.length} passages; ${out.usage.model}; ${out.usage.inputTokens} in / ${out.usage.outputTokens} out`);
  revalidatePath(`/feasibility/${id}`);
  redirect(back(id, "protocol", msg(`${out.pages.length} passages cited from the PDF. Check the text, then read it.`)));
}

/** Which sections of an extracted PDF Claude reads. */
export async function saveSectionPicks(f: FormData) {
  const by = await requirePresenter();
  const id = str(f, "id");
  const s = await editable(id);
  const layout = layoutOf(s.protocolPages);
  if (!layout) redirect(back(id, "protocol", err("This protocol has no sections to choose from.")));
  const reset = str(f, "reset") === "1";
  const picks = reset ? null : [...new Set(f.getAll("pick").map(Number))].filter((i) => Number.isInteger(i) && i >= 0 && i < layout.sections.length).sort((a, b) => a - b);
  if (picks && !picks.length) redirect(`${back(id, "protocol", err("Tick at least one section for Claude to read."))}#fz-sections`);
  const next = { ...layout, picks };
  await db.feasibilityStudy.update({ where: { id }, data: { protocolPages: next as object } });
  const n = picksOf(next).length;
  const chars = selectedText(s.protocolText, next).length;
  await logStudy(id, by, "sections to read saved", reset ? `the defaults (${n})` : `${n} of ${layout.sections.length}`);
  revalidatePath(`/feasibility/${id}`);
  redirect(`${back(id, "protocol", msg(`Claude reads ${n} of ${layout.sections.length} sections (${chars.toLocaleString("en-GB")} characters).`))}#fz-sections`);
}

export async function readWithAi(f: FormData) {
  const by = await requirePresenter();
  const id = str(f, "id");
  const s = await editable(id);
  if (s.protocolText.trim().length < 40) redirect(back(id, "protocol", err("Paste the protocol text (or upload the PDF) first.")));
  // "group": read one part again (its pending proposals are replaced); otherwise all five readers
  const only = str(f, "group");
  const prev = s.reading as unknown as StoredReading | null;
  const partial = isGroupId(only) && !!prev;
  const ids = partial ? [only as ReadingGroupId] : READING_GROUPS.map((g) => g.id);
  const sent = selectedText(s.protocolText, layoutOf(s.protocolPages));
  let reading: Awaited<ReturnType<typeof readProtocol>>;
  try {
    reading = await readProtocol(sent, ids);
  } catch (e) {
    redirect(back(id, "protocol", err(e instanceof ProtocolAiError ? e.message : "Reading the protocol failed. Add the items by hand.")));
  }
  const ok = reading.groups.filter((g) => g.ok);
  if (!ok.length) redirect(back(id, "protocol", err(reading.groups[0]?.error ?? "Reading the protocol failed. Add the items by hand.")));
  const at = new Date().toISOString();
  const stamp = Date.now().toString(36);
  const checkedItems: CheckedItem[] = [];
  const dropped: StoredReading["dropped"] = [];
  const runs: GroupRun[] = reading.groups.map((g) => {
    const c = verifyItems(s.protocolText, g.items);
    checkedItems.push(...c.items);
    dropped.push(...c.dropped.map((d) => ({ ...d, group: g.id })));
    return {
      id: g.id, ok: g.ok, ...(g.error ? { error: g.error } : {}), kept: c.items.length, offTask: g.offTask, note: g.note,
      model: g.usage.model, promptVersion: g.promptVersion, inputTokens: g.usage.inputTokens, outputTokens: g.usage.outputTokens,
      cacheReadTokens: g.usage.cacheReadTokens, cacheWriteTokens: g.usage.cacheWriteTokens, seconds: g.seconds, at,
    };
  });
  const fresh: Proposal[] = orderProposals(checkedItems).map((it, i) => ({ ...it, key: `${stamp}-${i}`, status: "pending" as const }));
  const confirmed = await db.feasibilityItem.findMany({ where: { studyId: id }, select: { kind: true, wording: true, quote: true } });
  // only the readers that answered replace their part; a failed reader keeps what was there
  const replaced = runs.filter((r) => r.ok).map((r) => r.id);
  const merged = mergeProposals(partial ? prev!.proposals : [], fresh, replaced, confirmed);
  const groups = READING_GROUPS.map((g) => runs.find((r) => r.id === g.id) ?? (partial ? prev!.groups?.find((r) => r.id === g.id) : undefined)).filter((r): r is GroupRun => !!r);
  const pick = <T,>(gid: ReadingGroupId, get: (g: (typeof reading.groups)[number]) => T, old: T): T => {
    const g = reading.groups.find((x) => x.id === gid && x.ok);
    return g ? get(g) : old;
  };
  const sum = (k: "inputTokens" | "outputTokens" | "cacheReadTokens" | "cacheWriteTokens") => groups.reduce((n, g) => n + g[k], 0);
  const stored: StoredReading = {
    at,
    by,
    model: ok[0].usage.model,
    promptVersion: reading.promptVersion,
    inputTokens: sum("inputTokens"),
    outputTokens: sum("outputTokens"),
    cacheReadTokens: sum("cacheReadTokens"),
    cacheWriteTokens: sum("cacheWriteTokens"),
    note: groups.filter((g) => g.note).map((g) => `${groupLabel(g.id)}: ${g.note}`).join(" "),
    proposals: orderProposals(merged.proposals),
    dropped: [...(partial ? prev!.dropped.filter((d) => !replaced.includes(d.group as ReadingGroupId)) : []), ...dropped],
    groups,
    studyTypes: pick("period-index", (g) => g.studyTypes, partial ? prev!.studyTypes : []),
    condition: pick("eligibility", (g) => g.condition, partial ? prev!.condition : ""),
    countries: pick("period-index", (g) => g.countries.filter((c) => ALL_COUNTRIES.includes(c)), partial ? prev!.countries : []),
  };
  const study = await db.feasibilityStudy.findUniqueOrThrow({ where: { id }, select: { condition: true, countries: true } });
  await db.feasibilityStudy.update({
    where: { id },
    data: {
      reading: stored as object,
      ...(!study.condition && stored.condition ? { condition: stored.condition } : {}),
      ...(!study.countries.length && stored.countries.length ? { countries: stored.countries } : {}),
    },
  });
  const newCount = merged.proposals.length - (partial ? prev!.proposals.filter((p) => p.status !== "pending" || !replaced.includes(groupOfKind(p.kind))).length : 0);
  const failed = runs.filter((r) => !r.ok);
  const parts = runs.map((r) => `${groupLabel(r.id)} ${r.ok ? `${r.kept} kept` : "failed"}`).join(", ");
  await logStudy(
    id,
    by,
    partial ? `read again by AI (${groupLabel(only)})` : "read by AI",
    `${sent.length} characters sent; ${stored.model}, rules v${reading.promptVersion}: ${parts}; ${dropped.length} dropped, ${merged.repeated} already decided or confirmed; ${runs.reduce((n, r) => n + r.inputTokens, 0)} in (${runs.reduce((n, r) => n + r.cacheReadTokens, 0)} from cache) / ${runs.reduce((n, r) => n + r.outputTokens, 0)} out`,
  );
  // the study at a glance is written in the background after a full reading (not after one part read again)
  let summaryMsg = "";
  if (!partial) {
    const startedAt = await startSummary(id);
    after(() => summaryJob(id, by, startedAt));
    summaryMsg = " Claude is now writing the study at a glance (about half a minute).";
  }
  const droppedMsg = dropped.length ? ` ${dropped.length} suggestion${dropped.length === 1 ? "" : "s"} dropped: quote not found.` : "";
  const failedMsg = failed.length ? ` Not read: ${failed.map((r) => groupLabel(r.id)).join(", ")} (read ${failed.length === 1 ? "it" : "them"} again below).` : "";
  revalidatePath(`/feasibility/${id}`);
  redirect(`${back(id, "protocol", msg(`${newCount} item${newCount === 1 ? "" : "s"} proposed below. Accept or drop each.${droppedMsg}${failedMsg}${summaryMsg}`))}#proposals`);
}

const GLANCE_TABS = ["overview", "protocol"] as const;
const glance = (id: string, tab: string, q: string) => `${back(id, (GLANCE_TABS as readonly string[]).includes(tab) ? tab : "overview", q)}#glance`;

/** Write the study at a glance (again), in the background. */
export async function summariseWithAi(f: FormData) {
  const by = await requirePresenter();
  const id = str(f, "id");
  const s = await editable(id);
  const tab = str(f, "tab");
  if (s.protocolText.trim().length < 40) redirect(glance(id, tab, err("Paste the protocol text (or upload the PDF) first.")));
  if (!aiConfigured()) redirect(glance(id, tab, err("Reading by AI is off: the hub has no Anthropic API key.")));
  if (summaryOf(s.summary)?.status === "running") redirect(glance(id, tab, msg("The summary is already being written.")));
  const startedAt = await startSummary(id);
  after(() => summaryJob(id, by, startedAt));
  await logStudy(id, by, "study summary requested");
  revalidatePath(`/feasibility/${id}`);
  redirect(glance(id, tab, msg("Claude is writing the study at a glance (about half a minute). This page updates by itself.")));
}

/** A gap the summary found becomes a point to settle about the study as a whole (asked of the customer). */
export async function addGapAsPoint(f: FormData) {
  const by = await requirePresenter();
  const id = str(f, "id");
  const s = await editable(id);
  const tab = str(f, "tab");
  const sum = summaryOf(s.summary);
  const i = Number(str(f, "gap"));
  const gap = sum?.gaps?.[i];
  if (!sum || !gap) redirect(glance(id, tab, err("That gap is no longer in the summary.")));
  if (gap.added) redirect(glance(id, tab, msg("That gap is already a point to settle.")));
  const point = (gap.question || gap.gap).slice(0, POINT_MAX);
  const last = await db.feasibilityQuestion.findFirst({ where: { studyId: id }, orderBy: { order: "desc" }, select: { order: true } });
  await db.feasibilityQuestion.create({ data: { studyId: id, order: (last?.order ?? 0) + 1, question: point, askedOf: "customer", createdBy: by } });
  const gaps = sum.gaps!.map((g, j) => (j === i ? { ...g, added: true } : g));
  await db.feasibilityStudy.update({ where: { id }, data: { summary: { ...sum, gaps } as object } });
  await logStudy(id, by, "point added", `About the study as a whole (from the summary's gaps, the customer): ${point}`);
  revalidatePath(`/feasibility/${id}`);
  redirect(glance(id, tab, msg("Added as a point to settle about the study as a whole. It is in the questions for the customer.")));
}

async function nextOrder(studyId: string) {
  const last = await db.feasibilityItem.findFirst({ where: { studyId }, orderBy: { order: "desc" }, select: { order: true } });
  return (last?.order ?? 0) + 1;
}

async function acceptProposals(id: string, by: string, keys: string[] | "all") {
  const s = await db.feasibilityStudy.findUniqueOrThrow({ where: { id }, select: { reading: true } });
  const reading = s.reading as unknown as StoredReading | null;
  if (!reading) return 0;
  let order = await nextOrder(id);
  let n = 0;
  for (const p of reading.proposals) {
    if (p.status !== "pending" || (keys !== "all" && !keys.includes(p.key))) continue;
    await db.feasibilityItem.create({
      data: {
        studyId: id,
        order: order++,
        kind: p.kind,
        arm: p.arm,
        wording: p.wording.slice(0, 500),
        domain: p.domain,
        codes: storedCodes(p.codes) as object,
        values: p.values as object,
        quote: p.quote,
        origin: "ai",
        decision: p.decision,
        window: (p.window ?? "").slice(0, 300),
        notes: [p.windowQuote ? `Window as the protocol states it: “${p.windowQuote}”` : "", p.removed.length ? `Removed from the AI reading: ${p.removed.join("; ")}.` : ""].filter(Boolean).join(" "),
        confirmedBy: by,
      },
    });
    p.status = "accepted";
    n++;
  }
  await db.feasibilityStudy.update({ where: { id }, data: { reading: reading as object } });
  return n;
}

export async function decideProposal(f: FormData) {
  const by = await requirePresenter();
  const id = str(f, "id");
  await editable(id);
  const key = str(f, "key");
  const decision = str(f, "decision");
  if (decision === "accept-all") {
    const n = await acceptProposals(id, by, "all");
    await logStudy(id, by, "accepted all proposed items", String(n));
    // With no study type chosen yet, the reading's suggestion is applied (and said so); it can be changed below.
    const st = await db.feasibilityStudy.findUniqueOrThrow({ where: { id }, select: { studyTypes: true, reading: true } });
    const suggested = ((st.reading as unknown as StoredReading | null)?.studyTypes ?? []).filter((t): t is StudyType => (STUDY_TYPES as readonly string[]).includes(t));
    let typed = "";
    if (!st.studyTypes.length && suggested.length) {
      await db.feasibilityStudy.update({ where: { id }, data: { studyTypes: suggested } });
      await logStudy(id, by, "study type saved", `${suggested.join(", ")} (as the reading suggested)`);
      const labels = feasibilityTerms().study_types.filter((t) => suggested.includes(t.id)).map((t) => t.label);
      typed = ` Study type set as the reading suggested: ${labels.join("; ")} (change it below if needed).`;
    }
    revalidatePath(`/feasibility/${id}`);
    redirect(back(id, "protocol", msg(`${n} items accepted.${typed} Next: check them on the Criteria step.`)));
  }
  if (decision === "accept") {
    await acceptProposals(id, by, [key]);
    await logStudy(id, by, "accepted a proposed item", key);
  } else if (decision === "drop") {
    const s = await db.feasibilityStudy.findUniqueOrThrow({ where: { id }, select: { reading: true } });
    // A reading replaced or removed in another tab: nothing to drop (a stale form, not an error page).
    const reading = s.reading as unknown as StoredReading | null;
    const p = reading?.proposals.find((x) => x.key === key);
    if (!reading || !p || p.status !== "pending") redirect(`${back(id, "protocol", msg("That proposal was already settled."))}#proposals`);
    p.status = "dropped";
    await db.feasibilityStudy.update({ where: { id }, data: { reading: reading as object } });
    await logStudy(id, by, "dropped a proposed item", p.wording);
  }
  revalidatePath(`/feasibility/${id}`);
  redirect(`${back(id, "protocol")}#proposals`);
}

const ItemInput = z.object({
  kind: z.enum(ITEM_KINDS),
  domain: z.enum(ITEM_DOMAINS),
  arm: z.string().max(120),
  wording: z.string().min(3).max(500),
  window: z.string().max(300),
  notes: z.string().max(2000),
  decision: z.string().max(500),
});
const num = (v: string) => (v === "" ? undefined : Number.isFinite(Number(v)) ? Number(v) : undefined);

function itemFields(f: FormData) {
  const values: ItemValues = {};
  for (const k of ["minAge", "maxAge", "days", "months", "years"] as const) {
    const v = num(str(f, k));
    if (v !== undefined) values[k] = v;
  }
  for (const k of ["from", "to"] as const) if (str(f, k)) values[k] = str(f, k).slice(0, 20);
  return values;
}

/** The Criteria page with its view kept (`view=decisions` etc.; older view names are mapped). */
const criteria = (id: string, view: string, q: string) => {
  const v = parseView(view);
  return back(id, "criteria", `${v ? `view=${v}&` : ""}${q}`);
};

/**
 * Save an item from its one form. On an item with an open decision, a filled "Decision" answer settles
 * it (cleared, and how it was settled kept in the internal notes) together with any change to the
 * wording, codes and window. AI-suggested codes the consultant confirms become "AI-suggested, manually
 * confirmed" (undo takes it back); codes typed by hand are "Manually entered".
 */
export async function saveItem(f: FormData) {
  const by = await requirePresenter();
  const id = str(f, "id");
  const st = await editable(id);
  const itemId = str(f, "itemId");
  const view = str(f, "view");
  // A refused save reopens the item's form (edit=), where KeepDraft puts back what was typed.
  const here = (q: string) => (itemId ? `${criteria(id, "all", `edit=${itemId}&${q}`)}#item-${itemId}` : `${criteria(id, "all", q)}#add`);
  const input = ItemInput.safeParse({ kind: str(f, "kind"), domain: str(f, "domain"), arm: str(f, "arm"), wording: str(f, "wording"), window: str(f, "window"), notes: str(f, "notes"), decision: str(f, "decision") });
  if (!input.success) redirect(here(err("The wording needs 3 characters or more, and the kind and domain must be chosen.")));
  // Codes typed without their system ("C34, C34.1", in the forms that add a missing item) take the system given beside them
  const typedCodes = str(f, "codes");
  const codeSys = str(f, "codeSystem");
  const parsed = parseCodeLines(typedCodes.includes(":") || !codeSys ? typedCodes : `${codeSys}: ${typedCodes}`);
  if (parsed.errors.length) redirect(here(err(parsed.errors[0])));
  const prior = itemId ? await db.feasibilityItem.findFirst({ where: { id: itemId, studyId: id } }) : null;
  const priorCodes = prior ? storedCodes(prior.codes) : [];
  // The code editor sends the ticked AI-suggested codes; without the field, AI codes keep their state.
  const ticks = f.has("checked") ? new Set(str(f, "checked").split("\n").map((k) => k.trim()).filter(Boolean)) : null;
  // A code kept from before keeps where it came from: AI-suggested stays so, checked when ticked; new codes are typed by hand.
  const codes = checkCodes(parsed.codes.filter((c) => (CODE_SYSTEMS as readonly string[]).includes(c.system)), "user").map((c) => {
    const was = priorCodes.find((p) => p.system === c.system && p.code === c.code);
    if (!was) return c;
    // What the code stands for (Claude's words) stays with the code across saves.
    const kept = was.meaning ? { ...c, meaning: was.meaning } : c;
    if (was.origin === "user") return kept;
    const ticked = ticks ? ticks.has(codeKey(c.system, c.code)) : was.origin === "checked";
    return { ...kept, origin: (ticked ? "checked" : "ai") as CodeOrigin };
  });
  // A quote is kept only when it is the protocol's own words.
  const quoteIn = str(f, "quote");
  const quote = quoteIn && findQuote(st.protocolText, quoteIn) ? quoteIn : (prior?.quote ?? "");
  // Who settles the open decision (a form without the choice keeps what was stored).
  const decisionFor = f.has("decisionFor") ? asAskedOf(str(f, "decisionFor")) : asAskedOf(prior?.decisionFor);
  // Fields marked "does not apply" stay so (the form does not carry them).
  const skip = (prior?.values as ItemValues | null)?.skip;
  const data = { ...input.data, values: { ...itemFields(f), ...(skip?.length ? { skip } : {}) } as object, codes: codes as object, quote, decisionFor };
  // Settling: the answer clears the open decision and is kept, with who and when, in the notes.
  const answer = str(f, "answer").slice(0, 500);
  const settled = !!(prior?.decision && answer);
  if (settled) {
    const line = settleLine(by, prior!.decision, answer);
    data.decision = "";
    data.decisionFor = "customer";
    data.notes = (data.notes ? `${data.notes}\n${line}` : line).slice(0, 2000);
  }
  if (prior) {
    await db.feasibilityItem.update({ where: { id: prior.id }, data: { ...data, confirmedBy: by, confirmedAt: new Date() } });
    await logStudy(id, by, settled ? "decision settled" : "item edited", settled ? `${input.data.wording}: ${answer}` : input.data.wording);
  } else {
    await db.feasibilityItem.create({ data: { ...data, studyId: id, order: await nextOrder(id), origin: "manual", confirmedBy: by } });
    await logStudy(id, by, "item added", input.data.wording);
  }
  revalidatePath(`/feasibility/${id}`);
  const nChecked = priorCodes.filter((p) => p.origin === "ai" && codes.some((c) => c.system === p.system && c.code === p.code && c.origin === "checked")).length;
  const m = !prior ? "Item added." : `${settled ? "Decision settled." : "Item saved."}${nChecked ? ` ${nChecked} code${nChecked === 1 ? "" : "s"} manually confirmed.` : ""}`;
  redirect(prior ? `${criteria(id, "all", msg(m))}#item-${prior.id}` : `${criteria(id, view || "all", msg(m))}#add`);
}

/** Confirm AI-suggested codes from the study's list of them ("<itemId>|<system>|<code>" per ticked box). */
export async function confirmCodeList(f: FormData) {
  const by = await requirePresenter();
  const id = str(f, "id");
  await editable(id);
  const byItem = new Map<string, Set<string>>();
  for (const v of f.getAll("code").map(String)) {
    const [itemId, system, code] = v.split("|");
    if (!itemId || !system || !code) continue;
    byItem.set(itemId, (byItem.get(itemId) ?? new Set()).add(codeKey(system, code)));
  }
  if (!byItem.size) redirect(criteria(id, "codes", err("Tick the codes you have looked up first.")));
  const items = await db.feasibilityItem.findMany({ where: { studyId: id, id: { in: [...byItem.keys()] } } });
  let n = 0;
  for (const it of items) {
    const keys = byItem.get(it.id)!;
    const codes = storedCodes(it.codes).map((c) => {
      if (c.origin !== "ai" || !keys.has(codeKey(c.system, c.code))) return c;
      n++;
      return { ...c, origin: "checked" as CodeOrigin };
    });
    await db.feasibilityItem.update({ where: { id: it.id }, data: { codes, confirmedBy: by, confirmedAt: new Date() } });
  }
  await logStudy(id, by, "codes manually confirmed", `${n} AI-suggested code${n === 1 ? "" : "s"}`);
  revalidatePath(`/feasibility/${id}`);
  redirect(criteria(id, "codes", msg(`${n} code${n === 1 ? "" : "s"} manually confirmed.`)));
}

export async function deleteItem(f: FormData) {
  const by = await requirePresenter();
  const id = str(f, "id");
  await editable(id);
  const it = await db.feasibilityItem.findFirst({ where: { id: str(f, "itemId"), studyId: id } });
  if (it) {
    await db.feasibilityItem.delete({ where: { id: it.id } });
    await logStudy(id, by, "item removed", it.wording);
  }
  revalidatePath(`/feasibility/${id}`);
  redirect(criteria(id, str(f, "view"), msg(it ? `Item removed: ${it.wording}` : "That item was already removed.")));
}

/** Move an item one place up or down (the order is also the attrition order). */
export async function moveItem(f: FormData) {
  const by = await requirePresenter();
  const id = str(f, "id");
  await editable(id);
  const items = await db.feasibilityItem.findMany({ where: { studyId: id }, orderBy: { order: "asc" }, select: { id: true, order: true, kind: true } });
  const i = items.findIndex((x) => x.id === str(f, "itemId"));
  const dir = str(f, "dir") === "up" ? -1 : 1;
  // Swap with the nearest item of the same kind
  let j = i + dir;
  while (j >= 0 && j < items.length && items[j].kind !== items[i]?.kind) j += dir;
  if (i >= 0 && j >= 0 && j < items.length) {
    await db.$transaction([
      db.feasibilityItem.update({ where: { id: items[i].id }, data: { order: items[j].order } }),
      db.feasibilityItem.update({ where: { id: items[j].id }, data: { order: items[i].order } }),
    ]);
    await logStudy(id, by, "item moved", dir < 0 ? "up" : "down");
  }
  revalidatePath(`/feasibility/${id}`);
  redirect(`${criteria(id, str(f, "view") || "all", "")}#item-${str(f, "itemId")}`);
}

/** The condition and countries of the public search, saved (and logged) only when they changed. */
async function storeScope(id: string, by: string, f: FormData) {
  const condition = str(f, "condition").slice(0, 120);
  const countries = f.getAll("countries").map(String).filter((c) => ALL_COUNTRIES.includes(c));
  const now = await db.feasibilityStudy.findUniqueOrThrow({ where: { id }, select: { condition: true, countries: true } });
  if (now.condition === condition && now.countries.join() === countries.join()) return;
  await db.feasibilityStudy.update({ where: { id }, data: { condition, countries } });
  await logStudy(id, by, "search scope saved", `${condition}; ${countries.join(", ")}`);
}

export async function saveSearchScope(f: FormData) {
  const by = await requirePresenter();
  const id = str(f, "id");
  await editable(id);
  await storeScope(id, by, f);
  revalidatePath(`/feasibility/${id}`);
  redirect(back(id, str(f, "tab") || "criteria", msg("Saved.")));
}

// ---------- Version 1: public search, candidates, assessment ----------


export async function runPublic(f: FormData) {
  const by = await requirePresenter();
  const id = str(f, "id");
  await editable(id);
  // The condition and countries as typed in the same form are saved first, so the run uses what is shown.
  if (f.has("condition")) await storeScope(id, by, f);
  const s = await db.feasibilityStudy.findUniqueOrThrow({ where: { id }, select: { condition: true, countries: true, items: { where: { kind: "period" }, select: { values: true, wording: true } } } });
  if (s.condition.trim().length < 3) redirect(back(id, "public", err("Set the condition first (3 characters or more).")));
  const period = s.items.find((i) => (i.values as { from?: string }).from);
  const fromYear = period ? Number(String((period.values as { from?: string }).from).slice(0, 4)) : NaN;
  const since = Number.isInteger(fromYear) && fromYear >= 1990 && fromYear <= 2100 ? fromYear : null;
  const snapshot = await runPublicSearch({ condition: s.condition, countries: s.countries, since, sinceFrom: since && period ? period.wording : "" });
  const run = await db.feasibilityPublicRun.create({ data: { studyId: id, params: snapshot.params as object, snapshot: snapshot as unknown as object, ranBy: by } });
  const named = snapshot.rwd.records.filter((r) => r.strong).length;
  const inst = snapshot.registries.institutions.length;
  await logStudy(id, by, "public search run", `${named} records naming the condition, ${inst} trial institutions`);
  revalidatePath(`/feasibility/${id}`);
  const found = `Public search done: ${named} data source record${named === 1 ? "" : "s"} name the condition, ${inst} trial institution${inst === 1 ? "" : "s"} found.`;
  redirect(`${back(id, "public", `run=${run.id}&${msg(named || inst ? `${found} Tick the ones worth approaching below, then keep them as candidates.` : `${found} Check the condition's spelling or widen the countries.`)}`)}#fz-results`);
}

/**
 * The public search step's selection: every row has a tick box, ticked when it is a candidate.
 * Saving adds the ticked rows not yet kept and removes this run's kept rows left unticked.
 */
export async function keepCandidates(f: FormData) {
  const by = await requirePresenter();
  const id = str(f, "id");
  await editable(id);
  const run = await db.feasibilityPublicRun.findFirst({ where: { id: str(f, "runId"), studyId: id } });
  if (!run) redirect(back(id, "public", err("That search is no longer there: run it again.")));
  const snap = run.snapshot as unknown as PublicSnapshot;
  const kept = await db.feasibilityCandidate.findMany({ where: { studyId: id }, select: { id: true, key: true } });
  const { add, remove } = selectionChanges(shownPicks(snap), f.getAll("pick").map(String), new Set(kept.map((c) => c.key)));
  if (!add.length && !remove.length) redirect(back(id, "public", msg("Nothing changed: the ticked rows are already the candidates.")));
  // Written ten at a time: "All" can tick 150 institutions, and one by one that is slow on the free server.
  const writes: (() => Promise<unknown>)[] = [];
  for (const k of add) {
    const rec = k.startsWith("rec:") ? snap.rwd.records.find((r) => r.key === k.slice(4)) : null;
    const inst = k.startsWith("inst:") ? snap.registries.institutions.find((i) => i.key === k.slice(5)) : null;
    if (!rec && !inst) continue;
    const data = rec ? candidateFromRecord(rec, snap.rwd.sourceLines) : candidateFromInstitution(inst!, snap.registries.sourceLines);
    const key = candidateKeyOf(k);
    writes.push(() =>
      db.feasibilityCandidate.upsert({
        where: { studyId_key: { studyId: id, key } },
        update: { data: data as object, runId: run.id },
        create: { studyId: id, runId: run.id, key, name: data.title.slice(0, 300), source: rec ? rec.sourceLabel : "Trial registries", country: rec ? rec.meta.countries.join(", ") : inst!.country, data: data as object, addedBy: by },
      }),
    );
  }
  for (let i = 0; i < writes.length; i += 10) await Promise.all(writes.slice(i, i + 10).map((w) => w()));
  const removeKeys = remove.map(candidateKeyOf);
  if (removeKeys.length) await db.feasibilityCandidate.deleteMany({ where: { studyId: id, key: { in: removeKeys } } });
  const total = kept.length + writes.length - removeKeys.length;
  await logStudy(id, by, "candidates selected", `${writes.length} added, ${removeKeys.length} removed`);
  revalidatePath(`/feasibility/${id}`);
  const parts = [writes.length ? `${writes.length} added` : "", removeKeys.length ? `${removeKeys.length} removed` : ""].filter(Boolean).join(", ");
  redirect(back(id, "candidates", msg(`Selection saved: ${parts}. ${total} candidate${total === 1 ? "" : "s"} in all.`)));
}

export async function removeCandidate(f: FormData) {
  const by = await requirePresenter();
  const id = str(f, "id");
  await editable(id);
  const c = await db.feasibilityCandidate.findFirst({ where: { id: str(f, "candidateId"), studyId: id } });
  if (c) {
    await db.feasibilityCandidate.delete({ where: { id: c.id } });
    await logStudy(id, by, "candidate removed", c.name);
  }
  revalidatePath(`/feasibility/${id}`);
  redirect(back(id, "candidates", msg("Candidate removed.")));
}

export async function rateCandidate(f: FormData) {
  const by = await requirePresenter();
  const id = str(f, "id");
  await editable(id);
  const c = await db.feasibilityCandidate.findFirst({ where: { id: str(f, "candidateId"), studyId: id } });
  if (!c) redirect(back(id, "candidates"));
  const fit: Record<string, string> = {};
  for (const item of FIT_ITEMS) {
    const v = str(f, `fit_${item.id}`);
    if ((FIT_RATINGS as readonly string[]).includes(v)) fit[item.id] = v;
  }
  await db.feasibilityCandidate.update({ where: { id: c.id }, data: { fit, notes: str(f, "notes").slice(0, 2000) } });
  await logStudy(id, by, "candidate rated", c.name);
  revalidatePath(`/feasibility/${id}`);
  redirect(`${back(id, "candidates", msg("Ratings saved."))}#cand-${c.id}`);
}

export async function savePublicAssessment(f: FormData) {
  const by = await requirePresenter();
  const id = str(f, "id");
  await editable(id);
  const verdict = str(f, "verdict");
  if (!["enough", "partners", "not-feasible"].includes(verdict)) redirect(back(id, "assessment", err("Choose the verdict.")));
  const a = { verdict, rationale: str(f, "rationale").slice(0, 4000), approach: str(f, "approach").slice(0, 2000), limits: str(f, "limits").slice(0, 4000), nextSteps: nextStepsOf(f) };
  if (!a.rationale) redirect(back(id, "assessment", err("Write the rationale: why this verdict.")));
  const bad = a.nextSteps.findIndex((s) => !s.action || !s.owner || !s.date);
  if (bad >= 0) redirect(back(id, "assessment", err(`Next step ${bad + 1}: fill in the action, the owner and the date (or clear the row). Your text is kept below.`)));
  const study = await db.feasibilityStudy.findUniqueOrThrow({ where: { id }, select: { accountId: true } });
  const issues = await lintPublicAssessment(a, study.accountId);
  if (issues.length) redirect(back(id, "assessment", err(`Not saved: ${issues.slice(0, 3).join(" · ")}. Your text is kept below: change it and save again.`)));
  await db.feasibilityStudy.update({ where: { id }, data: { publicAssessment: { ...a, by, at: new Date().toISOString() } } });
  await logStudy(id, by, "public assessment saved", verdict);
  revalidatePath(`/feasibility/${id}`);
  redirect(back(id, "assessment", msg("Assessment saved.")));
}

// ---------- reports ----------

// ---------- help for settling blockers ----------

const settleLine = (by: string, decision: string, how: string) => `Settled by ${by} on ${new Date().toISOString().slice(0, 10)}: ${decision}${how ? ` → ${how}` : ""}`;
/** Back to an item where it is worked on: its open point (Decisions stage) while it has one, else the full list. */
async function itemAnchor(id: string, itemId: string, m: string) {
  const it = await db.feasibilityItem.findFirst({ where: { id: itemId, studyId: id }, select: { decision: true } });
  return it?.decision.trim() ? `${criteria(id, "decisions", msg(m))}#dec-${itemId}` : `${criteria(id, "all", msg(m))}#item-${itemId}`;
}

/** Codes Claude suggested, written as on the Criteria page: checked for format, AI-suggested, with Claude's meanings. */
function codesFrom(lines: string | undefined, meanings: Record<string, string> = {}) {
  if (!lines) return [];
  const parsed = parseCodeLines(lines);
  return checkCodes(parsed.codes, "ai")
    .filter((c) => !c.problem)
    .map((c) => (meanings[codeKey(c.system, c.code)] ? { ...c, meaning: meanings[codeKey(c.system, c.code)] } : c));
}

/** Items from a suggestion: the playbook's carry no codes; Claude's carry AI-suggested codes. */
async function addItems(studyId: string, by: string, items: PlaybookItem[], meanings: Record<string, string> = {}) {
  let order = await nextOrder(studyId);
  for (const a of items) {
    await db.feasibilityItem.create({
      data: { studyId, order: order++, kind: a.kind, domain: a.domain, wording: a.wording.slice(0, 500), codes: codesFrom(a.codes, meanings) as object, window: a.window ?? "", values: {}, origin: "manual", confirmedBy: by },
    });
  }
}

/**
 * Use one suggestion for an item: the team's researched playbook (`source=playbook`, entry and option
 * ids) or Claude's stored suggestion (`source=ai`, option index). It settles the open decision with the
 * option's sentence (plus what the consultant wrote) and adds the option's items, if any.
 */
export async function applySuggestion(f: FormData) {
  const by = await requirePresenter();
  const id = str(f, "id");
  await editable(id);
  const it = await db.feasibilityItem.findFirst({ where: { id: str(f, "itemId"), studyId: id } });
  if (!it) redirect(back(id, "criteria", err("That item no longer exists.")));
  const here = (m: string) => `${criteria(id, "decisions", err(m))}#dec-${it.id}`;
  if (!it.decision) redirect(back(id, "criteria", err("That point is already settled.")));
  // One or more ticked options, from the team's sets ("pb:<entry>:<option>") or Claude's ("ai:<n>")
  const picks = [...new Set(f.getAll("pick").map(String))].slice(0, 20);
  if (!picks.length) redirect(here("Tick at least one option first, then settle the point."));
  const sg = it.suggestion as unknown as StoredSuggestion | null;
  const playbook = feasibilityGuidance().playbook;
  const settles: string[] = [];
  const items: PlaybookItem[] = [];
  let fromAi = false;
  for (const pk of picks) {
    const how = str(f, `how:${pk}`).slice(0, 300);
    if (pk.startsWith("ai:")) {
      const o = sg?.options[Number(pk.slice(3))];
      if (!o) redirect(here("Claude's ideas changed since the page was opened; tick again."));
      settles.push(o.settle);
      items.push(...o.items);
      fromAi = true;
    } else {
      const [, entryId, optionId] = pk.split(":");
      const o = playbook.find((p) => p.id === entryId)?.options.find((x) => x.id === optionId);
      if (!o) redirect(here("That idea is no longer in the playbook; tick again."));
      if (o.placeholder && !how) redirect(here(`"${o.label}" needs its field filled first: ${o.placeholder}`));
      settles.push(`${o.settle}${how ? ` ${how}` : ""}`);
      items.push(...(o.add_items ?? []));
    }
  }
  // An item two options both add is added once
  const unique = items.filter((x, i) => items.findIndex((y) => y.wording.toLowerCase() === x.wording.toLowerCase() && y.kind === x.kind) === i);
  const settle = settles.map((x) => x.trim().replace(/[.;]+$/, "")).join("; ");
  const line = settleLine(by, it.decision || it.wording, settle);
  await db.feasibilityItem.update({ where: { id: it.id }, data: { decision: "", notes: (it.notes ? `${it.notes}\n${line}` : line).slice(0, 2000), confirmedBy: by, confirmedAt: new Date() } });
  if (unique.length) await addItems(id, by, unique, fromAi ? (sg?.meanings ?? {}) : {});
  await logStudy(id, by, fromAi ? "suggestion used (AI)" : "suggestion used", `${it.wording}: ${settle}`);
  revalidatePath(`/feasibility/${id}`);
  const added = unique.length
    ? ` ${unique.length} item${unique.length === 1 ? "" : "s"} added under All items${unique.some((i) => i.codes) ? " (AI-suggested codes: check them in Codes)" : ", their codes to fill in Details"}.`
    : "";
  redirect(criteria(id, "decisions", msg(`Settled "${it.wording}" with: ${settle}.${added}`)));
}

/** Add the codes of Claude's stored suggestion to an item, as AI-suggested. */
export async function addSuggestedCodes(f: FormData) {
  const by = await requirePresenter();
  const id = str(f, "id");
  await editable(id);
  const it = await db.feasibilityItem.findFirst({ where: { id: str(f, "itemId"), studyId: id } });
  if (!it) redirect(back(id, "criteria", err("That item no longer exists.")));
  const add = codesFrom(str(f, "codes"), (it.suggestion as unknown as StoredSuggestion | null)?.meanings ?? {});
  const prior = storedCodes(it.codes);
  const merged = [...prior, ...add.filter((c) => !prior.some((p) => p.system === c.system && p.code === c.code))];
  await db.feasibilityItem.update({ where: { id: it.id }, data: { codes: merged as object, confirmedBy: by, confirmedAt: new Date() } });
  await logStudy(id, by, "codes added from a suggestion", `${it.wording}: ${add.map((c) => `${c.system} ${c.code}`).join(", ")}`);
  revalidatePath(`/feasibility/${id}`);
  redirect(await itemAnchor(id, it.id, `${merged.length - prior.length} code${merged.length - prior.length === 1 ? "" : "s"} added: AI-suggested, look each one up.`));
}

/** Correct an item's domain (e.g. a diagnosis criterion saved as "Other"). */
export async function setItemDomain(f: FormData) {
  const by = await requirePresenter();
  const id = str(f, "id");
  await editable(id);
  const domain = str(f, "domain");
  if (!(ITEM_DOMAINS as readonly string[]).includes(domain)) redirect(back(id, "criteria", err("Unknown domain.")));
  const it = await db.feasibilityItem.findFirst({ where: { id: str(f, "itemId"), studyId: id } });
  if (it) {
    await db.feasibilityItem.update({ where: { id: it.id }, data: { domain, confirmedBy: by, confirmedAt: new Date() } });
    await logStudy(id, by, "item domain set", `${it.wording}: ${domain}`);
  }
  revalidatePath(`/feasibility/${id}`);
  redirect(await itemAnchor(id, str(f, "itemId"), "Domain set."));
}

/** Ask Claude for ways to settle one item's open point. */
export async function askClaudeForItem(f: FormData) {
  const by = await requirePresenter();
  const id = str(f, "id");
  await editable(id);
  const it = await db.feasibilityItem.findFirst({ where: { id: str(f, "itemId"), studyId: id } });
  if (!it) redirect(back(id, "criteria", err("That item no longer exists.")));
  if (!aiConfigured()) redirect(`${criteria(id, "decisions", err("Reading by AI is off: the hub has no Anthropic API key."))}#dec-${it.id}`);
  const study = await db.feasibilityStudy.findUnique({ where: { id }, select: { condition: true, studyTypes: true, items: { select: { id: true, wording: true }, orderBy: { order: "asc" } } } });
  const codes = (it.codes ?? []) as { system: string; code: string }[];
  const point = it.decision || str(f, "point") || (codes.length ? `Check the codes of "${it.wording}"` : `Which codes to use for "${it.wording}"`);
  const g = feasibilityGuidance();
  let out;
  try {
    out = await suggestSettle({
      item: { kind: it.kind, domain: it.domain, wording: it.wording, quote: it.quote, values: (it.values ?? {}) as ItemValues, window: it.window, codes, decision: it.decision },
      point,
      condition: study?.condition ?? "",
      studyTypes: study?.studyTypes ?? [],
      otherItems: (study?.items ?? []).filter((x) => x.id !== it.id).map((x) => x.wording).slice(0, 80),
      references: g.references.map((r) => ({ id: r.id, title: r.title })),
    });
  } catch (e) {
    redirect(`${criteria(id, "decisions", err(e instanceof ProtocolAiError ? e.message : "Asking Claude failed. Try again."))}#dec-${it.id}`);
  }
  const checked = checkSuggestion(out.output, point, g.references.map((r) => r.id), codeProblem);
  const stored: StoredSuggestion = { ...checked, at: new Date().toISOString(), by, model: out.usage.model, promptVersion: out.promptVersion, inputTokens: out.usage.inputTokens, outputTokens: out.usage.outputTokens };
  await db.feasibilityItem.update({ where: { id: it.id }, data: { suggestion: stored as object } });
  await logStudy(id, by, "suggestions asked (AI)", `${it.wording} (${out.usage.model}, ${out.usage.inputTokens}+${out.usage.outputTokens} tokens)`);
  revalidatePath(`/feasibility/${id}`);
  redirect(await itemAnchor(id, it.id, `Claude suggested ${checked.options.length} option${checked.options.length === 1 ? "" : "s"}${checked.dropped.length ? ` (${checked.dropped.length} removed by the checks)` : ""}. Check them before using one.`));
}

/**
 * Ask Claude what each AI-suggested code without a meaning stands for. Sends the items' kinds, wordings, quotes and those codes only; meanings are cleaned and stored
 * on the codes, labelled as Claude's words; codes Claude was not asked about are ignored.
 */
export async function explainAiCodes(f: FormData) {
  const by = await requirePresenter();
  const id = str(f, "id");
  await editable(id);
  const here = (m: string) => criteria(id, "codes", m);
  if (!aiConfigured()) redirect(here(err("Reading by AI is off: the hub has no Anthropic API key.")));
  const all = await db.feasibilityItem.findMany({ where: { studyId: id }, orderBy: { order: "asc" } });
  const unnamed = (c: { origin: string; meaning?: string; system: string; code: string }) => c.origin !== "user" && !c.meaning && !codeProblem(c.system as CodeSystem, c.code);
  const asked = all
    .map((it) => ({ it, codes: storedCodes(it.codes).filter(unnamed) }))
    .filter((x) => x.codes.length)
    .slice(0, 40);
  if (!asked.length) redirect(here(msg("Every AI-suggested code already says what it stands for.")));
  let out;
  try {
    out = await explainCodes(asked.map(({ it, codes }) => ({ kind: it.kind, wording: it.wording, quote: it.quote, codes: codes.map((c) => ({ system: c.system, code: c.code })) })));
  } catch (e) {
    redirect(here(err(e instanceof ProtocolAiError ? e.message : "Asking Claude failed. Try again.")));
  }
  let n = 0;
  for (const [i, { it }] of asked.entries()) {
    const said = new Map(out.meanings.filter((m) => m.item === i + 1).map((m) => [codeKey(m.system, m.code), cleanMeaning(m.meaning)]));
    let changed = false;
    const codes = storedCodes(it.codes).map((c) => {
      const m = unnamed(c) ? said.get(codeKey(c.system, c.code)) : "";
      if (!m) return c;
      changed = true;
      n++;
      return { ...c, meaning: m };
    });
    if (changed) await db.feasibilityItem.update({ where: { id: it.id }, data: { codes } });
  }
  await logStudy(id, by, "codes explained (AI)", `${n} code${n === 1 ? "" : "s"} (${out.usage.model}, ${out.usage.inputTokens}+${out.usage.outputTokens} tokens)`);
  revalidatePath(`/feasibility/${id}`);
  const missing = asked.reduce((k, a) => k + a.codes.length, 0) - n;
  redirect(here(msg(`Claude said what ${n} code${n === 1 ? "" : "s"} stand${n === 1 ? "s" : ""} for${missing ? ` (${missing} not sure)` : ""}. Compare each with the look-up before ticking it.`)));
}

export async function issueReport(f: FormData) {
  const by = await requirePresenter();
  const id = str(f, "id");
  await editable(id);
  const last = await db.feasibilityReport.findFirst({ where: { studyId: id }, orderBy: { version: "desc" }, select: { version: true, customer: true } });
  const version = (last?.version ?? 0) + 1;
  const d = await draftReports(id, version, new Date().toISOString());
  if (!d) redirect("/feasibility");
  if (d.blockers.length) redirect(back(id, "report", err(`Not issued: ${d.blockers[0].text}`)));
  if (last && sameReport(d.customer, last.customer as unknown as PublicFeasibility)) redirect(back(id, "report", err(`Not issued: nothing has changed since v${last.version}, so the customer would get the same report.`)));
  const issues = await lintCustomerText(customerStrings(d.customer), d.l.study.accountId);
  if (issues.length) redirect(back(id, "report", err(`Not issued: ${issues.slice(0, 3).join(" · ")}`)));
  await db.feasibilityReport.create({ data: { studyId: id, version, kind: d.customer.kind, customer: d.customer as object, internal: d.internal as object, issuedBy: by } });
  await logStudy(id, by, "report issued", `v${version} (${d.customer.kind})`);
  revalidatePath(`/feasibility/${id}`);
  redirect(back(id, "report", msg(`Report v${version} issued. It stays as it is; later changes need a new version.`)));
}

export async function publishReport(f: FormData) {
  const by = await requirePresenter();
  const id = str(f, "id");
  await editable(id);
  const rep = await db.feasibilityReport.findFirst({ where: { id: str(f, "reportId"), studyId: id }, include: { study: { select: { accountId: true, title: true, account: { select: { name: true } } } } } });
  if (!rep) redirect(back(id, "report"));
  const page = await db.accountPage.findFirst({ where: { accountId: rep.study.accountId }, orderBy: { createdAt: "asc" } });
  if (page) await db.accountPage.update({ where: { id: page.id }, data: { feasibilityReportId: rep.id } });
  else
    await db.accountPage.create({
      data: {
        accountId: rep.study.accountId,
        storylineId: "feasibility",
        feasibilityReportId: rep.id,
        createdBy: by,
        headline: `Feasibility: ${rep.study.title}`,
        summary: `The feasibility report BC Platforms prepared for ${rep.study.account.name}.`,
        nextSteps: (rep.customer as { nextSteps?: unknown[] }).nextSteps?.length ? ((rep.customer as { nextSteps: object[] }).nextSteps as object[]) : [{ action: "Discuss the report", owner: "BC Platforms", date: "To be agreed" }],
      },
    });
  await logStudy(id, by, "report published to the account page", `v${rep.version}`);
  revalidatePath(`/feasibility/${id}`);
  redirect(back(id, "report", msg(`Report v${rep.version} is on the account page. Create or reuse its private link there.`)));
}

export async function unpublishReport(f: FormData) {
  const by = await requirePresenter();
  const id = str(f, "id");
  await editable(id);
  const reports = await db.feasibilityReport.findMany({ where: { studyId: id }, select: { id: true } });
  await db.accountPage.updateMany({ where: { feasibilityReportId: { in: reports.map((r) => r.id) } }, data: { feasibilityReportId: null } });
  await logStudy(id, by, "report taken off the account page");
  revalidatePath(`/feasibility/${id}`);
  redirect(back(id, "report", msg("The report is no longer on the account page.")));
}

// ---------- Version 2: data partners ----------

export async function upgradeToPartners(f: FormData) {
  const by = await requirePresenter();
  const id = str(f, "id");
  await editable(id);
  await db.feasibilityStudy.update({ where: { id }, data: { withPartners: true } });
  await logStudy(id, by, "upgraded to Version 2 (data partners)");
  revalidatePath(`/feasibility/${id}`);
  redirect(back(id, "partners", msg("Version 2: choose the data partners to ask.")));
}

/** Admins: update one of BC Platforms' partner lists (direct data partners, data networks) from its export of the Unify data partner app. */
export async function uploadPartnerNetwork(f: FormData) {
  const admin = await requireAdmin();
  const id = str(f, "id");
  const tab = str(f, "tab") === "public" ? "public" : "partners";
  const to = (q: string) => (id ? back(id, tab, q) : `/feasibility?${q}`);
  const list = str(f, "list");
  if (!isPartnerList(list)) redirect(to(err("Choose which list the file is: direct data partners or data networks.")));
  const file = f.get("file");
  if (!(file instanceof File) || !file.size) redirect(to(err("Choose the exported file first (.csv or .xlsx).")));
  if (file.size > NETWORK_FILE_MAX) redirect(to(err("That file is over 5 MB: export the partner list only.")));
  let text: string;
  try {
    const { meta, imp } = await importNetworkList(list, file.name, Buffer.from(await file.arrayBuffer()), admin.username);
    text = importMessage(meta, imp);
  } catch (e) {
    if (e instanceof PartnerImportError) redirect(to(err(e.message)));
    console.error("partner network import failed", e instanceof Error ? e.message : e);
    redirect(to(err("The file could not be read. Export it again as .csv or .xlsx and upload it.")));
  }
  if (id) await logStudy(id, admin.username, "partner list updated", text.slice(0, 200));
  revalidatePath("/feasibility", "layout");
  redirect(to(msg(text)));
}

/** The data networks' member hospitals: a file the team builds from each network's public pages (admins). */
export async function uploadNetworkMembers(f: FormData) {
  const admin = await requireAdmin();
  const id = str(f, "id");
  const tab = str(f, "tab") === "public" ? "public" : "partners";
  const to = (q: string) => (id ? back(id, tab, q) : `/feasibility?${q}`);
  const file = f.get("file");
  if (!(file instanceof File) || !file.size) redirect(to(err("Choose the members file first (.csv or .xlsx).")));
  if (file.size > NETWORK_FILE_MAX) redirect(to(err("That file is over 5 MB.")));
  let text: string;
  try {
    text = membersMessage(await importNetworkMembers(file.name, Buffer.from(await file.arrayBuffer()), admin.username));
  } catch (e) {
    if (e instanceof MembersImportError) redirect(to(err(e.message)));
    console.error("network members import failed", e instanceof Error ? e.message : e);
    redirect(to(err("The file could not be read. Save it again as .csv or .xlsx and upload it.")));
  }
  if (id) await logStudy(id, admin.username, "network members updated", text.slice(0, 200));
  revalidatePath("/feasibility", "layout");
  redirect(to(msg(text)));
}

export async function attachPartner(f: FormData) {
  const by = await requirePresenter();
  const id = str(f, "id");
  await editable(id);
  let partnerId = str(f, "partnerId");
  const name = str(f, "name");
  if (!partnerId && name) {
    const input = z.object({ name: z.string().min(2).max(160), country: z.string().min(2).max(80) }).safeParse({ name, country: str(f, "country") });
    if (!input.success) redirect(back(id, "partners", err("A new partner needs a name and a country.")));
    const p = await db.dataPartner.upsert({
      where: { name: input.data.name },
      update: {},
      create: { name: input.data.name, country: input.data.country, setting: str(f, "setting").slice(0, 120), dataModel: str(f, "dataModel").slice(0, 120), dataPeriod: str(f, "dataPeriod").slice(0, 120), refresh: str(f, "refresh").slice(0, 120), accessRoute: str(f, "accessRoute").slice(0, 300), createdBy: by },
    });
    partnerId = p.id;
  }
  if (!partnerId) redirect(back(id, "partners", err("Choose a partner from the list, or add a new one.")));
  await db.feasibilityStudyPartner.upsert({ where: { studyId_partnerId: { studyId: id, partnerId } }, update: {}, create: { studyId: id, partnerId } });
  await logStudy(id, by, "partner added", partnerId);
  revalidatePath(`/feasibility/${id}`);
  redirect(back(id, "partners", msg("Partner added.")));
}

export async function detachPartner(f: FormData) {
  const by = await requirePresenter();
  const id = str(f, "id");
  await editable(id);
  const sp = await db.feasibilityStudyPartner.findFirst({ where: { id: str(f, "spId"), studyId: id }, include: { partner: true, _count: { select: { counts: true } } } });
  if (sp && sp._count.counts) redirect(back(id, "partners", err(`${sp.partner.name} has counts entered: mark it as excluded (with a reason) instead of removing it.`)));
  if (sp) {
    await db.feasibilityStudyPartner.delete({ where: { id: sp.id } });
    await logStudy(id, by, "partner removed", sp.partner.name);
  }
  revalidatePath(`/feasibility/${id}`);
  redirect(back(id, "partners", msg("Partner removed.")));
}

export async function createPack(f: FormData) {
  const by = await requirePresenter();
  const id = str(f, "id");
  await editable(id);
  const l = await loadStudy(id);
  if (!l) redirect("/feasibility");
  if (l.issues.some((i) => i.level === "blocker")) redirect(back(id, "partners", err("The criteria are not ready yet (Criteria step): settle them before the partners are asked.")));
  const items = freezeItems(l.items);
  const metrics = packMetrics(l.items, l.study.studyTypes as StudyType[], feasibilityTerms().biomarker_words);
  const last = await db.feasibilityPack.findFirst({ where: { studyId: id }, orderBy: { version: "desc" } });
  if (last && JSON.stringify(last.items) === JSON.stringify(items) && JSON.stringify(last.metrics) === JSON.stringify(metrics)) redirect(back(id, "partners", msg(`The criteria have not changed: pack v${last.version} still applies.`)));
  const version = (last?.version ?? 0) + 1;
  await db.feasibilityPack.create({ data: { studyId: id, version, items: items as object, metrics: metrics as object, createdBy: by } });
  await logStudy(id, by, "query pack created", `v${version}: ${metrics.length} counts`);
  revalidatePath(`/feasibility/${id}`);
  redirect(back(id, "partners", msg(`Query pack v${version} created: ${metrics.length} counts. Download it for each partner and mark it sent.`)));
}

const STATUSES = ["not_sent", "sent", "received", "declined", "excluded"] as const;
const date = (v: string) => (/^\d{4}-\d{2}-\d{2}$/.test(v) ? new Date(`${v}T00:00:00Z`) : null);

export async function updateRequest(f: FormData) {
  const by = await requirePresenter();
  const id = str(f, "id");
  await editable(id);
  const sp = await db.feasibilityStudyPartner.findFirst({ where: { id: str(f, "spId"), studyId: id }, include: { partner: true } });
  if (!sp) redirect(back(id, "partners"));
  const status = str(f, "status") as (typeof STATUSES)[number];
  if (!STATUSES.includes(status)) redirect(back(id, "partners", err("Choose a status.")));
  if ((status === "declined" || status === "excluded") && !str(f, "reason")) redirect(back(id, "partners", err(`Say why ${sp.partner.name} is ${status}.`)));
  const pack = await db.feasibilityPack.findFirst({ where: { studyId: id }, orderBy: { version: "desc" }, select: { version: true } });
  if (status !== "not_sent" && !pack) redirect(back(id, "partners", err("Create the query pack first.")));
  const governance = str(f, "governance")
    .split(/\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => {
      const [step, duration = ""] = l.split("|").map((x) => x.trim());
      return { step, duration };
    });
  await db.feasibilityStudyPartner.update({
    where: { id: sp.id },
    data: {
      status,
      sentAt: date(str(f, "sentAt")) ?? (status === "sent" && !sp.sentAt ? new Date() : sp.sentAt),
      dueAt: date(str(f, "dueAt")),
      receivedAt: status === "received" ? (sp.receivedAt ?? new Date()) : sp.receivedAt,
      packVersion: status === "sent" && !sp.packVersion ? pack!.version : sp.packVersion,
      reason: str(f, "reason").slice(0, 500),
      governance,
      notes: str(f, "notes").slice(0, 2000),
    },
  });
  await logStudy(id, by, "partner request updated", `${sp.partner.name}: ${status}`);
  revalidatePath(`/feasibility/${id}`);
  redirect(`${back(id, "partners", msg(`${sp.partner.name}: saved.`))}#sp-${sp.id}`);
}

export async function saveCounts(f: FormData) {
  const by = await requirePresenter();
  const id = str(f, "id");
  await editable(id);
  const sp = await db.feasibilityStudyPartner.findFirst({ where: { id: str(f, "spId"), studyId: id }, include: { partner: true } });
  const pack = await db.feasibilityPack.findFirst({ where: { studyId: id }, orderBy: { version: "desc" } });
  if (!sp || !pack) redirect(back(id, "counts", err("Create the query pack first.")));
  const metrics = pack.metrics as unknown as Metric[];
  const pasted = str(f, "paste") ? parsePasted(str(f, "paste"), metrics) : null;
  if (pasted?.problems.length) redirect(back(id, "counts", err(pasted.problems[0])));
  const bad: string[] = [];
  let n = 0;
  for (const m of metrics) {
    const raw = pasted ? (pasted.values.get(m.key) ?? null) : f.get(`m_${m.key}`) === null ? null : String(f.get(`m_${m.key}`));
    if (raw === null) continue;
    const v = parseCountCell(String(raw), m.kind);
    if (v === "bad") {
      bad.push(`"${m.label}": "${raw}" is not ${m.kind === "count" ? "a whole number or <10" : "a number"}`);
      continue;
    }
    if (v === null) {
      await db.feasibilityCount.deleteMany({ where: { studyPartnerId: sp.id, metric: m.key } });
      continue;
    }
    await db.feasibilityCount.upsert({
      where: { studyPartnerId_metric: { studyPartnerId: sp.id, metric: m.key } },
      update: { value: v.value, small: v.small, packVersion: pack.version, enteredBy: by, enteredAt: new Date() },
      create: { studyPartnerId: sp.id, metric: m.key, value: v.value, small: v.small, packVersion: pack.version, enteredBy: by },
    });
    n++;
  }
  await db.feasibilityStudyPartner.update({ where: { id: sp.id }, data: { countSource: str(f, "countSource").slice(0, 300) || sp.countSource, dataAsOf: str(f, "dataAsOf").slice(0, 40) || sp.dataAsOf } });
  await logStudy(id, by, "counts entered", `${sp.partner.name}: ${n} values${bad.length ? `, ${bad.length} refused` : ""}`);
  revalidatePath(`/feasibility/${id}`);
  redirect(`${back(id, "counts", bad.length ? err(`Saved ${n}; not saved: ${bad.slice(0, 3).join("; ")}`) : msg(`${sp.partner.name}: ${n} values saved.`))}&p=${sp.id}`);
}

export async function ratePartner(f: FormData) {
  const by = await requirePresenter();
  const id = str(f, "id");
  await editable(id);
  const sp = await db.feasibilityStudyPartner.findFirst({ where: { id: str(f, "spId"), studyId: id }, include: { partner: true } });
  if (!sp) redirect(back(id, "partner-assessment"));
  const fit: Record<string, string> = {};
  for (const item of FIT_ITEMS) {
    const v = str(f, `fit_${item.id}`);
    if ((FIT_RATINGS as readonly string[]).includes(v)) fit[item.id] = v;
  }
  await db.feasibilityStudyPartner.update({ where: { id: sp.id }, data: { fit } });
  await logStudy(id, by, "partner rated", sp.partner.name);
  revalidatePath(`/feasibility/${id}`);
  redirect(`${back(id, "partner-assessment", msg("Ratings saved."))}#sp-${sp.id}`);
}

export async function savePartnerAssessment(f: FormData) {
  const by = await requirePresenter();
  const id = str(f, "id");
  await editable(id);
  const open = await db.feasibilityStudyPartner.count({ where: { studyId: id, status: { in: ["not_sent", "sent"] } } });
  if (open) redirect(back(id, "partner-assessment", err(`${open} partner${open === 1 ? " is" : "s are"} still not answered: mark each received, declined or excluded (with a reason) first.`)));
  const verdict = str(f, "verdict");
  if (!["feasible", "conditions", "not-feasible"].includes(verdict)) redirect(back(id, "partner-assessment", err("Choose the verdict.")));
  const a = { verdict, rationale: str(f, "rationale").slice(0, 4000), approach: str(f, "approach").slice(0, 2000), limits: str(f, "limits").slice(0, 4000), nextSteps: nextStepsOf(f) };
  if (!a.rationale) redirect(back(id, "partner-assessment", err("Write the rationale: why this verdict.")));
  const badStep = a.nextSteps.findIndex((s) => !s.action || !s.owner || !s.date);
  if (badStep >= 0) redirect(back(id, "partner-assessment", err(`Next step ${badStep + 1}: fill in the action, the owner and the date (or clear the row). Your text is kept below.`)));
  const study = await db.feasibilityStudy.findUniqueOrThrow({ where: { id }, select: { accountId: true } });
  const issues = await lintPublicAssessment(a, study.accountId);
  if (issues.length) redirect(back(id, "partner-assessment", err(`Not saved: ${issues.slice(0, 3).join(" · ")}. Your text is kept below: change it and save again.`)));
  await db.feasibilityStudy.update({ where: { id }, data: { partnerAssessment: { ...a, by, at: new Date().toISOString() } } });
  await logStudy(id, by, "partner assessment saved", verdict);
  revalidatePath(`/feasibility/${id}`);
  redirect(back(id, "partner-assessment", msg("Assessment saved.")));
}

// ---------- points to settle added by hand ----------

const POINT_MAX = 500;
const who = (a: string) => (a === "team" ? "we settle it ourselves" : "asked of the customer");

/**
 * Add a point to settle by hand: on one item (its open decision) or about the study as a whole. Either
 * way it blocks the criteria until settled; "customer" points go into the questions for the customer and
 * their email, "team" points never do.
 */
export async function addPoint(f: FormData) {
  const by = await requirePresenter();
  const id = str(f, "id");
  await editable(id);
  const target = str(f, "target");
  const point = str(f, "point").slice(0, POINT_MAX);
  const askedOf = asAskedOf(str(f, "askedOf"));
  const here = (q: string) => `${criteria(id, "decisions", q)}#add-point`;
  // A refused point reopens the form (folded otherwise) on what it was about; the text is kept by KeepDraft.
  const refused = (m: string) => here(`point=${encodeURIComponent(target || "study")}&${err(m)}`);
  if (point.length < 3) redirect(refused("Write the point to settle (3 characters or more)."));
  if (!target) redirect(refused("Choose what the point is about: the whole study or one item."));
  if (target === "study") {
    const last = await db.feasibilityQuestion.findFirst({ where: { studyId: id }, orderBy: { order: "desc" }, select: { order: true } });
    await db.feasibilityQuestion.create({ data: { studyId: id, order: (last?.order ?? 0) + 1, question: point, askedOf, createdBy: by } });
    await logStudy(id, by, "point added", `About the study as a whole (${who(askedOf)}): ${point}`);
  } else {
    const it = await db.feasibilityItem.findFirst({ where: { id: target, studyId: id } });
    if (!it) redirect(refused("That item no longer exists."));
    if (it.decision.trim()) redirect(refused(`"${it.wording}" already has an open point: ${it.decision}. Settle it first, or add this one to the whole study.`));
    await db.feasibilityItem.update({ where: { id: it.id }, data: { decision: point, decisionFor: askedOf } });
    await logStudy(id, by, "point added", `${it.wording} (${who(askedOf)}): ${point}`);
  }
  revalidatePath(`/feasibility/${id}`);
  redirect(here(msg(askedOf === "team" ? "Point added. It blocks the criteria until settled and stays off the customer's email." : "Point added. It blocks the criteria until settled and is in the questions for the customer.")));
}

/** Delete a point about the study as a whole, while it is open (a settled point is kept as a record). */
export async function deleteStudyPoint(f: FormData) {
  const by = await requirePresenter();
  const id = str(f, "id");
  await editable(id);
  const q = await db.feasibilityQuestion.findFirst({ where: { id: str(f, "questionId"), studyId: id } });
  const here = (m: string) => criteria(id, "decisions", m);
  if (!q) redirect(here(err("That point no longer exists.")));
  if (q.answer) redirect(here(err("A settled point is kept as a record.")));
  await db.feasibilityQuestion.delete({ where: { id: q.id } });
  await logStudy(id, by, "point deleted", q.question);
  revalidatePath(`/feasibility/${id}`);
  redirect(here(msg("Point deleted.")));
}

// ---------- the three stages of settling ----------

/**
 * Stage 1, one open point at a time (an item's open decision or a point about the study): write the
 * decision (`op=answer`), or say who settles it (`op=team`: we decide; `op=customer`: it goes into the
 * questions for the customer and their email).
 */
export async function settleDecision(f: FormData) {
  const by = await requirePresenter();
  const id = str(f, "id");
  await editable(id);
  const op = str(f, "op");
  const itemId = str(f, "itemId");
  const questionId = str(f, "questionId");
  const anchor = itemId ? `#dec-${itemId}` : `#point-${questionId}`;
  const here = (q: string) => `${criteria(id, "decisions", q)}${anchor}`;
  const answer = str(f, "answer").slice(0, POINT_MAX);
  if (op === "answer" && !answer) redirect(here(err("Write the decision first.")));
  if (questionId) {
    const q = await db.feasibilityQuestion.findFirst({ where: { id: questionId, studyId: id } });
    if (!q || q.answer) redirect(here(err("That point is no longer open.")));
    if (op === "answer") {
      await db.feasibilityQuestion.update({ where: { id: q.id }, data: { answer, settledBy: by, settledAt: new Date() } });
      await logStudy(id, by, "point settled", `${q.question}: ${answer}`);
    } else {
      const askedOf = asAskedOf(op);
      await db.feasibilityQuestion.update({ where: { id: q.id }, data: { askedOf } });
      await logStudy(id, by, "point changed", `${q.question} (${who(askedOf)})`);
    }
  } else {
    const it = await db.feasibilityItem.findFirst({ where: { id: itemId, studyId: id } });
    if (!it || !it.decision.trim()) redirect(here(err("That point is no longer open.")));
    if (op === "answer") {
      const line = settleLine(by, it.decision, answer);
      await db.feasibilityItem.update({ where: { id: it.id }, data: { decision: "", decisionFor: "customer", notes: (it.notes ? `${it.notes}\n${line}` : line).slice(0, 2000), confirmedBy: by, confirmedAt: new Date() } });
      await logStudy(id, by, "decision settled", `${it.wording}: ${answer}`);
    } else {
      const decisionFor = asAskedOf(op);
      await db.feasibilityItem.update({ where: { id: it.id }, data: { decisionFor } });
      await logStudy(id, by, "point changed", `${it.wording} (${who(decisionFor)})`);
    }
  }
  revalidatePath(`/feasibility/${id}`);
  const m = op === "answer" ? "Decision saved: the point is settled." : op === "team" ? "Moved to the decisions we take ourselves." : "Moved to the questions for the customer.";
  redirect(here(msg(m)));
}

/**
 * Stage 3: fill an item's missing fields, and only those (codes typed are added as "Manually entered"),
 * or mark a field as not applying to the item (`skip=<field>`).
 */
export async function fillDetails(f: FormData) {
  const by = await requirePresenter();
  const id = str(f, "id");
  await editable(id);
  const it = await db.feasibilityItem.findFirst({ where: { id: str(f, "itemId"), studyId: id } });
  const here = (q: string) => `${criteria(id, "details", q)}#det-${str(f, "itemId")}`;
  if (!it) redirect(here(err("That item no longer exists.")));
  const values = { ...((it.values ?? {}) as ItemValues) };
  const skipField = str(f, "skip");
  if (skipField) {
    values.skip = [...new Set([...(values.skip ?? []), skipField])];
    await db.feasibilityItem.update({ where: { id: it.id }, data: { values: values as object } });
    await logStudy(id, by, "field marked as not applying", `${it.wording}: ${skipField}`);
    revalidatePath(`/feasibility/${id}`);
    redirect(`${criteria(id, "details", msg("Marked as not needed for this item."))}`);
  }
  const typed = itemFields(f);
  const data: { values?: object; window?: string; arm?: string; codes?: object } = {};
  let changed = Object.keys(typed).length > 0;
  Object.assign(values, typed);
  if (changed) data.values = values as object;
  if (f.has("window") && str(f, "window")) {
    data.window = str(f, "window").slice(0, 300);
    changed = true;
  }
  if (f.has("arm") && str(f, "arm")) {
    data.arm = str(f, "arm").slice(0, 120);
    changed = true;
  }
  if (f.has("codes") && str(f, "codes")) {
    // Codes typed without their system ("C34, C34.1") take the system chosen beside the box
    const typed = str(f, "codes");
    const sys = str(f, "codeSystem");
    const parsed = parseCodeLines(typed.includes(":") || !sys ? typed : `${sys}: ${typed}`);
    if (parsed.errors.length) redirect(here(err(parsed.errors[0])));
    const prior = storedCodes(it.codes);
    const added = checkCodes(parsed.codes.filter((c) => (CODE_SYSTEMS as readonly string[]).includes(c.system) && !prior.some((p) => p.system === c.system && p.code === c.code)), "user");
    if (added.length) {
      data.codes = [...prior, ...added] as object;
      changed = true;
    }
  }
  if (!changed) redirect(here(err("Fill at least one field, or mark one as not needed for this item.")));
  await db.feasibilityItem.update({ where: { id: it.id }, data: { ...data, confirmedBy: by, confirmedAt: new Date() } });
  await logStudy(id, by, "item completed", it.wording);
  revalidatePath(`/feasibility/${id}`);
  redirect(criteria(id, "details", msg(`Saved: ${it.wording}`)));
}

/** Stage 2: remove a code that is wrong (the right one is then typed in the item). */
export async function removeCode(key: string, f: FormData) {
  const by = await requirePresenter();
  const id = str(f, "id");
  await editable(id);
  const [itemId, system, code] = String(key).split("|");
  const it = itemId ? await db.feasibilityItem.findFirst({ where: { id: itemId, studyId: id } }) : null;
  if (!it) redirect(criteria(id, "codes", err("That item no longer exists.")));
  const codes = storedCodes(it.codes).filter((c) => !(c.system === system && c.code === code));
  await db.feasibilityItem.update({ where: { id: it.id }, data: { codes: codes as object } });
  await logStudy(id, by, "code removed", `${it.wording}: ${system} ${code}`);
  revalidatePath(`/feasibility/${id}`);
  redirect(`${criteria(id, "codes", msg(`${system} ${code} removed from "${it.wording}". Add the right code under Details, or in the item (All items).`))}`);
}
