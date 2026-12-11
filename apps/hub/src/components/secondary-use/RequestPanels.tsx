import Link from "next/link";
import type { SecondaryUseContent, TimelineStep } from "@demo-hub/content";
import { SyntheticLabel } from "@/components/charts/common";
import { fmtDate } from "@/components/ehds/RoadmapBoard";
import { RegRef, RegRefs } from "@/components/ehds/RegRef";
import { Gloss, type GlossEntry } from "@/components/primary-use/Gloss";
import { QualityLabel } from "@/components/secondary-use/Label";
import type { Excerpt } from "@/lib/ehds";
import type { RequestView } from "@/lib/secondary-use";
import type { DatasetFacts, LabelElement } from "@/lib/secondary-use-model";
import { fmtCount, MIN_GROUP } from "@/lib/su-request-model";

export type Route = "permit" | "statistics";
export type Lens = "hospital" | "researcher";

export interface StepView {
  id: string;
  title: string;
  who: string[];
  hospital: string;
  researcher: string;
  refs: string[];
  limit?: SecondaryUseContent["workflow"][number]["limit"];
}

/** The eight steps as they read on the chosen route. */
export function stepsFor(c: SecondaryUseContent, route: Route): StepView[] {
  return c.workflow.map((s) => {
    const o =
      route === "statistics" ? c.request.statistics.steps[s.id] : undefined;
    return {
      id: s.id,
      title: o?.title ?? s.title,
      who: o?.who ?? s.who,
      hospital: o?.hospital ?? s.hospital,
      researcher: o?.researcher ?? s.researcher,
      refs: o?.refs ?? s.refs,
      limit: route === "permit" ? s.limit : undefined,
    };
  });
}

/** Which timeline entry each step reaches (the clock highlights it). */
const CLOCK: Record<Route, Record<string, string>> = {
  permit: {
    ask: "ask",
    decide: "decide",
    deliver: "deliver",
    access: "access",
    check: "processing",
    publish: "publish",
  },
  statistics: {
    ask: "ask",
    decide: "decide",
    access: "answer",
    check: "answer",
    publish: "publish",
  },
};

/** The latest dates the cited text allows, if every step took its full time. Not a forecast. */
export function DeadlineClock({
  timeline,
  step,
  route,
  refs,
}: {
  timeline: TimelineStep[];
  step: string;
  route: Route;
  refs: Record<string, Excerpt>;
}) {
  const at = CLOCK[route][step];
  const idx = timeline.findIndex((t) => t.id === at);
  return (
    <div className="su-clock" data-testid="su-clock" data-route={route}>
      <ol>
        {timeline.map((t, k) => (
          <li
            key={t.id}
            className={k === idx ? "now" : idx >= 0 && k < idx ? "past" : ""}
            data-testid={`clock-${t.id}`}
          >
            <span className="su-clock-date">
              {t.latest ? fmtDate(t.latest) : ""}
            </span>
            <span className="su-clock-title">{t.title}</span>
            {t.latestExtended && (
              <span className="small muted">
                extended: {fmtDate(t.latestExtended)}
              </span>
            )}
            {t.ref && refs[t.ref] && <RegRef e={refs[t.ref]} />}
          </li>
        ))}
      </ol>
      <p className="small muted">
        Latest dates the cited text allows if every step takes its full time,
        from an illustrative application date. Not a forecast.
        {route === "permit" &&
          " Prepare and deliver is counted here from the permit, when the access body requests the data."}
        {route === "statistics" &&
          " The response follows the assessment “where possible” within three months."}
      </p>
    </div>
  );
}

