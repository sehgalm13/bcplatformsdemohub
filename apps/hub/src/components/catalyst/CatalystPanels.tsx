import Link from "next/link";
import { Funnel } from "@/components/charts/Funnel";
import { SyntheticLabel } from "@/components/charts/common";

/** Local copy: common.tsx is a client module, so its helpers cannot run on the server. */
const pct = (v: number, digits = 0) => `${(v * 100).toFixed(digits)}%`;
import type { BiomarkerView, Composition, Icd10Row } from "@/lib/catalyst";
import type { PromptReading } from "@/lib/catalyst-prompt";
import { cohortSummary } from "@/lib/catalyst-summary";
import { toSearchParams, type SimulatorRequestInput } from "@/lib/simulator-query";
import { CopySummary } from "./CopySummary";

/** Horizontal bars for one segmentation, values printed on every bar (no hover needed). */
export function SegmentBars({ comp, compact = false }: { comp: Composition; compact?: boolean }) {
  const max = Math.max(1, ...comp.segments.map((s) => s.n.value ?? 0));
  const total = comp.result.total.value;
  return (
    <figure className={`ct-bars ${compact ? "ct-bars-compact" : ""}`} data-testid="catalyst-segments">
      <figcaption className="ct-fig-head">
        <span>
          {comp.result.total.display} patients by {/^[A-Z][a-z]/.test(comp.dimLabel) ? comp.dimLabel.charAt(0).toLowerCase() + comp.dimLabel.slice(1) : comp.dimLabel}
        </span>
        <SyntheticLabel />
      </figcaption>
      <table>
        <tbody>
          {comp.segments.map((s) => (
            <tr key={s.key}>
              <th scope="row">{s.label}</th>
              <td className="ct-bar-cell">
                <span className="ct-bar" style={{ width: `${((s.n.value ?? 0) / max) * 100}%` }} aria-hidden="true" />
              </td>
              <td className="ct-bar-val">
                {s.n.display}
                {total && s.n.value ? <span className="muted"> · {pct(s.n.value / total)}</span> : null}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}

export function Summary({ comp, input }: { comp: Composition; input: SimulatorRequestInput }) {
  const lines = cohortSummary({
    indication: comp.result.indication.name,
    criteria: comp.result.criteria,
    total: comp.result.total,
    segments: { dimLabel: comp.dimLabel, rows: comp.segments },
    countries: comp.result.byCountry.map((c) => ({ name: c.name, n: c.count })),
  });
  const q = toSearchParams(input);
  return (
    <section className="ct-summary" data-testid="catalyst-summary">
      <div className="ct-fig-head">
        <h3>Summary to share</h3>
        <CopySummary text={lines.join("\n")} />
      </div>
      <ul>
        {lines.map((l) => (
          <li key={l}>{l}</li>
        ))}
      </ul>
      <p className="small muted">Written from the numbers by a fixed template, not by AI.</p>
      <h3>Where to go next</h3>
      <ul className="ct-next">
        <li>
          <Link href={`/simulator?${q}`}>Map, survival and data completeness for this cohort (simulator) →</Link>
        </li>
        <li>
          <Link href={`/patterns?indication=${input.indication}&pattern=federated-analysis`}>Deeper evidence without moving the data (data access patterns) →</Link>
        </li>
        <li>
          <Link href={`/requests/new?indication=${input.indication}`}>Request a storyline for a feasibility study →</Link>
        </li>
      </ul>
    </section>
  );
}

/** Catalyst 360 (illustrative): the question as read, then the answer from the synthetic data. */
export function PromptAnswer({ reading, prompt, comp, input, compact = false }: { reading: PromptReading; prompt: string; comp: Composition | null; input: SimulatorRequestInput | null; compact?: boolean }) {
  const parts: React.ReactNode[] = [];
  let at = 0;
  for (const m of reading.matches) {
    parts.push(prompt.slice(at, m.start));
    parts.push(
      <mark key={m.start} className={`ct-mark ct-chip-${m.kind}`} title={m.meaning}>
        {m.text}
      </mark>,
    );
    at = m.start + m.text.length;
  }
  parts.push(prompt.slice(at));
  if (!comp || !input) return <p className="issue-error">{reading.problem}</p>;
  const composerHref = `/catalyst?tool=composer&segment=${comp.dim}&${toSearchParams(input)}`;
  return (
    <div className={`ct-answer ${compact ? "ct-answer-compact" : ""}`} data-testid="catalyst-answer">
      <div className="ct-answer-q">
        <span className="small muted">Question</span>
        <p className="ct-question">{parts}</p>
        <p className="ct-reading">
          {reading.matches.map((m) => (
            <span key={`${m.start}-${m.kind}`} className={`ct-chip ct-chip-${m.kind}`}>
              {m.meaning}
            </span>
          ))}
        </p>
      </div>
      <div className="ct-answer-grid">
        <div className="ct-hero">
          <SyntheticLabel />
          <strong data-testid="catalyst-total">{comp.result.total.display}</strong>
          <span>synthetic patients match</span>
          {!compact && (
            <Link className="btn secondary" href={composerHref}>
              Refine in Cohort Composer →
            </Link>
          )}
        </div>
        <SegmentBars comp={comp} compact={compact} />
      </div>
    </div>
  );
}

export function ComposerResult({ comp, input, compact = false }: { comp: Composition; input: SimulatorRequestInput; compact?: boolean }) {
  return (
    <div className={`ct-compose ${compact ? "ct-compose-compact" : ""}`} data-testid="catalyst-composer">
      <div className="ct-funnel">
        <Funnel result={comp.result} />
      </div>
      <SegmentBars comp={comp} compact={compact} />
      {!compact && <Summary comp={comp} input={input} />}
    </div>
  );
}

/** Biomarker view: testing, results and first-line treatment by result, from patient data only. */
export function BiomarkerPanel({ view, compact = false }: { view: BiomarkerView; compact?: boolean }) {
  return (
    <div className={`ct-bm ${compact ? "ct-bm-compact" : ""}`} data-testid="catalyst-biomarkers">
      {view.biomarkers.map((b) => (
        <section key={b.id} className="ct-bm-card">
          <header className="ct-fig-head">
            <h3>{b.name}</h3>
            <SyntheticLabel />
          </header>
          <p className="ct-bm-overall">
            <span>
              <strong>{b.overall.tested === null ? "·" : pct(b.overall.tested)}</strong> tested
            </span>
            <span>
              <strong>{b.overall.positive === null ? "·" : pct(b.overall.positive)}</strong> {b.positiveLabel}, among tested
            </span>
            {!compact && <span className="muted">{b.overall.n.display} patients</span>}
          </p>
          <table className="ev-table ct-bm-table">
            <thead>
              <tr>
                <th scope="col">Country</th>
                {!compact && <th scope="col">Patients</th>}
                <th scope="col">Tested</th>
                <th scope="col">{b.positiveLabel.charAt(0).toUpperCase() + b.positiveLabel.slice(1)}, among tested</th>
              </tr>
            </thead>
            <tbody>
              {b.rows.map((r) => (
                <tr key={r.code}>
                  <td>{r.country}</td>
                  {!compact && <td>{r.n.display}</td>}
                  <td>
                    <Rate v={r.tested} />
                  </td>
                  <td>
                    <Rate v={r.positive} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!compact && (
            <>
              <h4>First-line treatment by result</h4>
              {b.treatments.map((g) => (
                <div key={g.result} className="ct-stack-row">
                  <span className="ct-stack-label">
                    {g.result} <span className="muted">({g.n.display})</span>
                  </span>
                  {g.shares ? (
                    <span className="ct-stack" role="img" aria-label={g.shares.map((s) => `${s.name} ${pct(s.share)}`).join(", ")}>
                      {g.shares.map((s, k) => (
                        <span key={s.name} style={{ width: `${s.share * 100}%`, background: `var(--bc-chart-series-${(k % 7) + 1})` }} title={`${s.name}: ${pct(s.share)}`}>
                          {s.share >= 0.12 ? `${s.name} ${pct(s.share)}` : ""}
                        </span>
                      ))}
                    </span>
                  ) : (
                    <span className="small muted">Too few patients to show</span>
                  )}
                </div>
              ))}
            </>
          )}
        </section>
      ))}
    </div>
  );
}

function Rate({ v }: { v: number | null }) {
  if (v === null) return <span className="muted">·</span>;
  return (
    <span className="ct-rate">
      <span className="ct-rate-bar" aria-hidden="true">
        <span style={{ width: `${Math.round(v * 100)}%` }} />
      </span>
      {pct(v)}
    </span>
  );
}

/** ICD-10 Explorer: patients by ICD-10 category and country, and the synthetic sites behind them. */
export function Icd10Panel({ data, compact = false }: { data: { countries: { code: string; name: string }[]; rows: Icd10Row[] }; compact?: boolean }) {
  const rows = compact ? data.rows.slice(0, 7) : data.rows;
  return (
    <div className="ct-icd" data-testid="catalyst-icd10">
      <div className="ct-fig-head">
        <span className="small muted">Patients by ICD-10 category and country. In each row, darker cells hold more of that disease&apos;s patients. Sites are synthetic, not the partner network.</span>
        <SyntheticLabel />
      </div>
      <div className="ct-scroll">
        <table className="ev-table ct-icd-table">
          <thead>
            <tr>
              <th scope="col">ICD-10</th>
              <th scope="col">Disease</th>
              <th scope="col">Patients</th>
              {data.countries.map((c) => (
                <th key={c.code} scope="col" title={c.name}>
                  {c.code}
                </th>
              ))}
              <th scope="col">Sites with 10+</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const max = Math.max(1, ...Object.values(r.byCountry).map((c) => c.value ?? 0));
              return (
              <tr key={r.id}>
                <td>
                  <code>{r.codes}</code>
                </td>
                <td>
                  {compact ? (
                    r.name
                  ) : (
                    <details>
                      <summary>{r.name}</summary>
                      <ol className="ct-sites">
                        {r.topSites.map((s) => (
                          <li key={s.name}>
                            {s.name} <span className="muted">· {s.n.display}</span>
                          </li>
                        ))}
                      </ol>
                      <Link href={`/catalyst?tool=composer&indication=${r.id}`}>Compose a cohort →</Link>
                    </details>
                  )}
                </td>
                <td>{r.total.display}</td>
                {data.countries.map((c) => {
                  const n = r.byCountry[c.code];
                  const v = n.value ?? 0;
                  // The validated sequential ramp from tokens.json, in seven steps.
                  const level = v ? Math.min(7, Math.max(1, Math.ceil((v / max) * 7))) : 0;
                  return (
                    <td
                      key={c.code}
                      className="ct-heat"
                      style={{ background: level ? `var(--bc-chart-seq-${level}00)` : undefined, color: level >= 5 ? "var(--bc-chart-on-fill-light)" : undefined }}
                    >
                      {n.display}
                    </td>
                  );
                })}
                <td>{r.sites}</td>
              </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {!compact && (
        <p className="small muted">
          The ICD-10 category is the one the synthetic diagnosis corresponds to. Totals add up released counts only; countries with fewer than 10 patients
          show &lt;10.
        </p>
      )}
    </div>
  );
}
