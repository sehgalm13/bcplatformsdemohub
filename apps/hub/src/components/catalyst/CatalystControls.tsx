"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { readPrompt, type PromptVocabulary } from "@/lib/catalyst-prompt";
import { toSearchParams, type SimulatorRequestInput } from "@/lib/simulator-query";

/**
 * Catalyst 360 (illustrative): a typed question, read by keyword matching as you type. Each
 * recognised phrase is highlighted with what it was read as; nothing is guessed.
 */
export function PromptBox({ vocab, initial, examples }: { vocab: PromptVocabulary; initial: string; examples: string[] }) {
  const router = useRouter();
  const [text, setText] = useState(initial);
  const [pending, start] = useTransition();
  const reading = useMemo(() => readPrompt(text, vocab), [text, vocab]);
  const run = (t: string) => start(() => router.push(`/catalyst?tool=catalyst-360&prompt=${encodeURIComponent(t)}`, { scroll: false }));
  return (
    <div className={`ct-prompt ${pending ? "refetching" : ""}`}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          run(text);
        }}
      >
        <label className="ct-prompt-label" htmlFor="ct-prompt">
          Ask a research question
        </label>
        <div className="ct-prompt-row">
          <input id="ct-prompt" value={text} onChange={(e) => setText(e.target.value)} data-testid="catalyst-prompt" autoComplete="off" />
          <button type="submit" disabled={Boolean(reading.problem)} data-testid="catalyst-ask">
            Ask
          </button>
        </div>
      </form>
      <p className="ct-reading" aria-live="polite" data-testid="catalyst-reading">
        <span className="ct-reading-head">Read as:</span>{" "}
        {reading.problem ? (
          <span className="issue-error">{reading.problem}</span>
        ) : (
          reading.matches.map((m) => (
            <span key={`${m.start}-${m.kind}`} className={`ct-chip ct-chip-${m.kind}`} title={`"${m.text}"`}>
              {m.meaning}
            </span>
          ))
        )}
      </p>
      <div className="ct-examples">
        <span className="small muted">Examples:</span>
        {examples.map((x) => (
          <button
            key={x}
            type="button"
            className="ct-example"
            onClick={() => {
              setText(x);
              run(x);
            }}
          >
            {x}
          </button>
        ))}
      </div>
    </div>
  );
}

export interface CriteriaMeta {
  indications: {
    id: string;
    name: string;
    stages: string[];
    subtypes: { name: string; values: string[] } | null;
    biomarkers: { id: string; name: string; labels: { positive: string; negative: string } }[];
    treatments: { id: string; name: string }[];
    minAge: number;
  }[];
  countries: { code: string; name: string }[];
}

