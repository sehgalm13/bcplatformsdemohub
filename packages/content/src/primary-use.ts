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

export const CAPABILITY_LEVELS = ["no", "partly", "yes"] as const;
export type CapabilityLevel = (typeof CAPABILITY_LEVELS)[number];
export const CATEGORY_EXAMPLES = ["patient-summary", "e-prescription", "e-dispensation", "imaging", "test-results", "discharge-report"] as const;
export type CategoryExampleId = (typeof CATEGORY_EXAMPLES)[number];

export const PrimaryUseSchema = z
  .object({
    offering: z
      .object({
        status: z.literal("roadmap"),
        summary: z.string().min(1),
        in_brief: z.array(titleText).length(3),
        packages: z.array(titleText).min(1),
        not_shown: z.array(z.string().min(1)).default([]),
      })
      .strict(),
    timeline: z.array(z.object({ date: isoDate, title: z.string().min(1), text: z.string().min(1), refs: z.array(id).min(1) }).strict()).min(1),
    phases: z
      .array(
        z
          .object({
            id,
            title: z.string().min(1),
            text: z.string().min(1),
            activities: z.array(z.string().min(1)).min(1),
            deliverables: z.array(z.string().min(1)).min(1),
            roles: z.object({ bc: z.string().min(1), client: z.string().min(1), supplier: z.string().min(1) }).strict(),
            done_when: z.string().min(1),
          })
          .strict(),
      )
      .min(1),
    categories: z
      .array(
        z
          .object({
            id,
            name: z.string().min(1),
            short: z.string().min(1),
            annex: id,
            due: isoDate,
            systems: z.array(id).min(1),
            example: z.enum(CATEGORY_EXAMPLES),
            contents: z.array(z.string().min(1)).min(1),
          })
          .strict(),
      )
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
            deliverables: z.array(z.string().min(1)).min(1),
            done_when: z.string().min(1),
          })
          .strict(),
      )
      .length(6),
    supplier_statuses: z.array(z.object({ id: z.enum(["confirmed", "in-discussion", "unknown"]), name: z.string().min(1) }).strict()).length(3),
    capability_levels: z.array(z.object({ id: z.enum(CAPABILITY_LEVELS), name: z.string().min(1) }).strict()).length(3),
    capability_groups: z.array(z.object({ id, name: z.string().min(1) }).strict()).min(1),
    capabilities: z
      .array(
        z
          .object({ id, group: id, title: z.string().min(1), question: z.string().min(1), owners: z.array(id).min(1), due: isoDate, refs: z.array(id).min(1) })
          .strict(),
      )
      .min(1),
    examples: z
      .object({
        framing: z.string().min(1),
        systems: z.array(z.object({ id, name: z.string().min(1), id_label: z.string().min(1), prefix: z.string().regex(/^[A-Z]+$/) }).strict()).min(1),
        routes: z.array(z.object({ match: z.string().min(1), route: z.enum(["oral", "injection", "hospital"]), form: z.string().min(1), quantity: z.string() }).strict()).min(1),
        supportive: z.object({ name: z.string().min(1), code: z.string().min(1), form: z.string().min(1), quantity: z.string().min(1) }).strict(),
        imaging: z
          .object({
            default: z.object({ modality: z.string().min(1), region: z.string().min(1), purpose: z.string().min(1) }).strict(),
            by_indication: z.record(z.string(), z.object({ modality: z.string().min(1), region: z.string().min(1), purpose: z.string().min(1) }).strict()).default({}),
          })
          .strict(),
        stay: z.object({ min_days: z.number().int().min(1), max_days: z.number().int().min(1) }).strict(),
      })
      .strict(),
    glossary: z
      .array(
        z
          .object({ term: z.string().min(1), match: z.array(z.string().min(1)).min(1), ref: id.optional(), quote: z.string().min(1).optional(), text: z.string().min(1).optional() })
          .strict()
          .refine((g) => !!g.quote !== !!g.text, "a term has either a verbatim quote or plain text")
          .refine((g) => !g.quote || !!g.ref, "a quote needs its excerpt ref"),
      )
      .default([]),
    faq: z.array(z.object({ q: z.string().min(1), a: z.string().min(1), refs: z.array(id).default([]) }).strict()).default([]),
    kinds: z.array(z.object({ id, name: z.string().min(1), categories: z.array(id).default([]) }).strict()).min(1),
    template: z.object({ systems: z.array(id).min(1) }).strict(),
    sample: z
      .object({
        account: z.string().min(1),
        note: z.string().min(1).optional(),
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
        capabilities: z.record(z.string(), z.enum(CAPABILITY_LEVELS).nullable()).default({}),
        progress: z.record(z.string(), z.enum(PROGRESS)).default({}),
      })
      .strict(),
  })
  .strict();
