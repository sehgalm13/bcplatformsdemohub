import { ALL_COUNTRIES, COUNTRY_GROUPS } from "@/lib/site-intel-model";
import { isTicked, tickNote } from "@/lib/tick-model";
import { CountryPresets } from "./CountryPresets";

/** The countries asked about most stand first; the others, by region, open under them. */
const FIRST_COUNTRIES = ["Germany", "France", "Italy", "Spain", "United Kingdom", "Netherlands", "Switzerland"];
const MORE_COUNTRIES = ALL_COUNTRIES.filter((c) => !FIRST_COUNTRIES.includes(c));

/** The countries of a search as tick boxes on the form, the same on both searches that start over the map. */
export function CountryField({ chosen, testid }: { chosen: ReadonlySet<string>; testid: string }) {
  const box = (c: string) => (
    <label key={c} className="chip">
      <input type="checkbox" name="countries" value={c} defaultChecked={isTicked(chosen, c)} /> {c}
    </label>
  );
  return (
    <fieldset className="si-countries" data-testid={testid} data-need="country">
      <legend>
        Countries <span className="muted small">({tickNote(chosen, ALL_COUNTRIES)})</span>
      </legend>
      <div className="chips">{FIRST_COUNTRIES.map(box)}</div>
      {/* Opened when one of them alone is ticked; with every country ticked the note above says it. */}
      <details className="sx-countries-more" data-more="" open={chosen.size > 0 && MORE_COUNTRIES.some((c) => chosen.has(c))}>
        <summary data-testid={testid === "si-countries" ? "si-more-countries" : `${testid}-more`}>{MORE_COUNTRIES.length} more countries</summary>
        {COUNTRY_GROUPS.map((g) => (
          <div key={g.label} className="si-country-group">
            <p className="small strong">{g.label}</p>
            <div className="chips">{g.countries.filter((c) => !FIRST_COUNTRIES.includes(c)).map(box)}</div>
          </div>
        ))}
      </details>
      <CountryPresets />
    </fieldset>
  );
}