/** Cohort Composer criteria: clinical, demographic and molecular. Each change re-runs the cohort. */
export function CriteriaForm({ meta, value, segment, tool }: { meta: CriteriaMeta; value: SimulatorRequestInput; segment: string; tool: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const ind = meta.indications.find((i) => i.id === value.indication) ?? meta.indications[0];
  const go = (next: SimulatorRequestInput, seg = segment) => {
    const q = toSearchParams(next);
    if (next.countries.length === meta.countries.length) q.delete("countries");
    q.set("tool", tool);
    if (tool === "composer") q.set("segment", seg);
    start(() => router.push(`/catalyst?${q}`, { scroll: false }));
  };
  const toggle = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
  const bm = (id: string) => value.biomarkers?.find((b) => b.id === id)?.status ?? "";
  return (
    <form className={`ct-criteria ${pending ? "refetching" : ""}`} onSubmit={(e) => e.preventDefault()} data-testid="catalyst-criteria">
      <fieldset>
        <legend>Clinical</legend>
        <label>
          Indication
          <select
            value={ind.id}
            onChange={(e) => go({ indication: e.target.value, countries: value.countries }, "country")}
            data-testid="catalyst-indication"
          >
            {meta.indications.map((i) => (
              <option key={i.id} value={i.id}>
                {i.name}
              </option>
            ))}
          </select>
        </label>
        {tool === "composer" && ind.stages.length > 0 && (
          <div className="ct-checks" role="group" aria-label="Stage">
            <span>Stage</span>
            {ind.stages.map((s) => (
              <label key={s}>
                <input type="checkbox" checked={value.stages?.includes(s) ?? false} onChange={() => go({ ...value, stages: toggle(value.stages ?? [], s) })} /> {s}
              </label>
            ))}
          </div>
        )}
        {tool === "composer" && ind.subtypes && (
          <div className="ct-checks" role="group" aria-label={ind.subtypes.name}>
            <span>{ind.subtypes.name}</span>
            {ind.subtypes.values.map((s) => (
              <label key={s}>
                <input type="checkbox" checked={value.subtypes?.includes(s) ?? false} onChange={() => go({ ...value, subtypes: toggle(value.subtypes ?? [], s) })} /> {s}
              </label>
            ))}
          </div>
        )}
        {tool === "composer" && (
          <label>
            First-line treatment
            <select value={value.treatment ?? ""} onChange={(e) => go({ ...value, treatment: e.target.value || undefined })}>
              <option value="">Any</option>
              {ind.treatments.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </label>
        )}
      </fieldset>
      {tool === "composer" && (
        <fieldset>
          <legend>Demographic</legend>
          <div className="ct-age">
            <label>
              Age from
              <input
                type="number"
                min={0}
                max={120}
                defaultValue={value.minAge ?? ind.minAge}
                onBlur={(e) => go({ ...value, minAge: Number(e.target.value) || 0 })}
              />
            </label>
            <label>
              to
              <input type="number" min={0} max={120} defaultValue={value.maxAge ?? 120} onBlur={(e) => go({ ...value, maxAge: Number(e.target.value) || 120 })} />
            </label>
          </div>
        </fieldset>
      )}
      <fieldset>
        <legend>{tool === "composer" ? "Countries" : "Countries"}</legend>
        <div className="ct-checks ct-countries">
          {meta.countries.map((c) => (
            <label key={c.code} title={c.name}>
              <input
                type="checkbox"
                checked={value.countries.includes(c.code)}
                onChange={() => {
                  const next = toggle(value.countries, c.code);
                  if (next.length) go({ ...value, countries: next });
                }}
              />{" "}
              {c.code}
            </label>
          ))}
        </div>
      </fieldset>
      {tool === "composer" && ind.biomarkers.length > 0 && (
        <fieldset>
          <legend>Molecular</legend>
          {ind.biomarkers.map((b) => (
            <label key={b.id}>
              {b.name}
              <select
                value={bm(b.id)}
                onChange={(e) => {
                  const others = (value.biomarkers ?? []).filter((x) => x.id !== b.id);
                  const st = e.target.value as "" | "tested" | "positive" | "negative";
                  go({ ...value, biomarkers: st ? [...others, { id: b.id, status: st }] : others });
                }}
              >
                <option value="">Any</option>
                <option value="tested">Tested</option>
                <option value="positive">{b.labels.positive}</option>
                <option value="negative">{b.labels.negative}</option>
              </select>
            </label>
          ))}
        </fieldset>
      )}
    </form>
  );
}

/** Segment picker for the Cohort Composer. */
export function SegmentPicker({ dims, value }: { dims: { id: string; label: string }[]; value: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <label className={`ct-segment ${pending ? "refetching" : ""}`}>
      Segment by{" "}
      <select
        value={value}
        data-testid="catalyst-segment"
        onChange={(e) => {
          const q = new URLSearchParams(window.location.search);
          q.set("segment", e.target.value);
          start(() => router.push(`/catalyst?${q}`, { scroll: false }));
        }}
      >
        {dims.map((d) => (
          <option key={d.id} value={d.id}>
            {d.label}
          </option>
        ))}
      </select>
    </label>
  );
}
