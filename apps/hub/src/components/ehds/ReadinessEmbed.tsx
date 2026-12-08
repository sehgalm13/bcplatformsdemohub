import { allQuestions } from "@demo-hub/content";
import { demoResults, excerptMap, getEhds } from "@/lib/ehds";
import { ReadinessProfile } from "./ReadinessProfile";
import { RoadmapBoard, fmtDate } from "./RoadmapBoard";

/**
 * Compact views of the FICTIONAL sample engagement (content/ehds/demo-engagement.yaml), sized for a
 * slide frame (about 900 x 410 px). Computed from the YAML, not the database, so slides always
 * show the same sample. Every view carries the sample label.
 */
export const READINESS_VIEWS = ["payoff", "domain", "ai", "evidence", "weeks", "roadmap", "timeline"] as const;
export type ReadinessView = (typeof READINESS_VIEWS)[number];

const SampleLabel = ({ text }: { text?: string }) => <span className="eh-sample-label">{text ?? "Sample engagement (fictional)"}</span>;

export function ReadinessEmbed({ view, domain, question }: { view: string; domain?: string | null; question?: string | null }) {
  const c = getEhds();
  const refs = excerptMap(c);
  const r = demoResults(c);
  const { model, plan, demo } = c;
  const groupOf = new Map(model.domains.map((d) => [d.id, d.group]));
  const refLabel = (id: string) => (refs[id] ? `${refs[id].source === "aiact" ? "AI Act " : ""}${refs[id].ref}` : id);
  const level = (n: number | null) => (n === null ? "·" : `${n} ${model.maturity.find((m) => m.level === n)?.name ?? ""}`);

  if (view === "payoff") {
    const ehdsGaps = r.gaps.filter((g) => groupOf.get(g.domainId) === "ehds");
    const now = ehdsGaps.filter((g) => g.horizon === "now");
    const today = new Date().toISOString().slice(0, 10);
    const next = c.programme.timeline.find((m) => m.date > today && !m.ai);
    return (
      <div className="ehe ehe-payoff" data-testid="readiness-payoff">
        <div>
          <div className="ehe-head">
            <span className="embed-title">{demo.account}</span>
            <SampleLabel />
          </div>
          <ReadinessProfile domains={r.domains.filter((d) => d.group === "ehds")} label="EHDS readiness by domain: expert score against the agreed target" showSelf={false} />
        </div>
        <aside className="ehe-side">
          <p className="ehe-big">
            {r.ehdsScore?.toFixed(1)}
            <span> of 5</span>
          </p>
          <p className="ehe-cap">EHDS readiness, average across {r.domains.filter((d) => d.group === "ehds").length} domains</p>
          <p className="ehe-cap">
            <strong>{ehdsGaps.length}</strong> recommendations: <strong>{now.length}</strong> to start now
          </p>
          {next && (
            <p className="ehe-cap">
              Next milestone: <strong>{fmtDate(next.date)}</strong>
            </p>
          )}
          <h4>Start now</h4>
          <ol>
            {now.slice(0, 3).map((g) => (
              <li key={g.questionId}>
                <strong>{g.domainName}.</strong> {g.recommendation}
              </li>
            ))}
          </ol>
        </aside>
      </div>
    );
  }

  if (view === "domain") {
    const d = model.domains.find((x) => x.id === domain) ?? model.domains[0];
    const res = r.domains.find((x) => x.id === d.id)!;
    const summary = demo.domain_notes[d.id]?.client_summary;
    const cited = [...new Set([...d.refs, ...d.questions.flatMap((q) => q.refs ?? [])])];
    return (
      <div className="ehe ehe-domain" data-testid="readiness-domain">
        <div className="ehe-head">
          <span className="embed-title">
            {d.name}: {res.score?.toFixed(1)} against a target of {res.target}
          </span>
          <SampleLabel />
        </div>
        {summary && <p className="ehe-summary">{summary}</p>}
        <table className="ehe-table">
          <thead>
            <tr>
              <th scope="col">What we assess</th>
              <th scope="col">Evidence seen (fictional)</th>
              <th scope="col">Expert score</th>
            </tr>
          </thead>
          <tbody>
            {d.questions.map((q) => (
              <tr key={q.id}>
                <td>
                  {q.text}
                  {q.refs?.length ? <span className="ehe-refs"> {q.refs.map(refLabel).join("; ")}</span> : null}
                </td>
                <td>{demo.answers[q.id]?.evidence}</td>
                <td className={`ehe-level ehe-l${demo.answers[q.id]?.maturity ?? 0}`}>{level(demo.answers[q.id]?.maturity ?? null)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="ehe-foot">Cited: {cited.map(refLabel).join(" · ")}. Full text in the hub.</p>
      </div>
    );
  }

  if (view === "ai") {
    const aiGaps = r.gaps.filter((g) => groupOf.get(g.domainId) === "ai");
    const aiRefs = [...new Set(model.domains.filter((d) => d.group === "ai").flatMap((d) => [...d.refs, ...d.questions.flatMap((q) => q.refs ?? [])]))].filter((x) => refs[x]?.source === "aiact");
    return (
      <div className="ehe ehe-payoff" data-testid="readiness-ai">
        <div>
          <div className="ehe-head">
            <span className="embed-title">AI readiness (complimentary): {r.aiScore?.toFixed(1)} of 5</span>
            <SampleLabel />
          </div>
          <ReadinessProfile domains={r.domains.filter((d) => d.group === "ai")} label="AI readiness by domain: expert score against the agreed target" showSelf={false} />
          <ul className="ehe-findings">
            {r.domains
              .filter((d) => d.group === "ai")
              .map((d) => (
                <li key={d.id}>
                  <strong>{d.name}.</strong> {demo.domain_notes[d.id]?.client_summary}
                </li>
              ))}
          </ul>
        </div>
        <aside className="ehe-side">
          <h4>First AI recommendations</h4>
          <ol>
            {aiGaps.slice(0, 4).map((g) => (
              <li key={g.questionId}>
                {g.recommendation}
                {g.refs.length > 0 && <span className="ehe-refs"> {g.refs.map(refLabel).join("; ")}</span>}
              </li>
            ))}
          </ol>
          {aiRefs.length > 0 && <p className="ehe-foot">AI Act references: {aiRefs.map(refLabel).join(" · ")}</p>}
        </aside>
      </div>
    );
  }

  if (view === "evidence") {
    const q = allQuestions(model).find((x) => x.id === question) ?? allQuestions(model).find((x) => x.id === "prv-optout")!;
    const a = demo.answers[q.id];
    const roleLabel = new Map(model.respondent_roles.map((x) => [x.id, x.label]));
    const scaleLabel = new Map(model.pre_scale.map((x) => [x.id, x.label]));
    const said = demo.pre_responses.filter((p) => p.answers[q.id]);
    const ref = (q.refs ?? [])[0];
    return (
      <div className="ehe ehe-evidence" data-testid="readiness-evidence">
        <div className="ehe-head">
          <span className="embed-title">{q.text}</span>
          <SampleLabel />
        </div>
        <div className="ehe-cols">
          <section>
            <h4>1. Client staff said (pre-assessment)</h4>
            <ul className="ehe-said">
              {said.map((p, i) => (
                <li key={i}>
                  <span>{roleLabel.get(p.role)}</span>
                  <strong>{scaleLabel.get(p.answers[q.id])}</strong>
                </li>
              ))}
            </ul>
            <p className="ehe-foot">Roles only, no names. Shown next to the expert score, never mixed in.</p>
          </section>
          <section>
            <h4>2. Experts looked for</h4>
            <p>{q.evidence}</p>
            <h4>and found (fictional)</h4>
            <p>{a?.evidence}</p>
            <p className={`ehe-level ehe-l${a?.maturity ?? 0}`}>
              Expert score: {level(a?.maturity ?? null)} · validated
            </p>
          </section>
          <section>
            <h4>3. What the regulation says</h4>
            {ref && refs[ref] ? (
              <>
                <p className="ehe-refname">
                  {refLabel(ref)}: {refs[ref].title}
                </p>
                <blockquote>{refs[ref].text}</blockquote>
                <p className="ehe-foot">Verbatim, {c.regulation.sources.find((s) => s.id === refs[ref].source)?.oj ?? ""}</p>
              </>
            ) : (
              <p className="muted">No article cited for this question.</p>
            )}
          </section>
        </div>
        <p className="ehe-rec">
          <strong>Recommendation:</strong> {q.recommendation}
        </p>
      </div>
    );
  }

  if (view === "weeks") {
    return (
      <div className="ehe ehe-weeks" data-testid="readiness-weeks">
        <ol>
          {plan.weeks.map((w) => {
            const ai = w.activities.filter((x) => x.ai);
            return (
              <li key={w.week}>
                <span className="ehe-wk">Week {w.week}</span>
                <strong>{w.title}</strong>
                <span className="ehe-goal">{w.goal}</span>
                <span className="ehe-deliv">
                  <b>Delivers:</b> {w.deliverables.join(", ")}
                </span>
                {ai.map((x) => (
                  <span key={x.id} className="ehe-ai">
                    {x.title}
                  </span>
                ))}
              </li>
            );
          })}
        </ol>
        <p className="ehe-foot">BC Platforms experts work with the client team throughout. The AI readiness assessment is complimentary.</p>
      </div>
    );
  }

  if (view === "roadmap") {
    const g = domain === "ai" ? "ai" : "ehds";
    return (
      <div className="ehe ehe-roadmap" data-testid="readiness-roadmap">
        <div className="ehe-head">
          <span className="embed-title">{g === "ai" ? "AI recommendations" : "Phased EHDS roadmap"}</span>
          <SampleLabel />
        </div>
        <RoadmapBoard items={r.gaps.filter((x) => groupOf.get(x.domainId) === g)} model={model} refs={refs} limit={2} />
      </div>
    );
  }

  if (view === "timeline") {
    return (
      <div className="ehe ehe-timeline" data-testid="readiness-timeline">
        <ol>
          {c.programme.timeline.map((m, i) => (
            <li key={i} className={m.ai ? "ehe-ai" : ""}>
              <span className="ehe-date">{fmtDate(m.date)}</span>
              <span>{m.label}</span>
              <span className="ehe-refs">{m.ref ? refLabel(m.ref) : "bcplatforms.com/ehds-readiness"}</span>
            </li>
          ))}
        </ol>
        <p className="ehe-foot">Dates as set out in the cited articles. Implementing acts, guidance and national law will add detail.</p>
      </div>
    );
  }

  return <p className="issue-error">Unknown readiness view.</p>;
}