export type PrimaryUseContent = z.infer<typeof PrimaryUseSchema>;
export type SupplierStatus = PrimaryUseContent["supplier_statuses"][number]["id"];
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
  for (const k of c.template.systems) if (!kinds.has(k)) err(`Template: unknown kind ${k}`);
  const keys = c.sample.systems.map((s) => s.key);
  for (const d of dup(keys)) err(`Sample: duplicate system key ${d}`);
  for (const s of c.sample.systems) {
    if (!kinds.has(s.kind)) err(`Sample ${s.key}: unknown kind ${s.kind}`);
    for (const x of Object.keys(s.levels)) if (!cats.has(x)) err(`Sample ${s.key}: unknown category ${x}`);
  }
  const caps = new Set(c.capabilities.map((x) => x.id));
  const groups = new Set(c.capability_groups.map((g) => g.id));
  for (const k of Object.keys(c.sample.progress)) {
    const [step, target] = k.split(":");
    const known =
      step === "unheld" ? cats.has(target) : step === "cap" ? caps.has(target) : c.steps.some((s) => s.id === step) && keys.includes(target);
    if (!known) err(`Sample progress: unknown package ${k}`);
  }
  for (const t of c.timeline) for (const r of t.refs) if (!excerpt.has(r)) err(`Timeline ${t.date}: unknown excerpt ${r}`);
  for (const d of dup(c.phases.map((x) => x.id))) err(`Duplicate phase ${d}`);
  for (const x of c.categories) for (const k of x.systems) if (!kinds.has(k)) err(`${x.id}: unknown system kind ${k}`);
  for (const d of dup(c.categories.map((x) => x.example))) err(`Example ${d} is used by two categories`);
  for (const d of dup(c.capabilities.map((x) => x.id))) err(`Duplicate capability ${d}`);
  for (const x of c.capabilities) {
    if (!groups.has(x.group)) err(`Capability ${x.id}: unknown group ${x.group}`);
    for (const o of x.owners) if (!owners.has(o)) err(`Capability ${x.id}: unknown owner ${o}`);
    for (const r of x.refs) if (!excerpt.has(r)) err(`Capability ${x.id}: unknown excerpt ${r}`);
    if (!c.categories.some((k) => k.due === x.due)) err(`Capability ${x.id}: due ${x.due} is not an Article 105 date`);
  }
  for (const k of Object.keys(c.sample.capabilities)) if (!caps.has(k)) err(`Sample capabilities: unknown capability ${k}`);
  for (const d of dup(c.examples.systems.map((x) => x.id))) err(`Examples: duplicate system ${d}`);
  if (c.examples.stay.min_days > c.examples.stay.max_days) err("Examples: stay min_days is above max_days");
  if (!c.examples.routes.some((r) => r.match === ".")) err("Examples: the last route must match everything (\".\")");
  for (const r of c.examples.routes)
    try {
      new RegExp(r.match, "i");
    } catch {
      err(`Examples: route ${r.match} is not a valid pattern`);
    }
  const norm = (t: string) => t.replace(/\s+/g, " ").trim();
  for (const g of c.glossary) {
    if (g.ref && !excerpt.has(g.ref)) err(`Glossary ${g.term}: unknown excerpt ${g.ref}`);
    const ex = regulation.excerpts.find((e) => e.id === g.ref);
    if (g.quote && ex && !norm(ex.text).includes(norm(g.quote))) err(`Glossary ${g.term}: the quote is not verbatim from ${g.ref}`);
  }
  for (const d of dup(c.glossary.flatMap((g) => g.match.map((m) => m.toLowerCase())))) err(`Glossary: "${d}" is matched by two terms`);
  for (const f of c.faq) for (const r of f.refs) if (!excerpt.has(r)) err(`FAQ "${f.q}": unknown excerpt ${r}`);
  return issues;
}

// ---------- the integration roadmap (pure) ----------

export interface RoadmapSystem {
  key: string;
  name: string;
  kind: string;
  supplier?: string;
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
  /** A ladder or roadmap step, or "capability" for a capability package (key cap:<id>). */
  step: StepId | "capability";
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
  capabilities: CapabilityStatus[];
  counts: {
    applicable: number;
    connected: number;
    packages: number;
    done: number;
    inProgress: number;
    ledByBc: number;
    notAssessed: number;
    capabilities: { total: number; yes: number; partly: number; no: number; notAssessed: number };
  };
}

