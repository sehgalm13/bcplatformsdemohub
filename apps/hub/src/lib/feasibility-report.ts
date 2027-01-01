import "server-only";
import { db } from "./db";
import { layoutOf } from "./protocol-layout";
import { feasibilityTerms, loadStudy, studyTypeDefs, type StoredReading } from "./feasibility";
import type { CandidateData, PublicSnapshot } from "./feasibility-public-model";
import { buildInternalReport, buildPublicReport, issueBlockers, type Assessment, type HospitalPart, type PartnerPart, type ReportInput } from "./feasibility-report-model";
import { countLimits, loadCounts, type CountData } from "./study-counts";
import { currentRun } from "./study-keep";
import { amountWords, answerFigures, YES_NO } from "./hospital-questions-model";
import { precisionLines, shownRows } from "./feasibility-partner-model";
import { FIT_ITEMS } from "./feasibility-public-model";
import { showCount, type StudyType } from "./feasibility-model";

const RATING: Record<string, string> = { yes: "Yes", partly: "Partly", no: "No", unknown: "Unknown" };
/** What everybody asked answered, for the customer: names, interest and their own estimates; never what they wrote beside it. */
export function hospitalPart(cd: CountData, experience: Map<string, string>): HospitalPart {
  const asked = cd.rows.filter((r) => r.h.status !== "not_sent" && r.h.status !== "excluded");
  const f = answerFigures(asked.map((r) => r.h), () => "", "");
  return {
    asked: f.asked,
    answered: f.answered,
    declined: f.declined,
    interested: f.interested,
    eligible: f.eligible ? amountWords(f.eligible) : "",
    eligibleFrom: f.eligible?.hospitals ?? 0,
    rows: asked.map(({ h, fresh }) => ({
      name: h.name,
      place: [h.city, h.country].filter(Boolean).join(", "),
      experience: experience.get(h.id) ?? h.partner?.setting ?? "",
      status: h.status === "answered" ? "Answered" : h.status === "declined" ? "Declined" : "No answer yet",
      reason: h.status === "declined" ? h.reason : "",
      interest: YES_NO[h.answers.interest?.value ?? ""] ?? "",
      eligible: h.answers.eligible?.value ?? "",
      counted: fresh.has("cohort") ? showCount(fresh.get("cohort")) : "",
    })),
  };
}
const countPart = (cd: CountData, types: StudyType[]): PartnerPart => ({
  packVersion: cd.current?.version ?? 0,
  partners: cd.given.map(({ h }) => ({
    name: h.name,
    country: h.country,
    setting: h.partner?.setting ?? "",
    dataModel: h.partner?.dataModel ?? "",
    dataAsOf: h.dataAsOf,
    status: "received",
    reason: "",
    governance: h.governance,
    fit: FIT_ITEMS.filter((f) => h.fit[f.id]).map((f) => ({ label: f.label, rating: RATING[h.fit[f.id]] ?? "Unknown" })),
  })),
  pooled: { names: cd.given.map((r) => r.h.name), rows: shownRows(cd.pooled).map((p) => ({ label: p.metric.label, perPartner: p.perPartner, pooled: p.pooled })) },
  precision: precisionLines(types, cd.metrics, cd.pooled),
  limits: countLimits(cd),
});

/** Everything the report is built from, read from the workspace now. */
export async function reportInput(studyId: string) {
  const l = await loadStudy(studyId);
  if (!l) return null;
  const s = l.study;
  const [head, cands, cd] = await Promise.all([
    currentRun(s),
    db.feasibilityCandidate.findMany({ where: { studyId }, orderBy: [{ addedAt: "asc" }, { id: "asc" }], include: { hospital: { select: { id: true, status: true } } } }),
    loadCounts(studyId),
  ]);
  const run = head && (await db.feasibilityPublicRun.findUnique({ where: { id: head.id }, select: { snapshot: true } }));
  const reading = l.reading as StoredReading | null;
  const input: ReportInput = {
    customer: s.account.name,
    title: s.title,
    protocolRef: s.protocolRef,
    studyTypeLabels: s.studyTypes.map((t) => studyTypeDefs().find((d) => d.id === t)?.label ?? t),
    items: l.items,
    countries: s.countries,
    biomarkerWords: feasibilityTerms().biomarker_words,
    snapshot: (run?.snapshot ?? null) as unknown as PublicSnapshot | null,
    // One left out stands nowhere in the report
    candidates: cands.filter((c) => c.hospital?.status !== "excluded").map((c) => ({ title: c.name, data: c.data as unknown as CandidateData, fit: (c.fit ?? {}) as Record<string, string>, notes: c.notes, asked: !!c.hospital })),
    assessment: (s.publicAssessment ?? null) as unknown as Assessment | null,
    aiRead: l.items.some((i) => i.origin === "ai"),
    pdfExtracted: s.protocolSource.startsWith("pdf:") && !!layoutOf(s.protocolPages),
  };
  const verdict = (s.partnerAssessment ?? null) as unknown as Assessment | null;
  if (l.answered) {
    const experience = new Map(cands.flatMap((c) => (c.hospital ? [[c.hospital.id, (c.data as unknown as CandidateData).evidence[0] ?? ""] as const] : [])));
    input.answers = {
      hospitals: hospitalPart(cd, experience),
      counts: cd.given.length ? countPart(cd, s.studyTypes as StudyType[]) : null,
      assessment: verdict,
      countSources: cd.given.map((r) => ({ name: r.h.name, source: r.h.countSource, enteredBy: r.enteredBy })),
    };
  }
  const blockers = issueBlockers({ criteriaIssues: l.issues, items: l.items, snapshot: input.snapshot, assessment: l.answered ? verdict : input.assessment, chosen: cands.length + s.hospitals.length });
  return { l, input, reading, blockers };
}

export async function draftReports(studyId: string, version: number, issuedAt: string) {
  const r = await reportInput(studyId);
  if (!r) return null;
  const log = await db.feasibilityLog.findMany({ where: { studyId }, orderBy: { at: "desc" }, take: 60 });
  const readingLine = r.reading
    ? `Read by ${r.reading.model} (instructions v${r.reading.promptVersion}) on ${r.reading.at.slice(0, 10)} by ${r.reading.by}: ${r.reading.proposals.length} items proposed, ${r.reading.dropped.length} dropped by the quote check.`
    : "Not read by AI.";
  return {
    ...r,
    customer: buildPublicReport(r.input, { version, issuedAt }),
    internal: buildInternalReport(r.input, {
      reading: readingLine,
      notes: r.l.study.notes,
      log: log.map((g) => ({ at: g.at.toISOString(), by: g.by, action: g.action, detail: g.detail })),
    }),
  };
}
