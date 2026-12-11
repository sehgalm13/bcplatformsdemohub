import Link from "next/link";
import { notFound } from "next/navigation";
import { lintProspectText } from "@demo-hub/content";
import { ReadinessProfile } from "@/components/ehds/ReadinessProfile";
import { RegRefs } from "@/components/ehds/RegRef";
import { RoadmapBoard, fmtDate } from "@/components/ehds/RoadmapBoard";
import { getContent } from "@/lib/content";
import { db } from "@/lib/db";
import { excerptMap, getEhds } from "@/lib/ehds";
import { STATUSES, STATUS_LABEL, currentWeek, ensureDemoEngagement, publishBlocked, engagementResults, loadEngagement, publishIssues, type EngagementStatus } from "@/lib/readiness";
import { currentPresenter, requirePresenter } from "@/lib/session";
import { publishResults, resetDemo, revokePreLink, saveDomain, setActivity, setHorizon, unpublishResults, updateEngagement } from "../actions";
import { PreLinkCreator } from "./PreLinkCreator";
import { LinkCreator } from "../../../accounts/[id]/LinkCreator";

export const dynamic = "force-dynamic";

// Pre-assessment first: it is sent in week 1, before the expert work begins.
const TABS = [
  { id: "pre", label: "Pre-assessment" },
  { id: "overview", label: "Overview" },
  { id: "scoring", label: "Scoring" },
  { id: "results", label: "Results and roadmap" },
  { id: "report", label: "Report and publishing" },
] as const;

