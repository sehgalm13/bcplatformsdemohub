import { Flash } from "@/components/feasibility/Flash";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { feasibilityGuidance, feasibilityTerms, loadStudy, studyTypeDefs } from "@/lib/feasibility";
import { stagesFor } from "@/lib/feasibility-settle-model";
import { searchesOf } from "@/lib/saved-search";
import { OverviewTab, type SavedChoice } from "./OverviewTab";
import { studySteps, type Tab } from "@/lib/feasibility-model";
import { aiConfigured } from "@/lib/protocol-ai";
import { GlanceLine, StudyGlance } from "./StudyGlance";
import { extractConfigured, warmExtractor } from "@/lib/protocol-extract";
import { requirePresenter } from "@/lib/session";
import { coverageMatrix, type CandidateData, type PublicSnapshot } from "@/lib/feasibility-public-model";
import { AssessmentTab, type PublicAssessment } from "./AssessmentTab";
import { CandidatesTab } from "./CandidatesTab";
import { HospitalsTab } from "./HospitalsTab";
import { loadHospitals } from "@/lib/hospitals";
import { CriteriaTab } from "./CriteriaTab";
import { runMissing } from "@/lib/study-place";
import { Keeping, SearchTab, type RunHead } from "./SearchTab";
import { ReportTab } from "./ReportTab";
import { CountsTab } from "./CountsTab";
import { PartnerAssessmentTab } from "./PartnerAssessmentTab";
import { PartnersTab } from "./PartnersTab";
import { loadPartners } from "@/lib/feasibility-partners";
import { upgradeToPartners } from "../actions";
import type { StudyType } from "@/lib/feasibility-model";
import { reportInput } from "@/lib/feasibility-report";
import { buildPublicReport, sameReport, type PublicFeasibility } from "@/lib/feasibility-report-model";
import { FzShell } from "./FzShell";
import { StepAbout } from "./StepAbout";
import { sameSearch } from "@/lib/study-search-model";
import { loadPartnerIndex, membersMeta, networkMeta } from "@/lib/partner-network";
import { ProtocolTab } from "./ProtocolTab";
import { TermsTab } from "./TermsTab";

export const dynamic = "force-dynamic";

/** The Report step: what blocks issuing, the issued versions, and whether the draft says anything new. */
async function reportState(id: string) {
  const [r, reports, published] = await Promise.all([
    reportInput(id),
    db.feasibilityReport.findMany({ where: { studyId: id }, orderBy: { version: "desc" }, select: { id: true, version: true, kind: true, issuedAt: true, issuedBy: true, customer: true } }),
    db.accountPage.findFirst({ where: { feasibilityReport: { studyId: id } }, select: { feasibilityReportId: true } }),
  ]);
  const last = reports[0];
  const unchanged = !!r && !!last && !r.blockers.length && sameReport(buildPublicReport(r.input, { version: 0, issuedAt: "" }), last.customer as unknown as PublicFeasibility);
  return { blockers: r?.blockers ?? [], reports: reports.map(({ customer: _c, ...x }) => x), published, unchanged: unchanged ? last.version : null };
}

/** Two runs of the same search: only those are compared. */
const likeRun = (a: PublicSnapshot["params"], b: PublicSnapshot["params"]) =>
  a.search && b.search ? sameSearch(a.search, b.search) : !a.search && !b.search && a.condition.toLowerCase() === b.condition.toLowerCase() && a.countries.join() === b.countries.join() && a.since === b.since;

/** Every tab a study page can show. */
const TABS: Tab[] = ["overview", "terms", "protocol", "criteria", "public", "candidates", "hospitals", "assessment", "partners", "counts", "partner-assessment", "report"];

