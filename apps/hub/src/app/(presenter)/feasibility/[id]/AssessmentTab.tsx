import Link from "next/link";
import { landscape, publicLimits, type PublicSnapshot } from "@/lib/feasibility-public-model";
import { savePublicAssessment } from "../actions";

export interface PublicAssessment {
  verdict: "enough" | "partners" | "not-feasible";
  rationale: string;
  approach: string;
  limits: string;
  nextSteps: { action: string; owner: string; date: string }[];
  by?: string;
  at?: string;
}
export const VERDICT_TEXT = {
  enough: "Public data answers this question",
  partners: "Feasible to pursue: partner counts needed (Version 2)",
  "not-feasible": "Not feasible with the sources found",
} as const;

export function AssessmentTab({
  studyId,
  snap,
  notCheckable,
  candidates,
  saved,
  readonly,
}: {
  studyId: string;
  snap: PublicSnapshot | null;
  notCheckable: string[];
  candidates: { name: string; country: string; fit: Record<string, string> }[];
  saved: PublicAssessment | null;
  readonly: boolean;
}) {
  if (!snap)
    return (
      <p className="card muted">
        Run the <Link href={`/feasibility/${studyId}?tab=public`}>public search</Link> first: the assessment is written from what it found.
      </p>
    );
  const land = landscape(snap);
  const limits = publicLimits(snap, notCheckable);
  const approach = saved?.approach ?? candidates.map((c) => `${c.name}${c.country ? ` (${c.country})` : ""}`).join("; ");
  return (
    <>
      <section className="card" data-testid="fz-landscape">
        <h2>Landscape by country</h2>
        <p className="small muted">From the public search of {snap.ranAt.slice(0, 10)}. Declared sizes are shown per source and never added up: sources overlap.</p>
        <div className="table-scroll">
          <table>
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
                    {c.institutions} ({c.recruitingInstitutions})
                  </td>
                  <td>{c.claims}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="card" data-testid="fz-limits">
        <h2>What public data cannot tell</h2>
        <ul>
          {limits.map((l, i) => (
            <li key={i}>{l}</li>
          ))}
        </ul>
      </section>

      <section className="card" data-testid="fz-assess-form">
        <h2>Your assessment</h2>
        {saved?.at && (
          <p className="small muted">
            Saved by {saved.by} on {saved.at.slice(0, 16).replace("T", " ")}. The customer sees the verdict, rationale, sources to approach, limits and next steps: no pricing,
            competitors or other customers&apos; names.
          </p>
        )}
        <form action={savePublicAssessment} className="fz-form">
          <input type="hidden" name="id" value={studyId} />
          <fieldset>
            <legend>Verdict</legend>
            <div className="fz-radios">
              {(Object.keys(VERDICT_TEXT) as (keyof typeof VERDICT_TEXT)[]).map((v) => (
                <label key={v} className="chip">
                  <input type="radio" name="verdict" value={v} defaultChecked={saved?.verdict === v} required disabled={readonly} /> {VERDICT_TEXT[v]}
                </label>
              ))}
            </div>
          </fieldset>
          <label>
            Rationale <span className="muted small">(why this verdict, in two to five sentences)</span>
            <textarea name="rationale" rows={4} defaultValue={saved?.rationale ?? ""} disabled={readonly} required />
          </label>
          <label>
            Data sources and countries to approach
            <textarea name="approach" rows={3} defaultValue={approach} disabled={readonly} />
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
              <button type="submit" data-testid="fz-save-assessment">
                Save the assessment
              </button>
            </div>
          )}
        </form>
      </section>
    </>
  );
}