/** Capability values as stored: capability id -> level, or null / missing for not assessed. */
export type CapabilityValues = Record<string, string | null | undefined>;

export interface CapabilityStatus {
  id: string;
  group: string;
  title: string;
  question: string;
  owners: string[];
  due: string;
  refs: string[];
  level: CapabilityLevel | null;
}

/** Every capability with its stored level (unknown values count as not assessed). */
export function capabilityStatus(c: PrimaryUseContent, values: CapabilityValues): CapabilityStatus[] {
  return c.capabilities.map((x) => {
    const v = values[x.id];
    return { id: x.id, group: x.group, title: x.title, question: x.question, owners: x.owners, due: x.due, refs: x.refs, level: (CAPABILITY_LEVELS as readonly string[]).includes(v ?? "") ? (v as CapabilityLevel) : null };
  });
}

const ORDER: (StepId | "capability")[] = ["assess", "unheld", "supplier", "register", "code", "connect", "capability"];

export function integrationRoadmap(
  c: PrimaryUseContent,
  systems: RoadmapSystem[],
  notApplicable: string[],
  progress: Record<string, string>,
  capabilityValues: CapabilityValues = {},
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
  // Capabilities answered "no" or "partly" each become one package, due on the capability's date.
  const capabilities = capabilityStatus(c, capabilityValues);
  for (const x of capabilities) {
    if (x.level !== "no" && x.level !== "partly") continue;
    const key = `cap:${x.id}`;
    packages.push({ key, step: "capability", title: x.title, text: x.question, owners: x.owners, refs: x.refs, system: null, categories: [], due: x.due, status: status(key) });
  }

  packages.sort((a, b) => a.due.localeCompare(b.due) || ORDER.indexOf(a.step) - ORDER.indexOf(b.step) || (a.system?.name ?? "").localeCompare(b.system?.name ?? ""));

  const lanes = [...new Set(packages.map((p) => p.due))].sort().map((due) => ({ due, packages: packages.filter((p) => p.due === due) }));
  const applicable = coverage.filter((x) => x.applicable);
  return {
    coverage,
    packages,
    lanes,
    capabilities,
    counts: {
      applicable: applicable.length,
      connected: applicable.filter((x) => x.status === 3 && x.notAssessed === 0).length,
      packages: packages.length,
      done: packages.filter((p) => p.status === "done").length,
      inProgress: packages.filter((p) => p.status === "in-progress").length,
      ledByBc: packages.filter((p) => p.owners[0] === "bc").length,
      notAssessed: applicable.reduce((n, x) => n + x.notAssessed, 0),
      capabilities: {
        total: capabilities.length,
        yes: capabilities.filter((x) => x.level === "yes").length,
        partly: capabilities.filter((x) => x.level === "partly").length,
        no: capabilities.filter((x) => x.level === "no").length,
        notAssessed: capabilities.filter((x) => x.level === null).length,
      },
    },
  };
}

/** The fictional sample as roadmap input. */
export function sampleSystems(c: PrimaryUseContent): RoadmapSystem[] {
  return c.sample.systems.map((s) => ({ key: s.key, name: s.name, kind: s.kind, supplier: s.supplier, supplierStatus: s.supplier_status, levels: s.levels }));
}

// ---------- the integration map (pure, illustrative) ----------

export interface MapSystem {
  key: string;
  name: string;
  categories: string[];
  /** Lowest assessed level across the applicable categories it holds; null when none is assessed. */
  level: number | null;
  notAssessed: number;
  /** The system's link to the integration layer is a gap until every category it holds is connected. */
  gap: boolean;
}

export interface MapService {
  id: "ncp" | "patient-access" | "professional-access";
  capability: string;
  level: CapabilityLevel | null;
  gap: boolean;
}

/** Nodes for the illustrative map: hospital systems -> integration (planned) -> national services. */
export function integrationMap(c: PrimaryUseContent, systems: RoadmapSystem[], notApplicable: string[], capabilityValues: CapabilityValues) {
  const na = new Set(notApplicable);
  const map: MapSystem[] = systems
    .map((s) => {
      const held = Object.keys(s.levels).filter((x) => c.categories.some((k) => k.id === x) && !na.has(x));
      const assessed = held.map((x) => s.levels[x]).filter((l): l is number => typeof l === "number");
      const level = assessed.length ? Math.min(...assessed) : null;
      return { key: s.key, name: s.name, categories: held, level, notAssessed: held.length - assessed.length, gap: held.length > 0 && (level === null || level < 3 || assessed.length < held.length) };
    })
    .filter((s) => s.categories.length > 0);
  const caps = capabilityStatus(c, capabilityValues);
  const svc = (id: MapService["id"], capability: string): MapService => {
    const level = caps.find((x) => x.id === capability)?.level ?? null;
    return { id, capability, level, gap: level !== "yes" };
  };
  return {
    systems: map,
    services: [svc("ncp", "national-connection"), svc("patient-access", "patient-access"), svc("professional-access", "professional-access")],
    unheld: c.categories.filter((x) => !na.has(x.id) && !map.some((s) => s.categories.includes(x.id))).map((x) => x.id),
  };
}

