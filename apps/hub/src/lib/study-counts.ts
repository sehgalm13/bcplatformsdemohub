import "server-only";
import { db } from "./db";
import type { CountValue } from "./feasibility-model";
import { countProblems, missingRequired, pooledTable, staleKeys, type Metric, type PackItem } from "./feasibility-partner-model";
import { askedHospitals } from "./hospitals";

/** The counts a study got back for its queries, from hospitals and data partners alike: per place with the checks, and pooled. */
export async function loadCounts(studyId: string) {
  const [packs, asked, counted] = await Promise.all([
    db.feasibilityPack.findMany({ where: { studyId }, orderBy: { version: "desc" } }),
    askedHospitals(studyId),
    db.feasibilityCount.findMany({ where: { hospital: { studyId } } }),
  ]);
  const current = packs[0] ?? null;
  const metrics = (current?.metrics ?? []) as unknown as Metric[];
  const packItems = new Map(packs.map((p) => [p.version, p.items as unknown as PackItem[]]));
  const rows = asked.map((h) => {
    const mine = counted.filter((c) => c.hospitalId === h.id);
    const counts = new Map<string, CountValue>(mine.map((c) => [c.metric, { value: c.value, small: c.small }]));
    const stale = current ? staleKeys(metrics, new Map(mine.map((c) => [c.metric, c.packVersion])), packItems, current.version) : new Set<string>();
    const fresh = new Map([...counts].filter(([k]) => !stale.has(k)));
    return { h, counts, fresh, stale, problems: countProblems(metrics, fresh), missing: missingRequired(metrics, fresh), enteredBy: [...new Set(mine.map((c) => c.enteredBy))] };
  });
  // Whoever gave counts, unless it is left out.
  const given = rows.filter((r) => r.fresh.size > 0 && r.h.status === "answered");
  return { current, metrics, rows, given, pooled: pooledTable(metrics, given.map((r) => r.fresh)) };
}
export type CountData = Awaited<ReturnType<typeof loadCounts>>;

/** What the counts cannot tell, in plain words (the consultant adds their own). */
export function countLimits(cd: CountData): string[] {
  if (!cd.given.length) return [];
  const out = [
    "Counts are aggregate and as each place ran them on its own records; definitions follow the queries, local coding practice may differ.",
    "Counts of 1 to 9 are shown as <10 and left out of pooled totals, which then read \"at least\".",
  ];
  if (cd.given.length > 1) out.push("A patient known to two of these places is counted at both.");
  for (const r of cd.given.filter((x) => x.missing.length)) out.push(`${r.h.name} did not give: ${r.missing.map((m) => m.label).join("; ")}.`);
  for (const r of cd.rows.filter((x) => x.stale.size && x.h.status !== "excluded")) out.push(`${r.h.name}: ${r.stale.size} count${r.stale.size === 1 ? " answers" : "s answer"} an earlier version of the criteria and ${r.stale.size === 1 ? "is" : "are"} left out.`);
  return out;
}
