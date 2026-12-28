import "server-only";
import { readFileSync } from "node:fs";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { loadParticipantsPrompt } from "@demo-hub/content";
import { z } from "zod";
import { db } from "./db";
import { getJson } from "./epi-fetch";
import { EUTILS, inTurn, ncbiQuery } from "./ncbi";
import { checkReading, UNITS, type RawReading } from "./paper-reading-model";
import type { CountUnit, PeopleCount } from "./participants-model";
import { MODEL } from "./protocol-ai";
import { plain } from "./pubmed-model";
import { shared } from "./shared";

/**
 * Claude reads how many participants a paper studied, from its title and abstract (Anthropic API). Only the papers a
 * page shows are read, each once: the answer is kept in the database (`PaperReading`: numbers, unit and the words they
 * stand in; never the abstract), so a paper is paid for once whoever opens it. Only public titles and abstracts are
 * sent, never the search or anything about the user. Without a key, over the day's limit, or when the service fails,
 * the fixed rules' number stands (`participants-model.ts`). With PROTOCOL_AI_FIXTURE set, no request leaves the server.
 */
export interface PaperRead {
  /** Null: Claude read the paper and it gives no number of participants. */
  people: PeopleCount | null;
}
export type PaperReads = Map<string, PaperRead>;

const PER_REQUEST = 10;
const AT_ONCE = 4;
/** New papers read a day at most, whoever searches: a limit on what a day can cost. */
const PAPERS_A_DAY = 1500;
/** A page waits this long at most; papers still being read are stored and shown the next time. */
const PAGE_WAIT_MS = 80_000;
/** A paper whose answer failed the check is not asked again for a day. */
const FAILED_MS = 24 * 60 * 60 * 1000;
const PAUSE_MS = 5 * 60 * 1000;
const FALLBACK_BETA = "server-side-fallback-2026-07-01";

const Answer = z.object({
  papers: z.array(z.object({ id: z.string(), groups: z.array(z.object({ n: z.number().int(), unit: z.enum(UNITS), planned: z.boolean(), quote: z.string() })) })),
});

const state = shared("paper-reading", () => ({ running: new Map<string, Promise<void>>(), failed: new Map<string, number>(), pausedUntil: 0, client: null as Anthropic | null }));

interface Text {
  id: string;
  title: string;
  abstract: string;
}

interface Row {
  id: string;
  counts: number[];
  units: string[];
  planned: boolean;
  said: string;
}
const fromRow = (r: Row): PaperRead => ({
  people: r.counts.length ? { counts: r.counts, said: r.said, ...(r.units.length ? { units: r.units as CountUnit[] } : {}), ...(r.planned ? { planned: true as const } : {}) } : null,
});

/** What was read before, without asking anyone. */
export async function storedReads(ids: string[]): Promise<PaperReads> {
  if (process.env.PROTOCOL_AI_FIXTURE) return fixtureReads(ids);
  const version = loadParticipantsPrompt().version;
  const out: PaperReads = new Map();
  for (let i = 0; i < ids.length; i += 1000) for (const r of await db.paperReading.findMany({ where: { id: { in: ids.slice(i, i + 1000) }, version } })) out.set(r.id, fromRow(r));
  return out;
}

/** The papers of a page, read by Claude where they have not been read yet. Never fails: what could not be read is missing. */
export async function readPapers(ids: string[]): Promise<PaperReads> {
  try {
    const stored = await storedReads(ids);
    const missing = ids.filter((id) => !stored.has(id));
    if (!missing.length || process.env.PROTOCOL_AI_FIXTURE) return stored;
    if (process.env.ANTHROPIC_API_KEY && Date.now() >= state.pausedUntil) await start(missing.filter((id) => !state.running.has(id) && Date.now() - (state.failed.get(id) ?? 0) > FAILED_MS));
    const waiting = [...new Set(missing.flatMap((id) => state.running.get(id) ?? []))];
    if (!waiting.length) return stored;
    let timer: NodeJS.Timeout | undefined;
    await Promise.race([Promise.all(waiting), new Promise((r) => (timer = setTimeout(r, PAGE_WAIT_MS)))]);
    clearTimeout(timer);
    return await storedReads(ids);
  } catch (e) {
    console.warn(`[papers] ${e instanceof Error ? e.message : e}`);
    return new Map();
  }
}

async function start(ids: string[]) {
  if (!ids.length) return;
  const day = new Date();
  day.setUTCHours(0, 0, 0, 0);
  const left = PAPERS_A_DAY - state.running.size - (await db.paperReading.count({ where: { readAt: { gte: day } } }));
  const now = ids.filter((id) => !state.running.has(id)).slice(0, Math.max(0, left));
  if (now.length < ids.length && left <= 0) console.warn(`[papers] the day's limit of ${PAPERS_A_DAY} papers is reached`);
  if (!now.length) return;
  const run = readAll(now)
    .catch((e: unknown) => {
      state.pausedUntil = Date.now() + PAUSE_MS;
      console.warn(`[papers] not read: ${e instanceof Error ? e.message.slice(0, 200) : e}`);
    })
    .finally(() => now.forEach((id) => state.running.delete(id)));
  now.forEach((id) => state.running.set(id, run));
}

