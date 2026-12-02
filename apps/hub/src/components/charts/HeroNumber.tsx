"use client";

import type { SimulatorResult } from "@/lib/simulator-query";
import { SyntheticLabel } from "./common";

/** The single number the view leads with. */
export function HeroNumber({ result, caption = true }: { result: SimulatorResult; caption?: boolean }) {
  const sites = result.bySite.filter((s) => (s.count.value ?? 0) > 0 || s.count.value === null).length;
  const countries = result.byCountry.filter((c) => (c.count.value ?? 0) > 0 || c.count.value === null).length;
  return (
    <div className="hero" data-testid="hero">
      <SyntheticLabel />
      <div className={`hero-value${result.total.display.length > 5 ? " long" : ""}`} data-testid="hero-value">
        {result.total.display}
      </div>
      {caption && (
        <div className="hero-caption">
          patients meet all criteria, across {sites} synthetic site{sites === 1 ? "" : "s"} in {countries} countr
          {countries === 1 ? "y" : "ies"}.
        </div>
      )}
    </div>
  );
}
