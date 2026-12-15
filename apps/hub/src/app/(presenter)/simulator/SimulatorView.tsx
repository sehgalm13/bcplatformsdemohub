"use client";

import { useEffect, useRef, useState } from "react";
import { CompletenessHeatmap } from "@/components/charts/CompletenessHeatmap";
import { Funnel } from "@/components/charts/Funnel";
import { HeroNumber } from "@/components/charts/HeroNumber";
import { SiteMap } from "@/components/charts/SiteMap";
import { SurvivalCurves } from "@/components/charts/SurvivalCurves";
import { TreatmentBars } from "@/components/charts/TreatmentBars";
import { SyntheticLabel } from "@/components/charts/common";
import { toSearchParams, type SimulatorRequestInput, type SimulatorResult } from "@/lib/simulator-query";
import { sitesSearchHref } from "@/lib/site-intel-model";

const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

export interface IndicationMeta {
  id: string;
  name: string;
  minAge: number;
  stages: string[];
  subtypes: { name: string; values: string[] } | null;
  biomarkers: { id: string; name: string; labels: { positive: string; negative: string } }[];
  treatments: { id: string; name: string }[];
  survival: boolean;
}

type Status = "tested" | "positive" | "negative";

interface Props {
  indications: IndicationMeta[];
  countries: { code: string; name: string }[];
  dataTypes: { id: string; name: string }[];
  initial: SimulatorRequestInput;
  initialResult: SimulatorResult | null;
  initialError: string | null;
}

const toggle = (list: string[], v: string, on: boolean) => (on ? [...list, v] : list.filter((x) => x !== v));

