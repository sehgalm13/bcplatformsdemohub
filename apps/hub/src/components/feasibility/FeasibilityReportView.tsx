import type { PublicFeasibility } from "@/lib/feasibility-report-model";

const STATE = { declared: "Declared", "declared-no": "Declared as not", "not-stated": "Not stated", "not-checkable": "Not checkable" } as const;
const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

/**
 * The customer version of a feasibility report: the allowlisted fields of an issued (frozen) report.
 * Shown in the hub, printed to PDF, and on the customer's private page.
 */
export function FeasibilityReportView({ r }: { r: PublicFeasibility }) {
  const p = r.public;
  const v2 = r.partners ?? null;
  return (
    <div className="fzr" data-testid="fz-report-customer">
      <section className="fzr-section">
        <h2>Summary</h2>
        <p className="fzr-verdict" data-testid="fz-report-verdict">
          {r.verdict}
        </p>
        <p style={{ whiteSpace: "pre-wrap" }}>{r.rationale}</p>
        <dl className="fz-facts">
          <div>
            <dt>Study</dt>
            <dd>
              {r.title}
              {r.protocolRef ? ` (${r.protocolRef})` : ""}
            </dd>
          </div>
          <div>
            <dt>Study type</dt>
            <dd>{r.studyTypes.join("; ") || "–"}</dd>
          </div>
          <div>
            <dt>Data used</dt>
            <dd>{r.kind === "public" ? "Public data only: no eligible-patient counts" : "Public data and data partners' counts"}</dd>
          </div>
          {p && (
            <div>
              <dt>Public search</dt>
              <dd>
                {day(p.searchedAt)} · {p.condition} · {p.countries.length ? p.countries.join(", ") : "all countries"}
              </dd>
            </div>
          )}
        </dl>
      </section>

      <section className="fzr-section">
        <h2>The criteria</h2>
        <table>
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
                <td className="small">{c.group}</td>
                <td>{c.wording}</td>
                <td className="small">{c.detail || "–"}</td>
                <td className="small fz-mono">{c.codes || "–"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      {v2 && (
        <>
          <section className="fzr-section" data-testid="fz-report-partners">
            <h2>Counts from our data partners</h2>
            <p className="small muted">Aggregate counts each partner ran on its own data with the criteria above (query pack v{v2.packVersion}). Counts of 1 to 9 show as &lt;10 and are left out of the pooled totals, which then read &quot;at least&quot;.</p>
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th scope="col">Count</th>
                    {v2.pooled.names.map((n) => (
                      <th key={n} scope="col">
                        {n}
                      </th>
                    ))}
                    <th scope="col">Pooled</th>
                  </tr>
                </thead>
                <tbody>
                  {v2.pooled.rows.map((row, i) => (
                    <tr key={i}>
                      <th scope="row" className="small">
                        {row.label}
                      </th>
                      {row.perPartner.map((v, j) => (
                        <td key={j}>{v}</td>
                      ))}
                      <td>
                        <strong>{row.pooled}</strong>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
          {v2.precision.length > 0 && (
            <section className="fzr-section">
              <h2>What the pooled counts allow</h2>
              <ul>
                {v2.precision.map((x, i) => (
                  <li key={i}>
                    <strong>{x.title}:</strong> {x.text} <span className="small muted">({x.formula})</span>
                    {x.plain && <span className="fzr-plain">In plain words: {x.plain}</span>}
                  </li>
                ))}
              </ul>
            </section>
          )}
          <section className="fzr-section">
            <h2>The data partners</h2>
            {v2.partners.map((x, i) => (
              <div key={i} className="fzr-cand">
                <p>
                  <strong>{x.name}</strong> <span className="small muted">· {[x.country, x.setting, x.dataModel].filter(Boolean).join(" · ")}</span>
                </p>
                <p className="small">
                  {x.status === "received" ? `Counts received${x.dataAsOf ? `, data as of ${x.dataAsOf}` : ""}.` : `${x.status === "declined" ? "Declined" : "Not included"}: ${x.reason}`}
                  {x.governance.length > 0 && ` Access steps as the partner states them: ${x.governance.map((g) => `${g.step}${g.duration ? ` (${g.duration})` : ""}`).join("; ")}.`}
                </p>
                {x.fit.length > 0 && <p className="small">Fit for purpose: {x.fit.map((f) => `${f.label}: ${f.rating}`).join(" · ")}</p>}
              </div>
            ))}
          </section>
          <section className="fzr-section">
            <h2>What the partner counts cannot tell</h2>
            <ul>
              {v2.limits.map((l, i) => (
                <li key={i}>{l}</li>
              ))}
            </ul>
          </section>
        </>
      )}

      {p && (
        <>
          <section className="fzr-section">
            <h2>Where the data and the experience are</h2>
            <p className="small muted">Declared by data holders and registrants in public catalogues and registries. Sizes are whole sources, shown per source and never added up: sources overlap.</p>
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th scope="col">Country</th>
                    <th scope="col">Data sources naming the condition</th>
                    <th scope="col">Declaring OMOP</th>
                    <th scope="col">Declaring genetic or biomarker data</th>
                    <th scope="col">Prior real-world studies</th>
                    <th scope="col">Institutions with trials (recruiting now)</th>
                    <th scope="col">Claims databases</th>
                  </tr>
                </thead>
                <tbody>
                  {p.landscape.map((c) => (
                    <tr key={c.country}>
                      <th scope="row">{c.country}</th>
                      <td>{c.dataSources}</td>
                      <td>{c.omop}</td>
                      <td>{c.genomic}</td>
                      <td>{c.studies}</td>
                      <td>
                        {c.institutions} ({c.recruitingInstitutions})
                      </td>
                      <td>{c.claims}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {p.matrix.rows.length > 0 && (
            <section className="fzr-section">
              <h2>What the candidate sources declare against the criteria</h2>
              <div className="table-scroll">
                <table className="fz-matrix">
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
                <p className="small">
                  <strong>Public metadata cannot check:</strong> {p.matrix.notCheckable.join("; ")}.
                </p>
              )}
            </section>
          )}

          <section className="fzr-section">
            <h2>Candidate sources and institutions</h2>
            {p.candidates.map((c, i) => (
              <div key={i} className="fzr-cand">
                <p>
                  <strong>{c.url ? <a href={c.url}>{c.title}</a> : c.title}</strong> <span className="small muted">· {c.type}</span>
                </p>
                <p className="small muted">{[c.holder, c.size, ...c.evidence].filter(Boolean).join(" · ")}</p>
                {c.fit.length > 0 && <p className="small">Fit for purpose: {c.fit.map((f) => `${f.label}: ${f.rating}`).join(" · ")}</p>}
              </div>
            ))}
            {r.approach && (
              <p>
                <strong>To approach:</strong> {r.approach}
              </p>
            )}
          </section>

          <section className="fzr-section">
            <h2>What this cannot tell</h2>
            <ul>
              {p.limits.map((l, i) => (
                <li key={i}>{l}</li>
              ))}
            </ul>
          </section>
        </>
      )}

      {r.nextSteps.length > 0 && (
        <section className="fzr-section">
          <h2>Next steps</h2>
          <table>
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
        </section>
      )}

      <section className="fzr-section small">
        <h2>Method and sources</h2>
        <ul>
          {r.method.map((m, i) => (
            <li key={i}>{m}</li>
          ))}
        </ul>
        {p && (
          <ul className="muted">
            {p.sources.map((s, i) => (
              <li key={i}>{s}</li>
            ))}
          </ul>
        )}
        <p className="muted">
          Report version {r.version}, issued {day(r.issuedAt)}, prepared by BC Platforms for {r.customer}.
        </p>
      </section>
    </div>
  );
}
