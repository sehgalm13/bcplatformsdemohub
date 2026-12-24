import "server-only";
import { db } from "./db";
import { layoutOf } from "./protocol-layout";
import { feasibilityTerms, loadStudy, studyTypeDefs, type StoredReading } from "./feasibility";
import type { CandidateData, PublicSnapshot } from "./feasibility-public-model";
import { buildInternalReport, buildPublicReport, issueBlockers, type Assessment, type PartnerPart, type ReportInput } from "./feasibility-report-model";
import { loadPartners, partnerLimits } from "./feasibility-partners";
import { precisionLines, shownRows } from "./feasibility-partner-model";
import { FIT_ITEMS } from "./feasibility-public-model";
import type { StudyType } from "./feasibility-model";

/** Everything the report is built from, read from the workspace now. */
export async function reportInput(studyId: string) {
  const l = await loadStudy(studyId);
  if (!l) return null;
  const s = l.study;
  const [run, cands] = await Promise.all([
    db.feasibilityPublicRun.findFirst({ where: { studyId }, orderBy: { ranAt: "desc" } }),
    db.feasibilityCandidate.findMany({ where: { studyId }, orderBy: [{ addedAt: "asc" }, { id: "asc" }] }),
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
    pdfExtracted: s.protocolSource.startsWith("pdf:") && !!layoutOf(s.protocolPages),
  };
  if (s.withPartners) {
    const pd = await loadPartners(studyId);
    const RATING: Record<string, string> = { yes: "Yes", partly: "Partly", no: "No", unknown: "Unknown" };
    const part: PartnerPart = {
      packVersion: pd.current?.version ?? 0,
      partners: pd.rows
        .filter((r) => r.sp.status !== "not_sent")
        .map((r) => ({
          name: r.sp.partner.name,
          country: r.sp.partner.country,
          setting: r.sp.partner.setting,
          dataModel: r.sp.partner.dataModel,
          dataAsOf: r.sp.dataAsOf,
          status: r.sp.status,
          reason: r.sp.status === "declined" || r.sp.status === "excluded" ? r.sp.reason : "",
          governance: (r.sp.governance ?? []) as { step: string; duration: string }[],
          fit: FIT_ITEMS.filter((f) => ((r.sp.fit ?? {}) as Record<string, string>)[f.id]).map((f) => ({ label: f.label, rating: RATING[((r.sp.fit ?? {}) as Record<string, string>)[f.id]] ?? "Unknown" })),
        })),
      pooled: { names: pd.answered.map((r) => r.sp.partner.name), rows: shownRows(pd.pooled).map((p) => ({ label: p.metric.label, perPartner: p.perPartner, pooled: p.pooled })) },
      precision: precisionLines(s.studyTypes as StudyType[], pd.metrics, pd.pooled),
      limits: partnerLimits(pd),
    };
    input.partners = {
      part,
      assessment: (s.partnerAssessment ?? null) as unknown as Assessment | null,
      open: pd.rows.filter((r) => r.sp.status === "not_sent" || r.sp.status === "sent").length,
      packs: pd.packs.length,
      countSources: pd.rows.map((r) => ({ name: r.sp.partner.name, source: r.sp.countSource, enteredBy: r.enteredBy })),
    };
  }
  const blockers = issueBlockers({
    criteriaIssues: l.issues,
    items: l.items,
    snapshot: input.snapshot,
    assessment: input.assessment,
    candidates: cands.length,
    partners: input.partners ? { open: input.partners.open, packs: input.partners.packs, assessment: input.partners.assessment, count: s.partners.length } : null,
  });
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
