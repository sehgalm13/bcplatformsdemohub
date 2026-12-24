import "server-only";
import { db } from "./db";
import { readJsonGz, writeJsonGz } from "./snapshot-io";
import { oecdCompact, oecdCoverage, type OecdFlow, type OecdRow } from "./epi-model";

/**
 * The hub's copies of two OECD Health Statistics tables, uploaded by an admin on Admin uploads (OECD answers 500 to
 * every request from the hub's Render address, December 2026, so the hub never calls it). Each upload replaces the
 * copy of its table; the file itself is not kept. Stored in `RegistrySnapshot` ("oecd-DF_COM", "oecd-DF_C").
 */
export interface OecdCopy {
  flow: OecdFlow;
  rows: OecdRow[];
  importedAt: string;
  by: string;
  file: string;
}

const source = (flow: OecdFlow) => `oecd-${flow}`;
const copies = new Map<OecdFlow, OecdCopy | null>();

export async function oecdCopy(flow: OecdFlow): Promise<OecdCopy | null> {
  if (copies.has(flow)) return copies.get(flow) ?? null;
  const row = await db.registrySnapshot.findUnique({ where: { source: source(flow) } });
  const copy = row ? await readJsonGz<OecdCopy>(row.data) : null;
  copies.set(flow, copy);
  return copy;
}

export class OecdImportError extends Error {}

/** Reads one OECD table file and replaces the copy of that table. With CTGOV_FIXTURE set (the offline test server) it is only read. */
export async function importOecdTable(file: string, text: string, by: string): Promise<{ flow: OecdFlow; rows: number; countries: number; first: string; last: string }> {
  const { flow, rows, problems } = oecdCompact(text);
  if (!flow || !rows.length) throw new OecdImportError(problems.join(" ") || "Nothing could be read from the file.");
  const cover = oecdCoverage(rows);
  if (!process.env.CTGOV_FIXTURE) {
    const copy: OecdCopy = { flow, rows, importedAt: new Date().toISOString(), by, file };
    const data = await writeJsonGz(copy);
    const at = new Date();
    await db.registrySnapshot.upsert({ where: { source: source(flow) }, create: { source: source(flow), fetchedAt: at, records: rows.length, data }, update: { fetchedAt: at, records: rows.length, data } });
    copies.set(flow, copy);
  }
  return { flow, rows: rows.length, ...cover };
}
