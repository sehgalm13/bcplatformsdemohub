import { BusyButton } from "@/components/feasibility/BusyButton";
import { SelectAll } from "@/components/feasibility/SelectAll";
import { T } from "@/components/feasibility/Term";
import { SNAP_STUDIES_PER_SITE, WEAK_LISTED, changeCount, rorUrl, runChanges, studiesFor, type PublicSnapshot, type SnapInstitution, type SnapStudy, type StudyFilter } from "@/lib/feasibility-public-model";
import { COUNTRY_GROUPS } from "@/lib/site-intel-model";
import { keepCandidates, runPublic, saveSearchScope } from "../actions";

const nf = (n: number) => n.toLocaleString("en-GB");

const FILTER_WORDS: Record<StudyFilter, string> = {
  all: "studies",
  observational: "observational studies",
  recruiting: "studies recruiting here now",
  recent: "studies with a recent start",
};

/**
 * A count in the institutions table that opens the studies behind it, each with its registry links.
 * Runs saved before the studies were kept show the number only.
 */
function StudyCount({ id, n, inst, index, filter, recentFrom }: { id: string; n: number; inst: SnapInstitution; index?: Record<string, SnapStudy>; filter: StudyFilter; recentFrom: number }) {
  if (!n || !index || !inst.studyRefs) return <>{n}</>;
  const list = studiesFor(inst, index, filter, recentFrom);
  if (!list.length) return <>{n}</>;
  return (
    <>
      <button type="button" className="fz-countbtn" popoverTarget={id} title={`Open the ${FILTER_WORDS[filter]}`} data-testid={`fz-studies-${filter}`}>
        {n}
      </button>
      <div id={id} popover="auto" className="fz-studypop" data-testid="fz-studypop">
        <div className="fz-studypop-head">
          <strong>
            {inst.name}: {nf(n)} {FILTER_WORDS[filter]}
          </strong>
          <button type="button" className="secondary small" popoverTarget={id} popoverTargetAction="hide">
            Close
          </button>
        </div>
        {list.length < n && (
          <p className="small muted">
            {list.length} listed: the search keeps the {SNAP_STUDIES_PER_SITE} latest studies of each institution.
          </p>
        )}
        <ul>
          {list.map(({ key, study }) => (
            <li key={key}>
              {study.links.map((l, k) => (
                <span key={l.label}>
                  {k > 0 && " · "}
                  <a href={l.href} target="_blank" rel="noreferrer">
                    {l.label}
                  </a>
                </span>
              ))}{" "}
              {study.title}{" "}
              <span className="muted small">
                ({study.type}; start {study.start || "not given"}
                {study.sponsor ? `; ${study.sponsor}` : ""})
              </span>
            </li>
          ))}
        </ul>
      </div>
    </>
  );
}

