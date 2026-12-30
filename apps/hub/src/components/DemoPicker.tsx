"use client";

import { Fragment } from "react";
import type { DetailedChoices, DetailedView } from "@/lib/unify";
import { Info } from "./sites/Info";

/**
 * Which patient a demo shows: one of the indications of the synthetic extract, or an uploaded detailed patient by disease (and,
 * when several have it, which of them). Without an upload it is the plain list of indications.
 */
export function DemoPicker({ value, options, choices, detailed, raw = false, testId, onPick }: { value: string; options: { id: string; name: string }[]; choices: DetailedChoices; detailed?: DetailedView; raw?: boolean; testId: string; onPick: (q: { indication?: string; patient?: string }) => void }) {
  const list = options.map((x) => (
    <option key={x.id} value={x.id}>
      {x.name}
    </option>
  ));
  const Box = detailed ? "span" : Fragment;
  return (
    <Box {...(detailed ? { className: "dp-picker" } : {})}>
      <label className="ev-picker">
        Indication:{" "}
        <select
          value={detailed ? `patient:${detailed.disease}` : value}
          data-testid={testId}
          onChange={(e) => {
            const v = e.target.value;
            onPick(v.startsWith("patient:") ? { patient: v.slice(8) } : { indication: v });
          }}
        >
          {choices.areas.length ? <optgroup label="From the large synthetic dataset">{list}</optgroup> : list}
          {choices.areas.map((a) => (
            <optgroup key={a.area} label={`Detailed patients: ${a.area.toLowerCase()}`}>
              {a.options.map((o) => (
                <option key={o.id} value={`patient:${o.id}`}>
                  {o.name}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
      </label>
      {detailed && (
        <label className="ev-picker">
          Patient:{" "}
          <select value={detailed.key} data-testid={`${testId}-patient`} onChange={(e) => onPick({ patient: e.target.value })}>
            {detailed.people.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ))}
          </select>
        </label>
      )}
      {detailed && <AboutDetailed patient={detailed.key} raw={raw} />}
    </Box>
  );
}

/** Where the detailed patients come from, behind the "i". */
export function AboutDetailed({ patient, raw = false }: { patient?: string; raw?: boolean }) {
  return (
    <Info title="About the detailed patients" testid="dp-about">
      <ul>
        <li>
          <strong>Nobody is real.</strong> The patients were made with Synthea, an open-source generator of synthetic patients (The MITRE Corporation, Apache 2.0). It models care in the United States, so some medicines, vaccines and units differ from
          Europe.
        </li>
        {raw && (
          <li>
            <strong>The raw files are real</strong> in the sense that Synthea wrote them: the csv files of these same patients, before any conversion. Every record was looked up in OMOP by its day and its original code. Names, addresses, identifiers and answers to social questions were left out before the upload. What is decided in the review step is not saved.
          </li>
        )}
        <li>{raw ? "Under “Hospital systems (scripted)” they" : "They"} are shown at a synthetic hospital in the EU. Which system holds a record, its local codes, patient numbers, date formats, staff and times are scripted for the demo; contact and insurance details are placeholders.</li>
        <li>
          Their records were converted to OMOP with the open-source tool ETL-Synthea (OHDSI), <strong>not with BC Unify</strong>. Everything else shown is in the patient&apos;s history. What the history does not hold is &ldquo;nothing recorded&rdquo;.
        </li>
        <li>A few patients show one disease: good for a patient&apos;s story, never for statistics. Synthetic histories can hold values a clinician would not expect.</li>
        <li>Codes: SNOMED CT (© SNOMED International, used under licence), LOINC (© Regenstrief Institute), RxNorm (U.S. National Library of Medicine), CVX (CDC) and ICD-10 (© World Health Organization).</li>
        {patient && (
          <li>
            <a href={`/data/patients?patient=${patient}`}>This patient&apos;s whole history</a>
          </li>
        )}
      </ul>
    </Info>
  );
}
