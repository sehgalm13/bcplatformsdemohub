import Link from "next/link";
import { RegRefs } from "@/components/ehds/RegRef";
import { NotesToggle } from "@/components/secondary-use/NotesToggle";
import {
  Assumptions,
  CohortNumbers,
  CompletenessTable,
  DatasetTable,
  MixTable,
  rateLabel,
  RulesList,
  ScenarioLine,
  SummaryBox,
  SurvivalCompareTable,
  SweepTable,
  SyntheticLabel,
  TimingExample,
} from "@/components/secondary-use/OptOutPanels";
import { SuNav } from "@/components/secondary-use/SuNav";
import { excerptMap, getEhds } from "@/lib/ehds";
import { getSecondaryUse, optOutPopulation, requestFor, suGlossary } from "@/lib/secondary-use";
import { requirePresenter } from "@/lib/session";
import { SimulatorError } from "@/lib/simulator";
import { datasetExclusions, hospitalOptOutSummary, optOutImpact, optOutSummary, optOutSweep, scenarioRates } from "@/lib/su-optout-model";

export const dynamic = "force-dynamic";

/**
 * Opt-out impact (Secondary use, roadmap): what opt-outs would change, for the hospital and for a
 * researcher's study, on synthetic data. Every rate and pattern is a scenario the presenter picks.
 */
