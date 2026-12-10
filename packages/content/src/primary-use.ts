/**
 * EHDS Primary use (roadmap offering): content schema, loader, cross-checks and the integration
 * roadmap logic (pure). Content lives in content/ehds/primary-use.yaml.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { parse } from "yaml";
import { z } from "zod";
import type { EhdsRegulation } from "./ehds";
import type { Issue } from "./lint";

const id = z.string().regex(/^[a-z0-9-]+$/);
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const titleText = z.object({ title: z.string().min(1), text: z.string().min(1) }).strict();
const level = z.number().int().min(0).max(3).nullable();

export const PROGRESS = ["todo", "in-progress", "done"] as const;
export type ProgressStatus = (typeof PROGRESS)[number];

export const PrimaryUseSchema = z
  .object({
    offering: z
      .object({
        status: z.literal("roadmap"),
        summary: z.string().min(1),
        role: z.array(titleText).min(1),
        packages: z.array(titleText).min(1),
        not_shown: z.array(z.string().min(1)).default([]),
      })
      .strict(),
    categories: z
      .array(z.object({ id, name: z.string().min(1), short: z.string().min(1), annex: id, due: isoDate }).strict())
      .length(6),
    due_ref: id,
    levels: z.array(z.object({ level: z.number().int().min(0).max(3), name: z.string().min(1), text: z.string().min(1) }).strict()).length(4),
    owners: z.array(z.object({ id, name: z.string().min(1) }).strict()).min(1),
    steps: z
      .array(
        z
          .object({
            id: z.enum(["register", "code", "connect", "supplier", "unheld", "assess"]),
            from: z.number().int().min(0).max(2).optional(),
            title: z.string().min(1),
            text: z.string().min(1),
            owners: z.array(id).min(1),
            refs: z.array(id).default([]),
          })
          .strict(),
      )
      .length(6),
    supplier_statuses: z.array(z.object({ id: z.enum(["confirmed", "in-discussion", "unknown"]), name: z.string().min(1) }).strict()).length(3),
    kinds: z.array(z.object({ id, name: z.string().min(1), categories: z.array(id).default([]) }).strict()).min(1),
    settings: z
      .array(z.object({ id: z.enum(["hospital", "treatment-centre"]), name: z.string().min(1), systems: z.array(id).min(1), not_applicable: z.array(id).default([]) }).strict())
      .length(2),
    sample: z
      .object({
        account: z.string().min(1),
        setting: z.enum(["hospital", "treatment-centre"]),
        lead: z.string().min(1),
        systems: z
          .array(
            z
              .object({
                key: id,
                kind: id,
                name: z.string().min(1),
                supplier: z.string().default(""),
                supplier_status: z.enum(["confirmed", "in-discussion", "unknown"]),
                levels: z.record(z.string(), level),
                notes: z.string().default(""),
              })
              .strict(),
          )
          .min(1),
        progress: z.record(z.string(), z.enum(PROGRESS)).default({}),
      })
      .strict(),
  })
  .strict();
export type PrimaryUseContent = z.infer<typeof PrimaryUseSchema>;
export type SupplierStatus = PrimaryUseContent["supplier_statuses"][number]["id"];
export type SettingId = PrimaryUseContent["settings"][number]["id"];
export type StepId = PrimaryUseContent["steps"][number]["id"];

export const loadPrimaryUse = (root: string): PrimaryUseContent =>
  PrimaryUseSchema.parse(parse(readFileSync(path.join(root, "content", "ehds", "primary-use.yaml"), "utf8")));

/** Cross-file checks: every reference resolves, kinds and categories are known, the sample is consistent. */
export function checkPrimaryUse(c: PrimaryUseContent, regulation: EhdsRegulation): Issue[] {
  const issues: Issue[] = [];
  const file = "content/ehds/primary-use.yaml";
  const err = (message: string) => issues.push({ level: "error", rule: "primary-use", message, file });
  const excerpt = new Set(regulation.excerpts.map((e) => e.id));
  const cats = new Set(c.categories.map((x) => x.id));
  const kinds = new Set(c.kinds.map((k) => k.id));
  const owners = new Set(c.owners.map((o) => o.id));
  const dup = (list: string[]) => list.filter((x, i) => list.indexOf(x) !== i);

  for (const d of dup(c.categories.map((x) => x.id))) err(`Duplicate category ${d}`);
  if (!excerpt.has(c.due_ref)) err(`due_ref: unknown excerpt ${c.due_ref}`);
  for (const x of c.categories) if (!excerpt.has(x.annex)) err(`${x.id}: unknown excerpt ${x.annex}`);
  if (c.levels.map((l) => l.level).join() !== "0,1,2,3") err("Levels must run 0 to 3 in order");
  for (const d of dup(c.steps.map((s) => s.id))) err(`Duplicate step ${d}`);
  for (const s of c.steps) {
    for (const r of s.refs) if (!excerpt.has(r)) err(`Step ${s.id}: unknown excerpt ${r}`);
    for (const o of s.owners) if (!owners.has(o)) err(`Step ${s.id}: unknown owner ${o}`);
  }
  const ladder = c.steps.filter((s) => s.from !== undefined).map((s) => `${s.id}:${s.from}`).join();
  if (ladder !== "register:0,code:1,connect:2") err("Steps register, code and connect must start from levels 0, 1 and 2");
  for (const k of c.kinds) for (const x of k.categories) if (!cats.has(x)) err(`Kind ${k.id}: unknown category ${x}`);
  for (const s of c.settings) {
    for (const k of s.systems) if (!kinds.has(k)) err(`Setting ${s.id}: unknown kind ${k}`);
    for (const x of s.not_applicable) if (!cats.has(x)) err(`Setting ${s.id}: unknown category ${x}`);
  }
  const keys = c.sample.systems.map((s) => s.key);
  for (const d of dup(keys)) err(`Sample: duplicate system key ${d}`);
  for (const s of c.sample.systems) {
    if (!kinds.has(s.kind)) err(`Sample ${s.key}: unknown kind ${s.kind}`);
    for (const x of Object.keys(s.levels)) if (!cats.has(x)) err(`Sample ${s.key}: unknown category ${x}`);
  }
  for (const k of Object.keys(c.sample.progress)) {
    const [step, target] = k.split(":");
    const known = step === "unheld" ? cats.has(target) : c.steps.some((s) => s.id === step) && keys.includes(target);
    if (!known) err(`Sample progress: unknown package ${k}`);
  }
  return issues;
}