export default async function StudyPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ tab?: string; msg?: string; error?: string; new?: string; run?: string; p?: string; edit?: string; focus?: string; view?: string; point?: string }> }) {
  const me = await requirePresenter();
  const { id } = await params;
  const q = await searchParams;
  const l = await loadStudy(id);
  if (!l) notFound();
  const s = l.study;
  const readonly = s.sample;
  const blockers = l.issues.filter((i) => i.level === "blocker").length;
  // The three stages of settling, counted as the Criteria step counts them (one line each here).
  const stages = stagesFor(l.items, l.questions, feasibilityGuidance().code_help, l.issues.filter((i) => i.level === "blocker" && i.need && !i.itemId && !i.questionId).length);

  const answered = !!s.publicAssessment && (!s.withPartners || !!s.partnerAssessment);
  const steps = studySteps({
    id: s.id,
    sample: s.sample,
    hasProtocol: !!s.protocolText.trim(),
    pending: l.pending.length,
    studyTypes: s.studyTypes.length,
    items: l.items.length,
    blockers,
    // A search that is just being kept counts as done
    runs: s._count.runs || (s.search ? 1 : 0),
    candidates: s._count.candidates,
    withPartners: s.withPartners,
    partners: s.partners,
    issued: s.withPartners ? s.reports.some((r) => r.kind === "partners") : s._count.reports > 0,
  }).map((st) => (st.id === "report" && answered ? { ...st, href: `/feasibility/${s.id}?tab=report` } : st));
  const asked: Tab = TABS.includes(q.tab as Tab) ? (q.tab as Tab) : "overview";
  // Counts and the partner assessment exist in Version 2 only: a Version 1 study shows how to add partners.
  const tab: Tab = !s.withPartners && (asked === "counts" || asked === "partner-assessment") ? "partners" : asked;
  // The free extraction service sleeps when idle: wake it while the consultant looks at the protocol.
  if (tab === "protocol" && !readonly) warmExtractor();
  const logs = tab === "overview" ? await db.feasibilityLog.findMany({ where: { studyId: id }, orderBy: { at: "desc" }, take: 12 }) : [];
  const [linked, saved] =
    tab === "overview"
      ? await Promise.all([
          s.savedSearchId ? db.savedSearch.findUnique({ where: { id: s.savedSearchId }, select: { id: true, title: true, customer: true, createdAt: true } }) : null,
          readonly || s.savedSearchId ? ([] as SavedChoice[]) : searchesOf(me).then((l) => l.map(({ id, title, customer, createdAt }) => ({ id, title, customer, createdAt }))),
        ])
      : [null, []];
  // The runs by their heads; only the one shown, and the one before it, are read whole (a large search is over a megabyte).
  const runs: RunHead[] =
    tab === "public" || tab === "assessment" || tab === "report"
      ? (await db.feasibilityPublicRun.findMany({ where: { studyId: id }, orderBy: { ranAt: "desc" }, take: 20, select: { id: true, ranAt: true, ranBy: true, params: true } })).map((r) => ({ ...r, params: r.params as unknown as PublicSnapshot["params"] }))
      : [];
  const whole = async (r: RunHead | undefined) => {
    const row = r && (await db.feasibilityPublicRun.findUnique({ where: { id: r.id }, select: { snapshot: true } }));
    return r && row ? { ...r, snapshot: row.snapshot as unknown as PublicSnapshot } : null;
  };
  // The study's own search must be among its runs: where it is not (just searched, or the server restarted), it is kept now.
  const missing = (tab === "public" || tab === "assessment" || tab === "report") && !q.run ? runMissing({ id, sample: s.sample, search: s.search }, runs[0]?.params, me) : null;
  const shown = runs.find((r) => r.id === q.run) ?? runs[0];
  const currentRun = tab === "report" ? null : await whole(shown);
  const earlier = tab === "public" && shown ? runs[runs.indexOf(shown) + 1] : undefined;
  const beforeRun = await whole(earlier && likeRun(earlier.params, shown!.params) ? earlier : undefined);
  const candidates =
    tab === "public" || tab === "candidates" || tab === "assessment" || tab === "partners"
      ? (await db.feasibilityCandidate.findMany({ where: { studyId: id }, orderBy: [{ addedAt: "asc" }, { id: "asc" }], include: { hospital: { select: { answers: true } } } })).map((c) => ({
          answered: !!c.hospital && Object.keys(c.hospital.answers as object).length > 0,
          id: c.id,
          key: c.key,
          name: c.name,
          source: c.source,
          country: c.country,
          data: c.data as unknown as CandidateData,
          fit: (c.fit ?? {}) as Record<string, string>,
          notes: c.notes,
        }))
      : [];
  const terms = feasibilityTerms();
  const partnerLists =
    tab === "public" || tab === "candidates"
      ? await Promise.all([loadPartnerIndex(), networkMeta(), membersMeta()]).then(([index, meta, members]) => ({ index, meta, members }))
      : null;
  const pd = s.withPartners && (tab === "partners" || tab === "counts" || tab === "partner-assessment") ? await loadPartners(id) : null;
  const reportData = tab === "report" ? await reportState(id) : null;
  const notCheckable = coverageMatrix(l.items, [], s.countries, terms.biomarker_words).notCheckable;

  const at = (x: Tab) => `/feasibility/${s.id}?tab=${x}`;
  const hospitals = tab === "hospitals" ? await loadHospitals(id) : null;
  const views =
    tab === "candidates" || tab === "hospitals"
      ? [
          { id: "candidates", label: "Candidates", href: at("candidates") },
          { id: "hospitals", label: "Hospital questions", href: at("hospitals") },
        ]
      :
    s.withPartners && (tab === "partners" || tab === "counts")
      ? [
          { id: "partners", label: "Requests", href: at("partners") },
          { id: "counts", label: "Counts", href: at("counts") },
        ]
      : tab === "assessment" || tab === "partner-assessment" || tab === "report"
        ? [
            { id: "assessment", label: s.withPartners ? "Public data" : "Assessment", href: at("assessment") },
            ...(s.withPartners ? [{ id: "partner-assessment", label: "Partner data", href: at("partner-assessment") }] : []),
            { id: "report", label: "Report", href: at("report") },
          ]
        : undefined;

  return (
    <FzShell
      title={s.title}
      customer={s.account.name}
      version={s.withPartners ? 2 : 1}
      steps={steps}
      current={tab}
      nextTab={l.next.tab}
      sample={s.sample}
      status={l.next.status}
      about={<StepAbout tab={tab} studyId={s.id} steps={steps} version={s.withPartners ? 2 : 1} withPartners={s.withPartners} />}
      views={views}
    >
      {q.msg && <Flash kind="ok">{q.msg}</Flash>}
      {q.error && <Flash kind="error">{q.error}</Flash>}

      {tab === "overview" && (
        <OverviewTab l={l} stages={stages} blockers={blockers} types={studyTypeDefs()} logs={logs} linked={linked} saved={saved} readonly={readonly}>
          <StudyGlance l={l} aiOn={aiConfigured()} readonly={readonly} />
        </OverviewTab>
      )}
      {tab === "terms" && <TermsTab />}
      {tab === "protocol" && (
        <>
          <ProtocolTab l={l} types={studyTypeDefs()} aiOn={aiConfigured()} extractOn={extractConfigured()} readonly={readonly} />
          <GlanceLine l={l} />
        </>
      )}
      {tab === "criteria" && <CriteriaTab l={l} biomarkerWords={terms.biomarker_words} readonly={readonly} prefill={q.new?.slice(0, 500)} edit={q.edit} aiOn={aiConfigured()} view={q.view} point={q.point} />}
      {missing && <Keeping state={missing} studyId={s.id} search={s.search} />}
      {tab === "public" && !(missing && !currentRun) && (
        <SearchTab study={{ id: s.id, sample: s.sample, search: s.search, startSearch: s.startSearch, condition: s.condition, countries: s.countries }} runs={runs} current={currentRun} before={beforeRun} kept={new Set(candidates.map((c) => c.key))} partners={partnerLists!} />
      )}
      {tab === "candidates" && <CandidatesTab studyId={s.id} items={l.items} countries={s.countries} biomarkerWords={terms.biomarker_words} candidates={candidates} readonly={readonly} partnerIndex={partnerLists?.index ?? null} />}
      {hospitals && <HospitalsTab v={hospitals} aiOn={aiConfigured()} readonly={readonly} edit={q.edit === "text"} />}
      {tab === "partners" && !s.withPartners && (
        <section className="sx-panel fs-start" data-testid="fz-upgrade">
          <h2>Add data partners</h2>
          <p>When patients who meet the criteria must be counted. Everything done so far stays; the criteria are frozen in a query pack, each request is tracked, and the counts the partners return are pooled.</p>
          {!readonly && (
            <form action={upgradeToPartners}>
              <input type="hidden" name="id" value={s.id} />
              <button type="submit" data-testid="fz-upgrade-button">
                Add data partners
              </button>
            </form>
          )}
        </section>
      )}
      {tab === "partners" && pd && (
        <PartnersTab studyId={s.id} pd={pd} criteriaReady={l.issues.every((i) => i.level !== "blocker")} readonly={readonly} />
      )}
      {tab === "counts" && pd && <CountsTab studyId={s.id} pd={pd} active={q.p} readonly={readonly} />}
      {tab === "partner-assessment" && pd && (
        <PartnerAssessmentTab studyId={s.id} studyTypes={s.studyTypes as StudyType[]} pd={pd} saved={(s.partnerAssessment ?? null) as unknown as PublicAssessment | null} readonly={readonly} />
      )}
      {tab === "report" && reportData && (
        <ReportTab studyId={s.id} accountId={s.account.id} blockers={reportData.blockers} reports={reportData.reports} publishedId={reportData.published?.feasibilityReportId ?? null} unchangedSince={reportData.unchanged} readonly={readonly} />
      )}
      {tab === "assessment" && !(missing && !currentRun) && (
        <AssessmentTab studyId={s.id} snap={currentRun?.snapshot ?? null} notCheckable={notCheckable} candidates={candidates} saved={(s.publicAssessment ?? null) as unknown as PublicAssessment | null} readonly={readonly} />
      )}
    </FzShell>
  );
}
