import type { StudyType } from "@/lib/feasibility-model";
import { precisionLines, shownRows } from "@/lib/feasibility-partner-model";
import { partnerLimits, type PartnerData } from "@/lib/feasibility-partners";
import { FIT_ITEMS, FIT_RATINGS } from "@/lib/feasibility-public-model";
import { ratePartner, savePartnerAssessment } from "../actions";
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
            <table>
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
          <ul>
            {precision.map((p, i) => (
              <li key={i}>
                <strong>{p.title}:</strong> {p.text} <span className="small muted">({p.formula})</span>
              </li>
            ))}
          </ul>
          <p className="small muted">Precision is computed from the counts above with the formula shown; it is not a study result.</p>
        </section>
      )}

      {pd.answered.map(({ sp }) => (
        <section key={sp.id} id={`sp-${sp.id}`} className="card fz-cand" data-testid="fz-partner-fit">
          <h2>
            {sp.partner.name} <span className="muted small">{sp.partner.country}</span>
          </h2>
          <p className="small muted">
            {[sp.dataAsOf && `Data as of ${sp.dataAsOf}`, ...((sp.governance ?? []) as { step: string; duration: string }[]).map((g) => `${g.step}${g.duration ? `: ${g.duration}` : ""}`)].filter(Boolean).join(" · ") || "No governance steps recorded."}
          </p>
          <form action={ratePartner} className="fz-form">
            <input type="hidden" name="id" value={studyId} />
            <input type="hidden" name="spId" value={sp.id} />
            <div className="fz-row">
              {FIT_ITEMS.map((f) => (
                <label key={f.id}>
                  {f.label}
                  <select name={`fit_${f.id}`} defaultValue={((sp.fit ?? {}) as Record<string, string>)[f.id] ?? "unknown"} disabled={readonly}>
                    {FIT_RATINGS.map((r) => (
                      <option key={r} value={r}>
                        {RATING_TEXT[r]}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
            </div>
            {!readonly && (
              <div>
                <button type="submit" className="secondary">
                  Save ratings
                </button>
              </div>
            )}
          </form>
        </section>
      ))}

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
        <form action={savePartnerAssessment} className="fz-form">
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
            Rationale <span className="muted small">(why this verdict, in two to five sentences)</span>
            <textarea name="rationale" rows={4} defaultValue={saved?.rationale ?? ""} disabled={readonly} required />
          </label>
          <label>
            Conditions or partners to start with
            <textarea name="approach" rows={2} defaultValue={saved?.approach ?? ""} disabled={readonly} />
          </label>
          <label>
            Limits to add <span className="muted small">(the list above is included in the report)</span>
            <textarea name="limits" rows={3} defaultValue={saved?.limits ?? ""} disabled={readonly} />
          </label>
          <label>
            Next steps, one per line: action | owner | date
            <textarea name="nextSteps" rows={3} defaultValue={(saved?.nextSteps ?? []).map((s) => `${s.action} | ${s.owner} | ${s.date}`).join("\n")} disabled={readonly} />
          </label>
          {!readonly && (
            <div>
              <button type="submit" disabled={open.length > 0} data-testid="fz-save-partner-assessment">
                Save the assessment
              </button>
            </div>
          )}
        </form>
      </section>
    </>
  );
}