// ---------- suppliers (pure) ----------

export interface SupplierRow {
  supplier: string;
  /** The least settled status among the supplier's systems: unknown < in-discussion < confirmed. */
  status: SupplierStatus;
  systems: { key: string; name: string; status: SupplierStatus }[];
  /** Categories not yet connected for exchange in this supplier's systems. */
  open: string[];
  due: string | null;
}

const SUPPLIER_RANK: SupplierStatus[] = ["unknown", "in-discussion", "confirmed"];

/** Systems grouped by supplier, least settled first, then by the earliest date at stake. */
export function supplierView(c: PrimaryUseContent, systems: RoadmapSystem[], notApplicable: string[] = []): SupplierRow[] {
  const na = new Set(notApplicable);
  const due = new Map(c.categories.map((x) => [x.id, x.due]));
  const groups = new Map<string, RoadmapSystem[]>();
  for (const s of systems) {
    const name = s.supplier?.trim() || "";
    groups.set(name, [...(groups.get(name) ?? []), s]);
  }
  const rows: SupplierRow[] = [...groups.entries()].map(([supplier, list]) => {
    const open = [
      ...new Set(
        list.flatMap((s) => Object.keys(s.levels).filter((x) => due.has(x) && !na.has(x) && (s.levels[x] === null || s.levels[x] === undefined || (s.levels[x] as number) < 3))),
      ),
    ];
    const status = list.map((s) => s.supplierStatus).sort((a, b) => SUPPLIER_RANK.indexOf(a) - SUPPLIER_RANK.indexOf(b))[0];
    return {
      supplier,
      status,
      systems: list.map((s) => ({ key: s.key, name: s.name, status: s.supplierStatus })),
      open: c.categories.map((x) => x.id).filter((x) => open.includes(x)),
      due: open.map((x) => due.get(x)!).sort()[0] ?? null,
    };
  });
  return rows.sort(
    (a, b) => SUPPLIER_RANK.indexOf(a.status) - SUPPLIER_RANK.indexOf(b.status) || (a.due ?? "9999").localeCompare(b.due ?? "9999") || a.supplier.localeCompare(b.supplier),
  );
}

/** Systems for a new hospital roadmap from the template: every held category starts as not assessed. */
export function templateSystems(c: PrimaryUseContent) {
  return c.template.systems.map((k) => {
    const kind = c.kinds.find((x) => x.id === k)!;
    return { kind: kind.id, name: kind.name, levels: Object.fromEntries(kind.categories.map((x) => [x, null])) as Record<string, number | null> };
  });
}

// ---------- what the roadmap means, in plain sentences (pure, fixed template) ----------

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const day = (iso: string) => `${Number(iso.slice(8, 10))} ${MONTHS[Number(iso.slice(5, 7)) - 1]} ${iso.slice(0, 4)}`;
const andList = (xs: string[]) => (xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);

export interface RoadmapSummary {
  headline: string;
  points: string[];
}

/**
 * A short reading of a roadmap: how many categories are connected, what is due next and where it
 * stands, the biggest gap, capabilities, suppliers and the work. Written from the numbers by a
 * fixed template; nothing is estimated.
 */