async function readAll(ids: string[]) {
  const texts = await textsOf(ids);
  const prompt = loadParticipantsPrompt();
  // A paper without an abstract has nothing to read but its title: Claude reads that too.
  const batches: Text[][] = [];
  for (let i = 0; i < texts.length; i += PER_REQUEST) batches.push(texts.slice(i, i + PER_REQUEST));
  const used = { in: 0, out: 0, kept: 0, failed: 0 };
  let next = 0;
  let error: unknown;
  await Promise.all(
    Array.from({ length: Math.min(AT_ONCE, batches.length) }, async () => {
      while (next < batches.length && !error) {
        const batch = batches[next++];
        try {
          await readBatch(batch, prompt, used);
        } catch (e) {
          error = e;
        }
      }
    }),
  );
  console.log(`[papers] Claude read ${used.kept} papers (${used.failed} answers failed the check), ${used.in} tokens in, ${used.out} out`);
  if (error) throw error;
}

async function readBatch(batch: Text[], prompt: { version: string; text: string }, used: { in: number; out: number; kept: number; failed: number }) {
  state.client ??= new Anthropic({ maxRetries: 2, timeout: 120_000 });
  const msg = await state.client.beta.messages.parse({
    model: MODEL,
    max_tokens: 12_000,
    betas: [FALLBACK_BETA],
    fallbacks: "default",
    system: prompt.text,
    output_config: { effort: "low", format: betaZodOutputFormat(Answer) },
    messages: [{ role: "user", content: `The papers follow as JSON between the markers.\n<papers>\n${JSON.stringify(batch)}\n</papers>` }],
  });
  used.in += msg.usage.input_tokens;
  used.out += msg.usage.output_tokens;
  if (msg.stop_reason === "refusal" || msg.stop_reason === "max_tokens" || !msg.parsed_output) {
    console.warn(`[papers] an answer for ${batch.length} papers could not be used (${msg.stop_reason})`);
    return;
  }
  const by = new Map(batch.map((t) => [t.id, t]));
  for (const raw of msg.parsed_output.papers) {
    const t = by.get(raw.id);
    if (!t) continue;
    by.delete(raw.id);
    const people = checkReading(raw, `${t.title} ${t.abstract}`);
    // An answer that fails the check is not shown and not kept: the fixed rules' number stands.
    if (people === "failed") {
      used.failed++;
      state.failed.set(raw.id, Date.now());
      console.warn(`[papers] ${raw.id}: the quoted words or the number are not in the abstract`);
      continue;
    }
    const data = { counts: people?.counts ?? [], units: people?.units ?? [], planned: people?.planned ?? false, said: people?.said ?? "", version: prompt.version, model: msg.model, readAt: new Date() };
    await db.paperReading.upsert({ where: { id: t.id }, create: { id: t.id, ...data }, update: data });
    used.kept++;
  }
}

/** Titles and abstracts, asked for again because the hub never keeps abstracts: PubMed's from PubMed, the others from Europe PMC. */
async function textsOf(ids: string[]): Promise<Text[]> {
  const pubmed = ids.filter((id) => /^\d+$/.test(id));
  const others = ids.filter((id) => /^(?:PMC|PPR)\d+$/.test(id));
  const [a, b] = await Promise.all([
    pubmed.length
      ? inTurn(() => getJson<Text[]>("pubmed", `${EUTILS}/efetch.fcgi?${ncbiQuery("pubmed")}&retmode=xml&view=abstracts&id=${pubmed.join(",")}`, "application/xml", async (res) => pubmedTexts(await res.text()), false))
      : [],
    others.length
      ? getJson<Text[]>(
          "epmc",
          `https://www.ebi.ac.uk/europepmc/webservices/rest/searchPOST?format=json&resultType=core&pageSize=${others.length}&query=${encodeURIComponent(others.map((id) => (id.startsWith("PMC") ? `PMCID:${id}` : `EXT_ID:${id}`)).join(" OR "))}`,
          "application/json",
          async (res) => {
            const j = (await res.json()) as { resultList?: { result?: { id?: string; pmcid?: string; title?: string; abstractText?: string }[] } };
            return (j.resultList?.result ?? []).flatMap((r) => {
              const id = others.find((x) => x === r.pmcid || x === r.id);
              return id ? [{ id, title: plain(r.title ?? ""), abstract: plain((r.abstractText ?? "").replace(/<\/(?:h\d|p|title)>/g, ". ")) }] : [];
            });
          },
          false,
        ).catch(() => [])
      : [],
  ]);
  return [...a, ...b];
}
const pubmedTexts = (xml: string): Text[] =>
  (xml.match(/<PubmedArticle>[\s\S]*?<\/PubmedArticle>/g) ?? []).flatMap((a) => {
    const id = /<PMID[^>]*>(\d+)/.exec(a)?.[1];
    const title = plain(/<ArticleTitle[^>]*>([\s\S]*?)<\/ArticleTitle>/.exec(a)?.[1] ?? "");
    const abstract = [...(/<Abstract>([\s\S]*?)<\/Abstract>/.exec(a)?.[1] ?? "").matchAll(/<AbstractText[^>]*>([\s\S]*?)<\/AbstractText>/g)].map((m) => plain(m[1])).join(" ");
    return id ? [{ id, title, abstract }] : [];
  });

/** The e2e server's canned, fictional answers, checked like Claude's. */
function fixtureReads(ids: string[]): PaperReads {
  const fx = (JSON.parse(readFileSync(process.env.PROTOCOL_AI_FIXTURE!, "utf8")) as { participants?: (RawReading & { text: string })[] }).participants ?? [];
  return new Map(
    fx.flatMap((raw) => {
      const people = ids.includes(raw.id) ? checkReading(raw, raw.text) : "failed";
      return people === "failed" ? [] : [[raw.id, { people }] as const];
    }),
  );
}
