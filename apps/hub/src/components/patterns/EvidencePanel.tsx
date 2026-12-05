"use client";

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
  you = false,
}: {
  pattern: PatternView;
  ev: Evidence;
  modes: Mode[];
  phase: Phase;
  compact?: boolean;
  /** Partner meetings: the first site is shown as "Your hospital" (a synthetic stand-in). */
  you?: boolean;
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
            <ComesBack
            pattern={pattern}
            ev={ev}
            sites={sites}
            analysis={you ? analysis.map((x, i) => (i === 0 ? { ...x, name: `Your hospital (synthetic example ${x.name.replace("Synthetic site ", "")})` } : x)) : analysis}
            modes={modes}
            compact
          />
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

/**
 * For hospital IT (partner meetings, on a slide): the hospital's data once harmonized to OMOP,
 * one patient record, and the code that runs on it. The first site stands in for the hospital.
 */
export function InsideCompact({ ev }: { ev: Evidence }) {
  const site = ev.sites[0];
  if (!site || !ev.record) return <p className="small">No synthetic site has enough patients for this question.</p>;
  return (
    <div className="ev ev-compact ev-inside-compact" data-testid="evidence-inside">
      <section className="ev-section card">
        <div className="chart-head">
          <h3>Your data in OMOP</h3>
          <SyntheticLabel />
        </div>
        <p className="small muted">Synthetic example: {site.name}. It stays on the hospital&apos;s systems.</p>
        <table className="ev-table ev-nowrap-first" data-testid="ev-inventory">
          <thead>
            <tr>
              <th scope="col">OMOP table</th>
              <th scope="col">Records</th>
            </tr>
          </thead>
          <tbody>
            {site.inventory.map((t) => (
              <tr key={t.table}>
                <td>
                  <code>{t.table}</code> <span className="muted">{t.label.toLowerCase()}</span>
                </td>
                <td>{t.rows}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="ev-site-name">One patient&apos;s record ({ev.record.id})</p>
        <table className="ev-table ev-nowrap-first">
          <tbody>
            {ev.record.events.slice(0, 4).map((e, i) => (
              <tr key={i}>
                <td>{e.date}</td>
                <td>
                  <code>{e.table}</code>
                </td>
                <td>
                  {e.what}
                  {e.value && <span className="muted"> · {e.value}</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      <section className="ev-section card">
        <h3>What runs on your systems</h3>
        <p className="small">The analysis code comes to the data, as pseudocode:</p>
        <pre className="ev-code">{CODE_ONLY(ANALYSIS_CODE(ev))}</pre>
        <h3>What leaves your hospital</h3>
        <ul className="ev-leaves small">
          <li>Patients by first-line treatment; counts from 1 to 9 leave as &quot;&lt;10&quot;</li>
          <li>Monthly life tables, only for treatment groups with 10 or more patients with mortality data</li>
          <li>Data completeness: the share of patients with each data type</li>
          <li>No patient-level records</li>
        </ul>
      </section>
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
        <p className="small muted">Synthetic records per site, already harmonized to OMOP inside each data holder; hover a row for its OMOP table.</p>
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
          <HybridBack pattern={pattern} ev={ev} modes={modes} step={step} chartH={roomy ? 210 : short ? 0 : 150} />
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
  const hubs = pattern.steps.map((s, i) => (s.hub ? i : -1)).filter((i) => i >= 0);
  return {
    pool: at((s) => s.send === "data"),
    code: at((s) => s.send === "code"),
    local: at((s) => Boolean(s.local)),
    results: at((s) => s.send === "results"),
    /** The TRE computes the aggregates from pooled records. */
    aggregate: hubs[0] ?? -1,
    /** The TRE combines both routes. */
    combine: hubs.at(-1) ?? -1,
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

/** The aggregate results the study needs from every site, whichever way they are produced. */
function studyAggregates(ev: Evidence) {
  return [
    "Patients by first-line treatment",
    ...(ev.hybridCombined.survival ? ["A monthly life table by treatment (patients at risk, deaths), for the survival curves"] : []),
    "Data completeness by data type",
  ];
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
      <div className="ev-same" data-testid="ev-hybrid-same">
        {compact ? (
          <p>
            <strong>Same for every site:</strong> the question, the variables, the aggregate results.
          </p>
        ) : (
          <>
            <p>
              <strong>The same for every site:</strong> the question, the cohort definition and the variables. The study
              needs these aggregate results from each site:
            </p>
            <ul>
              {studyAggregates(ev).map((a) => (
                <li key={a}>{a}</li>
              ))}
            </ul>
          </>
        )}
      </div>
      {!compact && (
        <p className="ev-lane-intro">
          <strong>Two ways to produce them</strong>
        </p>
      )}
      <div className="ev-lane ev-lane-pooled">
        <p className="ev-lane-head">
          <strong>Route A · {pool.title}</strong> <LaneMembers lane={pool} />
        </p>
        {compact ? (
          <p className="ev-lane-line">
            Records go into the TRE (step {st.pool + 1}); the TRE computes the aggregates (step {st.aggregate + 1}).
          </p>
        ) : (
          <>
            {row(st.pool, "Send", "patient-level records for the agreed variables to the TRE.")}
            {row(st.aggregate, "The TRE computes", "the aggregate results from those records.")}
          </>
        )}
      </div>
      <div className="ev-lane ev-lane-code">
        <p className="ev-lane-head">
          <strong>Route B · {code.title}</strong> <LaneMembers lane={code} />
        </p>
        {compact ? (
          <p className="ev-lane-line">
            The code goes to the site (step {st.code + 1}); the site computes the aggregates (step {st.local + 1}) and sends only
            those (step {st.results + 1}).
          </p>
        ) : (
          <>
            {row(st.code, "Receive", "the analysis code.")}
            {row(st.local, "Compute", "the aggregate results on their own records.")}
            {row(st.results, "Send", "only the aggregate results to the TRE.")}
          </>
        )}
      </div>
      {!compact && (
        <details className="ev-code-toggle" open={open}>
          <summary>Cohort definition, variables and analysis code</summary>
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
  const survival = Boolean(ev.hybridCombined.survival);
  // The largest first-line treatments across these sites, as columns of the results table.
  const top = [...ev.hybridCombined.treatments].sort((a, b) => (b.n.value ?? 0) - (a.n.value ?? 0)).slice(0, compact ? 2 : 3);
  const cell = (site: EvidenceSite, name: string) => {
    const n = site.aggregates.treatments.find((t) => t.name === name)?.n.display ?? "–";
    const sv = site.aggregates.survival?.find((x) => x.group === name);
    return survival && sv ? `${n} · ${sv.median.replace(" months", " mo")}` : n;
  };
  const rows = [
    ...pool.members.map((m) => ({ ...m, route: "A" as const })),
    ...code.members.map((m) => ({ ...m, route: "B" as const })),
  ];
  const active = (route: "A" | "B") =>
    route === "A" ? step === st.pool || step === st.aggregate : step === st.code || step === st.local || step === st.results;
  const combinedTitle = `Step ${st.combine + 1}: combined into one study. Step ${st.export + 1}: only approved aggregate results leave the TRE.`;
  return (
    <div data-testid="ev-hybrid">
      <p className="ev-site-name">The same aggregate results from every site</p>
      <div className="table-scroll">
        <table className="ev-table ev-hy-table" data-testid="ev-hybrid-results">
          <thead>
            <tr>
              <th scope="col">Site</th>
              <th scope="col">How the aggregates were produced</th>
              {top.map((t) => (
                <th key={t.name} scope="col">
                  {t.name}
                  <span className="muted"> ({survival ? "patients · median survival*" : "patients"})</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.label} className={`ev-route-${r.route} ${active(r.route) ? "ev-row-active" : ""}`} data-route={r.route}>
                <td>
                  <span className={`ev-route-tag ev-route-tag-${r.route}`}>{r.route}</span> {r.site ? r.site.name.replace("Synthetic site ", "") : r.label}
                </td>
                <td>
                  {r.route === "A" ? (
                    <>
                      In the TRE, from {r.site?.n.display ?? "–"} pooled records{" "}
                      <span className="ev-step">
                        Steps {st.pool + 1}, {st.aggregate + 1}
                      </span>
                    </>
                  ) : (
                    <>
                      At the site; only these numbers sent{" "}
                      <span className="ev-step">
                        Steps {st.local + 1}-{st.results + 1}
                      </span>
                    </>
                  )}
                </td>
                {top.map((t) => (
                  <td key={t.name}>{r.site ? cell(r.site, t.name) : "–"}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {survival && <p className="small muted ev-footnote">{MEDIAN_NOTE}</p>}
      {!pool.members.length && <p className="small muted">No site pools data under the current rules: route A is empty.</p>}
      {!code.members.length && <p className="small muted">Every site pools data under the current rules: route B is empty.</p>}
      {!compact && (
        <div className={`ev-part ${step >= st.combine ? "ev-row-active" : ""}`} data-testid="ev-hybrid-combined">
          {chartH > 0 && ev.hybridCombined.survival?.groups.length ? (
            <Combined ev={ev} hybrid height={chartH} title={combinedTitle} />
          ) : (
            <>
              <p className="ev-site-name">{combinedTitle}</p>
              <p className="small">
                {ev.hybridCombined.survival?.groups.length
                  ? ev.hybridCombined.survival.groups
                      .map((g) => `${g.label}: ${g.n.toLocaleString("en-GB")} patients, median ${g.medianMonths === null ? "not reached" : `${g.medianMonths} months`}`)
                      .join(" · ")
                  : ev.hybridCombined.treatments.map((t) => `${t.name}: ${t.n.display}`).join(" · ")}
              </p>
            </>
          )}
        </div>
      )}
    </div>
  );
}

const MEDIAN_NOTE =
  "* Kaplan-Meier median survival, estimated from patients with linked mortality data; withheld when a group has fewer than 10 such patients.";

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
                {survival && <th scope="col" title={MEDIAN_NOTE}>Median survival*</th>}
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
      {survival && <p className="small muted ev-footnote">{MEDIAN_NOTE}</p>}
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

/** The pseudocode without its comments, for narrow panels. */
const CODE_ONLY = (code: string) =>
  code
    .split("\n")
    .filter((l) => !l.startsWith("#"))
    .map((l) => l.replace(/\s+#.*$/, ""))
    .join("\n");

const ANALYSIS_CODE = (ev: Evidence) => `# Pseudocode of the analysis sent to each data holder. It runs on the
# data holder's own OMOP tables; only the released tables leave the site.
cohort <- build_cohort(cdm, definition)          # the cohort definition above
counts <- count(cohort, first_line_treatment)    # patients by first-line treatment
known  <- filter(cohort, mortality_follow_up)    # patients whose vital status is known
life   <- monthly_life_table(known,              # per treatment, months 0 to 59:
            time  = months_from_diagnosis,       #   patients at risk, deaths
            event = died,
            by    = first_line_treatment)
compl  <- completeness(cohort, data_types)       # share of patients with each data type
release(suppress_under(counts, 10),              # counts 1 to 9 become "<10"
        groups_with_at_least(life, 10),          # life tables of groups with 10+ patients
        compl)
`;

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
            <dt>Patients</dt>
            <dd>
              Those whose outcome at {ev.model.months} months is known: died within {ev.model.months} months, or followed for at least{" "}
              {ev.model.months} months
            </dd>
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

function Combined({
  ev,
  title,
  pooled = false,
  hybrid = false,
  height = 260,
}: {
  ev: Evidence;
  title: string;
  pooled?: boolean;
  hybrid?: boolean;
  height?: number;
}) {
  const survival = pooled ? ev.pooledSurvival : hybrid ? ev.hybridCombined.survival : ev.combined.survival;
  const note = pooled
    ? "n: pooled patients with mortality follow-up."
    : "n: patients with mortality follow-up, from the life tables the data holders released.";
  return (
    <div className="ev-combined">
      <p className="ev-site-name">{title}</p>
      {survival && survival.groups.length > 0 && <p className="small muted ev-n-note">{note}</p>}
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
    case "federated-query": {
      const fq = ev.federatedQuery;
      const last = fq.steps.at(-1)!;
      const released = (st: { released: number; small: number }) =>
        `${st.released.toLocaleString("en-GB")}${st.small ? ` + ${st.small} site${st.small === 1 ? "" : "s"} with <10` : ""}`;
      return (
        <div className="ev-two">
          <table className="ev-table" data-testid="ev-counts">
            <thead>
              <tr>
                <th scope="col">Data holder</th>
                <th scope="col">Count returned</th>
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
                <td>All {last.sites} synthetic data holders with matching patients</td>
                <td>{released(last)}</td>
              </tr>
            </tbody>
          </table>
          {!compact && (
            <div>
              <p className="ev-site-name">Count at each step of the criteria, as the portal adds them up</p>
              <table className="ev-table" data-testid="ev-fq-steps">
                <thead>
                  <tr>
                    <th scope="col">Step</th>
                    <th scope="col">Sum of released counts</th>
                    <th scope="col">Sites with &lt;10</th>
                  </tr>
                </thead>
                <tbody>
                  {fq.steps.map((st) => (
                    <tr key={st.label}>
                      <td>{st.label}</td>
                      <td>{st.released.toLocaleString("en-GB")}</td>
                      <td>{st.small}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="small muted">
                Each data holder reports counts from 1 to 9 as &quot;&lt;10&quot; before they leave, so the portal adds up released counts only.
              </p>
            </div>
          )}
        </div>
      );
    }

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
                  <th scope="col">Data holder (odds ratios returned)</th>
                  <th scope="col">Patients in the model</th>
                  <th scope="col">Deaths within {`${ev.model.months} months`}</th>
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
            The model uses patients whose outcome at {`${ev.model.months} months`} is known: they died within {`${ev.model.months} months`}, or were followed for
            at least {`${ev.model.months} months`}. Odds ratios above 1 mean a higher chance of {ev.model.outcome.toLowerCase()}. The combined model
            averages each data holder&apos;s log odds ratios, weighted by patients in the model. In this demo, each data holder returns
            only these numbers. Agreement with the pooled fit on synthetic data does not show agreement on real data.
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
