import type { ReactNode } from "react";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { Flash } from "@/components/feasibility/Flash";
import { SearchProgress } from "@/components/sites/SearchProgress";
import { db } from "@/lib/db";
import { feasibilityGuidance, feasibilityTerms, loadStudy, studyTypeDefs } from "@/lib/feasibility";
import { OLD_TABS, type StudyType, type Tab } from "@/lib/feasibility-model";
import { coverageMatrix, type CandidateData, type PublicSnapshot } from "@/lib/feasibility-public-model";
import { HOSPITAL_STATUS, YES_NO } from "@/lib/hospital-questions-model";
import { hospitalPart, reportInput } from "@/lib/feasibility-report";
import { buildPublicReport, sameReport, type PublicFeasibility } from "@/lib/feasibility-report-model";
import { stagesFor } from "@/lib/feasibility-settle-model";
import { askedHospitals, loadHospitals } from "@/lib/hospitals";
import { loadPartnerIndex, membersMeta, networkMeta } from "@/lib/partner-network";
import { aiConfigured } from "@/lib/protocol-ai";
import { extractConfigured, warmExtractor } from "@/lib/protocol-extract";
import { searchesOf } from "@/lib/saved-search";
import { presenterOrNull, requirePresenter } from "@/lib/session";
import { runSiteSearch } from "@/lib/site-intel";
import { differsFromProtocol, studyBasis } from "@/lib/study-basis";
import { loadCounts } from "@/lib/study-counts";
import { currentRun, rankingOf } from "@/lib/study-keep";
import type { StudyRanking } from "@/lib/study-ranking-model";
import { queryIn } from "@/lib/study-search-model";
import { EXPERT_KEYS, ExpertsLoading, ExpertsView } from "../../sites/ExpertsView";
import { AnswersTab } from "./AnswersTab";
import { AssessmentTab, type SavedAssessment } from "./AssessmentTab";
import { CountsTab } from "./CountsTab";
import { CriteriaTab } from "./CriteriaTab";
import { DataSourcesTab } from "./DataSourcesTab";
import { FzShell } from "./FzShell";
import { OverviewTab } from "./OverviewTab";
import { ProtocolTab } from "./ProtocolTab";
import { QuestionsTab } from "./QuestionsTab";
import { Basis, RankingTab, RankingWait, type RankingStudy } from "./RankingTab";
import { ReportTab } from "./ReportTab";
import { StepAbout } from "./StepAbout";
import { GlanceLine, StudyGlance } from "./StudyGlance";
import { TermsTab } from "./TermsTab";

export const dynamic = "force-dynamic";
/** The study and the step open: for the tab, the history and screen readers. Nothing of it without signing in. */
export async function generateMetadata({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Query> }) {
  const study = (await presenterOrNull()) ? await db.feasibilityStudy.findUnique({ where: { id: (await params).id }, select: { title: true } }) : null;
  const asked = one((await searchParams).tab) ?? "";
  const tab = OLD_TABS[asked]?.tab ?? TABS.find((t) => t === asked) ?? "overview";
  return { title: [study?.title, tab.charAt(0).toUpperCase() + tab.slice(1), "Feasibility study", "BC Platforms Demo Hub"].filter(Boolean).join(" · ") };
}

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

type Query = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
const TABS: Tab[] = ["overview", "terms", "protocol", "criteria", "ranking", "questions", "answers", "assessment", "report"];
const day = (d: Date) => d.toISOString().slice(0, 10);

