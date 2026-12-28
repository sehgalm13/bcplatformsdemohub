/**
 * Tick groups on the Site Intelligence forms (registries, study types, countries, source types, ...): what is
 * ticked is what is searched. A search link that names nothing for a group searches all of it, so every box
 * of that group is drawn ticked; a form with nothing ticked in a group is not sent (`SubmitButton` says which
 * group needs a tick). Pure, unit-tested.
 */

export interface Choice {
  v: string;
  n: number;
}

/** Nothing chosen means all was searched, so the box is drawn ticked. */
export const isTicked = (chosen: ReadonlySet<string>, v: string): boolean => chosen.size === 0 || chosen.has(v);

/**
 * The form's choices plus any chosen value the data does not offer (shown with 0), so a search that names a
 * value never shows as nothing ticked.
 */
export function choicesWith(choices: Choice[], chosen: Iterable<string>): Choice[] {
  const have = new Set(choices.map((c) => c.v));
  const extra = [...new Set(chosen)].filter((v) => !have.has(v)).map((v) => ({ v, n: 0 }));
  return [...choices, ...extra];
}

/** "all 12" when every box is ticked (or nothing was named), else "3 of 12 ticked". */
export function tickNote(chosen: ReadonlySet<string>, values: string[]): string {
  const n = chosen.size === 0 ? values.length : values.filter((v) => chosen.has(v)).length;
  return n >= values.length ? `all ${values.length}` : `${n} of ${values.length} ticked`;
}

/** What a closed tick group says: "All 42 countries", "Germany, Spain", "12 of 42 countries". */
export function tickedLabel(ticked: string[], total: number, noun: string): string {
  if (ticked.length === 0) return `No ${noun} ticked`;
  if (ticked.length >= total) return `All ${total} ${noun}`;
  return ticked.length <= 3 && ticked.join(", ").length <= 44 ? ticked.join(", ") : `${ticked.length} of ${total} ${noun}`;
}

/** The values drawn ticked: the chosen ones, or all when nothing was named. */
export const tickedOf = (chosen: ReadonlySet<string>, values: string[]): string[] => values.filter((v) => isTicked(chosen, v));

// ---------- country boxes grouped by region ----------

/** Regions in the order the forms show them (as on the registry search). */
export const REGIONS = ["EU and EEA", "Rest of Europe", "Rest of the world", "Other entries"] as const;
export type Region = (typeof REGIONS)[number];

const EU_EEA = new Set([
  "Austria", "Belgium", "Bulgaria", "Croatia", "Cyprus", "Czechia", "Czech Republic", "Denmark", "Estonia", "Finland", "France", "Germany",
  "Greece", "Hungary", "Iceland", "Ireland", "Italy", "Latvia", "Liechtenstein", "Lithuania", "Luxembourg", "Malta", "Netherlands", "Norway",
  "Poland", "Portugal", "Romania", "Slovakia", "Slovenia", "Spain", "Sweden",
  // Parts of member states inside the EU (outermost regions, Åland).
  "Åland Islands", "Réunion", "French Guiana", "Guadeloupe", "Martinique", "Mayotte", "Saint Martin", "Azores", "Madeira", "Canary Islands",
]);
const REST_OF_EUROPE = new Set([
  "United Kingdom", "Switzerland", "Turkey (Türkiye)", "Turkey", "Türkiye", "Albania", "Andorra", "Armenia", "Azerbaijan", "Belarus",
  "Bosnia and Herzegovina", "Faroe Islands", "Georgia", "Gibraltar", "Guernsey", "Holy See", "Isle of Man", "Jersey", "Kosovo", "Moldova",
  "Moldova, Republic of", "Monaco", "Montenegro", "North Macedonia", "Russia", "Russian Federation", "San Marino", "Serbia", "Ukraine",
]);
/** Entries in country lists that are not a country ("European Union", "Other"). */
const NOT_A_COUNTRY = new Set(["European Union", "Other", "Not stated", "Unknown"]);

/** The region a country name falls in, for grouping the boxes only (never used to filter). */
export function regionOfCountry(name: string): Region {
  if (EU_EEA.has(name)) return "EU and EEA";
  if (REST_OF_EUROPE.has(name)) return "Rest of Europe";
  if (NOT_A_COUNTRY.has(name)) return "Other entries";
  return "Rest of the world";
}

/** The choices grouped by region, in region order, each keeping its own order; empty regions left out. */
export function byRegion<T extends { v: string }>(choices: T[]): { region: Region; items: T[] }[] {
  return REGIONS.map((region) => ({ region, items: choices.filter((c) => regionOfCountry(c.v) === region) })).filter((g) => g.items.length > 0);
}
