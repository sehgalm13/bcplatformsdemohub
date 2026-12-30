import "server-only";
import { loadPatientSummary, loadUnify } from "@demo-hub/content";
import { getContent } from "./content";
import { SimulatorError, querySynthetic, quote } from "./simulator";
import { shared } from "./shared";
import type { DateFormat } from "./unify-model";

export interface EuSite {
  name: string;
  country: string;
  countryName: string;
  dateFormat: DateFormat;
}

/** The largest synthetic hospital in the EU: where the uploaded detailed patients are shown. */
export function euSite(): Promise<EuSite> {
  const kept = shared("eu-site", () => ({ site: null as Promise<EuSite> | null }));
  kept.site ??= read().catch((e) => {
    kept.site = null;
    throw e;
  });
  return kept.site;
}

async function read(): Promise<EuSite> {
  const { root } = getContent();
  const formats = loadUnify(root).date_formats;
  const [s] = await querySynthetic(`
    SELECT cs.care_site_name AS name, f.country_code AS cc, l.country_name AS country, count(*) AS n
      FROM feasibility_cohort f JOIN care_site cs USING (care_site_id) JOIN location l ON l.location_id = cs.location_id
     WHERE f.country_code IN (${loadPatientSummary(root).countries.map((c) => quote(c)).join(", ")}) GROUP BY ALL ORDER BY n DESC, name LIMIT 1`);
  if (!s) throw new SimulatorError("No synthetic hospital in the EU", 404);
  const country = String(s.cc);
  return { name: String(s.name), country, countryName: String(s.country), dateFormat: (formats[country] ?? formats.default ?? "YYYY-MM-DD") as DateFormat };
}