function CountsTable({ r, testid }: { r: RequestView; testid: string }) {
  const k = r.model.counts;
  return (
    <div className="table-wrap">
      <table className="data-table su-counts" data-testid={testid}>
        <caption className="small muted">
          Patients by stage and first-line treatment
        </caption>
        <thead>
          <tr>
            <th>Stage</th>
            {k.treatments.map((t) => (
              <th key={t.id} className="num">
                {t.name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {k.stages.map((s, i) => (
            <tr key={s}>
              <th className="nowrap">Stage {s}</th>
              {k.cells[i].map((n, j) => (
                <td key={j} className="num">
                  {fmtCount(n)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function SurvivalTable({
  r,
  compact = false,
}: {
  r: RequestView;
  compact?: boolean;
}) {
  const pc = (v: number | null) =>
    v === null ? "" : `${Math.round(v * 100)}%`;
  const released = r.model.survival.filter((g) => g.released);
  const suppressed = r.model.survival.filter(
    (g) => !g.released && g.patients > 0,
  );
  return (
    <>
      <div className="table-wrap">
        <table className="data-table" data-testid="su-survival">
          <caption className="small muted">
            Kaplan-Meier estimates among patients with mortality data.
          </caption>
          <thead>
            <tr>
              <th>First-line treatment</th>
              <th className="num">Patients with mortality data</th>
              {!compact && <th className="num">Deaths</th>}
              <th className="num">Median (months)</th>
              {!compact && <th className="num">Alive at 12 months</th>}
              <th className="num">Alive at 24 months</th>
            </tr>
          </thead>
          <tbody>
            {released.map((g) => (
              <tr key={g.id}>
                <th>{g.name}</th>
                <td className="num">{fmtCount(g.withMortality)}</td>
                {!compact && <td className="num">{fmtCount(g.deaths)}</td>}
                <td className="num">
                  {g.medianMonths === null ? "not reached" : g.medianMonths}
                </td>
                {!compact && <td className="num">{pc(g.s12)}</td>}
                <td className="num">{pc(g.s24)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {suppressed.length > 0 && (
        <p className="small su-gap" data-testid="su-suppressed">
          Suppressed (fewer than {MIN_GROUP} patients with mortality data):{" "}
          {suppressed.map((g) => g.name).join(", ")}.
        </p>
      )}
    </>
  );
}

export function RequestStepPanel({
  step,
  route,
  lens,
  c,
  r,
  refs,
  g,
  label,
  facts,
  timeline,
  compact = false,
}: {
  compact?: boolean;
  step: string;
  route: Route;
  lens: Lens;
  c: SecondaryUseContent;
  r: RequestView;
  refs: Record<string, Excerpt>;
  g?: GlossEntry[];
  label: LabelElement[];
  facts: DatasetFacts;
  timeline: TimelineStep[];
}) {
  const ds = c.catalogue.datasets.find((d) => d.id === c.request.dataset)!;
  // What the hospital prepares: the permit's variables, or only what the statistics need.
  const vars =
    route === "statistics"
      ? { requested: c.request.statistics.variables, left_out: ["All other data: the answer is counts only"] }
      : c.request.variables;
  const title = route === "statistics" ? c.request.statistics.title : c.request.title;
  const date = (id: string) => timeline.find((t) => t.id === id);
  const gaps = label
    .flatMap((e) => e.items)
    .filter((i) => i.status === "flag").length;

  switch (step) {
    case "ready":
      return (
        <div data-testid="panel-ready">
          <h3>The hospital&apos;s catalogue entry</h3>
          <p>
            <strong>{ds.name}</strong>, {c.catalogue.hospital}:{" "}
            {fmtCount(facts.patients)} patients, {ds.model}. Label: {gaps}{" "}
            {gaps === 1 ? "gap" : "gaps"} flagged.
          </p>
          <QualityLabel elements={label} compact />
          <p>
            <Link href={`/ehds/secondary-use/catalogue?dataset=${ds.id}`}>
              Open the entry in the dataset catalogue →
            </Link>
          </p>
        </div>
      );
    case "find":
      return (
        <div data-testid="panel-find">
          <h3>What the researcher finds</h3>
          <div className="su-card su-card-result">
            <strong>{ds.name}</strong>
            <span className="small">{c.catalogue.hospital}</span>
            <span className="small">
              {fmtCount(facts.patients)} patients ·{" "}
              {facts.period.from.slice(0, 4)} to {facts.period.to.slice(0, 4)} ·{" "}
              {r.indication.name}:{" "}
              {fmtCount(
                facts.byIndication.find((i) => i.id === r.indication.id)?.n ??
                  0,
              )}
            </span>
            <span className="small muted">
              Description and quality and utility label read before applying
            </span>
          </div>
          <p>
            <Link
              href={`/ehds/secondary-use/catalogue?view=researcher&q=${encodeURIComponent("lung")}`}
            >
              Search the catalogue as the researcher →
            </Link>
          </p>
        </div>
      );
    case "ask":
      return route === "permit" ? (
        <div data-testid="panel-ask">
          <h3>The data access application</h3>
          <div className="su-p small muted">
            Illustrative: what the application contains, by point. The templates
            are set by implementing acts.{" "}
            <RegRefs ids={["ehds-a67-2", "ehds-a70"]} map={refs} />
          </div>
          <table className="data-table su-app" data-testid="su-application">
            <tbody>
              {c.request.application.map((a) => (
                <tr key={a.point}>
                  <th>
                    ({a.point}) {a.label}
                  </th>
                  <td>{a.text}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div data-testid="panel-ask">
          <h3>The health data request</h3>
          <p>{c.request.statistics.text}</p>
          <div className="su-p small muted">
            The researcher gets no access to the data used for the answer.{" "}
            <RegRefs ids={c.request.statistics.refs} map={refs} />
          </div>
        </div>
      );
    case "decide": {
      const d = date("decide");
      return route === "permit" ? (
        <div data-testid="panel-decide">
          <h3>The access body&apos;s assessment</h3>
          <div className="su-p small muted">
            Illustrative: each criterion and why it is met in this example.{" "}
            <RegRef e={refs["ehds-a68-1"]} />
          </div>
          <div className={compact ? "su-two" : undefined}>
            <ul className="su-checks" data-testid="su-permit-checks">
              {c.request.permit_checks.map((p) => {
                const shown = !/not shown/i.test(p.text);
                return (
                  <li key={p.point} className={shown ? "su-ok" : "muted"}>
                    <span aria-hidden="true">{shown ? "✓" : "–"}</span> (
                    {p.point}) {p.text}
                  </li>
                );
              })}
            </ul>
            <div className="su-permit card" data-testid="su-permit">
              <p className="eyebrow-hub">Data permit (illustrative)</p>
              <dl className="su-dl">
                <dt>Issued to</dt>
                <dd>{c.request.researcher}</dd>
                <dt>People with access</dt>
                <dd>
                  {c.request.people
                    .map((p) => `${p.role} (${p.account})`)
                    .join(", ")}
                </dd>
                <dt>Data</dt>
                <dd>
                  {ds.name}, {c.catalogue.hospital}: {r.indication.name};{" "}
                  {c.request.variables.requested.length} variables
                </dd>
                <dt>Format</dt>
                <dd>
                  Pseudonymised <RegRef e={refs["ehds-a66-3"]} />
                </dd>
                <dt>Where</dt>
                <dd>
                  <Gloss text="In a secure processing environment" g={g} />{" "}
                  <RegRef e={refs["ehds-a73-1"]} />
                </dd>
                <dt>For</dt>
                <dd>{c.request.processing_months} months of processing</dd>
              </dl>
            </div>
          </div>
          {d?.latest && (
            <div className="su-p small">
              Latest decision date: <strong>{fmtDate(d.latest)}</strong>
              {d.latestExtended && (
                <> (extended: {fmtDate(d.latestExtended)})</>
              )}
              . Fees may apply; their amounts are not shown.{" "}
              <RegRefs ids={["ehds-a68-4", "ehds-a62-1"]} map={refs} />
            </div>
          )}
        </div>
      ) : (
        <div data-testid="panel-decide">
          <h3>The access body assesses the request</h3>
          <div className="su-p">
            Latest assessment date:{" "}
            <strong>{d?.latest ? fmtDate(d.latest) : ""}</strong>.{" "}
            <RegRef e={refs["ehds-a69-4"]} />
          </div>
        </div>
      );
    }
    case "deliver": {
      const f = r.model.funnel;
      const d = date("deliver");
      if (compact) {
        const pick = [0, 1, 3, 4, 7, 9];
        const n = lens === "hospital" ? 2 : 3;
        return (
          <div data-testid="panel-deliver">
            <div className="su-funnel" data-testid="su-funnel">
              <div>
                <strong>{fmtCount(f.atSite)}</strong>
                <span className="small">patients in the dataset</span>
              </div>
              <span aria-hidden="true">→</span>
              <div className="su-funnel-out">
                <strong>{fmtCount(f.optedOut)}</strong>
                <span className="small">
                  opted out (illustrative scenario, {Math.round(f.rate * 100)}%)
                </span>
              </div>
              <span aria-hidden="true">→</span>
              <div>
                <strong>{fmtCount(f.delivered)}</strong>
                <span className="small">prepared</span>
              </div>
            </div>
            <p className="small">
              <strong>Requested:</strong>{" "}
              {vars.requested.join(", ")}.{" "}
              <strong>Left out:</strong>{" "}
              {vars.left_out.join(", ")}.
            </p>
            <table
              className="data-table su-rows"
              data-testid={lens === "hospital" ? "su-before" : "su-after"}
            >
              <thead>
                <tr>
                  <th>
                    {lens === "hospital"
                      ? "As held → as made available"
                      : "As made available"}
                  </th>
                  {Array.from({ length: n }, (_, k) => (
                    <th key={k}>Patient {k + 1}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {pick.map((ix) => {
                  const b = r.model.before[ix];
                  const a = r.model.after[ix];
                  return (
                    <tr key={ix}>
                      <th>
                        {lens === "hospital" && b.label !== a.label
                          ? `${b.label} → ${a.label}`
                          : a.label}
                      </th>
                      {Array.from({ length: n }, (_, k) => (
                        <td key={k}>
                          {lens === "hospital" && b.values[k] !== a.values[k]
                            ? `${b.values[k]} → ${a.values[k]}`
                            : a.values[k]}
                        </td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {route === "permit" && (
              <div className="su-p small muted">
                The key to reverse the pseudonymisation stays with the health
                data access body or a trusted third party.{" "}
                <RegRefs ids={["ehds-a66-3", "ehds-a71-3"]} map={refs} />
              </div>
            )}
          </div>
        );
      }
      return (
        <div data-testid="panel-deliver">
          <h3>
            {lens === "researcher" && route === "permit"
              ? "What the researcher will receive"
              : "What the hospital prepares"}
          </h3>
          <div className="su-funnel" data-testid="su-funnel">
            <div>
              <strong>{fmtCount(f.atSite)}</strong>
              <span className="small">
                patients with {r.indication.name.toLowerCase()} in the dataset
              </span>
            </div>
            <span aria-hidden="true">→</span>
            <div className="su-funnel-out">
              <strong>{fmtCount(f.optedOut)}</strong>
              <span className="small">
                left out: opted out (illustrative scenario,{" "}
                {Math.round(f.rate * 100)}%)
              </span>
            </div>
            <span aria-hidden="true">→</span>
            <div>
              <strong>{fmtCount(f.delivered)}</strong>
              <span className="small">patients prepared</span>
            </div>
          </div>
          <div className="su-p small muted">
            The opt-out share is a scenario for this demo, not a figure.{" "}
            <RegRefs ids={["ehds-a71-1", "ehds-a71-3"]} map={refs} />{" "}
            <Link href="/ehds/secondary-use/opt-out" data-testid="su-optout-link">
              Try other opt-out scenarios →
            </Link>
          </div>
          <div className="su-two">
            <div>
              <h4>Requested ({vars.requested.length})</h4>
              <ul className="small">
                {vars.requested.map((v) => (
                  <li key={v}>{v}</li>
                ))}
              </ul>
            </div>
            <div>
              <h4>Left out</h4>
              <ul className="small muted" data-testid="su-left-out">
                {vars.left_out.map((v) => (
                  <li key={v}>{v}</li>
                ))}
              </ul>
            </div>
          </div>
          <div className="su-p small muted">
            Only data adequate, relevant and limited to the purpose.{" "}
            <RegRef e={refs["ehds-a66-1"]} />
          </div>
          {route === "permit" && (
            <>
              <h4>
                {lens === "hospital"
                  ? "Before and after pseudonymisation"
                  : "After pseudonymisation"}
              </h4>
              <div className="su-stack">
                {lens === "hospital" && (
                  <table className="data-table su-rows" data-testid="su-before">
                    <caption className="small muted">
                      As held in the hospital
                    </caption>
                    <tbody>
                      {r.model.before.map((row) => (
                        <tr key={row.label}>
                          <th>{row.label}</th>
                          {row.values.map((v, i) => (
                            <td key={i}>{v}</td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
                <table className="data-table su-rows" data-testid="su-after">
                  <caption className="small muted">As made available</caption>
                  <tbody>
                    {r.model.after.map((row) => (
                      <tr key={row.label}>
                        <th>{row.label}</th>
                        {row.values.map((v, i) => (
                          <td key={i}>{v}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="su-p small muted">
                The key to reverse the pseudonymisation is available only to the
                health data access body or a trusted third party, never to the
                researcher. Illustrative pseudonyms, not a method.{" "}
                <RegRef e={refs["ehds-a66-3"]} />
              </div>
            </>
          )}
          {route === "statistics" && (
            <div className="su-p small">
              On this route the researcher never sees the prepared data.{" "}
              <RegRef e={refs["ehds-a69-1"]} />
            </div>
          )}
          {route === "permit" && d?.latest && (
            <div className="su-p small">
              Data at the access body&apos;s disposal by{" "}
              <strong>{fmtDate(d.latest)}</strong>
              {d.latestExtended && (
                <> (extended: {fmtDate(d.latestExtended)})</>
              )}
              . The hospital is the controller for making the data available.{" "}
              <RegRefs ids={["ehds-a60-2", "ehds-a74-1"]} map={refs} />
            </div>
          )}
        </div>
      );
    }
    case "access":
      return route === "permit" ? (
        <div data-testid="panel-access">
          <h3>Inside the secure processing environment</h3>
          <div className="su-two">
            <div>
              <h4>Who has access</h4>
              <ul className="small" data-testid="su-access-list">
                {c.request.people.map((p) => (
                  <li key={p.account}>
                    <strong>{p.account}</strong>: {p.role},{" "}
                    {c.request.researcher}
                  </li>
                ))}
              </ul>
              <div className="su-p small muted">
                Only the people the permit names, each with their own account.{" "}
                <RegRef e={refs["ehds-a73-1"]} />
              </div>
            </div>
            <div>
              <h4>Access log</h4>
              <table className="data-table su-log" data-testid="su-log">
                <tbody>
                  {r.model.log.map((l, i) => (
                    <tr key={i}>
                      <td className="nowrap">Day {l.day}</td>
                      <td>{l.who}</td>
                      <td>{l.action}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
          {lens === "researcher" && !compact && (
            <>
              <h4>The analysis, inside the environment</h4>
              <SurvivalTable r={r} />
            </>
          )}
          {date("access")?.latest && (
            <div className="su-p small">
              Data available to the researcher by{" "}
              <strong>{fmtDate(date("access")!.latest!)}</strong> at the latest,
              unless the access body sets a longer timeframe.{" "}
              <RegRef e={refs["ehds-a68-7"]} />
            </div>
          )}
        </div>
      ) : (
        <div data-testid="panel-access">
          <h3>The access body produces the answer</h3>
          <p>The researcher has no access to the data used for the answer.</p>
          <RegRef e={refs["ehds-a69-1"]} />
        </div>
      );
    case "check":
      if (compact && route === "permit")
        return (
          <div data-testid="panel-check">
            <div className="su-outputs-row">
              {c.request.outputs.map((o) => (
                <section
                  key={o.id}
                  className={`su-output su-output-${o.decision}`}
                  data-testid={`output-${o.id}`}
                  data-decision={o.decision}
                >
                  <p className="su-output-head">
                    <strong>{o.title}</strong>{" "}
                    <span className={`su-decision su-decision-${o.decision}`}>
                      {o.decision === "release" ? "Released" : "Refused"}
                    </span>
                  </p>
                  <p className="small">{o.reason}</p>
                </section>
              ))}
            </div>
            <SurvivalTable r={r} compact />
            <div className="su-p small muted">
              Only non-personal data leave the secure processing environment.{" "}
              <RegRef e={refs["ehds-a73-2"]} />
            </div>
          </div>
        );
      return route === "permit" ? (
        <div data-testid="panel-check">
          <h3>The download request, reviewed</h3>
          <div className="su-p small muted">
            Only non-personal data, including anonymised statistics, may be
            downloaded. <RegRef e={refs["ehds-a73-2"]} />
          </div>
          {c.request.outputs.map((o) => (
            <section
              key={o.id}
              className={`su-output su-output-${o.decision}`}
              data-testid={`output-${o.id}`}
              data-decision={o.decision}
            >
              <p className="su-output-head">
                <strong>{o.title}</strong>{" "}
                <span className={`su-decision su-decision-${o.decision}`}>
                  {o.decision === "release" ? "Released" : "Refused"}
                </span>
              </p>
              <p className="small">{o.reason}</p>
              {o.id === "survival" && <SurvivalTable r={r} />}
              {o.id === "counts" && <CountsTable r={r} testid="su-counts" />}
              {o.id === "listing" && (
                <p className="su-withheld small">
                  Not released: stays inside the secure processing environment.
                </p>
              )}
            </section>
          ))}
        </div>
      ) : (
        <div data-testid="panel-check">
          <h3>The answer, in anonymised statistical format</h3>
          <CountsTable r={r} testid="su-counts" />
          <div className="su-p small muted">
            Counts from 1 to 9 are shown as &ldquo;&lt;10&rdquo;.{" "}
            <RegRefs ids={["ehds-a69-1", "ehds-a69-4"]} map={refs} />
          </div>
        </div>
      );
    case "publish": {
      const d = date("publish");
      return (
        <div data-testid="panel-publish">
          <h3>Published, with the source acknowledged</h3>
          <blockquote className="su-ack" data-testid="su-ack">
            {title}. {c.request.researcher}.{" "}
            {c.request.publication.acknowledgement}
          </blockquote>
          <ul className="small">
            <li>Anonymous data only.</li>
            {route === "permit" && (
              <li>
                The researcher informs the health data access body that issued
                the permit, which can publish the information on its website.
              </li>
            )}
            {d?.latest && (
              <li>
                Published by <strong>{fmtDate(d.latest)}</strong> at the latest
                (
                {route === "permit"
                  ? "18 months after processing ends"
                  : "18 months after the answer"}
                ); the access body can extend this in justified cases.
              </li>
            )}
          </ul>
          <RegRef e={refs["ehds-a61-4"]} />
        </div>
      );
    }
    default:
      return null;
  }
}

export { SyntheticLabel };
