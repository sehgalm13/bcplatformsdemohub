"use server";

import { CAPABILITY_LEVELS, templateSystems, PROGRESS } from "@demo-hub/content";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/lib/db";
import { getPrimaryUse } from "@/lib/primary-use";
import { requirePresenter } from "@/lib/session";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const back = (id: string, q = "") => `/ehds/primary-use/roadmaps/${id}${q ? `?${q}` : ""}`;

/** Client roadmaps only: the sample is view-only. */
async function editable(id: string) {
  const r = await db.integrationRoadmap.findUnique({ where: { id }, select: { id: true, demoKey: true } });
  if (!r) redirect("/ehds/primary-use/roadmaps?error=missing");
  if (r.demoKey) redirect(back(id, "error=sample"));
  return r;
}

/** New client roadmap for a hospital: the client (existing account or a new one) and lead. Systems start from the hospital template. */
export async function createRoadmap(f: FormData) {
  const by = await requirePresenter();
  const c = getPrimaryUse();
  const input = z
    .object({ client: z.string().min(1).max(120), lead: z.string().min(1).max(120) })
    .safeParse({ client: str(f, "client"), lead: str(f, "lead") });
  if (!input.success) redirect("/ehds/primary-use/roadmaps?error=input#new");
  const { client, lead } = input.data;
  // The sample's fictional account is for demos only.
  if (client === c.sample.account) redirect("/ehds/primary-use/roadmaps?error=input#new");
  const account = await db.account.upsert({ where: { name: client }, update: {}, create: { name: client, createdBy: by } });
  const r = await db.integrationRoadmap.create({
    data: {
      accountId: account.id,
      lead,
      createdBy: by,
      systems: { create: templateSystems(c).map((s, i) => ({ key: `${s.kind}-${i + 1}`, kind: s.kind, name: s.name, levels: s.levels, sort: i, updatedBy: by })) },
    },
  });
  redirect(back(r.id, "tab=systems"));
}

export async function addSystem(f: FormData) {
  const by = await requirePresenter();
  const id = str(f, "id");
  await editable(id);
  const c = getPrimaryUse();
  const kind = c.kinds.find((k) => k.id === str(f, "kind"));
  if (!kind) redirect(back(id, "tab=systems&error=input"));
  const existing = await db.integrationSystem.findMany({ where: { roadmapId: id }, select: { key: true, sort: true } });
  let n = existing.length + 1;
  while (existing.some((s) => s.key === `${kind.id}-${n}`)) n++;
  await db.integrationSystem.create({
    data: {
      roadmapId: id,
      key: `${kind.id}-${n}`,
      kind: kind.id,
      name: str(f, "name").slice(0, 120) || kind.name,
      levels: Object.fromEntries(kind.categories.map((x) => [x, null])),
      sort: Math.max(0, ...existing.map((s) => s.sort)) + 1,
      updatedBy: by,
    },
  });
  revalidatePath(back(id));
  redirect(back(id, "tab=systems&saved=1"));
}

/** Save one system: name, supplier, supplier status, the level per category ("" = not held, "na" = not assessed), notes. */
export async function updateSystem(f: FormData) {
  const by = await requirePresenter();
  const id = str(f, "id");
  await editable(id);
  const c = getPrimaryUse();
  const sys = await db.integrationSystem.findFirst({ where: { id: str(f, "systemId"), roadmapId: id } });
  if (!sys) redirect(back(id, "tab=systems&error=input"));
  const status = z.enum(["confirmed", "in-discussion", "unknown"]).safeParse(str(f, "supplierStatus"));
  const name = str(f, "name").slice(0, 120);
  if (!status.success || !name) redirect(back(id, "tab=systems&error=input"));
  const levels: Record<string, number | null> = {};
  for (const x of c.categories) {
    const v = str(f, `lv_${x.id}`);
    if (v === "") continue;
    if (v === "na") levels[x.id] = null;
    else if (/^[0-3]$/.test(v)) levels[x.id] = Number(v);
    else redirect(back(id, "tab=systems&error=input"));
  }
  await db.integrationSystem.update({
    where: { id: sys.id },
    data: { name, supplier: str(f, "supplier").slice(0, 120), supplierStatus: status.data, levels, notes: str(f, "notes").slice(0, 2000), updatedBy: by },
  });
  revalidatePath(back(id));
  redirect(back(id, `tab=systems&saved=1#sys-${sys.id}`));
}

