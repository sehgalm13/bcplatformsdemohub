/**
 * The five readers of a protocol (pure): which kinds of item each returns, how their proposals are
 * ordered, and how a reading of some readers is merged into an earlier reading. The instructions live in
 * content/feasibility/reading-prompt.md (shared rules) and content/feasibility/reading/<id>.md (tasks).
 */
import type { ReadingGroupId } from "@demo-hub/content";
import type { CheckedItem, ItemKind } from "./protocol-check";

export interface ReadingGroup {
  id: ReadingGroupId;
  label: string;
  kinds: ItemKind[];
}

export const READING_GROUPS: ReadingGroup[] = [
  { id: "eligibility", label: "Eligibility", kinds: ["inclusion", "exclusion"] },
  { id: "exposure-arms", label: "Exposure and arms", kinds: ["arm"] },
  { id: "outcomes", label: "Outcomes", kinds: ["outcome"] },
  { id: "covariates", label: "Covariates", kinds: ["covariate"] },
  { id: "period-index", label: "Period and index", kinds: ["period", "index"] },
];

export const groupOfKind = (kind: ItemKind): ReadingGroupId => READING_GROUPS.find((g) => g.kinds.includes(kind))!.id;
export const groupLabel = (id: string): string => READING_GROUPS.find((g) => g.id === id)?.label ?? id;
export const isGroupId = (id: string): id is ReadingGroupId => READING_GROUPS.some((g) => g.id === id);

/** What one reader did in a reading (stored with the reading, shown on the Protocol step). */
export interface GroupRun {
  id: ReadingGroupId;
  ok: boolean;
  /** Plain words, when the reader failed. */
  error?: string;
  /** Items it proposed and the hub kept, and how many it returned of another reader's kinds (left out). */
  kept: number;
  offTask: number;
  note: string;
  model: string;
  promptVersion: string;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  seconds: number;
  at: string;
}

const norm = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();
/** Two proposals (or a proposal and a confirmed item) are the same when kind, wording and quote agree. */
export const sameItem = (a: { kind: string; wording: string; quote: string }, b: { kind: string; wording: string; quote: string }) =>
  a.kind === b.kind && norm(a.quote) === norm(b.quote) && norm(a.wording) === norm(b.wording);

/** Order of the proposals on the page: by reader, each reader's items in the order it gave them. */
export function orderProposals<T extends Pick<CheckedItem, "kind">>(items: T[]): T[] {
  const g = (k: ItemKind) => READING_GROUPS.findIndex((x) => x.kinds.includes(k));
  return items.map((it, i) => ({ it, i })).sort((a, b) => g(a.it.kind) - g(b.it.kind) || a.i - b.i).map((x) => x.it);
}

/**
 * Merge a reading of some readers into the earlier proposals: the readers' pending proposals are
 * replaced; proposals already accepted or dropped stay as they were, and a new proposal that repeats one
 * of them, or an item already confirmed, is left out (so reading again never brings back a dropped item).
 */
export function mergeProposals<P extends { kind: ItemKind; wording: string; quote: string; status: string }>(
  earlier: P[],
  fresh: P[],
  groups: ReadingGroupId[],
  confirmed: { kind: string; wording: string; quote: string }[],
): { proposals: P[]; repeated: number } {
  const kept = earlier.filter((p) => p.status !== "pending" || !groups.includes(groupOfKind(p.kind)));
  const decided = kept.filter((p) => p.status !== "pending");
  let repeated = 0;
  const added: P[] = [];
  for (const p of fresh) {
    if ([...decided, ...confirmed, ...added].some((q) => sameItem(p, q))) {
      repeated++;
      continue;
    }
    added.push(p);
  }
  return { proposals: [...kept, ...added], repeated };
}
