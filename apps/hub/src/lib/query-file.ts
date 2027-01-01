import "server-only";
import tokens from "../../../../packages/tokens/tokens.json";
import { db } from "./db";
import { querySheets, type Metric, type PackItem } from "./feasibility-partner-model";
import { writeXlsx } from "./xlsx-write";

const hex = (c: string) => c.replace("#", "").toUpperCase();
/** The Excel file a hospital fills in for one version of the queries (the newest without a number), or null when there is none. */
export async function queryFile(studyId: string, condition: string, version?: number): Promise<{ name: string; type: string; data: Buffer; counts: number } | null> {
  const pack = await db.feasibilityPack.findFirst({ where: { studyId, ...(version ? { version } : {}) }, orderBy: { version: "desc" } });
  if (!pack) return null;
  const metrics = pack.metrics as unknown as Metric[];
  const c = tokens.color as Record<string, string>;
  return {
    name: `counts-to-fill-in-v${pack.version}.xlsx`,
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    data: writeXlsx(querySheets(condition || "this disease", pack.version, pack.items as unknown as PackItem[], metrics), { head: hex(c.brand), fill: hex(c["brand-50"]), line: hex(c["border-soft"] ?? c.border) }),
    counts: metrics.length,
  };
}
