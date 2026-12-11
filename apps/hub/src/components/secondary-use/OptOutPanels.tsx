import type { SecondaryUseContent } from "@demo-hub/content";
import { SyntheticLabel } from "@/components/charts/common";
import { fmtDate } from "@/components/ehds/RoadmapBoard";
import { RegRefs } from "@/components/ehds/RegRef";
import { Gloss, type GlossEntry } from "@/components/primary-use/Gloss";
import type { Excerpt } from "@/lib/ehds";
import { AGE_GROUPS, AGE_GROUP_NAME, type AgeGroup, type DatasetExclusion, type OptOutImpact, type Pattern } from "@/lib/su-optout-model";
import { fmtCount, MIN_GROUP } from "@/lib/su-request-model";

const pct = (v: number, digits = 0) => `${(v * 100).toFixed(digits)}%`;
export const rateLabel = (r: number) => `${Math.round(r * 1000) / 10}%`;

/** The scenario in one line: the pattern and the rate for each age group. */
export function ScenarioLine({ pattern, rate, rates }: { pattern: Pattern; rate: number; rates: Record<AgeGroup, number> }) {
  return (
    <p className="small su-oo-scenario" data-testid="oo-scenario">
      <span className="su-oo-tag">Scenario, not a figure</span> {rateLabel(rate)} across the hospital, {pattern.name.toLowerCase()}. By age at first diagnosis:{" "}
      {AGE_GROUPS.map((g) => `${AGE_GROUP_NAME[g].toLowerCase()} ${rateLabel(rates[g])}`).join(", ")}.
    </p>
  );
}