// ---------- the integration roadmap (pure) ----------

export interface RoadmapSystem {
  key: string;
  name: string;
  kind: string;
  supplierStatus: SupplierStatus;
  /** Categories this system holds; null = not assessed yet. */
  levels: Record<string, number | null>;
}

export interface CategoryCoverage {
  id: string;
  name: string;
  short: string;
  annex: string;
  due: string;
  applicable: boolean;
  holders: { key: string; name: string; level: number | null }[];
  /** Lowest assessed level across holders (the bottleneck); null when no holder is assessed. */
  status: number | null;
  notAssessed: number;
}

export interface WorkPackage {
  key: string;
  step: StepId;
  title: string;
  text: string;
  owners: string[];
  refs: string[];
  system: { key: string; name: string } | null;
  categories: string[];
  due: string;
  status: ProgressStatus;
}

export interface IntegrationRoadmap {
  coverage: CategoryCoverage[];
  packages: WorkPackage[];
  lanes: { due: string; packages: WorkPackage[] }[];
  counts: { applicable: number; connected: number; packages: number; done: number; inProgress: number; ledByBc: number; notAssessed: number };
}

const ORDER: StepId[] = ["assess", "unheld", "supplier", "register", "code", "connect"];

export function integrationRoadmap(
  c: PrimaryUseContent,
  systems: RoadmapSystem[],
  notApplicable: string[],
  progress: Record<string, string>,
): IntegrationRoadmap {
  const na = new Set(notApplicable);
  const cat = new Map(c.categories.map((x) => [x.id, x]));
  const step = new Map(c.steps.map((s) => [s.id, s]));
  const status = (key: string): ProgressStatus => ((PROGRESS as readonly string[]).includes(progress[key]) ? (progress[key] as ProgressStatus) : "todo");
  const earliest = (ids: string[]) => ids.map((x) => cat.get(x)!.due).sort()[0];

  const coverage: CategoryCoverage[] = c.categories.map((x) => {
    const holders = systems.filter((s) => x.id in s.levels).map((s) => ({ key: s.key, name: s.name, level: s.levels[x.id] ?? null }));
    const assessed = holders.map((h) => h.level).filter((l): l is number => l !== null);
    return {
      id: x.id,
      name: x.name,
      short: x.short,
      annex: x.annex,
      due: x.due,
      applicable: !na.has(x.id),
      holders,
      status: assessed.length ? Math.min(...assessed) : null,
      notAssessed: holders.length - assessed.length,
    };
  });

  const packages: WorkPackage[] = [];
  const add = (id: StepId, key: string, system: RoadmapSystem | null, categories: string[]) => {
    const s = step.get(id)!;
    packages.push({ key, step: id, title: s.title, text: s.text, owners: s.owners, refs: s.refs, system: system && { key: system.key, name: system.name }, categories, due: earliest(categories), status: status(key) });
  };

  for (const x of coverage) if (x.applicable && x.holders.length === 0) add("unheld", `unheld:${x.id}`, null, [x.id]);
  for (const s of systems) {
    const held = Object.keys(s.levels).filter((x) => cat.has(x) && !na.has(x));
    if (!held.length) continue;
    const unknown = held.filter((x) => s.levels[x] === null || s.levels[x] === undefined);
    if (unknown.length) add("assess", `assess:${s.key}`, s, unknown);
    const open = held.filter((x) => typeof s.levels[x] === "number" && (s.levels[x] as number) < 3);
    if (open.length && s.supplierStatus !== "confirmed") add("supplier", `supplier:${s.key}`, s, open);
    for (const id of ["register", "code", "connect"] as const) {
      const from = step.get(id)!.from!;
      const need = held.filter((x) => typeof s.levels[x] === "number" && (s.levels[x] as number) <= from);
      if (need.length) add(id, `${id}:${s.key}`, s, need);
    }
  }
  packages.sort((a, b) => a.due.localeCompare(b.due) || ORDER.indexOf(a.step) - ORDER.indexOf(b.step) || (a.system?.name ?? "").localeCompare(b.system?.name ?? ""));

  const lanes = [...new Set(packages.map((p) => p.due))].sort().map((due) => ({ due, packages: packages.filter((p) => p.due === due) }));
  const applicable = coverage.filter((x) => x.applicable);
  return {
    coverage,
    packages,
    lanes,
    counts: {
      applicable: applicable.length,
      connected: applicable.filter((x) => x.status === 3 && x.notAssessed === 0).length,
      packages: packages.length,
      done: packages.filter((p) => p.status === "done").length,
      inProgress: packages.filter((p) => p.status === "in-progress").length,
      ledByBc: packages.filter((p) => p.owners[0] === "bc").length,
      notAssessed: applicable.reduce((n, x) => n + x.notAssessed, 0),
    },
  };
}

/** The fictional sample as roadmap input. */
export function sampleSystems(c: PrimaryUseContent): RoadmapSystem[] {
  return c.sample.systems.map((s) => ({ key: s.key, name: s.name, kind: s.kind, supplierStatus: s.supplier_status, levels: s.levels }));
}

/** Systems for a new roadmap from a setting's template: every held category starts as not assessed. */
export function templateSystems(c: PrimaryUseContent, setting: SettingId) {
  const st = c.settings.find((s) => s.id === setting)!;
  return st.systems.map((k) => {
    const kind = c.kinds.find((x) => x.id === k)!;
    return { kind: kind.id, name: kind.name, levels: Object.fromEntries(kind.categories.map((x) => [x, null])) as Record<string, number | null> };
  });
}
