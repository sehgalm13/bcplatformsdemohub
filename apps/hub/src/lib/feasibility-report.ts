import "server-only";
import { db } from "./db";
import { feasibilityTerms, loadStudy, studyTypeDefs, type StoredReading } from "./feasibility";
import type { CandidateData, PublicSnapshot } from "./feasibility-public-model";
import { buildInternalReport, buildPublicReport, issueBlockers, type Assessment, type ReportInput } from "./feasibility-report-model";

/** Everything the report is built from, read from the workspace now. */
export async function reportInput(studyId: string) {
  const l = await loadStudy(studyId);
  if (!l) return null;
  const s = l.study;
  const [run, cands] = await Promise.all([
    db.feasibilityPublicRun.findFirst({ where: { studyId }, orderBy: { ranAt: "desc" } }),
    db.feasibilityCandidate.findMany({ where: { studyId }, orderBy: { addedAt: "asc" } }),
  ]);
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
    candidates: cands.map((c) => ({ title: c.name, data: c.data as unknown as CandidateData, fit: (c.fit ?? {}) as Record<string, string>, notes: c.notes })),
    assessment: (s.publicAssessment ?? null) as unknown as Assessment | null,
    aiRead: l.items.some((i) => i.origin === "ai"),
  };
  const blockers = issueBlockers({ criteriaIssues: l.issues, items: l.items, snapshot: input.snapshot, assessment: input.assessment, candidates: cands.length });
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