export default async function OptOutPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requirePresenter();
  const q = await searchParams;
  const c = getSecondaryUse();
  const oo = c.opt_out;
  const lens = q.lens === "hospital" ? "hospital" : "researcher";
  const rate = oo.rates.find((r) => String(Math.round(r * 1000) / 10) === q.rate) ?? oo.default_rate;
  const pattern = oo.patterns.find((p) => p.id === q.pattern) ?? oo.patterns[0];
  const refs = excerptMap(getEhds());
  const g = suGlossary(c, refs);
  let r, pop;
  try {
    [r, pop] = await Promise.all([requestFor(), optOutPopulation()]);
  } catch (e) {
    if (e instanceof SimulatorError) return <p className="issue-error">The synthetic extract is missing. Run: pnpm data:generate</p>;
    throw e;
  }
  const rates = scenarioRates(pop.population, rate, pattern);
  const x = optOutImpact(r.rows, r.meta, rates);
  const sweep = optOutSweep(r.rows, r.meta, pop.population, oo.rates, pattern);
  const exclusions = datasetExclusions(pop.datasets, rates);
  const summary = lens === "researcher" ? optOutSummary(x, rate, pattern, oo.shift_note) : hospitalOptOutSummary(pop.population, exclusions, rates, rate, pattern);
  const href = (extra: Record<string, string>) => {
    const p = new URLSearchParams({ lens, rate: String(Math.round(rate * 1000) / 10), pattern: pattern.id, ...extra });
    return `/ehds/secondary-use/opt-out?${p.toString()}`;
  };
  const notes = oo.notes[lens];

  return (
    <div className="eh pu su su-oo" data-testid="su-optout" data-lens={lens} data-rate={rate} data-pattern={pattern.id}>
      <SuNav />
      <div className="su-head">
        <h1>Opt-out impact</h1>
        <div className="su-controls">
          <NotesToggle />
          <nav className="su-switch" aria-label="View">
            <Link href={href({ lens: "hospital" })} aria-current={lens === "hospital" ? "page" : undefined} data-testid="lens-hospital">
              Hospital
            </Link>
            <Link href={href({ lens: "researcher" })} aria-current={lens === "researcher" ? "page" : undefined} data-testid="lens-researcher">
              Researcher
            </Link>
          </nav>
        </div>
      </div>
      <div className="small muted su-framing" data-testid="oo-framing">
        Illustrative, on synthetic data: {c.catalogue.hospital} (synthetic site {r.site.name.replace("Synthetic site ", "")}, {r.site.countryName}). Every rate and pattern
        below is a scenario you choose: how many people will opt out, and who, is not known. <RegRefs ids={["ehds-a71-1"]} map={refs} />
      </div>

      <section className="card su-oo-controls" aria-label="Scenario" data-testid="oo-controls">
        <div className="su-oo-row">
          <span className="su-oo-label">Opt-out rate across the hospital</span>
          <span className="su-chips">
            {oo.rates.map((v) => (
              <Link key={v} href={href({ rate: String(Math.round(v * 1000) / 10) })} aria-current={v === rate ? "page" : undefined} data-testid={`rate-${Math.round(v * 1000) / 10}`}>
                {rateLabel(v)}
              </Link>
            ))}
          </span>
        </div>
        <div className="su-oo-row">
          <span className="su-oo-label">Who opts out</span>
          <span className="su-chips">
            {oo.patterns.map((p) => (
              <Link key={p.id} href={href({ pattern: p.id })} aria-current={p.id === pattern.id ? "page" : undefined} data-testid={`pattern-${p.id}`}>
                {p.name}
              </Link>
            ))}
          </span>
        </div>
        <p className="small muted">{pattern.text}</p>
        <ScenarioLine pattern={pattern} rate={rate} rates={rates} />
      </section>

      <SummaryBox summary={summary} />
      <div className="ps-notes su-notes" data-testid="su-notes">
        <p className="ps-notes-h">Say</p>
        <p>&ldquo;{notes.say}&rdquo;</p>
        <p className="ps-notes-h">Point at</p>
        <ul>
          {notes.point.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      </div>

      {lens === "researcher" ? (
        <>
          <section className="pu-section" data-testid="oo-researcher">
            <div className="su-oo-head">
              <h2 className="eh-h2">The study: {c.request.title.toLowerCase()}</h2>
              <SyntheticLabel />
            </div>
            <CohortNumbers x={x} label={`patients with ${r.indication.name.toLowerCase()} at the hospital`} />
            <h3 className="eh-h3">Survival by first-line treatment</h3>
            <SurvivalCompareTable x={x} />
          </section>
          <div className="su-two">
            <section className="pu-section">
              <h3 className="eh-h3">Who remains: the mix</h3>
              <MixTable x={x} />
            </section>
            <section className="pu-section">
              <h3 className="eh-h3">Data completeness</h3>
              <CompletenessTable x={x} />
              <p className="small muted">An even opt-out leaves these shares about the same; an uneven one can move them.</p>
            </section>
          </div>
          <section className="pu-section">
            <h3 className="eh-h3">At every rate, {pattern.name.toLowerCase()}</h3>
            <SweepTable sweep={sweep} current={rate} href={(v) => href({ rate: String(Math.round(v * 1000) / 10) })} />
          </section>
          <p className="small">
            <Link href="/ehds/secondary-use/request?step=deliver&lens=researcher">Where opt-outs are applied: step 5 of the walkthrough →</Link>
          </p>
        </>
      ) : (
        <>
          <section className="pu-section" data-testid="oo-hospital">
            <div className="su-oo-head">
              <h2 className="eh-h2">People left out, by dataset</h2>
              <SyntheticLabel />
            </div>
            <DatasetTable rows={exclusions} />
            <p className="small muted">A patient in both datasets is counted in each row. Age groups by age at first diagnosis at the hospital.</p>
          </section>
          <section className="pu-section">
            <h3 className="eh-h3">Which permits an opt-out affects</h3>
            <TimingExample c={c} refs={refs} />
          </section>
          <p className="small">
            <Link href={href({ lens: "researcher" })}>What this does to a study: the researcher view →</Link>
          </p>
        </>
      )}

      <section className="pu-section">
        <h3 className="eh-h3">The rules, as cited</h3>
        <RulesList c={c} refs={refs} g={g} />
        <h3 className="eh-h3">What this tool assumes</h3>
        <Assumptions c={c} refs={refs} />
      </section>
    </div>
  );
}
