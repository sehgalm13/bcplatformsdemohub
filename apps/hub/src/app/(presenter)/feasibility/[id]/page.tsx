import { Flash } from "@/components/feasibility/Flash";
import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { feasibilityGuidance, feasibilityTerms, loadStudy, studyTypeDefs } from "@/lib/feasibility";
import { STAGES, stageLine, stageOpen, stagesFor } from "@/lib/feasibility-settle-model";
import type { Tab } from "@/lib/feasibility-model";
import { aiConfigured } from "@/lib/protocol-ai";
import { StudyGlance } from "./StudyGlance";
import { extractConfigured, warmExtractor } from "@/lib/protocol-extract";
import { currentPresenter, requirePresenter } from "@/lib/session";
import { coverageMatrix, type CandidateData, type PublicSnapshot } from "@/lib/feasibility-public-model";
import { AssessmentTab, type PublicAssessment } from "./AssessmentTab";
import { CandidatesTab } from "./CandidatesTab";
import { CriteriaTab } from "./CriteriaTab";
import { PublicTab } from "./PublicTab";
import { ReportTab } from "./ReportTab";
import { CountsTab } from "./CountsTab";
import { PartnerAssessmentTab } from "./PartnerAssessmentTab";
import { PartnersTab } from "./PartnersTab";
import { loadPartners } from "@/lib/feasibility-partners";
import { deleteStudy, upgradeToPartners } from "../actions";
import { ConfirmButton } from "@/components/feasibility/ConfirmButton";
import type { StudyType } from "@/lib/feasibility-model";
import { reportInput } from "@/lib/feasibility-report";
import { buildPublicReport, sameReport, type PublicFeasibility } from "@/lib/feasibility-report-model";
import { FzShell, type StepLink } from "./FzShell";
import { loadPartnerIndex, membersMeta, networkMeta } from "@/lib/partner-network";
import { ProtocolTab } from "./ProtocolTab";
import { HowItWorks } from "./HowItWorks";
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

/** A log detail kept to one line, cut at a word with "…". */
const short = (t: string, n = 140) => (t.length <= n ? t : `${t.slice(0, n).replace(/\s+\S*$/, "")}…`);

/** Every tab a study page can show. */
const TABS: Tab[] = ["overview", "terms", "protocol", "criteria", "public", "candidates", "assessment", "partners", "counts", "partner-assessment", "report"];

