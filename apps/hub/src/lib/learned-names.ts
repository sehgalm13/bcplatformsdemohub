import "server-only";
import { readFileSync } from "node:fs";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { loadDiseasePrompts } from "@demo-hub/content";
import { z } from "zod";
import { db } from "./db";
import { diseaseNames, gathered, type Beside } from "./disease-names";
import { searchable, standing, withLearned, type Learned } from "./learned-names-model";
import { epiFile } from "./names-file";
import { aiConfigured, MODEL } from "./protocol-ai";
import { readOnce, shared } from "./shared";

/**
 * All names of a disease, gathered by Claude the first time anybody searches it (the user's idea, 2 January 2027: the list kept by
 * hand lacked "fetomaternal alloimmune thrombocytopenia"), judged in a second request, and kept for everyone. They go with every
 * search: registries, catalogues, papers. The team's own list (`title_names`) always stands first. Only the disease typed is sent.
 */
const WAIT_MS = 45_000;
const RETRY_MS = 10 * 60 * 1000;
const A_DAY = 200;

interface State {
  /** By each name, evened out; null for something that names no single disease. */
  rows: Map<string, Learned | null>;
  loaded: Promise<void> | null;
  asking: Map<string, Promise<void>>;
  failed: Map<string, number>;
}
const state = shared<State>("learned-names", () => ({ rows: new Map(), loaded: null, asking: new Map(), failed: new Map() }));
const prompts = () => readOnce("disease-prompts", () => loadDiseasePrompts());
const version = () => `${prompts().names.version}.${prompts().namesCheck.version}`;

const keep = (key: string, l: Learned | null) => {
  state.rows.set(key, l);
  if (l) for (const n of [l.name, ...l.names, ...l.short]) if (!state.rows.get(searchable.key(n))) state.rows.set(searchable.key(n), l);
};
/** What was gathered before, read once when the server starts. */
export const loadLearnedNames = (): Promise<void> =>
  (state.loaded ??= (async () => {
    if (process.env.CTGOV_FIXTURE) return;
    for (const r of await db.diseaseNames.findMany({ where: { version: version() } })) keep(r.key, r.name ? { name: r.name, names: r.names, short: r.short, french: r.french, dutch: r.dutch, icd10: r.icd10 } : null);
  })().catch((e) => {
    state.loaded = null;
    console.warn(`[names] not loaded: ${e instanceof Error ? e.message.slice(0, 200) : e}`);
  }));

/** The groups of names a search uses: the team's list, each group with what was gathered for it, then the gathered diseases it lacks. */
const groups = () => withLearned(epiFile().title_names, [...new Set([...state.rows.values()].filter((x): x is Learned => !!x))]);
let made: { size: number; file: unknown; groups: ReturnType<typeof groups> } | null = null;
export function nameGroups(): string[][] {
  const file = epiFile().title_names;
  if (!made || made.size !== state.rows.size || made.file !== file) made = { size: state.rows.size, file, groups: groups() };
  return made.groups.all;
}
/** Names only Claude gave: a registry's own synonyms are not asked for them (`ctgovOwnWords`). */
export const isGathered = (name: string): boolean => (nameGroups(), made!.groups.gathered.has(searchable.key(name)));
/** A short form as the disease it was gathered for ("HS"); anything else as it is. */
export const resolved = (condition: string): string => {
  nameGroups();
  return made!.groups.shorts.get(searchable.key(condition)) ?? condition;
};
/** All names of a disease, the same whichever was typed; none for an empty search. */
export const allNamesOf = (condition: string): string[] => (condition.trim() ? diseaseNames(resolved(condition), nameGroups()) : []);

const NONE: Beside = { icd10: [], french: [], dutch: [] };
let last: { names: string[]; beside: Beside } | null = null;
gathered.has = (name) => isGathered(name);
// Asked for every record of a copy, always with the same list of names.
gathered.of = (names) => {
  if (last?.names === names) return last.beside;
  const l = names.length ? state.rows.get(searchable.key(names[0])) : null;
  const beside = l ? { icd10: l.icd10 ?? [], french: l.french ?? [], dutch: l.dutch ?? [] } : NONE;
  if (l) last = { names, beside };
  return beside;
};

