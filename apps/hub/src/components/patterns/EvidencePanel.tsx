"use client";

import { Funnel } from "@/components/charts/Funnel";
import { SurvivalCurves } from "@/components/charts/SurvivalCurves";
import { SyntheticLabel } from "@/components/charts/common";
import { Fragment } from "react";
import type { Evidence, EvidenceSite } from "@/lib/evidence";
import type { PatternView } from "@/lib/patterns";

export type Phase = "inside" | "out" | "back" | null;
type Mode = "pooled" | "code";

const pct = (v: number) => `${Math.round(v * 100)}%`;
const or = (v: number) => (Number.isFinite(v) ? v.toFixed(2) : "–");

/** Which synthetic sites stand behind the diagram's data holders in each pattern. */
export function nodeSites(pattern: PatternView, ev: Evidence): (EvidenceSite | null)[] {
  if (pattern.id === "federated-query") return [ev.sites[0] ?? null, ev.sites[1] ?? null, ev.small ? null : ev.sites[2] ?? null];
  return pattern.nodes.map((_, i) => ev.sites[i] ?? null);
}

/**
 * The in-depth evidence view for one pattern: what sits inside each data holder, what travels
 * out, what comes back (computed from the synthetic extract), and the evidence it supports.
 */
export function EvidencePanel({
  pattern,
  ev,
  modes,
  phase,
  compact = false,
}: {
  pattern: PatternView;
  ev: Evidence;
  modes: Mode[];
  phase: Phase;
  compact?: boolean;
}) {
  const sites = nodeSites(pattern, ev);
  const analysis = pattern.id === "federated-tre" ? ev.sites.slice(0, 4) : ev.sites.slice(0, 3);
  const cls = (p: Phase) => `ev-section card ${phase === p ? "ev-active" : ""}`;

  if (compact) {
    // Slide: what travels out (short) and what comes back.
    return (
      <div className="ev ev-compact" data-testid="evidence-panel">
        <section className={cls("out")}>
          <h3>What travels out</h3>
          {pattern.id !== "federated-tre" && <p>{pattern.travels}</p>}
          {pattern.id === "federated-tre" ? (
            <HybridOut pattern={pattern} ev={ev} modes={modes} step={-1} compact />
          ) : (
            <TravelsOut pattern={pattern} ev={ev} compact />
          )}
        </section>
        <section className={cls("back")}>
          <div className="chart-head">
            <h3>What comes back</h3>
            <SyntheticLabel />
          </div>
          {pattern.id === "federated-tre" ? (
            <HybridBack pattern={pattern} ev={ev} modes={modes} step={-1} chartH={150} compact />
          ) : (
            <ComesBack pattern={pattern} ev={ev} sites={sites} analysis={analysis} modes={modes} compact />
          )}
          <p className="small muted">Sites are synthetic, not the partner network.</p>
        </section>
      </div>
    );
  }

  return (
    <div className="ev" data-testid="evidence-panel">
      <div className="chart-head">
        <h2>Evidence: what is analysed and what comes back</h2>
        <SyntheticLabel />
      </div>
      <p className="muted">
        Question on synthetic data: {ev.question.join(" · ")}. {ev.totalSites} synthetic sites match; the
        diagram&apos;s data holders are the largest of them. Sites are synthetic, not the partner network.
      </p>

      <div className="ev-grid">
        <section className={cls("inside")} data-testid="ev-inside">
          <h3>
            <span className="ev-n">1</span> Inside each data holder
          </h3>
          <p className="small muted">
            Synthetic hospital-style records in OMOP tables, for everyone with a record at the synthetic site. The analysis runs on this data where
            it sits{pattern.steps.some((s) => s.send === "data") ? ", or on records pooled in the TRE where the rules permit" : ""}.
          </p>
          <Inventory sites={analysis} />
          {ev.record && <Record ev={ev} pattern={pattern} modes={modes} />}
        </section>

        <section className={cls("out")} data-testid="ev-out">
          <h3>
            <span className="ev-n">2</span> What travels out
          </h3>
          <p>{pattern.travels}</p>
          <TravelsOut pattern={pattern} ev={ev} />
        </section>

        <section className={`${cls("back")} ev-wide`} data-testid="ev-back">
          <h3>
            <span className="ev-n">3</span> What comes back
          </h3>
          <p>{pattern.returns}</p>
          <ComesBack pattern={pattern} ev={ev} sites={sites} analysis={analysis} modes={modes} />
        </section>

        <section className="ev-section card ev-wide" data-testid="ev-supports">
          <h3>
            <span className="ev-n">4</span> Evidence questions this pattern is typically used for
          </h3>
          <ul className="ev-questions">
            {pattern.evidence.map((e) => (
              <li key={e.question}>
                <span className="tag tag-persona">{e.persona}</span>
                <strong>{e.use}</strong>
                <span>{e.question}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}

/** The four evidence sections as separate panels, for the one-screen layout of the hub page. */
export function evidenceSections({
  pattern,
  ev,
  modes,
  phase,
  step = -1,
  roomy = false,
  short = false,
}: {
  pattern: PatternView;
  ev: Evidence;
  modes: Mode[];
  phase: Phase;
  step?: number;
  /** One panel at a time (carousel): records open, code open, taller charts. */
  roomy?: boolean;
  /** Small windows: no intro sentences, shorter charts. */
  short?: boolean;
}) {
  const hybrid = pattern.id === "federated-tre";
  const sites = nodeSites(pattern, ev);
  const analysis = pattern.id === "federated-tre" ? ev.sites.slice(0, 4) : ev.sites.slice(0, 3);
  const cls = (p: Phase) => `ev-section card wb-panel ${phase === p ? "ev-active" : ""}`;
  // Federated queries: the same data holders as the diagram, including the small site.
  const holders: EvidenceSite[] =
    pattern.id === "federated-query" && ev.small
      ? [
          ...ev.sites.slice(0, 2),
          {
            id: -1,
            name: ev.small.name,
            country: "",
            n: { value: null, display: ev.small.display },
            inventory: ev.small.inventory,
            coverage: null,
            aggregates: { treatments: [], survival: null },
            model: null,
          },
        ]
      : analysis;
  return {
    inside: (
      <section className={cls("inside")} data-testid="ev-inside">
        <h3>
          <span className="ev-n">1</span> Inside each data holder
        </h3>
        <p className="small muted">Synthetic records per site; hover a row for its OMOP table.</p>
        <Inventory sites={holders} dense />
        {ev.record && <Record ev={ev} pattern={pattern} modes={modes} open={roomy} />}
      </section>
    ),
    out: (
      <section className={cls("out")} data-testid="ev-out">
        <h3>
          <span className="ev-n">2</span> What travels out
        </h3>
        {(!hybrid || roomy) && !short && <p className="small">{pattern.travels}</p>}
        {hybrid ? <HybridOut pattern={pattern} ev={ev} modes={modes} step={step} open={roomy} /> : <TravelsOut pattern={pattern} ev={ev} dense open={roomy} />}
      </section>
    ),
    back: (
      <section className={`${cls("back")} ev-back-panel`} data-testid="ev-back">
        <h3>
          <span className="ev-n">3</span> What comes back
        </h3>
        {(!hybrid || roomy) && !short && <p className="small">{pattern.returns}</p>}
        {hybrid ? (
          <HybridBack pattern={pattern} ev={ev} modes={modes} step={step} chartH={roomy ? 210 : short ? 0 : 95} />
        ) : (
          <ComesBack pattern={pattern} ev={ev} sites={sites} analysis={analysis} modes={modes} dense chartHeight={roomy ? 230 : short ? 110 : undefined} />
        )}
      </section>
    ),
    questions: (
      <section className="ev-section card wb-panel" data-testid="ev-supports">
        <h3>
          <span className="ev-n">4</span> Evidence questions this pattern is typically used for
        </h3>
        <ul className="ev-questions ev-questions-dense">
          {pattern.evidence.map((e) => (
            <li key={e.question}>
              <span className="tag tag-persona">{e.persona}</span>
              <strong>{e.use}</strong>
              <span>{e.question}</span>
            </li>
          ))}
        </ul>
      </section>
    ),
  };
}

/** Federated TRE (hybrid): the two routes, by each site's rule, tied to the diagram's step numbers. */
type Lane = { mode: Mode; title: string; members: { label: string; site: EvidenceSite | null }[] };

function hybridLanes(pattern: PatternView, ev: Evidence, modes: Mode[]): Lane[] {
  const sites = nodeSites(pattern, ev);
  const members = (m: Mode) =>
    pattern.nodes.map((nd, i) => ({ label: nd.label ?? `Data holder ${i + 1}`, site: sites[i], mode: modes[i] })).filter((x) => x.mode === m);
  return [
    { mode: "pooled", title: "Sites that pool data", members: members("pooled") },
    { mode: "code", title: "Sites that keep data in place", members: members("code") },
  ];
}

/** 1-based step numbers of the hybrid pattern, read from its steps so they match the diagram. */
function hybridSteps(pattern: PatternView) {
  const at = (f: (s: PatternView["steps"][number]) => boolean) => pattern.steps.findIndex(f);
  return {
    pool: at((s) => s.send === "data"),
    code: at((s) => s.send === "code"),
    local: at((s) => Boolean(s.local)),
    results: at((s) => s.send === "results"),
    combine: at((s) => Boolean(s.hub)),
    export: at((s) => Boolean(s.export)),
  };
}

function StepTag({ i }: { i: number }) {
  return <span className="ev-step">Step {i + 1}</span>;
}

function LaneMembers({ lane }: { lane: Lane }) {
  if (!lane.members.length) return <span className="muted">none. Switch a rule in the diagram.</span>;
  return (
    <>
      {lane.members.map((m) => (
        <span key={m.label} className="tag" title={m.site ? `${m.label}: ${m.site.name}` : m.label}>
          {m.site ? m.site.name.replace("Synthetic site ", "") : m.label}
        </span>
      ))}
    </>
  );
}

function HybridOut({
  pattern,
  ev,
  modes,
  step,
  compact = false,
  open = false,
}: {
  pattern: PatternView;
  ev: Evidence;
  modes: Mode[];
  step: number;
  compact?: boolean;
  open?: boolean;
}) {
  const st = hybridSteps(pattern);
  const [pool, code] = hybridLanes(pattern, ev, modes);
  const row = (i: number, label: string, text: React.ReactNode) => (
    <div className={`ev-lane-row ${step === i ? "ev-row-active" : ""}`}>
      <StepTag i={i} />
      <span>
        <strong>{label}</strong> {text}
      </span>
    </div>
  );
  return (
    <div className="ev-lanes" data-testid="ev-hybrid-out">
      <div className="ev-lane ev-lane-pooled">
        <p className="ev-lane-head">
          <strong>{pool.title}</strong> <LaneMembers lane={pool} />
        </p>
        <div className="ev-lane-row">
          <span className="ev-step ev-step-muted">Before</span>
          <span>
            <strong>Receive</strong> a request for the agreed variables.
          </span>
        </div>
        {row(st.pool, "Send", "their matching patient-level records to the TRE.")}
      </div>
      <div className="ev-lane ev-lane-code">
        <p className="ev-lane-head">
          <strong>{code.title}</strong> <LaneMembers lane={code} />
        </p>
        {row(st.code, "Receive", "the analysis code.")}
        {row(st.local, "Run it", "on their own records.")}
        {row(st.results, "Send", "aggregate tables only to the TRE.")}
      </div>
      {!compact && (
        <details className="ev-code-toggle" open={open}>
          <summary>Cohort definition, pooled variables and analysis code</summary>
          <Definition ev={ev} dense />
          <p className="small">
            <strong>Variables per patient:</strong> {ev.pooled.columns.join(", ")}
          </p>
          <pre className="ev-code">{ANALYSIS_CODE(ev)}</pre>
        </details>
      )}
    </div>
  );
}

function HybridBack({
  pattern,
  ev,
  modes,
  step,
  chartH,
  compact = false,
}: {
  pattern: PatternView;
  ev: Evidence;
  modes: Mode[];
  step: number;
  chartH: number;
  compact?: boolean;
}) {
  const st = hybridSteps(pattern);
  const [pool, code] = hybridLanes(pattern, ev, modes);
  const survival = Boolean(ev.combined.survival);
  const codeSites = code.members.map((m) => m.site).filter((x): x is EvidenceSite => Boolean(x));
  const part = (active: boolean, children: React.ReactNode, testid: string) => (
    <div className={`ev-part ${active ? "ev-row-active" : ""}`} data-testid={testid}>
      {children}
    </div>
  );
  return (
    <div data-testid="ev-hybrid">
      {part(
        step === st.pool,
        <>
          <p className="ev-site-name">
            <StepTag i={st.pool} /> Into the TRE, from {pool.title.toLowerCase()}: patient-level records
          </p>
          {pool.members.length ? (
            <table className="ev-table">
              <tbody>
                {pool.members.map((m) => (
                  <tr key={m.label}>
                    <td>
                      {m.label}
                      {m.site && m.label !== m.site.name && <span className="muted"> ({m.site.name})</span>}
                    </td>
                    <td>{m.site ? `${m.site.n.display} records` : "–"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="small muted">No site pools data under the current rules.</p>
          )}
        </>,
        "ev-hybrid-pooled",
      )}
      {part(
        step === st.results,
        <>
          <p className="ev-site-name">
            <StepTag i={st.results} /> Back from {code.title.toLowerCase()}: aggregate tables only
          </p>
          {codeSites.length ? (
            compact ? (
              <table className="ev-table">
                <tbody>
                  {code.members.map((m) => (
                    <tr key={m.label}>
                      <td>
                        {m.label}
                        {m.site && <span className="muted"> ({m.site.name})</span>}
                      </td>
                      <td>Patients by treatment{survival ? ", life tables" : ""}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <MergedSiteTable sites={codeSites} survival={survival} completeness={false} />
            )
          ) : (
            <p className="small muted">No site keeps its data in place under the current rules.</p>
          )}
        </>,
        "ev-hybrid-aggregates",
      )}
      {!compact &&
        chartH === 0 &&
        part(
          step >= st.combine,
          <>
            <p className="ev-site-name">
              <StepTag i={st.combine} /> Combined in the TRE; only approved aggregate results leave it
            </p>
            <p className="small">
              {ev.combined.survival?.groups.length
                ? ev.combined.survival.groups
                    .map((g) => `${g.label}: ${g.n.toLocaleString("en-GB")} patients, median ${g.medianMonths === null ? "not reached" : `${g.medianMonths} months`}`)
                    .join(" · ")
                : ev.combined.treatments.map((t) => `${t.name}: ${t.n.display}`).join(" · ")}
            </p>
          </>,
          "ev-hybrid-combined",
        )}
      {!compact &&
        chartH > 0 &&
        part(
          step >= st.combine,
          <Combined
            ev={ev}
            height={chartH}
            title={`Steps ${st.combine + 1}-${st.export + 1}: combined in the TRE; approved aggregate results leave it`}
          />,
          "ev-hybrid-combined",
        )}
    </div>
  );
}

/** Federated analysis, dense: one table with what each data holder returns, side by side. */
function MergedSiteTable({ sites, survival, completeness = true }: { sites: EvidenceSite[]; survival: boolean; completeness?: boolean }) {
  const names = [...new Set(sites.flatMap((s) => s.aggregates.treatments.map((t) => t.name)))];
  return (
    <div className="table-scroll">
      <table className="ev-table ev-merged" data-testid="ev-site-aggregates">
        <thead>
          <tr>
            <th scope="col" rowSpan={2}>
              First-line treatment
            </th>
            {sites.map((s) => (
              <th key={s.id} scope="colgroup" colSpan={survival ? 2 : 1} className="ev-group" title={s.name}>
                {s.name.replace("Synthetic site ", "")} · {s.n.display}
              </th>
            ))}
          </tr>
          <tr>
            {sites.map((s) => (
              <Fragment key={s.id}>
                <th scope="col">Patients</th>
                {survival && <th scope="col">Median</th>}
              </Fragment>
            ))}
          </tr>
        </thead>
        <tbody>
          {names.map((name) => (
            <tr key={name}>
              <td>{name}</td>
              {sites.map((s) => {
                const t = s.aggregates.treatments.find((x) => x.name === name);
                const sv = s.aggregates.survival?.find((x) => x.group === name);
                return (
                  <Fragment key={s.id}>
                    <td>{t?.n.display ?? "–"}</td>
                    {survival && <td>{sv ? sv.median.replace(" months", " mo") : "–"}</td>}
                  </Fragment>
                );
              })}
            </tr>
          ))}
          {completeness && <tr className="muted">
            <td>Labs · genomics data</td>
            {sites.map((s) => {
              const r = (n: string) => s.coverage?.find((c) => c.name === n)?.rate;
              const labs = r("Lab results");
              const gen = r("Genomic profiles");
              return (
                <td key={s.id} colSpan={survival ? 2 : 1}>
                  {labs === undefined ? "–" : `${pct(labs)} · ${pct(gen ?? 0)}`}
                </td>
              );
            })}
          </tr>}
        </tbody>
      </table>
    </div>
  );
}

function Inventory({ sites, dense = false }: { sites: EvidenceSite[]; dense?: boolean }) {
  if (!sites.length) return <p className="small">No synthetic site has enough patients for this question.</p>;
  return (
    <div className="table-scroll">
      <table className="ev-table" data-testid="ev-inventory">
        <thead>
          <tr>
            <th scope="col">{dense ? "Records (OMOP table)" : "OMOP table"}</th>
            {sites.map((s) => (
              <th key={s.id} scope="col" title={s.name}>
                {dense ? s.name.replace("Synthetic site ", "") : s.name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {sites[0].inventory.map((t, i) => (
            <tr key={t.table}>
              <th scope="row" title={`OMOP table: ${t.table}`}>
                {t.label} {!dense && <code>{t.table}</code>}
              </th>
              {sites.map((s) => (
                <td key={s.id}>{s.inventory[i].rows}</td>
              ))}
            </tr>
          ))}
          <tr className="ev-strong">
            <th scope="row">{dense ? "Matching the question" : "Patients matching the question"}</th>
            {sites.map((s) => (
              <td key={s.id}>{s.n.display}</td>
            ))}
          </tr>
        </tbody>
      </table>
    </div>
  );
}

function Record({ ev, pattern, modes, open = true }: { ev: Evidence; pattern: PatternView; modes: Mode[]; open?: boolean }) {
  const r = ev.record!;
  const moves = pattern.steps.some((s) => s.send === "data" && (s.who === "all" || modes[0] === s.who));
  return (
    <details className="ev-record" open={open}>
      <summary>
        One synthetic patient record ({r.id}){" "}
        <span className={moves ? "moved-yes" : "moved-none"}>
          {moves ? "· in this pattern, a record like this moves into the TRE" : "· in this pattern, the record stays at the data holder"}
        </span>
      </summary>
      <dl className="ev-dl">
        {r.summary.map((x) => (
          <div key={x.label}>
            <dt>{x.label}</dt>
            <dd>{x.value}</dd>
          </div>
        ))}
      </dl>
      <table className="ev-table ev-nowrap-first">
        <thead>
          <tr>
            <th scope="col">Date</th>
            <th scope="col">OMOP table</th>
            <th scope="col">Entry</th>
            <th scope="col">Value</th>
          </tr>
        </thead>
        <tbody>
          {r.events.map((e, i) => (
            <tr key={i}>
              <td>{e.date}</td>
              <td>
                <code>{e.table}</code>
              </td>
              <td>{e.what}</td>
              <td>{e.value}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </details>
  );
}

function Definition({ ev, dense = false }: { ev: Evidence; dense?: boolean }) {
  if (dense)
    return (
      <ul className="ev-def-list" data-testid="ev-definition">
        {ev.definition.map((d) => (
          <li key={d.criterion}>
            <strong>{d.criterion}</strong> <span className="muted">· {d.domain}: {d.concept}</span>
          </li>
        ))}
      </ul>
    );
  return (
    <table className="ev-table" data-testid="ev-definition">
      <thead>
        <tr>
          <th scope="col">Criterion</th>
          <th scope="col">OMOP domain</th>
          <th scope="col">Concept</th>
        </tr>
      </thead>
      <tbody>
        {ev.definition.map((d) => (
          <tr key={d.criterion}>
            <td>{d.criterion}</td>
            <td>{d.domain}</td>
            <td>{d.concept}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

const ANALYSIS_CODE = (ev: Evidence) => `# Pseudocode. Runs inside each data holder, on its own OMOP tables.
cohort <- build_cohort(definition)          # the definition on the left
counts <- table(cohort$first_line_treatment)
${ev.combined.survival ? "km     <- survfit(Surv(follow_up_months, died) ~ first_line_treatment, cohort)\n" : ""}completeness <- colMeans(has_data_type(cohort))
return(suppress_small(list(counts${ev.combined.survival ? ", life_table(km)" : ""}, completeness)))
# In this demo: aggregates only; cells under 10 shown as <10.`;

function TravelsOut({
  pattern,
  ev,
  compact = false,
  dense = false,
  open = false,
}: {
  pattern: PatternView;
  ev: Evidence;
  compact?: boolean;
  dense?: boolean;
  open?: boolean;
}) {
  const def = !compact && <Definition ev={ev} dense={dense} />;
  const code = dense ? (
    <details className="ev-code-toggle" open={open}>
      <summary>Analysis code (pseudocode)</summary>
      <pre className="ev-code">{ANALYSIS_CODE(ev)}</pre>
    </details>
  ) : (
    <pre className="ev-code">{ANALYSIS_CODE(ev)}</pre>
  );
  const variables = dense ? (
    <p className="small">
      <strong>Variables per patient:</strong> {ev.pooled.columns.join(", ")}
    </p>
  ) : (
    <p className="chips">
      {ev.pooled.columns.map((c) => (
        <span key={c} className="tag">
          {c}
        </span>
      ))}
    </p>
  );
  switch (pattern.id) {
    case "federated-query":
      return compact ? <p className="small">{ev.question.join(" · ")}</p> : <>{def}</>;
    case "federated-analysis":
      return compact ? (
        <>
          <p className="small">{ev.question.join(" · ")}</p>
          <p className="small">
            The code counts patients by first-line treatment{ev.combined.survival ? ", estimates survival by treatment" : ""} and
            measures data completeness. In this demo, the code returns aggregate tables only.
          </p>
        </>
      ) : (
        <>
          {def}
          {code}
        </>
      );
    case "federated-learning":
      return ev.model ? (
        <dl className="ev-dl ev-dl-wide">
          <div>
            <dt>Model</dt>
            <dd>Logistic regression</dd>
          </div>
          <div>
            <dt>Outcome</dt>
            <dd>{ev.model.outcome}</dd>
          </div>
          <div>
            <dt>Inputs</dt>
            <dd>{ev.model.features.join(", ")}</dd>
          </div>
          <div>
            <dt>Training</dt>
            <dd>Each data holder fits the model on its own records and returns the weights.</dd>
          </div>
        </dl>
      ) : (
        <p className="small muted">Survival is not modelled for this indication in the synthetic data. Choose an oncology indication.</p>
      );
    case "central-tre":
      return (
        <>
          {!dense && <p className="small">Variables pooled for each patient:</p>}
          {dense ? <p className="small muted">The pooled variables are the columns of the table under What comes back.</p> : variables}
          {def}
        </>
      );
    default:
      return (
        <>
          <p className="small">
            <strong>To sites that pool:</strong> a request for these variables.{" "}
            <strong>To sites that keep data in place:</strong> the analysis code.
          </p>
          {variables}
          {!compact && code}
        </>
      );
  }
}

function SiteAggregates({ s, survival }: { s: EvidenceSite; survival: boolean }) {
  return (
    <div className="ev-site" data-testid="ev-site-aggregates">
      <p className="ev-site-name">
        {s.name} <span className="muted">· {s.country} · {s.n.display} patients</span>
      </p>
      <table className="ev-table">
        <thead>
          <tr>
            <th scope="col">First-line treatment</th>
            <th scope="col">Patients</th>
            {survival && <th scope="col">Deaths</th>}
            {survival && <th scope="col">Median survival</th>}
          </tr>
        </thead>
        <tbody>
          {s.aggregates.treatments.map((t) => {
            const sv = s.aggregates.survival?.find((x) => x.group === t.name);
            return (
              <tr key={t.name}>
                <td>{t.name}</td>
                <td>{t.n.display}</td>
                {survival && <td>{sv?.events.display ?? "–"}</td>}
                {survival && <td>{sv?.median ?? "–"}</td>}
              </tr>
            );
          })}
        </tbody>
      </table>
      {survival && (
        <p className="small muted">Also returned: a monthly life table per treatment (patients at risk and deaths, month by month).</p>
      )}
      {s.coverage && (
        <p className="small muted">
          Data completeness: {s.coverage.filter((c) => c.name !== "Diagnoses").map((c) => `${c.name} ${pct(c.rate)}`).join(" · ")}
        </p>
      )}
    </div>
  );
}

function Combined({ ev, title, pooled = false, height = 260 }: { ev: Evidence; title: string; pooled?: boolean; height?: number }) {
  const survival = pooled ? ev.pooledSurvival : ev.combined.survival;
  return (
    <div className="ev-combined">
      <p className="ev-site-name">{title}</p>
      {survival && survival.groups.length > 0 ? (
        <SurvivalCurves result={{ ...ev.result, survival }} height={height} />
      ) : (
        <table className="ev-table">
          <tbody>
            {ev.combined.treatments.map((t) => (
              <tr key={t.name}>
                <td>{t.name}</td>
                <td>{t.n.display}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

function ComesBack({
  pattern,
  ev,
  sites,
  analysis,
  modes,
  compact = false,
  dense = false,
  chartHeight,
}: {
  pattern: PatternView;
  ev: Evidence;
  sites: (EvidenceSite | null)[];
  analysis: EvidenceSite[];
  modes: Mode[];
  compact?: boolean;
  dense?: boolean;
  chartHeight?: number;
}) {
  const chartH = chartHeight ?? (dense ? 150 : 260);
  const survival = Boolean(ev.combined.survival);
  switch (pattern.id) {
    case "federated-query":
      return (
        <div className="ev-two">
          <table className="ev-table" data-testid="ev-counts">
            <thead>
              <tr>
                <th scope="col">Data holder</th>
                <th scope="col">Patients matching the question</th>
              </tr>
            </thead>
            <tbody>
              {sites.map((s, i) => (
                <tr key={i}>
                  <td>{s ? s.name : ev.small?.name}</td>
                  <td>{s ? s.n.display : ev.small?.display}</td>
                </tr>
              ))}
              <tr className="ev-strong">
                <td>All {ev.totalSites} matching synthetic sites</td>
                <td>{ev.result.total.display}</td>
              </tr>
            </tbody>
          </table>
          <div>
            <p className="ev-site-name">Count at each step of the criteria, summed across data holders</p>
            <Funnel result={ev.result} />
          </div>
        </div>
      );

    case "federated-analysis":
      if (dense)
        return (
          <>
            <MergedSiteTable sites={analysis} survival={survival} />
            <Combined
              ev={ev}
              height={chartH}
              title={
                survival
                  ? "Combined in the workspace from each data holder's monthly life tables"
                  : "Combined in the analyst workspace from the returned tables"
              }
            />
          </>
        );
      return (
        <>
          <div className="ev-sites">
            {(compact ? analysis.slice(0, 1) : analysis).map((s) => (
              <SiteAggregates key={s.id} s={s} survival={survival} />
            ))}
          </div>
          {compact && analysis.length > 1 && (
            <p className="small muted">
              Each of the other data holders ({analysis.slice(1).map((s) => s.name.replace("Synthetic site ", "")).join(", ")}) returns the
              same table. The workspace combines them.
            </p>
          )}
          {!compact && <Combined ev={ev} title="Combined in the analyst workspace from the returned life tables" />}
        </>
      );

    case "federated-learning":
      if (!ev.model) return <p className="small muted">Survival is not modelled for this indication in the synthetic data.</p>;
      return (
        <>
          <div className="table-scroll">
            <table className="ev-table" data-testid="ev-model">
              <thead>
                <tr>
                  <th scope="col">Model weights returned (odds ratios)</th>
                  <th scope="col">Patients</th>
                  <th scope="col">Deaths</th>
                  {ev.model.features.map((f) => (
                    <th key={f} scope="col">
                      {f}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {analysis.map((s) => (
                  <tr key={s.id}>
                    <td>{s.name}</td>
                    <td>{s.model?.n.display ?? s.n.display}</td>
                    <td>{s.model?.events.display ?? "–"}</td>
                    {ev.model!.features.map((f, j) => (
                      <td key={f}>{s.model ? or(s.model.oddsRatios[j]) : "too few to train"}</td>
                    ))}
                  </tr>
                ))}
                <tr className="ev-strong">
                  <td>Combined model (weighted average)</td>
                  <td colSpan={2} />
                  {ev.model.federated.map((v, j) => (
                    <td key={j}>{or(v)}</td>
                  ))}
                </tr>
                {!compact && ev.model.pooled.length > 0 && (
                  <tr className="muted">
                    <td>For comparison: the same model fitted on pooled records</td>
                    <td colSpan={2} />
                    {ev.model.pooled.map((v, j) => (
                      <td key={j}>{or(v)}</td>
                    ))}
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <p className="small muted">
            Odds ratios above 1 mean a higher chance of {ev.model.outcome.toLowerCase()}. In this demo, each data holder returns only these numbers:
            patients, deaths and odds ratios. Agreement with the pooled fit on synthetic data does not show agreement on real data.
          </p>
        </>
      );

    case "central-tre":
      return (
        <>
          <p className="ev-site-name">
            Into the TRE: {ev.pooled.perSite.map((s) => `${s.rows.display} records from ${s.name}`).join(", ")}
          </p>
          <div className="table-scroll">
            <table className="ev-table ev-nowrap-first" data-testid="ev-pooled">
              <thead>
                <tr>
                  {ev.pooled.columns.map((c) => (
                    <th key={c} scope="col">
                      {c}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {(compact ? ev.pooled.rows.slice(0, 4) : dense ? ev.pooled.rows.slice(0, 3) : ev.pooled.rows).map((r, i) => (
                  <tr key={i}>
                    {r.map((v, j) => (
                      <td key={j}>{v}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!compact && <Combined ev={ev} pooled height={chartH} title="Out of the TRE, as approved for export: aggregate results" />}
        </>
      );

    default: {
      const rows = pattern.nodes.map((nd, i) => ({ label: nd.label ?? `Data holder ${i + 1}`, site: sites[i], mode: modes[i] }));
      return (
        <>
          <table className="ev-table" data-testid="ev-hybrid">
            <thead>
              <tr>
                <th scope="col">Site</th>
                <th scope="col">Rule</th>
                <th scope="col">What came back</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={i}>
                  <td>
                    {r.label}
                    {r.site && <span className="muted"> ({r.site.name})</span>}
                  </td>
                  <td>{r.mode === "pooled" ? "Pool data" : "Code only"}</td>
                  <td>
                    {!r.site
                      ? "–"
                      : r.mode === "pooled"
                        ? `${r.site.n.display} patient-level records, into the TRE`
                        : `Aggregates: patients by treatment${survival ? ", deaths and median survival" : ""}`}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!compact && <Combined ev={ev} height={chartH} title="One study, combined inside the TRE" />}
        </>
      );
    }
  }
}
