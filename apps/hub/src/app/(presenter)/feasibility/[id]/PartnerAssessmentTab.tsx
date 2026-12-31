import type { StudyType } from "@/lib/feasibility-model";
import { precisionLines, shownRows } from "@/lib/feasibility-partner-model";
import { partnerLimits, type PartnerData } from "@/lib/feasibility-partners";
import { FIT_HELP, FIT_ITEMS, FIT_RATINGS } from "@/lib/feasibility-public-model";
import { KeepDraft } from "@/components/feasibility/KeepDraft";
import { T } from "@/components/feasibility/Term";
import { InfoTip } from "@/components/sites/Info";
import { ratePartner, savePartnerAssessment } from "../actions";
import { NextStepRows } from "./NextStepRows";
import type { PublicAssessment } from "./AssessmentTab";

export const PARTNER_VERDICT_TEXT = {
  feasible: "Feasible",
  conditions: "Feasible with conditions",
  "not-feasible": "Not feasible",
} as const;
const RATING_TEXT = { yes: "Yes", partly: "Partly", no: "No", unknown: "Unknown" } as const;

export function PartnerAssessmentTab({ studyId, studyTypes, pd, saved, readonly }: { studyId: string; studyTypes: StudyType[]; pd: PartnerData; saved: PublicAssessment | null; readonly: boolean }) {
  const names = pd.answered.map((r) => r.sp.partner.name);
  const precision = precisionLines(studyTypes, pd.metrics, pd.pooled);
  const open = pd.rows.filter((r) => r.sp.status === "not_sent" || r.sp.status === "sent");
  return (
    <>
      {open.length > 0 && (
        <p className="card issue-warning" data-testid="fz-open-partners">
          Still waiting for {open.map((r) => r.sp.partner.name).join(", ")}. The assessment can be saved once every partner is received, declined or excluded.
        </p>
      )}
      <section className="card" data-testid="fz-pooled">
        <h2>Counts by partner and pooled</h2>
        {names.length ? (
          <div className="table-scroll">
            <table className="si-table fs-counts">
              <thead>
                <tr>
                  <th scope="col">Count</th>
                  {names.map((n) => (
                    <th key={n} scope="col">
                      {n}
                    </th>
                  ))}
                  <th scope="col">Pooled</th>
                </tr>
              </thead>
              <tbody>
                {shownRows(pd.pooled).map((p) => (
                  <tr key={p.metric.key} data-testid="fz-pooled-row">
                    <th scope="row" className="small">
                      {p.metric.label}
                    </th>
                    {p.perPartner.map((v, i) => (
                      <td key={i}>{v}</td>
                    ))}
                    <td>
                      <strong>{p.pooled}</strong>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="muted">No partner marked as received yet.</p>
        )}
      </section>

      {precision.length > 0 && (
        <section className="card" data-testid="fz-precision">
          <h2>What the pooled counts allow</h2>
          <ul className="fz-precision">
            {precision.map((p, i) => (
              <li key={i}>
                <strong>{p.title}:</strong> <span data-testid="fz-plain">{p.plain}</span>
                <details className="small">
                  <summary>The figures and how they are computed</summary>
                  <p>
                    <T>{p.text}</T>
                  </p>
                  <p className="muted">{p.formula}</p>
                </details>
              </li>
            ))}
          </ul>
        </section>
      )}

      {pd.answered.length > 0 && (
        <section className="card" data-testid="fz-partner-fits">
          <h2>
            <T>Fit for purpose</T> <InfoTip title="Fit for purpose" text="From what the partner told you: relevance (right patients and variables) and reliability (data model, period, provenance). Large enough: is the partner's final cohort, in the counts above, large enough for the question?" />
          </h2>
          <div className="table-scroll">
            <table className="si-table fs-fits">
              <thead>
                <tr>
                  <th scope="col">Partner</th>
                  {FIT_ITEMS.map((f) => (
                    <th key={f.id} scope="col" title={f.id === "size" ? "Is the partner's final cohort large enough for the question?" : FIT_HELP[f.id]}>
                      {f.label}
                    </th>
                  ))}
                  {!readonly && <th scope="col" aria-label="Save" />}
                </tr>
              </thead>
              <tbody>
                {pd.answered.map(({ sp }) => (
                  <tr key={sp.id} id={`sp-${sp.id}`} data-testid="fz-partner-fit">
                    <th scope="row">
                      {sp.partner.name}
                      <span className="si-place">
                        {[sp.partner.country, sp.dataAsOf && `data as of ${sp.dataAsOf}`, ...((sp.governance ?? []) as { step: string; duration: string }[]).map((g) => `${g.step}${g.duration ? `: ${g.duration}` : ""}`)].filter(Boolean).join(" · ")}
                      </span>
                    </th>
                    {FIT_ITEMS.map((f) => {
                      const v = ((sp.fit ?? {}) as Record<string, string>)[f.id] ?? "unknown";
                      return (
                        <td key={f.id}>
                          <select form={`fit-${sp.id}`} name={`fit_${f.id}`} defaultValue={v} data-rating={v} disabled={readonly} aria-label={`${f.label} for ${sp.partner.name}`}>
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
                        <form action={ratePartner} id={`fit-${sp.id}`}>
                          <input type="hidden" name="id" value={studyId} />
                          <input type="hidden" name="spId" value={sp.id} />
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

      <div className="fs-verdict">
      <section className="card" data-testid="fz-partner-limits">
        <h2>What these counts cannot tell</h2>
        <ul>
          {partnerLimits(pd).map((l, i) => (
            <li key={i}>{l}</li>
          ))}
        </ul>
      </section>

      <section className="card" data-testid="fz-partner-assess-form">
        <h2>Your assessment</h2>
        <form action={savePartnerAssessment} className="fz-form" id="fz-partner-assess">
          <KeepDraft formId="fz-partner-assess" />
          <input type="hidden" name="id" value={studyId} />
          <fieldset>
            <legend>Verdict</legend>
            <div className="fz-radios">
              {(Object.keys(PARTNER_VERDICT_TEXT) as (keyof typeof PARTNER_VERDICT_TEXT)[]).map((v) => (
                <label key={v} className="chip">
                  <input type="radio" name="verdict" value={v} defaultChecked={saved?.verdict === v} required disabled={readonly} /> {PARTNER_VERDICT_TEXT[v]}
                </label>
              ))}
            </div>
          </fieldset>
          <label>
            Rationale <InfoTip title="Rationale" text="Why this verdict, in two to five sentences." />
            <textarea name="rationale" rows={4} defaultValue={saved?.rationale ?? ""} disabled={readonly} required />
          </label>
          <label>
            Conditions or partners to start with <InfoTip title="Conditions or partners to start with" text="What the verdict depends on, or which partners to start with. Shown to the customer." />
            <textarea name="approach" rows={2} defaultValue={saved?.approach ?? ""} disabled={readonly} />
          </label>
          <label>
            Limits to add <span className="muted small">(optional)</span> <InfoTip title="Limits to add" text="Anything else the counts cannot tell. The list above is already in the report." />
            <textarea name="limits" rows={3} defaultValue={saved?.limits ?? ""} disabled={readonly} />
          </label>
          <NextStepRows saved={saved?.nextSteps ?? []} readonly={readonly} />
          {!readonly && (
            <div>
              <button type="submit" disabled={open.length > 0} data-testid="fz-save-partner-assessment">
                Save the assessment
              </button>
            </div>
          )}
        </form>
      </section>
      </div>
    </>
  );
}