export async function removeSystem(f: FormData) {
  await requirePresenter();
  const id = str(f, "id");
  await editable(id);
  await db.integrationSystem.deleteMany({ where: { id: str(f, "systemId"), roadmapId: id } });
  revalidatePath(back(id));
  redirect(back(id, "tab=systems&saved=1"));
}

/** Which priority categories do not apply to this client (for example e-dispensations at a centre that does not dispense). */
export async function setApplicable(f: FormData) {
  await requirePresenter();
  const id = str(f, "id");
  await editable(id);
  const c = getPrimaryUse();
  const na = c.categories.filter((x) => f.get(`applies_${x.id}`) !== "on").map((x) => x.id);
  await db.integrationRoadmap.update({ where: { id }, data: { notApplicable: na } });
  revalidatePath(back(id));
  redirect(back(id, "tab=systems&saved=1"));
}

export async function setProgress(f: FormData) {
  await requirePresenter();
  const id = str(f, "id");
  await editable(id);
  const key = str(f, "key");
  const status = z.enum(PROGRESS).safeParse(str(f, "status"));
  if (!status.success || !/^[a-z]+:[a-z0-9-]+$/.test(key)) redirect(back(id, "tab=roadmap&error=input"));
  await db.$transaction(async (tx) => {
    const r = await tx.integrationRoadmap.findUniqueOrThrow({ where: { id }, select: { progress: true } });
    const p = { ...(r.progress as Record<string, string>) };
    if (status.data === "todo") delete p[key];
    else p[key] = status.data;
    await tx.integrationRoadmap.update({ where: { id }, data: { progress: p } });
  });
  revalidatePath(back(id));
  redirect(back(id, "tab=roadmap"));
}

/** One capability's status (no / partly / yes, or empty for not assessed) and its internal note. */
export async function setCapability(f: FormData) {
  await requirePresenter();
  const id = str(f, "id");
  await editable(id);
  const c = getPrimaryUse();
  const cap = str(f, "capability");
  const level = str(f, "level");
  if (!c.capabilities.some((x) => x.id === cap) || (level && !(CAPABILITY_LEVELS as readonly string[]).includes(level)))
    redirect(back(id, "tab=capabilities&error=input"));
  const note = str(f, "note").slice(0, 2000);
  await db.$transaction(async (tx) => {
    const r = await tx.integrationRoadmap.findUniqueOrThrow({ where: { id }, select: { capabilities: true, capabilityNotes: true } });
    const caps = { ...(r.capabilities as Record<string, string>) };
    const notes = { ...(r.capabilityNotes as Record<string, string>) };
    if (level) caps[cap] = level;
    else delete caps[cap];
    if (note) notes[cap] = note;
    else delete notes[cap];
    await tx.integrationRoadmap.update({ where: { id }, data: { capabilities: caps, capabilityNotes: notes } });
  });
  revalidatePath(back(id));
  redirect(back(id, `tab=capabilities&saved=1#cap-${cap}`));
}

export async function updateRoadmap(f: FormData) {
  await requirePresenter();
  const id = str(f, "id");
  await editable(id);
  const lead = str(f, "lead").slice(0, 120);
  if (!lead) redirect(back(id, "error=input"));
  await db.integrationRoadmap.update({ where: { id }, data: { lead } });
  revalidatePath(back(id));
  redirect(back(id, "saved=1"));
}