export default async function StudyPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ tab?: string; msg?: string; error?: string; new?: string; run?: string; p?: string; edit?: string; focus?: string; view?: string; point?: string }> }) {
  await requirePresenter();
  const isAdmin = (await currentPresenter())?.isAdmin ?? false;
  const { id } = await params;
  const q = await searchParams;
  const l = await loadStudy(id);
  if (!l) notFound();
  const s = l.study;
  const readonly = s.sample;
  const blockers = l.issues.filter((i) => i.level === "blocker").length;
  // The three stages of settling, counted as the Criteria step counts them (one line each here).
  const stages = stagesFor(l.items, l.questions, feasibilityGuidance().code_help, l.issues.filter((i) => i.level === "blocker" && i.need && !i.itemId && !i.questionId).length);
  const stagesOpen = STAGES.filter((st) => stageOpen(stages, st) > 0);

  const steps: StepLink[] = (
    [
      { tab: "overview", label: "Overview", done: false },
      { tab: "protocol", label: "Protocol", done: !!s.protocolText.trim() && !l.pending.length && s.studyTypes.length > 0 },
      { tab: "criteria", label: "Criteria", done: l.items.length > 0 && blockers === 0 },
      { tab: "public", label: "Public search", done: s._count.runs > 0 },
      { tab: "candidates", label: "Candidate sources", done: s._count.candidates > 0 },
      { tab: "assessment", label: "Public assessment", done: !!s.publicAssessment },
      ...(s.withPartners
        ? [
            { tab: "partners", label: "Partners and requests", done: s.partners.length > 0 && s.partners.every((p) => p.status !== "not_sent") },
            { tab: "counts", label: "Counts", done: s.partners.length > 0 && s.partners.every((p) => ["received", "declined", "excluded"].includes(p.status)) },
            { tab: "partner-assessment", label: "Partner assessment", done: !!s.partnerAssessment },
          ]
        : [{ tab: "partners", label: "Add data partners (Version 2)", done: false }]),
      { tab: "report", label: "Report", done: s.withPartners ? s.reports.some((r) => r.kind === "partners") : s._count.reports > 0 },
    ] as StepLink[]
  );
  const asked: Tab = TABS.includes(q.tab as Tab) ? (q.tab as Tab) : "overview";
  // Counts and the partner assessment exist in Version 2 only: a Version 1 study shows how to add partners.
  const tab: Tab = !s.withPartners && (asked === "counts" || asked === "partner-assessment") ? "partners" : asked;
  // The free extraction service sleeps when idle: wake it while the consultant looks at the protocol.
  if (tab === "protocol" && !readonly) warmExtractor();
  const logs = tab === "overview" ? await db.feasibilityLog.findMany({ where: { studyId: id }, orderBy: { at: "desc" }, take: 12 }) : [];
  const needsRuns = tab === "public" || tab === "assessment";
  const runs = needsRuns
    ? (await db.feasibilityPublicRun.findMany({ where: { studyId: id }, orderBy: { ranAt: "desc" }, take: 10 })).map((r) => ({ id: r.id, ranAt: r.ranAt, ranBy: r.ranBy, snapshot: r.snapshot as unknown as PublicSnapshot }))
    : [];
  const currentRun = runs.find((r) => r.id === q.run) ?? runs[0] ?? null;
  const candidates =
    tab === "public" || tab === "candidates" || tab === "assessment" || tab === "partners"
      ? (await db.feasibilityCandidate.findMany({ where: { studyId: id }, orderBy: [{ addedAt: "asc" }, { id: "asc" }] })).map((c) => ({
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
      ? await Promise.all([loadPartnerIndex(), networkMeta(), membersMeta()]).then(([index, meta, members]) => ({ index, meta, members, isAdmin }))
      : null;
  const pd = s.withPartners && (tab === "partners" || tab === "counts" || tab === "partner-assessment") ? await loadPartners(id) : null;
  const reportData = tab === "report" ? await reportState(id) : null;
  const notCheckable = coverageMatrix(l.items, [], s.countries, terms.biomarker_words).notCheckable;

  return (
    <FzShell
      id={s.id}
      title={s.title}
      crumb={
        <>
          <Link href="/feasibility">Feasibility</Link> · {s.account.name}
        </>
      }
      intro={
        <p>
          {s.protocolRef ? `${s.protocolRef} · ` : ""}
          {s.lead ? `Lead: ${s.lead} · ` : ""}
          <span data-testid="fz-status">{l.next.status}</span>
        </p>
      }
      version={s.withPartners ? 2 : 1}
      steps={steps}
      current={tab}
      nextTab={l.next.tab}
      sample={s.sample}
    >
      {q.msg && <Flash kind="ok">{q.msg}</Flash>}
      {q.error && <Flash kind="error">{q.error}</Flash>}

      {tab === "overview" && (
        <>
          <section className="card fz-next" data-testid="fz-next">
            <p className="fz-next-label">Next step</p>
            <p className="fz-next-text">{l.next.text}</p>
            <Link className="btn" href={`/feasibility/${s.id}?tab=${l.next.tab}${l.next.view ? `&view=${l.next.view}` : ""}`} data-testid="fz-next-button">
              {l.next.button}
            </Link>
          </section>
          {(stagesOpen.length > 0 || l.issues.some((i) => !i.itemId && !i.questionId && !i.need)) && l.items.length + l.pending.length > 0 && (
            <section className="card" data-testid="fz-open">
              <h2>Still open</h2>
              <ul className="fz-open">
                {stagesOpen.map((st) => {
                  const blocks = st === "decisions" ? stages.decisions.team + stages.decisions.missing > 0 : st === "codes" ? stages.codes.correct > 0 : false;
                  const waits = st === "decisions" && !blocks && stages.decisions.customer > 0;
                  return (
                    <li key={st} className={blocks ? "fz-open-block" : "fz-open-check"} data-testid={`fz-open-${st}`}>
                      <span className="fz-open-tag">{blocks ? "To settle" : waits ? "Waiting" : "To check"}</span> Criteria stage {STAGES.indexOf(st) + 1}, {st === "decisions" ? "Decisions" : st === "codes" ? "Codes" : "Details"}: {stageLine(stages, st)}{" "}
                      <Link className="small" href={`/feasibility/${s.id}?tab=criteria&view=${st}`}>
                        Open
                      </Link>
                    </li>
                  );
                })}
                {l.issues
                  .filter((i) => !i.itemId && !i.questionId && !i.need)
                  .map((i, n) => (
                    <li key={`i${n}`} className={i.level === "blocker" ? "fz-open-block" : "fz-open-check"}>
                      <span className="fz-open-tag">{i.level === "blocker" ? "To settle" : "To check"}</span> {i.text}{" "}
                      <Link className="small" href={`/feasibility/${s.id}?tab=${/Protocol tab/.test(i.text) ? "protocol" : "criteria&view=all"}`}>
                        Open
                      </Link>
                    </li>
                  ))}
              </ul>
            </section>
          )}
          <StudyGlance l={l} tab="overview" aiOn={aiConfigured()} readonly={readonly} />
          <section className="card">
            <h2>The study</h2>
            <dl className="fz-facts">
              <div>
                <dt>Customer</dt>
                <dd>
                  <Link href={`/accounts/${s.account.id}`}>{s.account.name}</Link>
                </dd>
              </div>
              <div>
                <dt>Study types</dt>
                <dd>{s.studyTypes.length ? s.studyTypes.map((t) => studyTypeDefs().find((d) => d.id === t)?.label ?? t).join("; ") : "Not chosen yet"}</dd>
              </div>
              <div>
                <dt>Criteria</dt>
                <dd>
                  {l.items.length ? `${l.items.length} item${l.items.length === 1 ? "" : "s"}` : l.pending.length ? `${l.pending.length} read from the protocol, to accept or drop` : "No items yet"}
                  {l.items.length ? (blockers ? `, ${blockers} thing${blockers === 1 ? "" : "s"} to settle` : ", ready") : ""}
                </dd>
              </div>
              <div>
                <dt>Condition and countries (for the public search)</dt>
                <dd>{s.condition || s.countries.length ? `${s.condition || "No condition"} · ${s.countries.join(", ") || "all countries"}` : "Not set yet"}</dd>
              </div>
            </dl>
          </section>
          <HowItWorks studyId={s.id} steps={steps} version={s.withPartners ? 2 : 1} open={!l.items.length && !l.pending.length} />
          {logs.length > 0 && (
            <section className="card" data-testid="fz-log">
              <h2>Recent activity</h2>
              <ul className="fz-log">
                {logs.map((g) => (
                  <li key={g.id}>
                    <span className="muted small">{g.at.toISOString().slice(0, 16).replace("T", " ")}</span> {g.by}: {g.action}
                    {g.detail && <span className="muted small" title={g.detail.length > 140 ? g.detail : undefined}> ({short(g.detail)})</span>}
                  </li>
                ))}
              </ul>
            </section>
          )}
          {!readonly && (
            <section className="card fz-delete-study" data-testid="fz-delete-study">
              <h2>Delete this study</h2>
              <p className="small muted">
                Removes the study with its protocol text, items, searches, partners, counts, reports and activity, for everyone. It cannot be undone. A report on an account page is taken off it.
              </p>
              <form action={deleteStudy}>
                <input type="hidden" name="id" value={s.id} />
                <ConfirmButton className="secondary" testid="fz-delete-study-button" confirm={`Delete "${s.title}" for everyone? Its protocol, items, searches, counts and reports are removed. This cannot be undone.`}>
                  Delete this study
                </ConfirmButton>
              </form>
            </section>
          )}
        </>
      )}
      {tab === "terms" && <TermsTab />}
      {tab === "protocol" && (
        <>
          <ProtocolTab l={l} types={studyTypeDefs()} aiOn={aiConfigured()} extractOn={extractConfigured()} readonly={readonly} />
          <StudyGlance l={l} tab="protocol" aiOn={aiConfigured()} readonly={readonly} />
        </>
      )}
      {tab === "criteria" && <CriteriaTab l={l} biomarkerWords={terms.biomarker_words} readonly={readonly} prefill={q.new?.slice(0, 500)} edit={q.edit} aiOn={aiConfigured()} view={q.view} point={q.point} />}
      {tab === "public" && (
        <PublicTab study={{ id: s.id, condition: s.condition, countries: s.countries }} runs={runs} current={currentRun} candidateKeys={new Set(candidates.map((c) => c.key))} readonly={readonly} partners={partnerLists!} />
      )}
      {tab === "candidates" && <CandidatesTab studyId={s.id} items={l.items} countries={s.countries} biomarkerWords={terms.biomarker_words} candidates={candidates} readonly={readonly} partnerIndex={partnerLists?.index ?? null} />}
      {tab === "partners" && !s.withPartners && (
        <section className="card fz-next" data-testid="fz-upgrade">
          <p className="fz-next-label">Version 2</p>
          <p className="fz-next-text">Add data partners when the customer needs eligible-patient counts: the hub keeps everything done so far, freezes the criteria in a query pack, tracks each request and pools the counts the partners return.</p>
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
        <PartnersTab studyId={s.id} pd={pd} isAdmin={isAdmin} criteriaReady={l.issues.every((i) => i.level !== "blocker")} candidates={candidates.map((c) => ({ name: c.name, country: c.country }))} readonly={readonly} />
      )}
      {tab === "counts" && pd && <CountsTab studyId={s.id} pd={pd} active={q.p} readonly={readonly} />}
      {tab === "partner-assessment" && pd && (
        <PartnerAssessmentTab studyId={s.id} studyTypes={s.studyTypes as StudyType[]} pd={pd} saved={(s.partnerAssessment ?? null) as unknown as PublicAssessment | null} readonly={readonly} />
      )}
      {tab === "report" && reportData && (
        <ReportTab studyId={s.id} accountId={s.account.id} blockers={reportData.blockers} reports={reportData.reports} publishedId={reportData.published?.feasibilityReportId ?? null} unchangedSince={reportData.unchanged} readonly={readonly} />
      )}
      {tab === "assessment" && (
        <AssessmentTab studyId={s.id} snap={currentRun?.snapshot ?? null} notCheckable={notCheckable} candidates={candidates} saved={(s.publicAssessment ?? null) as unknown as PublicAssessment | null} readonly={readonly} />
      )}
    </FzShell>
  );
}
