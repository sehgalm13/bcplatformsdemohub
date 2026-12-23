import "server-only";
import { db } from "./db";
import { membersMeta, networkMeta } from "./partner-network";
import type { CountValue } from "./feasibility-model";
import { countProblems, missingRequired, pooledTable, staleKeys, type Metric, type PackItem } from "./feasibility-partner-model";

/** Version 2's data for a study: packs, the current pack's counts per partner, checks and pooling. */
export async function loadPartners(studyId: string) {
  const [packs, partners, shared, network, members] = await Promise.all([
    db.feasibilityPack.findMany({ where: { studyId }, orderBy: { version: "desc" } }),
    db.feasibilityStudyPartner.findMany({ where: { studyId }, orderBy: { createdAt: "asc" }, include: { partner: true, counts: true } }),
    db.dataPartner.findMany({ orderBy: { name: "asc" } }),
    networkMeta(),
    membersMeta(),
  ]);
  const current = packs[0] ?? null;
  const metrics = (current?.metrics ?? []) as unknown as Metric[];
  const packItems = new Map(packs.map((p) => [p.version, p.items as unknown as PackItem[]]));
  const rows = partners.map((sp) => {
    const counts = new Map<string, CountValue>(sp.counts.map((c) => [c.metric, { value: c.value, small: c.small }]));
    const versions = new Map(sp.counts.map((c) => [c.metric, c.packVersion]));
    const stale = current ? staleKeys(metrics, versions, packItems, current.version) : new Set<string>();
    const fresh = new Map([...counts].filter(([k]) => !stale.has(k)));
    return {
      sp,
      counts,
      stale,
      problems: countProblems(metrics, fresh),
      missing: missingRequired(metrics, fresh),
      enteredBy: sp.counts.map((c) => c.enteredBy).filter((x, i, a) => a.indexOf(x) === i),
    };
  });
  const answered = rows.filter((r) => r.sp.status === "received");
  const pooled = pooledTable(
    metrics,
    answered.map((r) => new Map([...r.counts].filter(([k]) => !r.stale.has(k)))),
  );
  return { packs, current, metrics, rows, answered, pooled, shared, network, members };
}
export type PartnerData = Awaited<ReturnType<typeof loadPartners>>;

/** The limits of the partner counts, in plain words (the consultant adds their own). */
export function partnerLimits(pd: PartnerData): string[] {
  const out = ["Counts are aggregate and as each partner ran them on its own data; definitions follow the query pack, local coding practice may differ.", "Counts of 1 to 9 are shown as <10 and left out of pooled totals, which then read \"at least\"."];
  for (const r of pd.rows.filter((x) => x.sp.status === "declined" || x.sp.status === "excluded")) out.push(`${r.sp.partner.name}: ${r.sp.status} (${r.sp.reason}).`);
  for (const r of pd.answered.filter((x) => x.missing.length)) out.push(`${r.sp.partner.name} did not give: ${r.missing.map((m) => m.label).join("; ")}.`);
  for (const r of pd.answered.filter((x) => x.stale.size)) out.push(`${r.sp.partner.name}: ${r.stale.size} count(s) answer an earlier version of the criteria and are left out.`);
  return out;
}

