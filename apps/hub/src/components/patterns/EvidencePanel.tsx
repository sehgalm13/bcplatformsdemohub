"use client";

import { Funnel } from "@/components/charts/Funnel";
import { SurvivalCurves } from "@/components/charts/SurvivalCurves";
import { SyntheticLabel } from "@/components/charts/common";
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
          <p>{pattern.travels}</p>
          <TravelsOut pattern={pattern} ev={ev} compact />
        </section>
        <section className={cls("back")}>
          <div className="chart-head">
            <h3>What comes back</h3>
            <SyntheticLabel />
          </div>
          <ComesBack pattern={pattern} ev={ev} sites={sites} analysis={analysis} modes={modes} compact />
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

function Inventory({ sites }: { sites: EvidenceSite[] }) {
  if (!sites.length) return <p className="small">No synthetic site has enough patients for this question.</p>;
  return (
    <div className="table-scroll">
      <table className="ev-table" data-testid="ev-inventory">
        <thead>
          <tr>
            <th scope="col">OMOP table</th>
            {sites.map((s) => (
              <th key={s.id} scope="col">
                {s.name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {sites[0].inventory.map((t, i) => (
            <tr key={t.table}>
              <th scope="row">
                {t.label} <code>{t.table}</code>
              </th>
              {sites.map((s) => (
                <td key={s.id}>{s.inventory[i].rows}</td>
              ))}
            </tr>
          ))}
          <tr className="ev-strong">
            <th scope="row">Patients matching the question</th>
            {sites.map((s) => (
              <td key={s.id}>{s.n.display}</td>
            ))}
          </tr>
        </tbody>
      </table>
    </div>
  );
}

function Record({ ev, pattern, modes }: { ev: Evidence; pattern: PatternView; modes: Mode[] }) {
  const r = ev.record!;
  const moves = pattern.steps.some((s) => s.send === "data" && (s.who === "all" || modes[0] === s.who));
  return (
    <details className="ev-record" open>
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

function Definition({ ev }: { ev: Evidence }) {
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

function TravelsOut({ pattern, ev, compact = false }: { pattern: PatternView; ev: Evidence; compact?: boolean }) {
  const def = !compact && <Definition ev={ev} />;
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
          <pre className="ev-code">{ANALYSIS_CODE(ev)}</pre>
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
          <p className="small">Variables pooled for each patient:</p>
          <p className="chips">
            {ev.pooled.columns.map((c) => (
              <span key={c} className="tag">
                {c}
              </span>
            ))}
          </p>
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
          <p className="chips">
            {ev.pooled.columns.map((c) => (
              <span key={c} className="tag">
                {c}
              </span>
            ))}
          </p>
          {!compact && <pre className="ev-code">{ANALYSIS_CODE(ev)}</pre>}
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

function Combined({ ev, title, pooled = false }: { ev: Evidence; title: string; pooled?: boolean }) {
  const survival = pooled ? ev.pooledSurvival : ev.combined.survival;
  return (
    <div className="ev-combined">
      <p className="ev-site-name">{title}</p>
      {survival && survival.groups.length > 0 ? (
        <SurvivalCurves result={{ ...ev.result, survival }} height={260} />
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
}: {
  pattern: PatternView;
  ev: Evidence;
  sites: (EvidenceSite | null)[];
  analysis: EvidenceSite[];
  modes: Mode[];
  compact?: boolean;
}) {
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
                {(compact ? ev.pooled.rows.slice(0, 4) : ev.pooled.rows).map((r, i) => (
                  <tr key={i}>
                    {r.map((v, j) => (
                      <td key={j}>{v}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!compact && <Combined ev={ev} pooled title="Out of the TRE, as approved for export: aggregate results" />}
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
          {!compact && <Combined ev={ev} title="One study, combined inside the TRE" />}
        </>
      );
    }
  }
}