export function roadmapSummary(
  c: PrimaryUseContent,
  r: IntegrationRoadmap,
  systems: RoadmapSystem[],
  notApplicable: string[] = [],
  /** "client": for the printed report, without instructions for the presenter. */
  audience: "presenter" | "client" = "presenter",
): RoadmapSummary {
  const lvName = (n: number) => c.levels.find((l) => l.level === n)!.name.toLowerCase();
  const app = r.coverage.filter((x) => x.applicable);
  const caps = r.counts.capabilities;
  const nothing = app.every((x) => x.status === null) && caps.notAssessed === caps.total;
  if (nothing)
    return {
      headline: "Nothing is assessed yet.",
      points:
        audience === "client"
          ? ["The roadmap fills in as each system and capability is assessed with the hospital's team."]
          : ["Start on the Systems tab: record each system's supplier and rate the categories it holds.", "Then answer the capabilities, and the roadmap fills in."],
    };

  const describe = (x: CategoryCoverage) => {
    if (x.holders.length === 0) return `${x.short}: no system holds it yet`;
    if (x.status === null) return `${x.short}: not assessed yet`;
    const low = x.holders.filter((h) => h.level === x.status).map((h) => h.name);
    const na = x.notAssessed ? ` (${x.notAssessed} ${x.notAssessed === 1 ? "system" : "systems"} not assessed)` : "";
    return `${x.short}: ${lvName(x.status)} in the ${andList(low)}${na}`;
  };
  const open = app.filter((x) => !(x.status === 3 && x.notAssessed === 0));
  const points: string[] = [];
  let headline: string;
  if (!open.length) headline = `All ${app.length} applicable priority categories are connected for exchange.`;
  else {
    const next = open.map((x) => x.due).sort()[0];
    headline = `${r.counts.connected} of ${app.length} priority categories ${r.counts.connected === 1 ? "is" : "are"} connected for exchange. Next date: ${day(next)}.`;
    points.push(`By ${day(next)}: ${open.filter((x) => x.due === next).map(describe).join("; ")}.`);
    const rank = (x: CategoryCoverage) => (x.holders.length === 0 ? -1 : (x.status ?? 4));
    const gap = [...open].sort((a, b) => rank(a) - rank(b) || a.due.localeCompare(b.due))[0];
    if (gap.due !== next && rank(gap) <= 1) points.push(`Biggest gap: ${describe(gap).replace(/^[^:]+: /, `${gap.short.toLowerCase().startsWith("e-") ? gap.short : gap.short.toLowerCase()}, `)}, due ${day(gap.due)}.`);
  }

  if (caps.notAssessed === caps.total) points.push("Capabilities: none assessed yet.");
  else {
    const no = r.capabilities.filter((x) => x.level === "no").map((x) => x.title.toLowerCase());
    points.push(
      `${caps.yes} of ${caps.total} capabilities in place${caps.partly ? `, ${caps.partly} partly` : ""}${caps.notAssessed ? `, ${caps.notAssessed} not assessed` : ""}.` +
        (no.length ? ` Not in place yet: ${andList(no.slice(0, 3))}${no.length > 3 ? ` and ${no.length - 3} more` : ""}.` : ""),
    );
  }

  const unsettled = supplierView(c, systems, notApplicable).filter((s) => s.status !== "confirmed" && s.open.length && s.supplier);
  if (unsettled.length) {
    const short = new Map(c.categories.map((x) => [x.id, x.short]));
    const named = unsettled.slice(0, 3).map((s) => `${s.supplier} for ${andList(s.open.map((x) => short.get(x)!))}`);
    points.push(
      `${unsettled.length} ${unsettled.length === 1 ? "supplier has" : "suppliers have"} not confirmed EHDS plans for categories still open: ${named.join("; ")}${unsettled.length > 3 ? `; and ${unsettled.length - 3} more` : ""}.`,
    );
  }

  const k = r.counts;
  points.push(
    `${k.packages} work ${k.packages === 1 ? "package" : "packages"} to the Article 105 dates, ${k.ledByBc} led by BC Platforms as integrator${k.inProgress ? `, ${k.inProgress} in progress` : ""}${k.done ? `, ${k.done} done` : ""}.`,
  );
  return { headline, points };
}

// ---------- getting started with a client roadmap (pure) ----------

export interface StartStep {
  id: "suppliers" | "levels" | "capabilities" | "progress" | "report";
  title: string;
  done: boolean;
  tab: string;
}

/** The first steps with a new client roadmap; each ticks itself off. The report step is a link, never ticked. */
export function gettingStarted(systems: RoadmapSystem[], r: IntegrationRoadmap): { steps: StartStep[]; complete: boolean } {
  const held = r.coverage.some((x) => x.applicable && x.holders.length);
  const steps: StartStep[] = [
    { id: "suppliers", title: "Record each system's supplier", done: systems.length > 0 && systems.every((s) => !!s.supplier?.trim()), tab: "systems" },
    { id: "levels", title: "Rate every category each system holds", done: held && r.counts.notAssessed === 0, tab: "systems" },
    { id: "capabilities", title: "Answer the capabilities", done: r.counts.capabilities.notAssessed === 0, tab: "capabilities" },
    { id: "progress", title: "Agree owners and start the first work package", done: r.counts.inProgress + r.counts.done > 0, tab: "roadmap" },
    { id: "report", title: "Print the report for the hospital", done: false, tab: "report" },
  ];
  return { steps, complete: steps.slice(0, 4).every((s) => s.done) };
}