export default async function StudyPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Query> }) {
  const me = await requirePresenter();
  const { id } = await params;
  const q = await searchParams;
  const l = await loadStudy(id);
  if (!l) notFound();
  const s = l.study;
  const readonly = s.sample;
  const old = OLD_TABS[one(q.tab) ?? ""];
  const tab: Tab = old?.tab ?? TABS.find((t) => t === one(q.tab)) ?? "overview";
  const view = one(q.view) ?? old?.view ?? "";
  // The free extraction service sleeps when idle: wake it while the consultant looks at the protocol.
  if (tab === "protocol" && !readonly) warmExtractor();
  // The criteria are settled: the hospitals are ranked meanwhile, so the next step does not start with a wait.
  if (tab === "criteria" && !readonly && s.search && l.items.length && !l.pending.length && !l.blockers) await rankingOf(s, me);
  const at = (x: Tab, v = "") => `/feasibility/${s.id}?tab=${x}${v ? `&view=${v}` : ""}`;

  let page: ReactNode;
  let views: { id: string; label: string; href: string }[] | undefined;
  let current: string = tab;
  if (tab === "overview") {
    const [logs, basis] = await Promise.all([db.feasibilityLog.findMany({ where: { studyId: id }, orderBy: { at: "desc" }, take: 12 }), studyBasis(id)]);
    // The three stages of settling, counted as the Criteria step counts them (one line each here).
    const stages = stagesFor(l.items, l.questions, feasibilityGuidance().code_help, l.issues.filter((i) => i.level === "blocker" && i.need && !i.itemId && !i.questionId).length);
    page = (
      <OverviewTab l={l} stages={stages} blockers={l.issues.filter((i) => i.level === "blocker").length} types={studyTypeDefs()} logs={logs} basis={basis!} readonly={readonly}>
        <StudyGlance l={l} aiOn={aiConfigured()} readonly={readonly} />
      </OverviewTab>
    );
  } else if (tab === "terms") page = <TermsTab />;
  else if (tab === "protocol")
    page = (
      <>
        <ProtocolTab l={l} types={studyTypeDefs()} aiOn={aiConfigured()} extractOn={extractConfigured()} readonly={readonly} />
        <GlanceLine l={l} />
      </>
    );
  else if (tab === "criteria") page = <CriteriaTab l={l} biomarkerWords={feasibilityTerms().biomarker_words} readonly={readonly} prefill={one(q.new)?.slice(0, 500)} edit={one(q.edit)} aiOn={aiConfigured()} view={view || undefined} point={one(q.point)} />;
  else if (tab === "ranking") {
    const at_ = view === "data" || view === "kols" ? view : "hospitals";
    current = at_;
    const [state, basis] = await Promise.all([rankingOf(s, me), studyBasis(id)]);
    const study: RankingStudy = { id: s.id, title: s.title, customer: s.account.name, sample: s.sample, protocol: l.reading?.condition ?? "" };
    const ranking = state.is === "ready" ? state.ranking : null;
    const head = s.search || s.sample ? <Basis study={study} basis={basis!} condition={s.condition} countries={s.countries} other={s.search ? differsFromProtocol(s.search, s.reading) : null} ranking={ranking} /> : null;
    if (ranking)
      views = [
        { id: "hospitals", label: "Hospitals", href: at("ranking") },
        { id: "data", label: "Data sources", href: at("ranking", "data") },
        // People's names come from public papers of a real search: the fictional sample has none.
        ...(s.sample ? [] : [{ id: "kols", label: "KOLs", href: at("ranking", "kols") }]),
      ];
    page = (
      <>
        {head}
        {state.is !== "ready" ? (
          <RankingWait study={study} state={state} saved={state.is === "no-search" ? (await searchesOf(me)).map((x) => ({ id: x.id, title: x.title, customer: x.customer, on: day(x.versions[0]?.createdAt ?? x.createdAt) })) : []} />
        ) : at_ === "data" ? (
          await dataSources(l, state.runId, q)
        ) : at_ === "kols" && !s.sample ? (
          <Suspense fallback={<ExpertsLoading query={s.search} />}>
            <Kols study={s} ranking={state.ranking} q={q} />
          </Suspense>
        ) : (
          await hospitals(l, study, state, q)
        )}
      </>
    );
  } else if (tab === "questions") page = <QuestionsTab v={(await loadHospitals(id, l.blockers))!} aiOn={aiConfigured()} readonly={readonly} edit={one(q.edit) === "text"} />;
  else if (tab === "answers") {
    const counts = view === "counts";
    current = counts ? "counts" : "replies";
    views = [
      { id: "replies", label: "Answers", href: at("answers") },
      { id: "counts", label: "Counts", href: at("answers", "counts") },
    ];
    const cd = await loadCounts(id);
    page = counts ? (
      <CountsTab studyId={id} studyTypes={s.studyTypes as StudyType[]} cd={cd} active={one(q.p)} readonly={readonly} />
    ) : (
      <AnswersTab v={(await loadHospitals(id, l.blockers))!} counts={new Map(cd.rows.map((r) => [r.h.id, r.fresh.size]))} of={cd.metrics.length} readonly={readonly} />
    );
  } else {
    views = [
      { id: "assessment", label: "Your verdict", href: at("assessment") },
      { id: "report", label: "Report", href: at("report") },
    ];
    const late = await cameLater(l);
    if (tab === "report") {
      const r = await reportState(id);
      page = <ReportTab studyId={s.id} accountId={s.account.id} blockers={r.blockers} reports={r.reports} publishedId={r.published?.feasibilityReportId ?? null} unchangedSince={r.unchanged} waiting={s.hospitals.filter((h) => h.status === "sent").length} late={late} readonly={readonly} />;
    } else page = await assessment(l, late);
  }

  return (
    <FzShell title={s.title} customer={s.account.name} steps={l.steps} current={tab} view={current} nextTab={l.next.tab} sample={s.sample} status={l.next.status} about={<StepAbout tab={tab} view={current} studyId={s.id} steps={l.steps} />} views={views}>
      {one(q.msg) && <Flash kind="ok">{one(q.msg)}</Flash>}
      {one(q.error) && <Flash kind="error">{one(q.error)}</Flash>}
      {page}
    </FzShell>
  );
}