export function SummaryBox({ summary, compact = false }: { summary: { headline: string; points: string[] }; compact?: boolean }) {
  return (
    <section className={`pu-summary su-oo-summary${compact ? " pu-summary-compact" : ""}`} data-testid="oo-summary" aria-label="What this means">
      <p className="pu-summary-kicker">What this means</p>
      <p className="pu-summary-head">{summary.headline}</p>
      {summary.points.length > 0 && (
        <ul>
          {summary.points.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function CohortNumbers({ x, label }: { x: OptOutImpact; label: string }) {
  return (
    <div className="su-funnel" data-testid="oo-cohort">
      <div>
        <strong>{fmtCount(x.before)}</strong>
        <span className="small">{label}</span>
      </div>
      <span aria-hidden="true">→</span>
      <div className="su-funnel-out">
        <strong>{fmtCount(x.excluded)}</strong>
        <span className="small">left out ({pct(x.cohortRate, 1)} of this cohort)</span>
      </div>
      <span aria-hidden="true">→</span>
      <div>
        <strong>{fmtCount(x.after)}</strong>
        <span className="small">remain</span>
      </div>
    </div>
  );
}

export function SurvivalCompareTable({ x, compact = false }: { x: OptOutImpact; compact?: boolean }) {
  const med = (s: { released: boolean; medianMonths: number | null }) => (!s.released ? "suppressed" : s.medianMonths === null ? "not reached" : String(s.medianMonths));
  const at24 = (s: { released: boolean; s24: number | null }) => (!s.released || s.s24 === null ? "" : pct(s.s24));
  return (
    <div className="table-wrap">
      <table className="data-table su-oo-surv" data-testid="oo-survival">
        <caption className="small muted">
          Kaplan-Meier estimates among patients with mortality data; a group is released only with {MIN_GROUP} or more.
        </caption>
        <thead>
          <tr>
            <th rowSpan={2}>First-line treatment</th>
            <th colSpan={compact ? 2 : 3} className="su-oo-band">
              Before opt-outs
            </th>
            <th colSpan={compact ? 2 : 3} className="su-oo-band">
              After opt-outs
            </th>
          </tr>
          <tr>
            <th className="num">With mortality data</th>
            <th className="num">Median (months)</th>
            {!compact && <th className="num">Alive at 24 months</th>}
            <th className="num">With mortality data</th>
            <th className="num">Median (months)</th>
            {!compact && <th className="num">Alive at 24 months</th>}
          </tr>
        </thead>
        <tbody>
          {x.survival
            .filter((s) => s.before.withMortality > 0)
            .map((s) => (
              <tr key={s.id} className={s.before.released && !s.after.released ? "su-oo-lost" : ""} data-testid={`oo-surv-${s.id}`}>
                <th>{s.name}</th>
                <td className="num">{fmtCount(s.before.withMortality)}</td>
                <td className="num">{med(s.before)}</td>
                {!compact && <td className="num">{at24(s.before)}</td>}
                <td className="num">{fmtCount(s.after.withMortality)}</td>
                <td className="num">{med(s.after)}</td>
                {!compact && <td className="num">{at24(s.after)}</td>}
              </tr>
            ))}
        </tbody>
      </table>
      <p className="small muted">With fewer patients, estimates also move by chance; a change here is not, on its own, a sign of bias.</p>
    </div>
  );
}

export function MixTable({ x }: { x: OptOutImpact }) {
  return (
    <div className="table-wrap">
      <table className="data-table" data-testid="oo-mix">
        <thead>
          <tr>
            <th>Group</th>
            <th className="num">Before</th>
            <th className="num">After</th>
            <th className="num">Change (points)</th>
          </tr>
        </thead>
        {x.composition.map((d) => (
          <tbody key={d.dim}>
            <tr className="su-oo-dim">
              <th colSpan={4}>{d.dim}</th>
            </tr>
            {d.rows.map((r) => (
              <tr key={r.label}>
                <td>{r.label}</td>
                <td className="num">{pct(r.before, 1)}</td>
                <td className="num">{pct(r.after, 1)}</td>
                <td className={`num${Math.abs(r.pp) >= 1 ? " su-gap" : ""}`}>
                  {r.pp > 0 ? "+" : ""}
                  {r.pp.toFixed(1)}
                </td>
              </tr>
            ))}
          </tbody>
        ))}
      </table>
    </div>
  );
}

export function CompletenessTable({ x }: { x: OptOutImpact }) {
  return (
    <table className="data-table" data-testid="oo-completeness">
      <thead>
        <tr>
          <th>Share of patients with</th>
          <th className="num">Before</th>
          <th className="num">After</th>
        </tr>
      </thead>
      <tbody>
        {x.completeness.map((k) => (
          <tr key={k.label}>
            <td>{k.label}</td>
            <td className="num">{pct(k.before, 1)}</td>
            <td className="num">{pct(k.after, 1)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function SweepTable({
  sweep,
  current,
  href,
}: {
  sweep: { rate: number; after: number; excluded: number; released: number; cellsBelowTen: number; maxShiftPp: number }[];
  current: number;
  href?: (rate: number) => string;
}) {
  return (
    <div className="table-wrap">
      <table className="data-table" data-testid="oo-sweep">
        <thead>
          <tr>
            <th>Opt-out rate (scenario)</th>
            <th className="num">Patients left out</th>
            <th className="num">Patients remaining</th>
            <th className="num">Survival groups released</th>
            <th className="num">Cells shown &ldquo;&lt;10&rdquo;</th>
            <th className="num">Largest mix change (points)</th>
          </tr>
        </thead>
        <tbody>
          {sweep.map((s) => (
            <tr key={s.rate} className={s.rate === current ? "su-oo-current" : ""} aria-current={s.rate === current ? "true" : undefined}>
              <td>{href ? <a href={href(s.rate)}>{rateLabel(s.rate)}</a> : rateLabel(s.rate)}</td>
              <td className="num">{fmtCount(s.excluded)}</td>
              <td className="num">{fmtCount(s.after)}</td>
              <td className="num">{s.released}</td>
              <td className="num">{s.cellsBelowTen}</td>
              <td className="num">{s.maxShiftPp.toFixed(1)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function DatasetTable({ rows }: { rows: DatasetExclusion[] }) {
  return (
    <div className="table-wrap">
      <table className="data-table" data-testid="oo-datasets">
        <thead>
          <tr>
            <th>Dataset</th>
            <th className="num">Patients</th>
            <th className="num">Left out</th>
            {AGE_GROUPS.map((g) => (
              <th key={g} className="num">
                {AGE_GROUP_NAME[g]}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((d) => (
            <tr key={d.id} data-testid={`oo-dataset-${d.id}`}>
              <th>{d.name}</th>
              <td className="num">{fmtCount(d.persons)}</td>
              <td className="num">{fmtCount(d.excluded)}</td>
              {d.byGroup.map((g) => (
                <td key={g.group} className="num">
                  {fmtCount(g.excluded)} of {fmtCount(g.persons)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function TimingExample({ c, refs }: { c: SecondaryUseContent; refs: Record<string, Excerpt> }) {
  const t = c.opt_out.timing;
  return (
    <div className="su-oo-timing" data-testid="oo-timing">
      <p className="small muted">{t.person}</p>
      <ol>
        {t.events.map((e) => (
          <li key={e.date + e.text} className={e.included === null ? "su-oo-ev-optout" : e.included ? "su-oo-ev-in" : "su-oo-ev-out"}>
            <span className="su-clock-date">{fmtDate(e.date)}</span>
            <strong>{e.text}</strong>
            {e.included !== null && <span className={e.included ? "su-ok" : "su-gap"}>{e.included ? "Data included" : "Data left out"}</span>}
          </li>
        ))}
      </ol>
      <div className="su-p small">
        {t.note} Illustrative dates. <RegRefs ids={["ehds-a71-3"]} map={refs} />
      </div>
    </div>
  );
}

export function RulesList({ c, refs, g }: { c: SecondaryUseContent; refs: Record<string, Excerpt>; g?: GlossEntry[] }) {
  return (
    <ul className="su-needs-list" data-testid="oo-rules">
      {c.opt_out.rules.map((r) => (
        <li key={r.title}>
          <span>
            <strong>{r.title}.</strong> <Gloss text={r.text} g={g} />
          </span>
          <RegRefs ids={r.refs} map={refs} />
        </li>
      ))}
    </ul>
  );
}

export { SyntheticLabel };

export function Assumptions({ c, refs }: { c: SecondaryUseContent; refs: Record<string, Excerpt> }) {
  return (
    <ul className="small su-oo-assume" data-testid="oo-assumptions">
      {c.opt_out.assumptions.map((a) => (
        <li key={a.text}>
          {a.text} <RegRefs ids={a.refs} map={refs} />
        </li>
      ))}
    </ul>
  );
}
