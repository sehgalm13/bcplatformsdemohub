import "server-only";
import { revalidatePath } from "next/cache";
import { db } from "./db";
import { logStudy, type StoredReading } from "./feasibility";
import { ProtocolAiError, summariseProtocol } from "./protocol-ai";
import { layoutOf, selectedText } from "./protocol-layout";
import { checkSummary, itemsKey, type CheckedSummary, type SchematicItem } from "./study-summary-model";

/**
 * The study at a glance, as stored on the study (`FeasibilityStudy.summary`). Written in the background after
 * a full reading (or on "Write it again"), so the proposals show at once and the page refreshes itself while
 * it runs. Checked (`checkSummary`) before it is stored.
 */
export interface StoredSummary extends Partial<CheckedSummary> {
  status: "running" | "done" | "failed";
  startedAt: string;
  at?: string;
  by?: string;
  model?: string;
  promptVersion?: string;
  inputTokens?: number;
  outputTokens?: number;
  cacheReadTokens?: number;
  seconds?: number;
  error?: string;
  /** fingerprint of the criteria the summary was written with (`itemsKey`) */
  itemsKey?: string;
}

/** A job not done after this long was interrupted (a restart): the page says so and offers to write it again. */
export const SUMMARY_STALE_MS = 10 * 60 * 1000;

export function summaryOf(stored: unknown): StoredSummary | null {
  const s = stored as StoredSummary | null;
  if (!s || typeof s !== "object" || !s.status) return null;
  if (s.status === "running" && Date.now() - Date.parse(s.startedAt) > SUMMARY_STALE_MS) return { ...s, status: "failed", error: "Writing the summary was interrupted (the server restarted). Write it again." };
  return s;
}

/**
 * The criteria the summary and the schematic use: confirmed items plus the reading's proposals still waiting
 * for a decision (dropped ones left out), so accepting a proposal unchanged does not count as a change.
 */
export function summaryItems(
  items: { id: string; kind: string; arm: string; wording: string; quote: string; window: string; values: unknown; decision?: string }[],
  reading: { proposals: Pick<StoredReading["proposals"][number], "status" | "kind" | "arm" | "wording" | "quote" | "window" | "values" | "decision">[] } | null,
): { items: (SchematicItem & { decision?: string })[]; from: "confirmed" | "proposals" | "none"; pending: number } {
  const pending = (reading?.proposals ?? []).filter((p) => p.status === "pending");
  const out: (SchematicItem & { decision?: string })[] = [
    ...items.map((i) => ({ id: i.id, kind: i.kind, arm: i.arm, wording: i.wording, quote: i.quote, window: i.window, values: (i.values ?? {}) as SchematicItem["values"], decision: i.decision })),
    ...pending.map((p) => ({ id: "", kind: p.kind, arm: p.arm, wording: p.wording, quote: p.quote, window: p.window ?? "", values: p.values as SchematicItem["values"], decision: p.decision })),
  ];
  return { items: out, from: pending.length ? "proposals" : items.length ? "confirmed" : "none", pending: pending.length };
}

/** What the readers found, as lines for the summary request. */
export function readersFound(items: { kind: string; arm: string; wording: string; window?: string; decision?: string }[]): string {
  return items
    .map((i) => `- ${i.kind}${i.arm ? ` (${i.arm})` : ""}: ${i.wording}${i.window ? ` [window: ${i.window}]` : ""}${i.decision ? ` (decision raised: ${i.decision})` : ""}`)
    .join("\n");
}

/** Mark the summary as being written; the caller runs `summaryJob` after its answer is sent. */
export async function startSummary(id: string): Promise<string> {
  const startedAt = new Date().toISOString();
  const prev = summaryOf((await db.feasibilityStudy.findUnique({ where: { id }, select: { summary: true } }))?.summary);
  // the last summary stays visible while the new one is written
  await db.feasibilityStudy.update({ where: { id }, data: { summary: { ...(prev?.status === "done" ? prev : {}), status: "running", startedAt } as object } });
  return startedAt;
}

export async function summaryJob(id: string, by: string, startedAt: string) {
  const mine = async () => summaryOf((await db.feasibilityStudy.findUnique({ where: { id }, select: { summary: true } }))?.summary)?.startedAt === startedAt;
  try {
    const s = await db.feasibilityStudy.findUniqueOrThrow({ where: { id }, include: { items: { orderBy: { order: "asc" } } } });
    if (s.aiAllowed !== true) throw new ProtocolAiError("The customer has not allowed sending the protocol to an AI service.");
    const set = summaryItems(s.items, s.reading as unknown as StoredReading | null);
    const run = await summariseProtocol(selectedText(s.protocolText, layoutOf(s.protocolPages)), readersFound(set.items));
    const checked = checkSummary(s.protocolText, run.output);
    if (!(await mine())) return;
    const stored: StoredSummary = {
      status: "done",
      startedAt,
      at: new Date().toISOString(),
      by,
      model: run.usage.model,
      promptVersion: run.promptVersion,
      inputTokens: run.usage.inputTokens,
      outputTokens: run.usage.outputTokens,
      cacheReadTokens: run.usage.cacheReadTokens,
      seconds: run.seconds,
      itemsKey: itemsKey(set.items),
      ...checked,
    };
    await db.feasibilityStudy.update({ where: { id }, data: { summary: stored as object } });
    await logStudy(
      id,
      by,
      "study summary written by AI",
      `${run.usage.model}, prompt v${run.promptVersion}: ${checked.overview.length} points, ${checked.drugs.length} medicines, ${checked.gaps.length} gaps, ${checked.design.groups.length} groups, ${checked.design.windows.length} windows; ${checked.dropped.length} dropped; ${run.usage.inputTokens} in (${run.usage.cacheReadTokens} from cache) / ${run.usage.outputTokens} out; ${Math.round(run.seconds)} s`,
    );
  } catch (e) {
    if (!(await mine().catch(() => false))) return;
    const error = e instanceof ProtocolAiError ? e.message : "Writing the summary failed. Write it again.";
    const prev = summaryOf((await db.feasibilityStudy.findUnique({ where: { id }, select: { summary: true } }))?.summary);
    await db.feasibilityStudy
      .update({ where: { id }, data: { summary: { ...(prev ?? {}), status: "failed", startedAt, error } as object } })
      .catch(() => {});
    await logStudy(id, by, "study summary failed", error).catch(() => {});
  }
  revalidatePath(`/feasibility/${id}`);
}
