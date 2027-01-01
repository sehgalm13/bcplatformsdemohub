import type { ReactNode } from "react";
import { fixLink } from "@/lib/feasibility-public-model";
import { INSTITUTION, type HospitalPart, type PublicFeasibility } from "@/lib/feasibility-report-model";

const STATE = { declared: "Declared", "declared-no": "Declared as not", "not-stated": "Not stated", "not-checkable": "Not checkable" } as const;
const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

/** The verdict's colour: green, amber or red (the words decide, so frozen reports keep their colour). */
const verdictTone = (v: string) => (/not feasible/i.test(v) ? "no" : /condition|needed/i.test(v) ? "partly" : "yes");
const ratingTone = (r: string) => ({ Yes: "yes", Partly: "partly", No: "no" })[r] ?? "unknown";
const RATING_MARK: Record<string, string> = { yes: "✓", partly: "~", no: "✕", unknown: "?" };
const EMPTY = new Set(["", "–", "—", "-"]);

function Section({ title, intro, children, testId, className }: { title: string; intro?: ReactNode; children: ReactNode; testId?: string; className?: string }) {
  return (
    <section className={`fzr-section${className ? ` ${className}` : ""}`} data-testid={testId}>
      <h2>{title}</h2>
      {intro && <p className="fzr-intro">{intro}</p>}
      {children}
    </section>
  );
}

/** Fit-for-purpose ratings as marked chips (colour and a symbol, so they read in black and white too). */
function Fit({ fit }: { fit: { label: string; rating: string }[] }) {
  if (!fit.length) return null;
  return (
    <ul className="fzr-fit" aria-label="Fit for purpose">
      {fit.map((f, i) => {
        const t = ratingTone(f.rating);
        return (
          <li key={i} className={`fzr-fit-${t}`} title={`${f.label}: ${f.rating}`}>
            <span aria-hidden="true">{RATING_MARK[t]}</span> {f.label}
            <span className="fzr-sr">: {f.rating}</span>
          </li>
        );
      })}
    </ul>
  );
}

function FitLegend() {
  return (
    <p className="fzr-legend" aria-hidden="true">
      Fit for purpose: <span className="fzr-fit-yes">✓ Yes</span> <span className="fzr-fit-partly">~ Partly</span> <span className="fzr-fit-no">✕ No</span> <span className="fzr-fit-unknown">? Unknown</span>
    </p>
  );
}

/**
 * The customer version of a feasibility report: the allowlisted fields of an issued (frozen) report.
 * Shown in the hub, printed to PDF, and on the customer's private page.
 */
