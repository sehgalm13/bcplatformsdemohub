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
/** Steps that are over, of all. */
export const stepsDone = (stages: Stage[]) => stages.filter(over).length;
/** The share of the work done, 0 to 1: finished steps, and what a counting step has done of its own. */
export function progressShare(stages: Stage[]): number {
  const all = stages.reduce((n, s) => n + s.weight, 0);
  if (!all) return 0;
  return stages.reduce((n, s) => n + s.weight * (over(s) ? 1 : s.state === "running" && s.total ? Math.min(1, (s.done ?? 0) / s.total) : 0), 0) / all;
}