type Loaded = NonNullable<Awaited<ReturnType<typeof loadStudy>>>;
const snapshotOf = async (run: { id: string } | null) => (run && ((await db.feasibilityPublicRun.findUnique({ where: { id: run.id }, select: { snapshot: true } }))?.snapshot as unknown as PublicSnapshot)) || null;

/** Answers, counts or a newer ranking came in after the verdict was saved. */
async function cameLater(l: Loaded): Promise<boolean> {
  const saved = (l.answered ? l.study.partnerAssessment : l.study.publicAssessment) as { at?: string } | null;
  if (!saved?.at || l.study.sample) return false;
  const [run, last] = await Promise.all([currentRun(l.study), db.feasibilityHospital.findFirst({ where: { studyId: l.study.id, status: { in: ["answered", "declined", "excluded"] } }, orderBy: { updatedAt: "desc" }, select: { updatedAt: true } })]);
  return [run?.ranAt, last?.updatedAt].some((d) => !!d && d.toISOString() > saved.at!);
}

async function hospitals(l: Loaded, study: RankingStudy, state: { ranking: StudyRanking; changed: boolean }, q: Query) {
  const [asked, kept, index, meta, members, directory] = await Promise.all([
    askedHospitals(study.id),
    db.feasibilityCandidate.findMany({ where: { studyId: study.id, hospital: null, key: { startsWith: "inst:" } }, orderBy: [{ addedAt: "asc" }, { id: "asc" }], select: { id: true, key: true, name: true, data: true } }),
    loadPartnerIndex(),
    networkMeta(),
    membersMeta(),
    db.dataPartner.findMany({ where: { list: { in: ["direct", "network"] } }, orderBy: { name: "asc" }, select: { id: true, name: true, country: true, list: true } }),
  ]);
  return <RankingTab study={study} ranking={state.ranking} changed={state.changed} asked={asked} kept={kept.map((c) => ({ id: c.id, name: c.name, place: (c.data as unknown as CandidateData).holder }))} sp={q} partners={{ index, meta, members }} directory={directory} />;
}

