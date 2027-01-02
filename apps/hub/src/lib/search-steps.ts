import { kindOf, paramsOf, type SearchSnapshot } from "./saved-search-model";
import { ALL_COUNTRIES } from "./site-intel-model";

/**
 * The path of a search through Site Intelligence (the user's decision, January 2027): one disease and one set of countries go
 * through every page in order, and then to the results. A page opens once the one before it was searched; nothing is searched
 * that the person has not seen. Pure; unit-tested.
 */
export type StepId = "sites" | "rwd";
export const STEPS: { id: StepId; label: string }[] = [
  { id: "sites", label: "Studies and sites" },
  { id: "rwd", label: "Real-world data sources" },
];
export const stepLabel = (id: StepId) => STEPS.find((s) => s.id === id)!.label;
export interface SearchStep {
  step: StepId;
  query: string;
}
type Params = Record<string, string | string[] | undefined>;

/** Pages of the path until January 2027; searches saved with them still show them. */
export const isFormerPage = (kind: unknown) => kind === "epi" || kind === "studies";
/** What stays the same on every page. No country means all of them. */
export interface Scope {
  condition: string;
  countries: string[];
}
/** The disease and countries of an address; null without a disease. Places that are no country ("European Union") are left behind. */
export function scopeOf(sp: Params): Scope | null {
  const first = Array.isArray(sp.condition) ? sp.condition[0] : sp.condition;
  // The database refuses invisible control characters.
  const condition = (first ?? "").replace(/[\0-\x1f\x7f]/g, " ").trim().replace(/\s+/g, " ").slice(0, 120);
  if (!condition) return null;
  const given = new Set((Array.isArray(sp.countries) ? sp.countries : (sp.countries ?? "").split(",")).map((c) => c.trim()));
  given.delete("");
  const countries = ALL_COUNTRIES.filter((c) => given.has(c));
  // Countries nobody knows are not "all countries".
  if (given.size && !countries.length) return null;
  return { condition, countries: countries.length === ALL_COUNTRIES.length ? [] : countries };
}
/**
 * A list of one holder, hospital or data source is not narrowed by the search it was opened from: `whole` leaves its countries
 * aside ("countries"), or its disease too ("all"), while the address still says which search it belongs to.
 */
export function listed<T extends Params>(sp: T): T {
  const whole = Array.isArray(sp.whole) ? sp.whole[0] : sp.whole;
  if (whole !== "countries" && whole !== "all") return sp;
  return { ...sp, countries: undefined, ...(whole === "all" ? { condition: undefined } : {}) };
}
export const runKey = (s: Scope) => `${s.condition.toLowerCase()}|${s.countries.join(",")}`;

const ADDRESS: Record<StepId, Record<string, string>> = { sites: {}, rwd: { mode: "rwd", cat: "all", go: "1" } };
/** A page's address for a disease and countries; `from` is one with settings of its own (of a saved search), which stay. */
export function stepQuery(step: StepId, s: Scope, from?: string): string {
  const p = new URLSearchParams(from);
  for (const k of ["condition", "countries", ...Object.keys(ADDRESS[step])]) p.delete(k);
  const q = new URLSearchParams({ ...ADDRESS[step], condition: s.condition });
  for (const c of s.countries) q.append("countries", c);
  for (const [k, v] of p) q.append(k, v);
  return q.toString();
}
export const resultsQuery = (s: Scope) => {
  const q = new URLSearchParams({ mode: "results", condition: s.condition });
  for (const c of s.countries) q.append("countries", c);
  return q.toString();
};

/** The page an address belongs to. The single real-world data sources are views of their page. */
export const stepOf = (sp: Params): StepId => (sp.mode === "rwd" ? "rwd" : "sites");
/** The first page not searched yet, before `upTo` (all of them for the results); null when the way is free. */
export function firstMissing(done: readonly StepId[], upTo: StepId | "results"): StepId | null {
  const before = upTo === "results" ? STEPS : STEPS.slice(0, STEPS.findIndex((s) => s.id === upTo));
  return before.find((s) => !done.includes(s.id))?.id ?? null;
}
export const nextStep = (id: StepId): StepId | "results" => STEPS[STEPS.findIndex((s) => s.id === id) + 1]?.id ?? "results";

/**
 * The pages of a saved search. One from before searches went through every page is completed with the others, so that running it
 * again gives a whole search; null for one that cannot be (a list without a disease, one data source alone, no countries for
 * the registries: never searched worldwide unasked).
 */
export function stepsOf(version: { query: string; steps?: unknown }): SearchStep[] | null {
  // Pages that are no longer part of the path (how common a disease is stands in its overview since January 2027) are left out.
  const kept = Array.isArray(version.steps) ? (version.steps as SearchStep[]).filter((x) => STEPS.some((s) => s.id === x.step)) : [];
  if (kept.length) return kept;
  const p = paramsOf(version.query);
  const kind = kindOf(p);
  const own: StepId | null = kind === "sites" ? "sites" : kind === "all" ? "rwd" : null;
  const scope = scopeOf(p);
  if ((!own && !isFormerPage(kind)) || !scope || (own !== "sites" && !scope.countries.length)) return null;
  return STEPS.map((s) => ({ step: s.id, query: s.id === own ? version.query : stepQuery(s.id, scope) }));
}

/** What the pages found as one saved result: the first page's, with the others beside it, and what could not be read. */
export function asOne(taken: { step: StepId; snapshot: SearchSnapshot | null }[]): SearchSnapshot | null {
  const [first, ...rest] = taken;
  if (!first?.snapshot) return null;
  // The head of a saved search says what was searched: every page that could be read.
  const searched = taken.filter((t) => t.snapshot).map((t) => stepLabel(t.step)).join(", ");
  return { ...first.snapshot, settings: first.snapshot.settings.map((s) => (s.label === "Searched" ? { ...s, value: searched } : s)), beside: { snapshots: rest.flatMap((t) => (t.snapshot ? [t.snapshot] : [])), not: rest.filter((t) => !t.snapshot).map((t) => `${stepLabel(t.step)} could not be read.`) } };
}
