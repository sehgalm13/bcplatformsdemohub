import { byRegion, isTicked, type Choice } from "@/lib/tick-model";

/**
 * A tab's country boxes, grouped by region (EU and EEA, rest of Europe, rest of the world, other entries) as on
 * the registry search; each box shows how many records the copy holds for it. Drawn ticked when searched.
 */
export function CountryChoices({ choices, chosen }: { choices: Choice[]; chosen: ReadonlySet<string> }) {
  return (
    <>
      {byRegion(choices).map((g) => (
        <div key={g.region} className="si-country-group" data-region={g.region}>
          <p className="small strong">{g.region}</p>
          <div className="chips">
            {g.items.map((c) => (
              <label key={c.v} className="chip">
                <input type="checkbox" name="countries" value={c.v} defaultChecked={isTicked(chosen, c.v)} /> {c.v} <span className="muted small">({c.n})</span>
              </label>
            ))}
          </div>
        </div>
      ))}
    </>
  );
}