async function dataSources(l: Loaded, runId: string, q: Query) {
  const [snap, kept, index] = await Promise.all([snapshotOf({ id: runId }), db.feasibilityCandidate.findMany({ where: { studyId: l.study.id, NOT: [{ key: { startsWith: "inst:" } }, { key: { startsWith: "own:" } }] }, orderBy: [{ addedAt: "asc" }, { id: "asc" }] }), loadPartnerIndex()]);
  const notes = (snap?.rwd.cards ?? []).filter((c) => c.status !== "ok" && c.status !== "out-of-scope").map((c) => `${c.label}${c.note ? ` (${c.note})` : ""}`);
  return (
    <DataSourcesTab
      study={{ id: l.study.id, sample: l.study.sample }}
      items={l.items}
      countries={l.study.countries}
      biomarkerWords={feasibilityTerms().biomarker_words}
      records={snap?.rwd.records ?? []}
      notes={snap?.rwd.error ? [snap.rwd.error] : notes}
      kept={kept.map((c) => ({ id: c.id, key: c.key, name: c.name, source: c.source, country: c.country, data: c.data as unknown as CandidateData, fit: (c.fit ?? {}) as Record<string, string>, notes: c.notes }))}
      sp={q}
      partnerIndex={index}
    />
  );
}

/** The KOLs of the study's search, as Site Intelligence finds them: read when opened, kept nowhere. */
async function Kols({ study, ranking, q }: { study: { id: string; search: string }; ranking: StudyRanking; q: Query }) {
  const sq = queryIn(study.search);
  if (!sq) return null;
  const [found, index] = await Promise.all([runSiteSearch(sq), loadPartnerIndex()]);
  const filter = Object.fromEntries(EXPERT_KEYS.flatMap((k) => (one(q[k]) ? [[k, one(q[k])!]] : [])));
  const places = new Map(ranking.rows.map((h) => [h.key, h.place]));
  return (
    <>
      <SearchProgress />
      <ExpertsView q={sq} sp={filter} sites={found.result.sites} partnerIdx={index} query={new URLSearchParams([...new URLSearchParams(study.search), ["view", "experts"], ...Object.entries(filter)]).toString()} at={{ path: `/feasibility/${study.id}`, keep: { tab: "ranking", view: "kols" } }} placeOf={(ror) => places.get(`ror:${ror}`)} />
    </>
  );
}

async function assessment(l: Loaded, late: boolean) {
  const s = l.study;
  const [snap, cd, cands] = await Promise.all([currentRun(s).then(snapshotOf), loadCounts(s.id), db.feasibilityCandidate.findMany({ where: { studyId: s.id }, orderBy: [{ addedAt: "asc" }, { id: "asc" }], select: { name: true, country: true } })]);
  if (!snap)
    return (
      <section className="sx-panel fs-start" data-testid="as-none">
        <h2>The hospitals come first</h2>
        <p>The verdict rests on what was found and what those asked answered.</p>
        <a className="btn" href={`/feasibility/${s.id}?tab=ranking`}>
          Open the ranking
        </a>
      </section>
    );
  const hospitals = l.answered ? hospitalPart(cd, new Map()) : null;
  // Whom to start with: those who answered and did not say no; before that, everything kept
  const start = hospitals ? hospitals.rows.filter((r) => r.status === HOSPITAL_STATUS.answered && r.interest !== YES_NO.no).map((r) => ({ name: r.name, country: r.place })) : cands;
  return (
    <AssessmentTab
      studyId={s.id}
      studyTypes={s.studyTypes as StudyType[]}
      snap={snap}
      notCheckable={coverageMatrix(l.items, [], s.countries, feasibilityTerms().biomarker_words).notCheckable}
      suggested={start.slice(0, 15).map((c) => `${c.name}${c.country ? ` (${c.country})` : ""}`).join("; ")}
      hospitals={hospitals}
      cd={cd}
      saved={(l.answered ? s.partnerAssessment : s.publicAssessment) as unknown as SavedAssessment | null}
      before={l.answered ? (s.publicAssessment as unknown as SavedAssessment | null) : null}
      late={late}
      readonly={s.sample}
    />
  );
}
