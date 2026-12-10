import "server-only";
import {
  integrationRoadmap,
  loadPrimaryUse,
  sampleSystems,
  type PrimaryUseContent,
  type RoadmapSystem,
  type SupplierStatus,
} from "@demo-hub/content";
import { z } from "zod";
import { getContent } from "./content";
import { db } from "./db";

/**
 * EHDS Primary use (roadmap offering): content, the fictional sample roadmap and client roadmaps.
 * The roadmap logic itself is pure and lives in packages/content/src/primary-use.ts.
 */

export function getPrimaryUse(): PrimaryUseContent {
  return loadPrimaryUse(getContent().root);
}

export const SAMPLE_KEY = "sample";

/** The sample roadmap exists in every database (production included); created from YAML on first use. */
export async function ensureSampleRoadmap(): Promise<string> {
  const found = await db.integrationRoadmap.findUnique({ where: { demoKey: SAMPLE_KEY }, select: { id: true } });
  if (found) return found.id;
  try {
    return await seedSample(getPrimaryUse(), "system");
  } catch (e) {
    // Another request created it first.
    const again = await db.integrationRoadmap.findUnique({ where: { demoKey: SAMPLE_KEY }, select: { id: true } });
    if (again) return again.id;
    throw e;
  }
}

/** Replace the sample with a fresh copy of the YAML (admins; also used by the e2e fixtures). */
export async function resetSampleRoadmap(by: string): Promise<string> {
  await db.integrationRoadmap.deleteMany({ where: { demoKey: SAMPLE_KEY } });
  return seedSample(getPrimaryUse(), by);
}

async function seedSample(c: PrimaryUseContent, by: string): Promise<string> {
  const s = c.sample;
  const account = await db.account.upsert({ where: { name: s.account }, update: {}, create: { name: s.account, createdBy: by } });
  const r = await db.integrationRoadmap.create({
    data: {
      accountId: account.id,
      demoKey: SAMPLE_KEY,
      setting: s.setting,
      lead: s.lead,
      progress: s.progress,
      notApplicable: c.settings.find((x) => x.id === s.setting)!.not_applicable,
      createdBy: by,
      systems: {
        create: s.systems.map((x, i) => ({
          key: x.key,
          kind: x.kind,
          name: x.name,
          supplier: x.supplier,
          supplierStatus: x.supplier_status,
          levels: x.levels,
          notes: x.notes,
          sort: i,
          updatedBy: by,
        })),
      },
    },
  });
  return r.id;
}

export async function loadRoadmap(id: string) {
  return db.integrationRoadmap.findUnique({
    where: { id },
    include: { account: { select: { id: true, name: true } }, systems: { orderBy: [{ sort: "asc" }, { name: "asc" }] } },
  });
}
export type LoadedRoadmap = NonNullable<Awaited<ReturnType<typeof loadRoadmap>>>;

const Levels = z.record(z.string(), z.number().int().min(0).max(3).nullable()).catch({});
const Strings = z.array(z.string()).catch([]);
const Progress = z.record(z.string(), z.string()).catch({});
const SUPPLIER = ["confirmed", "in-discussion", "unknown"] as const;

export function roadmapSystems(r: LoadedRoadmap): RoadmapSystem[] {
  return r.systems.map((s) => ({
    key: s.key,
    name: s.name,
    kind: s.kind,
    supplierStatus: (SUPPLIER as readonly string[]).includes(s.supplierStatus) ? (s.supplierStatus as SupplierStatus) : "unknown",
    levels: Levels.parse(s.levels),
  }));
}

/** Coverage, packages and lanes for a stored roadmap. */
export function roadmapView(c: PrimaryUseContent, r: LoadedRoadmap) {
  const notApplicable = Strings.parse(r.notApplicable);
  return { notApplicable, ...integrationRoadmap(c, roadmapSystems(r), notApplicable, Progress.parse(r.progress)) };
}

/** The sample straight from YAML (no database), for slides. */
export function sampleView(c: PrimaryUseContent) {
  const na = c.settings.find((x) => x.id === c.sample.setting)!.not_applicable;
  return { notApplicable: na, ...integrationRoadmap(c, sampleSystems(c), na, c.sample.progress) };
}
