/**
 * The steps of a running Site Intelligence search as the waiting screen shows them. Only what really happens: every step is
 * reported by the code that does it, with its own counts, and the bar is the share of steps done (never a clock).
 */
export type StageState = "waiting" | "running" | "done" | "skipped" | "failed";
export interface Stage {
  id: string;
  label: string;
  state: StageState;
  /** What it is doing, then what it found. */
  note: string;
  /** How far it is, when it counts something (trial records read of all). */
  done?: number;
  total?: number;
  /** Its share of the bar: long steps count for more. */
  weight: number;
}
export interface ProgressAnswer {
  /** Tells one run of a search from the next. */
  run: number;
  seconds: number;
  finished: boolean;
  stages: Stage[];
}

type Params = Record<string, string | string[] | undefined>;
/** One search, whatever the order of its address's parts: the page and the browser work it out alike. */
export function searchKey(from: Params | URLSearchParams): string {
  const pairs = from instanceof URLSearchParams ? [...from] : Object.entries(from).flatMap(([k, v]) => [v ?? []].flat().map((x) => [k, x] as [string, string]));
  return pairs
    .filter(([k, v]) => v !== "" && k !== "part")
    .map(([k, v]) => `${k}=${v}`)
    .sort()
    .join("&");
}

const over = (s: Stage) => s.state === "done" || s.state === "skipped" || s.state === "failed";
/** How many steps are over without a gap, from the first on. */
export const overInOrder = (stages: Stage[]) => {
  const at = stages.findIndex((s) => !over(s));
  return at < 0 ? stages.length : at;
};
/**
 * The steps one after the other, as the list shows them (the user's request, 2 January 2027): the work itself runs side by side,
 * which is quicker, so a later step can be over while an earlier one still runs. It is ticked when its turn comes. `ticked`: how
 * many are ticked already; the next one runs, the others wait.
 */
export function inOrder(stages: Stage[], ticked: number): Stage[] {
  const n = Math.min(ticked, overInOrder(stages));
  return stages.map((s, i) => (i < n ? s : i > n ? { ...s, state: "waiting", note: "", done: undefined, total: undefined } : over(s) ? { ...s, state: "running" } : s.state === "waiting" ? { ...s, state: "running" } : s));
}
/** Steps that are over, of all. */
export const stepsDone = (stages: Stage[]) => stages.filter(over).length;
/** The share of the work done, 0 to 1: finished steps, and what a counting step has done of its own. */
export function progressShare(stages: Stage[]): number {
  const all = stages.reduce((n, s) => n + s.weight, 0);
  if (!all) return 0;
  return stages.reduce((n, s) => n + s.weight * (over(s) ? 1 : s.state === "running" && s.total ? Math.min(1, (s.done ?? 0) / s.total) : 0), 0) / all;
}
