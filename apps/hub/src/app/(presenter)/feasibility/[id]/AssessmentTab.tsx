import Link from "next/link";
import { InfoTip } from "@/components/sites/Info";
import { FIT_HELP, FIT_ITEMS, FIT_RATINGS, landscape, publicLimits, type PublicSnapshot } from "@/lib/feasibility-public-model";
import { KeepDraft } from "@/components/feasibility/KeepDraft";
import { T } from "@/components/feasibility/Term";
import type { StudyType } from "@/lib/feasibility-model";
import { precisionLines } from "@/lib/feasibility-partner-model";
import { PARTNER_VERDICT, VERDICT_TEXT, type HospitalPart } from "@/lib/feasibility-report-model";
import { countLimits, type CountData } from "@/lib/study-counts";
import { saveAssessment } from "../actions";
import { rateAsked } from "../hospital-actions";
import { NextStepRows } from "./NextStepRows";

export interface SavedAssessment {
  verdict: string;
  rationale: string;
  approach: string;
  limits: string;
  nextSteps: { action: string; owner: string; date: string }[];
  by?: string;
  at?: string;
}
const RATING_TEXT = { yes: "Yes", partly: "Partly", no: "No", unknown: "Unknown" } as const;

/** The verdict, with what it rests on beside it: what came back from those asked, and what public data shows. */
export function AssessmentTab({
  studyId,
  studyTypes,
  snap,
  notCheckable,
  suggested,
  hospitals,
  cd,
  saved,
  before,
  late,
  readonly,
}: {
  studyId: string;
  studyTypes: StudyType[];
  snap: PublicSnapshot;
  notCheckable: string[];
  /** Whom to approach, before anything was written. */
  suggested: string;
  /** What those asked answered; null while nobody has. */
  hospitals: HospitalPart | null;
  cd: CountData;
  saved: SavedAssessment | null;
  /** The verdict on public data, to start from once somebody answered. */
  before: SavedAssessment | null;
  /** Something came in or was read again after it was saved. */
  late: boolean;
  readonly: boolean;
}) {
  const answered = !!hospitals;
  const verdicts: Record<string, string> = answered ? PARTNER_VERDICT : VERDICT_TEXT;
  const start = saved ?? before;
  const approach = saved?.approach ?? suggested;
  const land = landscape(snap);
  const limits = [...countLimits(cd), ...publicLimits(snap, notCheckable)];
  const precision = precisionLines(studyTypes, cd.metrics, cd.pooled);
  const cohort = cd.pooled.find((p) => p.metric.key === "cohort");
  return (
    <>
      {hospitals && (
        <section className="card" data-testid="as-answers">
          <h2>
            What those asked say <small>{hospitals.answered} of {hospitals.asked} answered</small>
          </h2>
          <ul className="as-points">
            <li>
              {hospitals.interested === null ? "Nobody said whether they would take part" : <><strong>{hospitals.interested}</strong> would take part</>}{hospitals.declined ? `; ${hospitals.declined} declined` : ""}.
            </li>
            {hospitals.eligible && (
              <li>
                <strong>{hospitals.eligible}</strong> eligible patients a year, as {hospitals.eligibleFrom} {hospitals.eligibleFrom === 1 ? "hospital estimates" : "hospitals estimate"} it.
              </li>
            )}
            {cohort && cd.given.length > 0 && (
              <li>
                <strong>{cohort.pooled}</strong> patients meet every criterion in the records of {cd.given.length} {cd.given.length === 1 ? "place" : "places"}.
              </li>
            )}
            {precision.map((p) => (
              <li key={p.title}>{p.plain}</li>
            ))}
          </ul>
          <p className="small">
            <Link href={`/feasibility/${studyId}?tab=answers`}>Every answer</Link>
            {cd.given.length > 0 && (
              <>
                {" · "}
                <Link href={`/feasibility/${studyId}?tab=answers&view=counts`}>Every count</Link>
              </>
            )}
          </p>
        </section>
      )}
      {late && !readonly && (
        <p className="issue-warning small" data-testid="fz-assess-older">
          Something came in after this was saved. Read it once more and save it again.
        </p>
      )}
      <div className="fs-verdict">
      <section className="card" data-testid="fz-assess-form">
        <h2>Your verdict</h2>
        {saved?.at && (
          <p className="small muted">
            Saved by {saved.by} on {saved.at.slice(0, 16).replace("T", " ")}
          </p>
        )}
        <form action={saveAssessment} className="fz-form" id="fz-assess">
          <KeepDraft formId="fz-assess" />
          <input type="hidden" name="id" value={studyId} />
          <fieldset>
            <legend>Verdict</legend>
            <div className="fz-radios">
              {(Object.keys(verdicts)).map((v) => (
                <label key={v} className="chip">
                  <input type="radio" name="verdict" value={v} defaultChecked={saved?.verdict === v} required disabled={readonly} /> <T>{verdicts[v]}</T>
                </label>
              ))}
            </div>
          </fieldset>
          <label>
            Rationale <InfoTip title="Rationale" text="Why this verdict, in two to five sentences: what is known now, and what it leaves open." />
            <textarea name="rationale" rows={4} defaultValue={start?.rationale ?? ""} disabled={readonly} required />
          </label>
          <label>
            {answered ? "Conditions, or whom to start with" : "Whom to approach"} <InfoTip title="Shown to the customer" text={answered ? "What the verdict depends on, or which hospitals to start with." : "Which hospitals and data sources to ask next, by name and country."} />
            <textarea name="approach" rows={3} defaultValue={approach} disabled={readonly} />
          </label>
          <label>
            Limits to add <span className="muted small">(optional)</span> <InfoTip title="Limits to add" text="Anything else nobody can tell yet. The list beside this is in the report already." />
            <textarea name="limits" rows={3} defaultValue={start?.limits ?? ""} disabled={readonly} />
          </label>
          <NextStepRows saved={start?.nextSteps ?? []} readonly={readonly} />
          {!readonly && (
            <div>
              <button type="submit" data-testid="fz-save-assessment">
                Save the verdict
              </button>
            </div>
          )}
        </form>
      </section>
      <section className="card" data-testid="fz-limits">
        <h2>What this cannot tell</h2>
        <ul>
          {limits.map((l) => (
            <li key={l}>{l}</li>
          ))}
        </ul>
      </section>
      </div>
      {cd.given.length > 0 && (
        <section className="card" data-testid="fz-partner-fits">
          <h2>
            <T>Fit for purpose</T> <InfoTip title="Fit for purpose" text="From what it told you: relevance (right patients and variables) and reliability (data model, period, provenance). Large enough: is its final cohort, in the counts above, large enough for the question?" />
          </h2>
          <div className="table-scroll">
            <table className="si-table fs-fits">
              <thead>
                <tr>
                  <th scope="col">Hospital</th>
                  {FIT_ITEMS.map((f) => (
                    <th key={f.id} scope="col" title={f.id === "size" ? "Is its final cohort large enough for the question?" : FIT_HELP[f.id]}>
                      {f.label}
                    </th>
                  ))}
                  {!readonly && (
                    <th scope="col">
                      <span className="sr-only">Save</span>
                    </th>
                  )}
                </tr>
              </thead>
              <tbody>
                {cd.given.map(({ h }) => (
                  <tr key={h.id} id={`fit-${h.id}`} data-testid="fz-partner-fit">
                    <th scope="row">
                      {h.name}
                      <span className="si-place">
                        {[h.country, h.dataAsOf && `data as of ${h.dataAsOf}`, ...h.governance.map((g) => `${g.step}${g.duration ? `: ${g.duration}` : ""}`)].filter(Boolean).join(" · ")}
                      </span>
                    </th>
                    {FIT_ITEMS.map((f) => {
                      const v = h.fit[f.id] ?? "unknown";
                      return (
                        <td key={f.id}>
                          <select form={`fit-${h.id}`} name={`fit_${f.id}`} defaultValue={v} data-rating={v} disabled={readonly} aria-label={`${f.label} for ${h.name}`}>
                            {FIT_RATINGS.map((r) => (
                              <option key={r} value={r}>
                                {RATING_TEXT[r]}
                              </option>
                            ))}
                          </select>
                        </td>
                      );
                    })}
                    {!readonly && (
                      <td>
                        <form action={rateAsked} id={`fit-${h.id}`}>
                          <input type="hidden" name="id" value={studyId} />
                          <input type="hidden" name="h" value={h.id} />
                          <button type="submit" className="secondary">
                            Save ratings
                          </button>
                        </form>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
      <section className="card" data-testid="fz-landscape">
        <h2>
          Landscape by country <small>as found on {new Date(snap.ranAt).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" })}</small>{" "}
          <InfoTip title="Landscape by country" text="Declared sizes are shown per source and never added up: sources overlap. Data sources naming the condition are listed by their catalogue. Trial institutions: hospitals a registry lists as a site of a study of this disease; in brackets those recruiting now." />
        </h2>
        <div className="table-scroll">
          <table className="si-table fz-landscape">
            <thead>
              <tr>
                <th scope="col">Country</th>
                <th scope="col">Data sources naming the condition</th>
                <th scope="col">Declaring OMOP</th>
                <th scope="col">Declaring genetic or biomarker data</th>
                <th scope="col">Largest declared sizes</th>
                <th scope="col">Prior real-world studies (EMA)</th>
                <th scope="col">Trial institutions (recruiting now)</th>
                <th scope="col">Claims databases</th>
              </tr>
            </thead>
            <tbody>
              {land.map((c) => (
                <tr key={c.country} data-testid="fz-land-row">
                  <th scope="row">{c.country}</th>
                  <td>
                    {c.dataSources}
                    {c.sources.length > 0 && <span className="small muted"> ({c.sources.map((x) => `${x.label} ${x.n}`).join(", ")})</span>}
                  </td>
                  <td>{c.omop}</td>
                  <td>{c.genomic}</td>
                  <td className="small">{c.sizes.length ? c.sizes.map((x) => `${x.title}: ${x.size}`).join("; ") : "–"}</td>
                  <td>{c.studies}</td>
                  <td>
                    {c.atLeast ? "at least " : ""}
                    {c.institutions} ({c.recruitingInstitutions})
                  </td>
                  <td>{c.claims}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