const Names = z.object({ single: z.boolean(), name: z.string(), names: z.array(z.string()), short: z.array(z.string()), french: z.array(z.string()), dutch: z.array(z.string()), icd10: z.array(z.string()) });
const Judged = z.object({ entries: z.array(z.object({ n: z.number().int(), same: z.boolean() })) });
let client: Anthropic | null = null;
async function ask<T extends z.ZodType>(schema: T, system: string, content: string, effort: "low" | "medium" = "low"): Promise<z.infer<T>> {
  client ??= new Anthropic({ maxRetries: 2, timeout: 60_000 });
  const msg = await client.beta.messages
    .stream({ model: MODEL, max_tokens: 10_000, betas: ["server-side-fallback-2026-07-01"], fallbacks: "default", system, output_config: { effort, format: betaZodOutputFormat(schema) }, messages: [{ role: "user", content }] })
    .finalMessage();
  if (msg.stop_reason === "refusal" || msg.stop_reason === "max_tokens" || !msg.parsed_output) throw new Error(`Claude's answer could not be used (${msg.stop_reason})`);
  return msg.parsed_output as z.infer<T>;
}

async function gather(typed: string, key: string) {
  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);
  if ((await db.diseaseNames.count({ where: { at: { gte: today } } })) >= A_DAY) throw new Error("today's limit is reached");
  const at = Date.now();
  const said = await ask(Names, prompts().names.text, `<typed>${JSON.stringify(typed)}</typed>`, "medium");
  let found: Learned | null = null;
  if (said.single && said.name.trim()) {
    // What was typed is judged too: a wider name must not become the disease.
    const offered = standing(said, typed, epiFile().title_names);
    const { french = [], dutch = [], icd10 = [] } = offered;
    const entries = [...offered.names, ...french, ...dutch, ...icd10.map((c) => `ICD-10 ${c}`)];
    const judged = entries.length ? await ask(Judged, prompts().namesCheck.text, `<disease>${JSON.stringify(offered.name)}</disease>\n<names>\n${JSON.stringify(entries.map((name, n) => ({ n, name })))}\n</names>`) : { entries: [] };
    const same = new Set(judged.entries.filter((e) => e.same).map((e) => e.n));
    const kept = (l: string[], from: number) => l.filter((_, n) => same.has(from + n));
    const at1 = offered.names.length;
    const at2 = at1 + french.length;
    found = { ...offered, names: kept(offered.names, 0), french: kept(french, at1), dutch: kept(dutch, at2), icd10: kept(icd10, at2 + dutch.length) };
    console.log(`[names] ${typed} (${((Date.now() - at) / 1000).toFixed(1)} s): ${[found.name, ...found.names].join(" | ")}; short ${found.short.join(", ") || "none"}; French ${found.french!.join(", ") || "none"}; Dutch ${found.dutch!.join(", ") || "none"}; ICD-10 ${found.icd10!.join(", ") || "none"}${same.size < entries.length ? `; left out: ${entries.filter((_, n) => !same.has(n)).join(" | ")}` : ""}`);
  } else console.log(`[names] ${typed}: no single disease`);
  const data = { name: found?.name ?? "", names: found?.names ?? [], short: found?.short ?? [], french: found?.french ?? [], dutch: found?.dutch ?? [], icd10: found?.icd10 ?? [], version: version(), at: new Date() };
  await db.diseaseNames.upsert({ where: { key }, create: { key, ...data }, update: data });
  keep(key, found);
}

/** Before a search begins: its disease's names are there, or gathered now. Never stands in a search's way: past its time it goes on without them, and the next one has them. */
export async function learnNames(condition: string): Promise<void> {
  const typed = condition.trim();
  await loadLearnedNames();
  const key = searchable.key(typed);
  if (!searchable.disease(typed) || state.rows.has(key) || Date.now() - (state.failed.get(key) ?? 0) < RETRY_MS) return;
  if (process.env.CTGOV_FIXTURE) {
    const fx = process.env.PROTOCOL_AI_FIXTURE ? (JSON.parse(readFileSync(process.env.PROTOCOL_AI_FIXTURE, "utf8")) as { diseaseNames?: Record<string, Learned> }).diseaseNames?.[key] : undefined;
    return keep(key, fx ?? null);
  }
  if (!aiConfigured()) return;
  let work = state.asking.get(key);
  if (!work) {
    work = gather(typed, key)
      .catch((e) => {
        state.failed.set(key, Date.now());
        console.warn(`[names] ${typed}: ${e instanceof Error ? e.message.slice(0, 200) : e}`);
      })
      .finally(() => state.asking.delete(key));
    state.asking.set(key, work);
  }
  let timer: ReturnType<typeof setTimeout>;
  await Promise.race([work, new Promise<void>((r) => (timer = setTimeout(r, WAIT_MS)))]);
  clearTimeout(timer!);
}