export function SimulatorView({ indications, countries, dataTypes, initial, initialResult, initialError }: Props) {
  const [req, setReq] = useState<SimulatorRequestInput>(initial);
  const [result, setResult] = useState<SimulatorResult | null>(initialResult);
  const [error, setError] = useState<string | null>(initialError);
  const [busy, setBusy] = useState(false);
  const first = useRef(true);

  const ind = indications.find((i) => i.id === req.indication) ?? indications[0];
  const set = (patch: Partial<SimulatorRequestInput>) => setReq((r) => ({ ...r, ...patch }));
  const bmStatus = (id: string) => req.biomarkers?.find((b) => b.id === id)?.status ?? "";

  // Re-run on every change (debounced); the previous result stays on screen, dimmed.
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (!req.countries.length) return;
    const ctrl = new AbortController();
    const t = setTimeout(async () => {
      setBusy(true);
      try {
        const res = await fetch("/api/simulator", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(req),
          signal: ctrl.signal,
        });
        const body = await res.json();
        if (!res.ok) setError(body.error ?? "Request failed");
        else {
          setResult(body);
          setError(null);
          window.history.replaceState(null, "", `/simulator?${toSearchParams(req)}`);
        }
      } catch {
        /* aborted */
      } finally {
        setBusy(false);
      }
    }, 250);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [req]);

  return (
    <>
      <div className="card" data-testid="criteria">
        <div className="criteria">
          <label>
            Indication
            <select
              value={req.indication}
              onChange={(e) =>
                set({ indication: e.target.value, stages: [], subtypes: [], biomarkers: [], treatment: undefined, survivalBy: "treatment" })
              }
            >
              {indications.map((i) => (
                <option key={i.id} value={i.id}>
                  {i.name}
                </option>
              ))}
            </select>
          </label>
          <fieldset>
            <legend>Countries</legend>
            <div className="chips">
              {countries.map((c) => (
                <label key={c.code} className="chip">
                  <input
                    type="checkbox"
                    checked={req.countries.includes(c.code)}
                    onChange={(e) => set({ countries: toggle(req.countries, c.code, e.target.checked) })}
                  />
                  {c.name}
                </label>
              ))}
            </div>
          </fieldset>
          <label>
            Age at diagnosis
            <span style={{ display: "flex", gap: 4, alignItems: "center", fontWeight: 400 }}>
              <input type="number" style={{ width: 70 }} min={0} max={120} value={req.minAge ?? 18} onChange={(e) => set({ minAge: Number(e.target.value) })} />
              to
              <input type="number" style={{ width: 70 }} min={0} max={120} value={req.maxAge ?? 120} onChange={(e) => set({ maxAge: Number(e.target.value) })} />
            </span>
          </label>
          {ind.stages.length > 0 && (
            <fieldset>
              <legend>Stage</legend>
              <div className="chips">
                {ind.stages.map((s) => (
                  <label key={s} className="chip">
                    <input type="checkbox" checked={req.stages?.includes(s) ?? false} onChange={(e) => set({ stages: toggle(req.stages ?? [], s, e.target.checked) })} />
                    {s}
                  </label>
                ))}
              </div>
            </fieldset>
          )}
          {ind.subtypes && (
            <fieldset>
              <legend>{ind.subtypes.name}</legend>
              <div className="chips">
                {ind.subtypes.values.map((s) => (
                  <label key={s} className="chip">
                    <input type="checkbox" checked={req.subtypes?.includes(s) ?? false} onChange={(e) => set({ subtypes: toggle(req.subtypes ?? [], s, e.target.checked) })} />
                    {s}
                  </label>
                ))}
              </div>
            </fieldset>
          )}
          {ind.biomarkers.map((b) => (
            <label key={b.id}>
              {b.name}
              <select
                value={bmStatus(b.id)}
                onChange={(e) => {
                  const rest = (req.biomarkers ?? []).filter((x) => x.id !== b.id);
                  set({ biomarkers: e.target.value ? [...rest, { id: b.id, status: e.target.value as Status }] : rest });
                }}
              >
                <option value="">Any</option>
                <option value="tested">Tested</option>
                <option value="positive">{cap(b.labels.positive)}</option>
                <option value="negative">{cap(b.labels.negative)}</option>
              </select>
            </label>
          ))}
          <label>
            First-line treatment
            <select value={req.treatment ?? ""} onChange={(e) => set({ treatment: e.target.value || undefined })}>
              <option value="">Any</option>
              {ind.treatments.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </label>
          <fieldset>
            <legend>Must have</legend>
            <div className="chips">
              {dataTypes
                .filter((d) => d.id !== "diagnoses")
                .map((d) => (
                  <label key={d.id} className="chip">
                    <input type="checkbox" checked={req.dataTypes?.includes(d.id) ?? false} onChange={(e) => set({ dataTypes: toggle(req.dataTypes ?? [], d.id, e.target.checked) })} />
                    {d.name}
                  </label>
                ))}
            </div>
          </fieldset>
          <label>
            Min. follow-up (months)
            <input type="number" style={{ width: 90 }} min={0} max={240} value={req.minFollowUp ?? 0} onChange={(e) => set({ minFollowUp: Number(e.target.value) })} />
          </label>
        </div>
        {req.countries.length === 0 && <p className="issue-error">Choose at least one country.</p>}
        <p className="small muted no-print" data-testid="sim-sites-link">
          For presenters: real candidate sites for this indication and these countries are in{" "}
          <a href={sitesSearchHref(ind.name, req.countries.map((code) => countries.find((c) => c.code === code)?.name ?? code))}>Site Intelligence</a> (public
          registries, internal).
        </p>
      </div>

      {error && <p className="issue-error">{error}</p>}

      {result && (
        <div className={busy ? "refetching" : undefined} data-testid="simulator-result">
          <div className="sim-top">
            <div className="card">
              <HeroNumber result={result} />
              <ol className="criteria-list">
                {result.criteria.map((c) => (
                  <li key={c}>{c}</li>
                ))}
              </ol>
            </div>
            <div className="card">
              <div className="chart-head">
                <h2>Where the patients are</h2>
                <SyntheticLabel />
              </div>
              <p className="chart-sub">Patients meeting all criteria, by synthetic site. Sites and countries are synthetic, not the partner network.</p>
              <SiteMap result={result} maxHeight={520} />
            </div>
          </div>
          <div className="sim-grid">
            <div className="card sim-wide">
              <div className="chart-head">
                <h2>How each criterion narrows the cohort</h2>
                <SyntheticLabel />
              </div>
              <Funnel result={result} />
            </div>
            <div className="card">
              <div className="chart-head">
                <h2>First-line treatment</h2>
                <SyntheticLabel />
              </div>
              <p className="chart-sub">Share of patients by country, before any treatment criterion.</p>
              <TreatmentBars result={result} />
            </div>
            <div className="card">
              <div className="chart-head">
                <h2>Data completeness by site</h2>
                <SyntheticLabel />
              </div>
              <p className="chart-sub">Share of the final cohort with each data type. What each site can and cannot answer.</p>
              <CompletenessHeatmap result={result} />
            </div>
            {ind.survival && (
              <div className="card sim-wide">
                <div className="chart-head">
                  <h2>{result.survival?.title ?? "Overall survival"}</h2>
                  <span style={{ display: "flex", gap: 12, alignItems: "center" }}>
                    <label style={{ display: "flex", gap: 6, alignItems: "center" }}>
                      Compare by
                      <select value={req.survivalBy ?? "treatment"} onChange={(e) => set({ survivalBy: e.target.value })}>
                        <option value="treatment">First-line treatment</option>
                        {ind.biomarkers.map((b) => (
                          <option key={b.id} value={`biomarker:${b.id}`}>
                            {b.name} status
                          </option>
                        ))}
                      </select>
                    </label>
                    <SyntheticLabel />
                  </span>
                </div>
                <p className="chart-sub">Kaplan-Meier estimate for patients with mortality follow-up. Up to three largest groups.</p>
                <SurvivalCurves result={result} />
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}