export function FeasibilityReportView({ r }: { r: PublicFeasibility }) {
  const p = r.public;
  const v2 = r.partners ?? null;
  const tone = verdictTone(r.verdict);
  const countRows = v2 ? v2.pooled.rows.filter((row) => !(row.perPartner.every((v) => EMPTY.has(String(v).trim())) && EMPTY.has(String(row.pooled).trim()))) : [];
  const hiddenRows = v2 ? v2.pooled.rows.length - countRows.length : 0;
  const sources = p ? p.candidates.filter((c) => !Object.values<string>(INSTITUTION).includes(c.type)) : [];
  const institutions = p ? p.candidates.filter((c) => c.type === INSTITUTION.trials || c.type === INSTITUTION.both) : [];
  const holders = p ? p.candidates.filter((c) => c.type === INSTITUTION.data) : [];
  const anyFit = [...sources, ...institutions].some((c) => c.fit.length) || (v2?.partners ?? []).some((x) => x.fit.length);
  return (
    <div className="fzr" data-testid="fz-report-customer">
      <Section title="Summary" className="fzr-summary-section">
        <div className={`fzr-summary fzr-tone-${tone}`}>
          <p className="fzr-verdict-label">Verdict</p>
          <p className="fzr-verdict" data-testid="fz-report-verdict">
            {r.verdict || "Not given yet"}
          </p>
          {r.rationale && <p className="fzr-rationale">{r.rationale}</p>}
        </div>
        <dl className="fzr-facts">
          <div>
            <dt>Study</dt>
            <dd>
              {r.title}
              {r.protocolRef ? <span className="fzr-sub">{r.protocolRef}</span> : null}
            </dd>
          </div>
          <div>
            <dt>Study type</dt>
            <dd>{r.studyTypes.join("; ") || "–"}</dd>
          </div>
          <div>
            <dt>Data used</dt>
            <dd>{r.kind === "public" ? "Public data only: no eligible-patient counts" : r.hospitals ? `Public data and the answers of ${r.hospitals.answered} ${r.hospitals.answered === 1 ? "hospital or data partner" : "hospitals and data partners"}` : "Public data and data partners' counts"}</dd>
          </div>
          {p && (
            <div>
              <dt>Public search</dt>
              <dd>
                {day(p.searchedAt)}
                <span className="fzr-sub">
                  {p.condition} · {p.countries.length ? p.countries.join(", ") : "all countries"}
                </span>
              </dd>
            </div>
          )}
        </dl>
      </Section>

      <Section title="The criteria" intro="How we read the protocol: each criterion as it will be applied to the data, with the codes checked by our team.">
        <div className="table-scroll">
          <table className="fzr-table fzr-criteria">
            <thead>
              <tr>
                <th scope="col">Kind</th>
                <th scope="col">Criterion</th>
                <th scope="col">Details</th>
                <th scope="col">Codes</th>
              </tr>
            </thead>
            <tbody>
              {r.criteria.map((c, i) => (
                <tr key={i}>
                  <td>
                    <span className="fzr-kind">{c.group}</span>
                  </td>
                  <td>{c.wording}</td>
                  <td className="fzr-muted">{c.detail || "–"}</td>
                  <td>
                    {c.codes ? (
                      <span className="fzr-codes">
                        {c.codes.split("; ").map((x, j) => (
                          <code key={j}>{x}</code>
                        ))}
                      </span>
                    ) : (
                      <span className="fzr-muted">–</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>

      {r.hospitals && <Asked h={r.hospitals} />}

      {v2 && (
        <>
          <Section
            title={r.hospitals ? "Counts from their own records" : "Counts from our data partners"}
            testId="fz-report-partners"
            intro={
              <>
                {r.hospitals ? "Aggregate counts each of them ran on its own records with the criteria above" : "Aggregate counts each partner ran on its own data with the criteria above"} (queries v{v2.packVersion}). Counts of 1 to 9 show as &lt;10 and are left out of the pooled totals, which then read &quot;at least&quot;.
                {hiddenRows > 0 && ` ${hiddenRows} count${hiddenRows === 1 ? "" : "s"} nobody gave ${hiddenRows === 1 ? "is" : "are"} left out.`}
              </>
            }
          >
            <div className="table-scroll">
              <table className="fzr-table fzr-counts">
                <thead>
                  <tr>
                    <th scope="col">Count</th>
                    {v2.pooled.names.map((n) => (
                      <th key={n} scope="col" className="fzr-num">
                        {n}
                      </th>
                    ))}
                    <th scope="col" className="fzr-num fzr-pooled">
                      Pooled
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {countRows.map((row, i) => (
                    <tr key={i}>
                      <th scope="row">{row.label}</th>
                      {row.perPartner.map((v, j) => (
                        <td key={j} className={`fzr-num${EMPTY.has(String(v).trim()) ? " fzr-muted" : ""}`}>
                          {v}
                        </td>
                      ))}
                      <td className="fzr-num fzr-pooled">
                        <strong>{row.pooled}</strong>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Section>
          {v2.precision.length > 0 && (
            <Section title="What the pooled counts allow">
              <div className="fzr-cards">
                {v2.precision.map((x, i) => (
                  <div key={i} className="fzr-card">
                    <h3>{x.title}</h3>
                    {x.plain && <p className="fzr-plain">In plain words: {x.plain}</p>}
                    <p>{x.text}</p>
                    <p className="fzr-formula">{x.formula}</p>
                  </div>
                ))}
              </div>
            </Section>
          )}
          <Section title={r.hospitals ? "Who ran the queries" : "The data partners"}>
            {anyFit && <FitLegend />}
            <div className="fzr-cards">
              {v2.partners.map((x, i) => (
                <div key={i} className="fzr-card">
                  <div className="fzr-card-head">
                    <h3>{x.name}</h3>
                    <span className={`fzr-status fzr-status-${x.status === "received" ? "yes" : "no"}`}>{x.status === "received" ? "Counts received" : x.status === "declined" ? "Declined" : "Not included"}</span>
                  </div>
                  <p className="fzr-muted">{[x.country, x.setting, x.dataModel, x.status === "received" && x.dataAsOf ? `data as of ${x.dataAsOf}` : ""].filter(Boolean).join(" · ")}</p>
                  {x.status !== "received" && x.reason && <p>{x.reason}</p>}
                  {x.governance.length > 0 && (
                    <div className="fzr-steps">
                      <p className="fzr-steps-label">Approval steps, as stated to us</p>
                      <ul>
                        {x.governance.map((g, j) => (
                          <li key={j}>
                            {g.step}
                            {g.duration ? <span className="fzr-muted"> ({g.duration})</span> : null}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                  <Fit fit={x.fit} />
                </div>
              ))}
            </div>
          </Section>
          <Section title={r.hospitals ? "What these counts cannot tell" : "What the partner counts cannot tell"} className="fzr-limits">
            <ul>
              {v2.limits.map((l, i) => (
                <li key={i}>{l}</li>
              ))}
            </ul>
          </Section>
        </>
      )}

      {p && (
        <>
          <Section title="Where the data and the experience are" intro="Declared by data holders and registrants in public catalogues and registries. Sizes are whole sources, shown per source and never added up: sources overlap.">
            <div className="table-scroll">
              <table className="fzr-table fzr-landscape">
                <thead>
                  <tr>
                    <th scope="col">Country</th>
                    <th scope="col" className="fzr-num">Data sources naming the condition</th>
                    <th scope="col" className="fzr-num">Declaring OMOP</th>
                    <th scope="col" className="fzr-num">Declaring genetic or biomarker data</th>
                    <th scope="col" className="fzr-num">Prior real-world studies</th>
                    <th scope="col" className="fzr-num">Institutions with trials (recruiting now)</th>
                    <th scope="col" className="fzr-num">Claims databases</th>
                  </tr>
                </thead>
                <tbody>
                  {p.landscape.map((c) => (
                    <tr key={c.country}>
                      <th scope="row">{c.country}</th>
                      {[c.dataSources, c.omop, c.genomic, c.studies].map((n, i) => (
                        <td key={i} className={`fzr-num${n ? "" : " fzr-muted"}`}>
                          {n}
                        </td>
                      ))}
                      <td className={`fzr-num${c.institutions ? "" : " fzr-muted"}`}>
                        {c.atLeast ? "≥ " : ""}
                        {c.institutions} <span className="fzr-muted">({c.recruitingInstitutions})</span>
                      </td>
                      <td className={`fzr-num${c.claims ? "" : " fzr-muted"}`}>{c.claims}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Section>

          {p.matrix.rows.length > 0 && (
            <Section title="What the candidate sources declare against the criteria" intro="What each candidate data source states in its public catalogue entry. Silence is never read as a yes.">
              <p className="fzr-legend" aria-hidden="true">
                <span className="fz-cell-declared">Declared</span> <span className="fz-cell-declared-no">Declared as not</span> <span className="fz-cell-not-stated">Not stated</span> <span className="fz-cell-not-checkable">Not checkable</span>
              </p>
              <div className="table-scroll">
                <table className="fz-matrix fzr-table">
                  <thead>
                    <tr>
                      <th scope="col">Data source</th>
                      {p.matrix.columns.map((c, i) => (
                        <th key={i} scope="col">
                          {c}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {p.matrix.rows.map((row, i) => (
                      <tr key={i}>
                        <th scope="row">{row.title}</th>
                        {row.cells.map((c, j) => (
                          <td key={j} className={`fz-cell fz-cell-${c.state}`}>
                            <span className="fz-cell-state">{STATE[c.state]}</span>
                            {c.state !== "not-stated" && c.state !== "not-checkable" && <span className="fz-cell-text">{c.text}</span>}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {p.matrix.notCheckable.length > 0 && (
                <p className="fzr-note">
                  <strong>Public metadata cannot check:</strong> {p.matrix.notCheckable.join("; ")}.
                </p>
              )}
            </Section>
          )}

          <Section title="Candidate sources and institutions">
            {sources.length > 0 && (
              <>
                <h3 className="fzr-h3">Data sources ({sources.length})</h3>
                {anyFit && <FitLegend />}
                <div className="fzr-cards">
                  {sources.map((c, i) => (
                    <div key={i} className="fzr-card">
                      <div className="fzr-card-head">
                        <h3>{c.url ? <a href={fixLink(c.url)}>{c.title}</a> : c.title}</h3>
                        <span className="fzr-tag">{c.type}</span>
                      </div>
                      <p className="fzr-muted">{[c.holder, c.size, ...c.evidence].filter(Boolean).join(" · ")}</p>
                      <Fit fit={c.fit} />
                    </div>
                  ))}
                </div>
              </>
            )}
            <Institutions title="Institutions with trial experience in the condition" evidence={institutions.some((c) => c.type === INSTITUTION.both) ? "What public sources show" : "Experience in the registries"} rows={institutions} />
            <Institutions title="Institutions that hold or study real-world data on the condition" evidence="What the catalogues list" rows={holders} />
            {r.approach && (
              <p className="fzr-callout">
                <strong>{r.hospitals ? "Conditions and whom to start with:" : "To approach:"}</strong> {r.approach}
              </p>
            )}
          </Section>

          <Section title="What this cannot tell" className="fzr-limits">
            <ul>
              {p.limits.map((l, i) => (
                <li key={i}>{l}</li>
              ))}
            </ul>
          </Section>
        </>
      )}

      {r.nextSteps.length > 0 && (
        <Section title="Next steps">
          <div className="table-scroll">
            <table className="fzr-table">
              <thead>
                <tr>
                  <th scope="col">Action</th>
                  <th scope="col">Owner</th>
                  <th scope="col">Date</th>
                </tr>
              </thead>
              <tbody>
                {r.nextSteps.map((s, i) => (
                  <tr key={i}>
                    <td>{s.action}</td>
                    <td>{s.owner}</td>
                    <td>{s.date}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Section>
      )}

      <Section title="Method and sources" className="fzr-method">
        <ul>
          {r.method.map((m, i) => (
            <li key={i}>{m}</li>
          ))}
        </ul>
        {p && p.sources.length > 0 && (
          <>
            <h3 className="fzr-h3">Sources</h3>
            <ul className="fzr-sources">
              {p.sources.map((s, i) => (
                <li key={i}>{s}</li>
              ))}
            </ul>
          </>
        )}
        <p className="fzr-colophon">
          Report version {r.version}, issued {day(r.issuedAt)}, prepared by BC Platforms for {r.customer}.
        </p>
      </Section>
    </div>
  );
}

/** Everybody asked, with what they answered: their own estimates, as given. */
function Asked({ h }: { h: HospitalPart }) {
  const tiles: [string, string][] = [
    [`${h.answered} of ${h.asked}`, "Answered"],
    ...(h.interested === null ? [] : ([[String(h.interested), "Would take part"]] as [string, string][])),
    ...(h.eligible ? ([[h.eligible, `Eligible patients a year, as ${h.eligibleFrom} ${h.eligibleFrom === 1 ? "hospital estimates" : "hospitals estimate"}`]] as [string, string][]) : []),
  ];
  const counted = h.rows.some((r) => r.counted);
  return (
    <Section title="What the hospitals answered" testId="fz-report-hospitals" intro="Everybody was asked the same. Numbers of eligible patients are each hospital's own estimate, not a count from its records; one patient can be known to two hospitals.">
      <dl className="fzr-facts">
        {tiles.map(([n, label]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd className="fzr-big">{n}</dd>
          </div>
        ))}
      </dl>
      <div className="table-scroll">
        <table className="fzr-table">
          <thead>
            <tr>
              <th scope="col">Asked</th>
              <th scope="col">Experience</th>
              <th scope="col">Would take part</th>
              <th scope="col" className="fzr-num">Eligible a year (estimate)</th>
              {counted && <th scope="col" className="fzr-num">Meeting every criterion (count)</th>}
            </tr>
          </thead>
          <tbody>
            {h.rows.map((r, i) => (
              <tr key={i}>
                <th scope="row">
                  {r.name}
                  {r.place && <span className="fzr-sub">{r.place}</span>}
                </th>
                <td className="fzr-muted">{r.experience || "–"}</td>
                <td>{r.status === "Answered" ? r.interest || "Not said" : <span className="fzr-muted">{r.status}{r.reason ? `: ${r.reason}` : ""}</span>}</td>
                <td className="fzr-num">{r.eligible || <span className="fzr-muted">–</span>}</td>
                {counted && <td className="fzr-num">{r.counted || <span className="fzr-muted">–</span>}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Section>
  );
}

function Institutions({ title, evidence, rows }: { title: string; evidence: string; rows: NonNullable<PublicFeasibility["public"]>["candidates"] }) {
  if (!rows.length) return null;
  const rated = rows.some((c) => c.fit.length);
  return (
    <>
      <h3 className="fzr-h3">
        {title} ({rows.length})
      </h3>
      <div className="table-scroll">
        <table className="fzr-table fzr-insts">
          <thead>
            <tr>
              <th scope="col">Institution</th>
              <th scope="col">Place</th>
              <th scope="col">{evidence}</th>
              {rated && <th scope="col">Fit for purpose</th>}
            </tr>
          </thead>
          <tbody>
            {rows.map((c, i) => (
              <tr key={i}>
                <td>{c.url ? <a href={fixLink(c.url)}>{c.title}</a> : c.title}</td>
                <td className="fzr-muted">{c.holder || "–"}</td>
                <td>{c.evidence.join(" · ") || "–"}</td>
                {rated && (
                  <td>
                    <Fit fit={c.fit} />
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
