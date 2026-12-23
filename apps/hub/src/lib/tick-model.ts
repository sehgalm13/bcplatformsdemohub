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
