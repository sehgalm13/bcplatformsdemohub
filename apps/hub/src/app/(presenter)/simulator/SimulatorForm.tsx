"use client";

import { useCallback, useEffect, useState } from "react";

const LABEL = "Illustrative (synthetic data)";

interface Props {
  indications: { id: string; name: string; biomarkers: { id: string; name: string }[] }[];
  countries: { code: string; name: string }[];
  initial: { indication: string; countries: string[]; biomarker: string };
  autoRun: boolean;
}

interface Result {
  label: string;
  indication: string;
  biomarker: string | null;
  rows: { country: string; code: string; count: number | null; display: string }[];
  total: string;
}

export function SimulatorForm({ indications, countries, initial, autoRun }: Props) {
  const [indication, setIndication] = useState(initial.indication);
  const [selected, setSelected] = useState<string[]>(initial.countries);
  const [biomarker, setBiomarker] = useState(initial.biomarker);
  const [minAge, setMinAge] = useState(18);
  const [maxAge, setMaxAge] = useState(120);
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const biomarkers = indications.find((i) => i.id === indication)?.biomarkers ?? [];

  const run = useCallback(async () => {
    setBusy(true);
    setError(null);
    const res = await fetch("/api/simulator", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        indication,
        countries: selected,
        biomarker: biomarker || undefined,
        minAge,
        maxAge,
      }),
    });
    const body = await res.json();
    setBusy(false);
    if (!res.ok) {
      setResult(null);
      setError(body.error ?? "Request failed");
    } else {
      setResult(body);
    }
  }, [indication, selected, biomarker, minAge, maxAge]);

  useEffect(() => {
    if (autoRun) void run();
    // Run once on load when opened from a storyline preset.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const max = Math.max(1, ...(result?.rows.map((r) => r.count ?? 0) ?? []));

  return (
    <>
      <div className="card">
        <form
          className="inline"
          onSubmit={(e) => {
            e.preventDefault();
            void run();
          }}
        >
          <label>
            Indication
            <select
              value={indication}
              onChange={(e) => {
                setIndication(e.target.value);
                setBiomarker("");
              }}
            >
              {indications.map((i) => (
                <option key={i.id} value={i.id}>
                  {i.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Biomarker
            <select value={biomarker} onChange={(e) => setBiomarker(e.target.value)}>
              <option value="">Any</option>
              {biomarkers.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name} detected
                </option>
              ))}
            </select>
          </label>
          <label>
            Min age
            <input type="number" value={minAge} min={0} max={120} onChange={(e) => setMinAge(Number(e.target.value))} />
          </label>
          <label>
            Max age
            <input type="number" value={maxAge} min={0} max={120} onChange={(e) => setMaxAge(Number(e.target.value))} />
          </label>
          <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
            <legend className="small" style={{ fontWeight: 600 }}>
              Countries
            </legend>
            {countries.map((c) => (
              <label key={c.code} style={{ display: "inline-flex", gap: 4, marginRight: 12, fontWeight: 400 }}>
                <input
                  type="checkbox"
                  checked={selected.includes(c.code)}
                  onChange={(e) =>
                    setSelected((s) => (e.target.checked ? [...s, c.code] : s.filter((x) => x !== c.code)))
                  }
                />
                {c.name}
              </label>
            ))}
          </fieldset>
          <button type="submit" disabled={busy || selected.length === 0}>
            {busy ? "Running…" : "Run"}
          </button>
        </form>
      </div>

      {error && <p className="issue-error">{error}</p>}

      {result && (
        <div className="card" data-testid="simulator-result">
          <p>
            <span className="label-synthetic" data-testid="synthetic-label">
              {/* Always the fixed label, whatever the server sends. */}
              {LABEL}
            </span>
          </p>
          <h2>
            {result.indication}
            {result.biomarker ? `, ${result.biomarker} detected` : ""}
          </h2>
          <table>
            <thead>
              <tr>
                <th>Country</th>
                <th>Patients</th>
                <th style={{ width: "50%" }} />
              </tr>
            </thead>
            <tbody>
              {result.rows.map((r) => (
                <tr key={r.code}>
                  <td>{r.country}</td>
                  <td>{r.display}</td>
                  <td>
                    <div className="bar" style={{ width: `${((r.count ?? 0) / max) * 100}%` }} />
                  </td>
                </tr>
              ))}
              <tr>
                <td>
                  <strong>Total</strong>
                </td>
                <td>
                  <strong>{result.total}</strong>
                </td>
                <td />
              </tr>
            </tbody>
          </table>
          <p className="muted small">
            Cells under 10 are suppressed. Synthetic extract only; not an estimate of real patient numbers.
          </p>
        </div>
      )}
    </>
  );
}
