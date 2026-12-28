import type { ReactNode } from "react";
import { ALL_COUNTRIES, COUNTRY_GROUPS } from "@/lib/site-intel-model";
import { isTicked, tickedOf, type Choice } from "@/lib/tick-model";
import { CountryChoices } from "./CountryChoices";
import { CountryPresets } from "./CountryPresets";
import { TickMenu } from "./TickMenu";

/** The countries of a search as one field: the hub's own list, or (`choices`) those a source's copy holds, with their records. */
export function CountryMenu({ testid, legend = "Countries", chosen, choices }: { testid: string; legend?: ReactNode; chosen: ReadonlySet<string>; choices?: Choice[] }) {
  const values = choices ? choices.map((c) => c.v) : ALL_COUNTRIES;
  return (
    <TickMenu legend={legend} need="country" noun="countries" ticked={tickedOf(chosen, values)} total={values.length} testid={testid}>
      <CountryPresets />
      {choices ? (
        <CountryChoices choices={choices} chosen={chosen} />
      ) : (
        COUNTRY_GROUPS.map((g) => (
          <div key={g.label} className="si-country-group">
            <p className="small strong">{g.label}</p>
            <div className="chips">
              {g.countries.map((c) => (
                <label key={c} className="chip">
                  <input type="checkbox" name="countries" value={c} defaultChecked={isTicked(chosen, c)} /> {c}
                </label>
              ))}
            </div>
          </div>
        ))
      )}
    </TickMenu>
  );
}