export default async function EngagementPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  await requirePresenter();
  const me = await currentPresenter();
  const { id } = await params;
  const q = await searchParams;
  // The sample's locked header follows the YAML.
  if (await db.readinessEngagement.count({ where: { id, demoKey: { not: null } } })) await ensureDemoEngagement();
  const e = await loadEngagement(id);
  if (!e) notFound();
  const c = getEhds();
  const refs = excerptMap(c);
  const r = engagementResults(c, e);
  const tab = TABS.find((t) => t.id === q.tab)?.id ?? "overview";
  const week = currentWeek(e.status);
  const blocked = publishBlocked(c, e);
  const groupOf = (domainId: string) => c.model.domains.find((d) => d.id === domainId)?.group;
  // Client-facing text must not name other clients.
  const otherAccounts = (await db.account.findMany({ select: { name: true } })).map((a) => a.name).filter((n) => n !== e.account.name);

  return (
    <div className={`eh ${e.demoKey ? "eh-is-sample" : "eh-is-client"}`} data-testid="engagement" data-mode={e.demoKey ? "sample" : "client"}>
      <p className="eyebrow-hub">
        <Link href="/ehds">EHDS</Link> ·{" "}
        {e.demoKey ? (
          <>
            <Link href="/ehds/readiness">Readiness Assessment</Link>
          </>
        ) : (
          <Link href="/ehds/engagements">Client engagements</Link>
        )}
      </p>
      {!e.demoKey && (
        <div className="eh-mode-banner eh-mode-client" role="note" data-testid="mode-banner">
          <strong>Client engagement: real client work.</strong>
          <span>
            Evidence, internal notes and staff answers stay internal. Nothing reaches the client unless you publish it.
            {blocked && " Publishing results opens once the readiness model has been reviewed by a BC Platforms EHDS expert."}
          </span>
        </div>
      )}
      <div className="eh-eng-head">
        <div>
          <h1 data-testid="engagement-title">{e.demoKey ? "Sample engagement for demos" : e.account.name}</h1>
        </div>
        <form action={updateEngagement} className="eh-eng-form">
          <input type="hidden" name="id" value={e.id} />
          <fieldset disabled={!!e.demoKey} className="eh-eng-fields" data-testid="engagement-header-form">
          <label>
            Status
            <select name="status" defaultValue={e.status} data-testid="engagement-status">
              {STATUSES.map((s) => (
                <option key={s} value={s}>
                  {STATUS_LABEL[s]}
                </option>
              ))}
            </select>
          </label>
          <label>
            Start
            <input type="date" name="startDate" defaultValue={e.startDate.toISOString().slice(0, 10)} />
          </label>
          <label>
            Lead
            <input name="leadExpert" defaultValue={e.leadExpert} maxLength={120} />
          </label>
          <button type="submit" className="secondary">
            Save
          </button>
          </fieldset>
        </form>
      </div>
      {q.saved && tab !== "report" && (
        <p className="ok" role="status">
          Saved.
        </p>
      )}
      {q.error && (
        <p className="issue-error">
          {q.error === "sample" ? "This engagement is view-only: it stays as it is for demos." : "That change was not saved: please check the values."}
        </p>
      )}

      <nav className="ct-tabs" aria-label="Engagement">
        {TABS.map((t) => (
          <Link key={t.id} href={`/ehds/engagements/${e.id}?tab=${t.id}`} aria-current={t.id === tab ? "page" : undefined} data-testid={`engagement-tab-${t.id}`}>
            {t.label}
          </Link>
        ))}
      </nav>

      {tab === "overview" && (
        <>
          {!e.demoKey && r.validated === 0 && (
            <section className="eh-start" data-testid="getting-started">
              <h2 className="eh-h2">Getting started</h2>
              <ol>
                <li>
                  <strong>Week 1:</strong> hold the kick-off and tick activities off in the week tracker below as they happen.
                </li>
                <li>
                  <strong>Pre-assessment:</strong> send client staff a private link from the{" "}
                  <Link href={`/ehds/engagements/${e.id}?tab=pre`}>Pre-assessment</Link> tab.
                </li>
                <li>
                  <strong>Weeks 2 to 4:</strong> score each domain from evidence in the <Link href={`/ehds/engagements/${e.id}?tab=scoring`}>Scoring</Link> tab, and
                  move the status on each week.
                </li>
                <li>
                  <strong>Week 5:</strong> open the report for the readout and publish the results to the client&apos;s page.
                </li>
              </ol>
              <p className="small muted">
                To see what a finished engagement looks like, open the <Link href="/ehds/sample">sample engagement</Link>.
              </p>
            </section>
          )}
          <dl className="eh-facts">
            <div>
              <dt>{STATUS_LABEL[e.status as EngagementStatus] ?? e.status}</dt>
              <dd>started {fmtDate(e.startDate.toISOString().slice(0, 10))}</dd>
            </div>
            <div>
              <dt>
                {r.validated}/{r.questions}
              </dt>
              <dd>questions scored and validated</dd>
            </div>
            <div>
              <dt>{r.ehdsScore === null ? "·" : r.ehdsScore.toFixed(1)}</dt>
              <dd>EHDS readiness, average of 5{r.aiScore !== null && ` · AI ${r.aiScore.toFixed(1)}`}</dd>
            </div>
            <div>
              <dt>{e.responses.length}</dt>
              <dd>pre-assessment responses</dd>
            </div>
          </dl>
          <h2 className="eh-h2">Week tracker</h2>
          <ol className="eh-weeks eh-tracker" data-testid="week-tracker">
            {c.plan.weeks.map((w) => (
              <li key={w.week} className={`eh-week ${w.week === week ? "eh-week-now" : ""} ${w.week < week ? "eh-week-past" : ""}`}>
                <header>
                  <span className="eh-week-n">
                    Week {w.week}
                    {w.week === week && " · current"}
                  </span>
                  <h3>{w.title}</h3>
                </header>
                <ul className="eh-acts">
                  {w.activities.map((a) => {
                    const st = e.activities.find((x) => x.activityId === a.id)?.status ?? "todo";
                    return (
                      <li key={a.id} className={`eh-act-${st} ${a.ai ? "eh-act-ai" : ""}`}>
                        <span>{a.title}</span>
                        <form action={setActivity} className="eh-act-form">
                          <input type="hidden" name="id" value={e.id} />
                          <input type="hidden" name="activityId" value={a.id} />
                          {(["todo", "done", "skipped"] as const).map((s) => (
                            <button key={s} type="submit" name="status" value={s} className={st === s ? "on" : ""} aria-pressed={st === s} disabled={!!e.demoKey} data-testid={`act-${a.id}-${s}`}>
                              {s === "todo" ? "To do" : s === "done" ? "Done" : "Skip"}
                            </button>
                          ))}
                        </form>
                      </li>
                    );
                  })}
                </ul>
              </li>
            ))}
          </ol>
        </>
      )}

      {tab === "scoring" && <Scoring c={c} e={e} r={r} refs={refs} domainId={q.domain} otherAccounts={otherAccounts} />}

      {tab === "results" && (
        <>
          <div className="eh-profiles">
            <ReadinessProfile domains={r.domains.filter((d) => d.group === "ehds")} label={`EHDS readiness${r.ehdsScore !== null ? `: ${r.ehdsScore.toFixed(1)} of 5 on average` : ""}`} />
            <ReadinessProfile domains={r.domains.filter((d) => d.group === "ai")} label={`AI readiness (complimentary)${r.aiScore !== null ? `: ${r.aiScore.toFixed(1)} of 5 on average` : ""}`} />
          </div>
          <h2 className="eh-h2">EHDS roadmap</h2>
          <RoadmapBoard items={r.gaps.filter((g) => groupOf(g.domainId) === "ehds")} model={c.model} refs={refs} />
          <h2 className="eh-h2">AI readiness roadmap (complimentary)</h2>
          <RoadmapBoard items={r.gaps.filter((g) => groupOf(g.domainId) === "ai")} model={c.model} refs={refs} />
          <h2 className="eh-h2">Gap register</h2>
          {r.gaps.length === 0 ? (
            <p className="muted">No validated question is below its target yet.</p>
          ) : (
            <table className="ev-table eh-gaps" data-testid="gap-register">
              <thead>
                <tr>
                  <th scope="col">Domain</th>
                  <th scope="col">Recommendation</th>
                  <th scope="col">Maturity → target</th>
                  <th scope="col">Horizon</th>
                </tr>
              </thead>
              <tbody>
                {r.gaps.map((g) => (
                  <tr key={g.questionId}>
                    <td>{g.domainName}</td>
                    <td>
                      {g.recommendation}
                      <div>
                        <RegRefs ids={g.refs} map={refs} />
                      </div>
                    </td>
                    <td>
                      {g.maturity} → {g.target}
                    </td>
                    <td>
                      <form action={setHorizon} className="eh-horizon-form">
                        <input type="hidden" name="id" value={e.id} />
                        <input type="hidden" name="questionId" value={g.questionId} />
                        <select name="horizon" defaultValue={r.overrides[g.questionId] ?? ""} aria-label="Horizon" disabled={!!e.demoKey}>
                          <option value="">Auto ({c.model.horizons.find((h) => h.id === g.horizon)?.label})</option>
                          {c.model.horizons.map((h) => (
                            <option key={h.id} value={h.id}>
                              {h.label}
                            </option>
                          ))}
                        </select>
                        <button type="submit" className="secondary" disabled={!!e.demoKey}>
                          Set
                        </button>
                      </form>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </>
      )}

      {tab === "pre" && (
        <section data-testid="pre-tab">
          <h2 className="eh-h2">Client pre-assessment</h2>
          <p className="muted">
            Client staff answer {c.model.domains.flatMap((d) => d.questions).filter((x) => x.pre).length} questions in plain words through a private,
            expiring link. They choose their role; no names are collected. Answers appear in Scoring as &ldquo;self-assessed&rdquo;, next to the
            expert scores, and are never mixed into them.
          </p>
          {e.status === "closed" && !e.demoKey ? (
            <p className="muted" data-testid="pre-blocked">
              The engagement is closed: no new links.
            </p>
          ) : (
            <PreLinkCreator engagementId={e.id} organisation={e.account.name} disabled={!!e.demoKey} />
          )}
          {e.links.length > 0 && (
            <table className="ev-table eh-links" data-testid="prelinks">
              <thead>
                <tr>
                  <th scope="col">Created</th>
                  <th scope="col">By</th>
                  <th scope="col">Expires</th>
                  <th scope="col">Status</th>
                  <th scope="col">Responses</th>
                  <th scope="col" aria-label="Actions" />
                </tr>
              </thead>
              <tbody>
                {e.links.map((l) => {
                  const st = l.revokedAt ? "Revoked" : l.expiresAt < new Date() ? "Expired" : "Active";
                  return (
                    <tr key={l.id}>
                      <td>{l.createdAt.toISOString().slice(0, 10)}</td>
                      <td>{l.createdBy}</td>
                      <td>{l.expiresAt.toISOString().slice(0, 10)}</td>
                      <td>{st}</td>
                      <td>{l._count.responses}</td>
                      <td>
                        {st === "Active" && (
                          <form action={revokePreLink}>
                            <input type="hidden" name="id" value={e.id} />
                            <input type="hidden" name="linkId" value={l.id} />
                            <button type="submit" className="secondary" data-testid="revoke-prelink">
                              Revoke
                            </button>
                          </form>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
          <h3 className="eh-h3">
            {e.responses.length} response{e.responses.length === 1 ? "" : "s"}
            {e.responses.length > 0 &&
              `: ${c.model.respondent_roles
                .map((ro) => ({ ro, n: e.responses.filter((x) => x.role === ro.id).length }))
                .filter((x) => x.n)
                .map((x) => `${x.ro.label} ${x.n}`)
                .join(", ")}`}
          </h3>
          {e.responses.length > 0 && (
            <table className="ev-table eh-pre-table" data-testid="pre-summary">
              <thead>
                <tr>
                  <th scope="col">Question (as the client sees it)</th>
                  {c.model.pre_scale.map((p) => (
                    <th key={p.id} scope="col">
                      {p.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {c.model.domains.flatMap((d) =>
                  d.questions
                    .filter((x) => x.pre)
                    .map((x) => (
                      <tr key={x.id}>
                        <td>
                          <span className="eh-item-domain">{d.name}</span>
                          <div>{x.plain}</div>
                        </td>
                        {c.model.pre_scale.map((p) => {
                          const n = r.responses.filter((resp) => resp.answers[x.id] === p.id).length;
                          return (
                            <td key={p.id} className={n ? "eh-cnt" : "muted"}>
                              {n || "·"}
                            </td>
                          );
                        })}
                      </tr>
                    )),
                )}
              </tbody>
            </table>
          )}
          {e.responses.some((x) => x.comment) && (
            <>
              <h3 className="eh-h3">Comments (internal)</h3>
              <ul className="eh-comments">
                {e.responses
                  .filter((x) => x.comment)
                  .map((x) => (
                    <li key={x.id}>
                      <span className="eh-item-domain">{c.model.respondent_roles.find((ro) => ro.id === x.role)?.label ?? x.role}</span> {x.comment}
                    </li>
                  ))}
              </ul>
            </>
          )}
        </section>
      )}

      {tab === "report" && <ReportTab e={e} issues={publishIssues(c, e, otherAccounts)} published={await db.accountPage.findFirst({ where: { engagementId: e.id }, select: { id: true, accountId: true } })} />}

      {e.demoKey && me?.isAdmin && (
        <form action={resetDemo} className="eh-reset">
          <button type="submit" className="secondary">
            Reset the sample engagement
          </button>
          <span className="small muted">Replaces it with a fresh copy of content/ehds/demo-engagement.yaml.</span>
        </form>
      )}
    </div>
  );
}

function Scoring({
  c,
  e,
  r,
  refs,
  domainId,
  otherAccounts,
}: {
  c: ReturnType<typeof getEhds>;
  e: NonNullable<Awaited<ReturnType<typeof loadEngagement>>>;
  r: ReturnType<typeof engagementResults>;
  refs: ReturnType<typeof excerptMap>;
  domainId?: string;
  otherAccounts: string[];
}) {
  const domain = c.model.domains.find((d) => d.id === domainId) ?? c.model.domains[0];
  const note = e.notes.find((n) => n.domainId === domain.id);
  const result = r.domains.find((d) => d.id === domain.id)!;
  const lint = note?.clientSummary ? lintProspectText(note.clientSummary, { banned: getContent().banned, otherAccountNames: otherAccounts }) : [];
  const preLabel = (lvl: number) => c.model.pre_scale.find((p) => p.level === Math.round(lvl))?.label ?? "";
  return (
    <div className="eh-scoring">
      <nav className="eh-domain-nav" aria-label="Domains">
        {c.model.groups.map((g) => (
          <div key={g.id}>
            <p className="eh-nav-group">{g.name}</p>
            {r.domains
              .filter((d) => d.group === g.id)
              .map((d) => (
                <Link key={d.id} href={`/ehds/engagements/${e.id}?tab=scoring&domain=${d.id}`} aria-current={d.id === domain.id ? "page" : undefined} data-testid={`domain-${d.id}`}>
                  <span>{d.name}</span>
                  <span className={`eh-progress ${d.validated === d.questions ? "full" : ""}`}>
                    {d.validated}/{d.questions}
                  </span>
                </Link>
              ))}
          </div>
        ))}
      </nav>
      <form action={saveDomain} className="card eh-domain-form" data-testid="domain-form">
        <input type="hidden" name="id" value={e.id} />
        <input type="hidden" name="domainId" value={domain.id} />
        {e.demoKey && (
          <p className="small muted" data-testid="view-only">
            View-only: these scores stay as they are, so the hub and the slides always show the same results.
          </p>
        )}
        <fieldset disabled={!!e.demoKey} className="eh-eng-fields">
        <header className="eh-fig-head">
          <div>
            <h2>{domain.name}</h2>
            <p className="small muted">
              {domain.summary}
              {domain.milestone && <> Relevant from {fmtDate(domain.milestone)}.</>}
            </p>
          </div>
          <label className="eh-target">
            Target
            <select name="target" defaultValue={result.target}>
              {c.model.maturity.map((m) => (
                <option key={m.level} value={m.level}>
                  {m.level} {m.name}
                </option>
              ))}
            </select>
          </label>
        </header>
        <RegRefs ids={domain.refs} map={refs} />
        <ol className="eh-questions">
          {domain.questions.map((qq) => {
            const a = e.answers.find((x) => x.questionId === qq.id);
            const counts = c.model.pre_scale.map((p) => ({ p, n: r.responses.filter((resp) => resp.answers[qq.id] === p.id).length })).filter((x) => x.n > 0);
            const answered = counts.filter((x) => x.p.level !== null).reduce((s, x) => s + x.n, 0);
            const levels = counts.flatMap((x) => (x.p.level === null ? [] : Array(x.n).fill(x.p.level))).sort((x, y) => x - y);
            const med = levels.length ? (levels.length % 2 ? levels[(levels.length - 1) / 2] : (levels[levels.length / 2 - 1] + levels[levels.length / 2]) / 2) : null;
            return (
              <li key={qq.id} className="eh-question" data-testid={`question-${qq.id}`}>
                <p className="eh-q-text">{qq.text}</p>
                <p className="small muted">
                  <strong>Evidence to look for:</strong> {qq.evidence}
                </p>
                <RegRefs ids={qq.refs} map={refs} />
                {qq.pre && (
                  <p className="eh-self small">
                    {counts.length ? (
                      <>
                        <strong>Self-assessed</strong>
                        {med !== null && <> (median {med}, {preLabel(med)}, {answered} answer{answered === 1 ? "" : "s"})</>}:{" "}
                        {counts.map((x) => `${x.p.label} ${x.n}`).join(" · ")}
                      </>
                    ) : (
                      <span className="muted">No pre-assessment answers yet.</span>
                    )}
                  </p>
                )}
                <fieldset className="eh-levels">
                  <legend className="sr-only">Maturity</legend>
                  {c.model.maturity.map((m) => (
                    <label key={m.level} title={m.text}>
                      <input type="radio" name={`m_${qq.id}`} value={m.level} defaultChecked={a?.maturity === m.level} />
                      <span>
                        {m.level} {m.name}
                      </span>
                    </label>
                  ))}
                  <label title="Not scored yet">
                    <input type="radio" name={`m_${qq.id}`} value="" defaultChecked={!a || a.maturity === null} />
                    <span>Not scored</span>
                  </label>
                </fieldset>
                <div className="eh-q-row">
                  <textarea name={`ev_${qq.id}`} defaultValue={a?.evidence ?? ""} placeholder="Evidence seen (internal, never shown to the client)" rows={2} maxLength={2000} />
                  <label className="eh-validated">
                    <input type="checkbox" name={`val_${qq.id}`} defaultChecked={a?.validated ?? false} /> Validated
                  </label>
                </div>
                {a && <p className="eh-updated">Last saved by {a.updatedBy}</p>}
              </li>
            );
          })}
        </ol>
        <label className="eh-note">
          Summary for the client <span className="muted small">(appears in the report; checked for pricing, competitor and other-client mentions)</span>
          <textarea name="clientSummary" defaultValue={note?.clientSummary ?? ""} rows={3} maxLength={2000} />
        </label>
        {lint.length > 0 && (
          <ul className="issue-error small">
            {lint.map((i) => (
              <li key={i.message}>{i.message}</li>
            ))}
          </ul>
        )}
        <label className="eh-note">
          Internal notes <span className="muted small">(never shown to the client)</span>
          <textarea name="internalNotes" defaultValue={note?.internalNotes ?? ""} rows={2} maxLength={4000} />
        </label>
        <button type="submit" data-testid="save-domain">
          Save {domain.name}
        </button>
        </fieldset>
      </form>
    </div>
  );
}

function ReportTab({ e, issues, published }: { e: { id: string; account: { id: string; name: string } }; issues: string[]; published: { id: string; accountId: string } | null }) {
  return (
    <section data-testid="report-tab">
      <h2 className="eh-h2">Readiness report</h2>
      <p className="muted">The report holds the scores, the client summaries, the roadmap and the cited regulation text. Evidence notes, internal notes and pre-assessment comments are never included.</p>
      <p>
        <Link className="btn" href={`/ehds/engagements/${e.id}/report`} data-testid="open-report">
          Open the report
        </Link>{" "}
        <Link className="btn secondary" href={`/ehds/engagements/${e.id}/report?mode=readout`}>
          Executive readout view
        </Link>
      </p>
      <h2 className="eh-h2">Publish to the client&apos;s leave-behind page</h2>
      <p className="muted">Publishing adds the scores, client summaries and roadmap to {e.account.name}&apos;s private page, which you share with a private link.</p>
      {published ? (
        <div data-testid="published">
          <p className="ok">Published to {e.account.name}&apos;s private page. Create a link to send to the client:</p>
          <LinkCreator pageId={published.id} />
          <div className="eh-published small">
            <Link href={`/accounts/${published.accountId}`}>See links and views on the account page</Link>
            <form action={unpublishResults}>
              <input type="hidden" name="id" value={e.id} />
              <button type="submit" className="secondary">
                Unpublish
              </button>
            </form>
          </div>
        </div>
      ) : issues.length ? (
        <div data-testid="publish-issues">
          <p className="eh-draft">Not ready to publish:</p>
          <ul className="small">
            {issues.map((i) => (
              <li key={i}>{i}</li>
            ))}
          </ul>
        </div>
      ) : (
        <form action={publishResults}>
          <input type="hidden" name="id" value={e.id} />
          <button type="submit" data-testid="publish">
            Publish the results
          </button>
        </form>
      )}
    </section>
  );
}
