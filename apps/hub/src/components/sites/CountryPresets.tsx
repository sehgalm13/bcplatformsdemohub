"use client";

import { useRef } from "react";

/** Country shortcuts: each ticks exactly its countries among the form's country boxes (others untick). */
export const COUNTRY_PRESETS: { label: string; countries: string[] }[] = [
  {
    label: "EU 27",
    countries: [
      "Austria", "Belgium", "Bulgaria", "Croatia", "Cyprus", "Czechia", "Denmark", "Estonia", "Finland", "France", "Germany", "Greece", "Hungary",
      "Ireland", "Italy", "Latvia", "Lithuania", "Luxembourg", "Malta", "Netherlands", "Poland", "Portugal", "Romania", "Slovakia", "Slovenia", "Spain", "Sweden",
    ],
  },
  { label: "Nordics", countries: ["Denmark", "Finland", "Iceland", "Norway", "Sweden"] },
  { label: "DACH", countries: ["Germany", "Austria", "Switzerland"] },
  { label: "Benelux", countries: ["Belgium", "Netherlands", "Luxembourg"] },
  { label: "Big five (EU and UK)", countries: ["Germany", "France", "Italy", "Spain", "United Kingdom"] },
];

/**
 * Quick picks that tick boxes in the surrounding form without running the search, so nothing typed is
 * lost. Countries a form does not offer are simply skipped.
 */
export function CountryPresets() {
  const ref = useRef<HTMLParagraphElement>(null);
  // "all" ticks every country box, [] none; the change event lets the search button re-check its tick groups.
  const pick = (countries: string[] | "all") => {
    const form = ref.current?.closest("form");
    if (!form) return;
    for (const box of form.querySelectorAll<HTMLInputElement>('input[type=checkbox][name="countries"]')) box.checked = countries === "all" || countries.includes(box.value);
    // Nothing ticked stays out of sight.
    for (const d of form.querySelectorAll<HTMLDetailsElement>("details[data-more]")) if (d.querySelector("input:checked")) d.open = true;
    form.dispatchEvent(new Event("change", { bubbles: true }));
  };
  return (
    <p className="small si-presets" ref={ref} data-testid="si-presets">
      Quick pick:{" "}
      {COUNTRY_PRESETS.map((p) => (
        <span key={p.label}>
          <button type="button" className="linklike" onClick={() => pick(p.countries)}>
            {p.label}
          </button>
          {" · "}
        </span>
      ))}
      <button type="button" className="linklike" onClick={() => pick("all")} data-testid="si-preset-all">
        All
      </button>
      {" · "}
      <button type="button" className="linklike" onClick={() => pick([])}>
        Clear
      </button>
      <span className="muted"> (ticks the boxes; nothing runs until you search)</span>
    </p>
  );
}
