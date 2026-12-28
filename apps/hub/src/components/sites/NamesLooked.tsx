import { allNamesOf } from "@/lib/epi-fetch";

/** The names a search looked for, when its disease has several: the same list whichever was typed. For an "About these results" box. */
export function NamesLooked({ condition }: { condition: string }) {
  const names = allNamesOf(condition);
  return names.length > 1 ? <p data-testid="names-looked">Looked for: {names.join(", ")}.</p> : null;
}