export function PublicTab({
  study,
  runs,
  current,
  candidateKeys,
  readonly,
}: {
  study: { id: string; condition: string; countries: string[] };
  runs: { id: string; ranAt: Date; ranBy: string; snapshot: PublicSnapshot }[];
  current: { id: string; ranAt: Date; ranBy: string; snapshot: PublicSnapshot } | null;
  candidateKeys: Set<string>;
  readonly: boolean;
}) {
  const snap = current?.snapshot ?? null;
  const recentFrom = snap?.registries.recentFrom ?? new Date().getFullYear() - 4;
  const prev = current ? runs[runs.findIndex((r) => r.id === current.id) + 1] : undefined;
  const changes = snap && prev ? runChanges(prev.snapshot, snap) : null;
  const strong = snap?.rwd.records.filter((r) => r.strong) ?? [];
  const weak = snap?.rwd.records.filter((r) => !r.strong) ?? [];
  const weakListed = weak.slice(0, WEAK_LISTED);
  return (
    <>
      <p className="fz-intro small muted">
        <T>{"One run searches the four clinical trial registries and every public data catalogue for the study's condition in its countries. Each run is kept as a dated snapshot. Tick the data sources and institutions worth approaching to keep them as candidates."}</T>
      </p>
      <section className="card" data-testid="fz-scope">
        <h2>What to search</h2>
        <form action={runPublic} className="fz-form">
          <input type="hidden" name="id" value={study.id} />
          <input type="hidden" name="tab" value="public" />
          <label>
            Condition <span className="muted small">as a public catalogue names it, e.g. &quot;lung cancer&quot;</span>
            <input name="condition" defaultValue={study.condition} maxLength={120} disabled={readonly} data-testid="fz-condition" />
          </label>
          <details>
            <summary>
              Countries: {study.countries.length ? study.countries.join(", ") : "all"} <span className="small muted">(change)</span>
            </summary>
            {COUNTRY_GROUPS.map((g) => (
              <fieldset key={g.label}>
                <legend className="small">{g.label}</legend>
                <div className="chips">
                  {g.countries.map((c) => (
                    <label key={c} className="chip">
                      <input type="checkbox" name="countries" value={c} defaultChecked={study.countries.includes(c)} disabled={readonly} /> {c}
                    </label>
                  ))}
                </div>
              </fieldset>
            ))}
          </details>
          {!readonly && (
            <>
              <div className="fz-inline fz-run">
                <BusyButton label={runs.length ? "Run the public search again" : "Run the public search"} busyLabel="Searching every registry and catalogue…" hint="This can take a minute or more." testid="fz-run" />
                <button type="submit" formAction={saveSearchScope} className="secondary" data-testid="fz-scope-save">
                  Save without searching
                </button>
              </div>
              <p className="small muted">
                The search uses the condition and countries above (saved with it): the trial registries (ClinicalTrials.gov, EU CTIS, ISRCTN, DRKS) and every real-world data source in Site Intelligence. Each run is kept as a dated copy.
              </p>
            </>
          )}
        </form>
      </section>

      {snap && current && (
        <>
          <section className="card" id="fz-results" data-testid="fz-run-result">
            <h2>Found on {current.ranAt.toISOString().slice(0, 16).replace("T", " ")} UTC</h2>
            <p className="small muted" data-testid="fz-searched-with">
              Searched with: condition &quot;{snap.params.condition}&quot; · countries {snap.params.countries.length ? snap.params.countries.join(", ") : "all"}
              {snap.params.since ? ` · trial registries: studies starting ${snap.params.since} or later (from the study period "${snap.params.sinceFrom}")` : ""} · run by {current.ranBy}
              {runs.length > 1 && ` · ${runs.length} runs kept`}
            </p>
            {changes && (
              <p className={changeCount(changes) ? "issue-warning" : "small muted"} data-testid="fz-run-changes">
                {changeCount(changes)
                  ? `Since the run before (${prev!.ranAt.toISOString().slice(0, 10)}): ${changes.newRecords.length} new and ${changes.goneRecords.length} no longer listed data sources naming the condition; ${changes.newInstitutions.length} new and ${changes.goneInstitutions.length} no longer listed trial institutions; ${changes.changedInstitutions.length} with changed study or recruiting counts.`
                  : `No changes since the run before (${prev!.ranAt.toISOString().slice(0, 10)}).`}
              </p>
            )}
            <p className="fz-label-real small">Real public data · declared by holders and registries · not the partner network · not eligible-patient counts</p>
            {snap.rwd.summary.headline && <p>{snap.rwd.summary.headline}</p>}
            {snap.rwd.summary.points.length > 0 && (
              <ul className="small">
                {snap.rwd.summary.points.map((p, i) => (
                  <li key={i}>{p}</li>
                ))}
              </ul>
            )}
            {snap.rwd.error && <p className="issue-error">Real-world data sources: {snap.rwd.error}</p>}
            {snap.registries.error && <p className="issue-error">Trial registries: {snap.registries.error}</p>}
            {snap.registries.notes.map((n, i) => (
              <p key={i} className="issue-warning small">
                {n}
              </p>
            ))}
          </section>

          <form action={keepCandidates} data-testid="fz-pick">
            <input type="hidden" name="id" value={study.id} />
            <input type="hidden" name="runId" value={current.id} />
            <section className="card">
              <div className="fz-head">
                <h2>
                  Data sources naming the condition <span className="muted small">{strong.length}</span>
                </h2>
                {!readonly && (
                  <span className="fz-keepall">
                    {strong.some((r) => !candidateKeys.has(r.key)) && (
                      <button type="submit" name="all" value="rec" className="secondary" data-testid="fz-keep-all-records">
                        Keep all {strong.filter((r) => !candidateKeys.has(r.key)).length} not yet kept
                      </button>
                    )}
                    <button type="submit" data-testid="fz-keep">
                      Keep the ticked ones as candidates
                    </button>
                  </span>
                )}
              </div>
              {strong.length ? (
                <div className="table-scroll">
                  <table className="fz-records" data-testid="fz-records" data-pick-group>
                    <thead>
                      <tr>
                        <th scope="col">
                          Keep {!readonly && <SelectAll label="Tick all data sources naming the condition" testId="fz-records-all" open={strong.filter((r) => !candidateKeys.has(r.key)).length} />}
                        </th>
                        <th scope="col">Source</th>
                        <th scope="col">Data source</th>
                        <th scope="col">Holder</th>
                        <th scope="col">Countries</th>
                        <th scope="col">Declared size</th>
                        <th scope="col">Data model</th>
                        <th scope="col">Genetic or biomarker data</th>
                        <th scope="col">Period</th>
                      </tr>
                    </thead>
                    <tbody>
                      {strong.map((r) => (
                        <tr key={r.key} data-testid="fz-record">
                          <td>{candidateKeys.has(r.key) ? <span className="fz-kept">Candidate</span> : <input type="checkbox" name="pick" value={`rec:${r.key}`} aria-label={`Keep ${r.title}`} disabled={readonly} />}</td>
                          <td className="small">{r.sourceLabel}</td>
                          <td>{r.url ? <a href={r.url} target="_blank" rel="noreferrer">{r.title}</a> : r.title}</td>
                          <td className="small">{r.holder || "–"}</td>
                          <td className="small">{r.meta.countries.join(", ") || "not stated"}</td>
                          <td className="small">{r.size || "not stated"}</td>
                          <td className="small">{r.meta.dataModel ?? "not stated"}</td>
                          <td className="small">{r.meta.genomic === null ? "not stated" : r.meta.genomic ? "captured" : "not captured"}</td>
                          <td className="small">{r.meta.periodFrom || r.meta.periodTo ? `${r.meta.periodFrom?.slice(0, 4) ?? "?"}–${r.meta.periodTo?.slice(0, 4) ?? ""}` : "not stated"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="muted">No data source names the condition in the chosen countries.</p>
              )}
              {weak.length > 0 && (
                <details className="fz-weak" data-pick-group>
                  <summary className="small">{weak.length} weaker matches (description only, general sources, broad registries or collections)</summary>
                  {!readonly && (
                    <p className="fz-keepall small">
                      <SelectAll label="Tick all weaker matches listed" testId="fz-weak-all" open={weakListed.filter((r) => !candidateKeys.has(r.key)).length} />
                      {weakListed.some((r) => !candidateKeys.has(r.key)) && (
                        <button type="submit" name="all" value="weak" className="secondary small" data-testid="fz-keep-all-weak">
                          Keep all {weakListed.filter((r) => !candidateKeys.has(r.key)).length} not yet kept
                        </button>
                      )}
                      {weak.length > WEAK_LISTED && <span className="muted">The first {WEAK_LISTED} are listed.</span>}
                    </p>
                  )}
                  <ul className="small">
                    {weakListed.map((r) => (
                      <li key={r.key}>
                        {!candidateKeys.has(r.key) && <input type="checkbox" name="pick" value={`rec:${r.key}`} aria-label={`Keep ${r.title}`} disabled={readonly} />} {r.sourceLabel}:{" "}
                        {r.url ? <a href={r.url} target="_blank" rel="noreferrer">{r.title}</a> : r.title} <span className="muted">({r.matchLabel}{r.size ? `, ${r.size}` : ""})</span>
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            </section>

            <section className="card">
              <h2>
                Institutions with trial experience in the condition{" "}
                <span className="muted small">
                  {nf(snap.registries.institutions.length)} institutions shown, from {nf(snap.registries.studies)} {snap.registries.studies === 1 ? "study" : "studies"}
                </span>
              </h2>
              {snap.registries.institutions.length > 0 && (
                <p className="small muted" data-testid="fz-studies-hint">
                  {snap.registries.studyIndex
                    ? `Click a number to see the studies behind it, with links to each registry entry. Recent starts: from ${recentFrom} on (planned dates count). Real-world papers open in OpenAlex.`
                    : "This run was saved before the studies behind each number were kept: run the search again to open them from the table."}
                </p>
              )}
              {snap.registries.institutions.length ? (
                <div className="table-scroll">
                  <table className="fz-insts" data-testid="fz-institutions" data-pick-group>
                    <thead>
                      <tr>
                        <th scope="col">
                          Keep {!readonly && <SelectAll label="Tick all institutions" testId="fz-institutions-all" open={snap.registries.institutions.filter((i) => !candidateKeys.has(`inst:${i.key}`)).length} />}
                        </th>
                        <th scope="col">Institution</th>
                        <th scope="col">Place</th>
                        <th scope="col">Studies</th>
                        <th scope="col">Observational</th>
                        <th scope="col">Recruiting now</th>
                        <th scope="col">Recent starts</th>
                        <th scope="col">Real-world papers</th>
                        <th scope="col">Lead sponsors (internal)</th>
                      </tr>
                    </thead>
                    <tbody>
                      {snap.registries.institutions.map((i, row) => (
                        <tr key={i.key}>
                          <td>{candidateKeys.has(`inst:${i.key}`) ? <span className="fz-kept">Candidate</span> : <input type="checkbox" name="pick" value={`inst:${i.key}`} aria-label={`Keep ${i.name}`} disabled={readonly} />}</td>
                          <td>{i.ror ? <a href={rorUrl(i.ror)} target="_blank" rel="noreferrer" title="Open this institution in the Research Organization Registry (ROR)">{i.name}</a> : i.name}</td>
                          <td className="small">{[i.city, i.country].filter(Boolean).join(", ")}</td>
                          <td>
                            <StudyCount id={`fz-sp-${row}-all`} n={i.studies} inst={i} index={snap.registries.studyIndex} filter="all" recentFrom={recentFrom} />
                          </td>
                          <td>
                            <StudyCount id={`fz-sp-${row}-observational`} n={i.observational} inst={i} index={snap.registries.studyIndex} filter="observational" recentFrom={recentFrom} />
                          </td>
                          <td>
                            <StudyCount id={`fz-sp-${row}-recruiting`} n={i.recruiting} inst={i} index={snap.registries.studyIndex} filter="recruiting" recentFrom={recentFrom} />
                          </td>
                          <td>
                            <StudyCount id={`fz-sp-${row}-recent`} n={i.recent} inst={i} index={snap.registries.studyIndex} filter="recent" recentFrom={recentFrom} />
                          </td>
                          <td>
                            {i.papers != null && i.papersUrl ? (
                              <a href={i.papersUrl} target="_blank" rel="noreferrer" title="Open these papers in OpenAlex" data-testid="fz-papers-link">
                                {i.papers}
                              </a>
                            ) : (
                              (i.papers ?? "–")
                            )}
                          </td>
                          <td className="small muted">{i.sponsors.join("; ")}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="muted">No institutions found in the trial registries.</p>
              )}
              {!readonly && (
                <p className="fz-keepall">
                  <button type="submit">Keep the ticked ones as candidates</button>
                  {snap.registries.institutions.some((i) => !candidateKeys.has(`inst:${i.key}`)) && (
                    <button type="submit" name="all" value="inst" className="secondary" data-testid="fz-keep-all-institutions">
                      Keep all {snap.registries.institutions.filter((i) => !candidateKeys.has(`inst:${i.key}`)).length} institutions not yet kept
                    </button>
                  )}
                  <span className="small muted">Tick boxes, or the &quot;All&quot; box in the table&apos;s header, then keep them; already kept rows show &quot;Candidate&quot;.</span>
                </p>
              )}
            </section>
          </form>

          <section className="card small" data-testid="fz-source-lines">
            <h2>Sources</h2>
            <ul>
              {[...snap.registries.sourceLines, ...snap.rwd.sourceLines].map((l, i) => (
                <li key={i}>{l}</li>
              ))}
            </ul>
          </section>
        </>
      )}
    </>
  );
}
