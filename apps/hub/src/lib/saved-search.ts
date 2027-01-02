import "server-only";
import { readFileSync } from "node:fs";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { loadSearchSummaryPrompt } from "@demo-hub/content";
import { z } from "zod";
import { db } from "./db";
import { finishedOverview, type DiseaseOverviewAnswer } from "./disease-overview";
import { overviewKey } from "./disease-overview-model";
import { allNamesOf } from "./epi-fetch";
import type { Prisma } from "@/generated/prisma/client";
import { besideSearches, writeBackground } from "./project-background";
import { backgroundFor, type Background } from "./project-background-model";
import { aiConfigured, MODEL } from "./protocol-ai";
import { isSound } from "./treatments-model";
import { OverviewQueryError } from "./rwd-overview-model";
import { checkSearchSummary, cleanQuery, forClaude, paramsOf, titleOf, versionStatus, type RawSearchSummary, type SearchSnapshot, type StoredSearchSummary, SUMMARY_HEADINGS } from "./saved-search-model";
import { foundBy } from "./search-run";
import { SnapshotError, takeSnapshot } from "./search-snapshot";
import { asOne, type SearchStep } from "./search-steps";
import { SiteQueryError } from "./site-intel-model";
import { hashToken, isWellFormedToken } from "./tokens";

/**
 * Saved Site Intelligence searches: the work behind a version (its results, then Claude's summary, both in the background so
 * the page shows at once), who may open one, and what a link shows. A version never changes once it is done.
 */
const Answer = z.object({
  headline: z.string(),
  overview: z.string(),
  sections: z.array(z.object({ heading: z.enum(SUMMARY_HEADINGS), points: z.array(z.object({ text: z.string(), names: z.array(z.string()) })) })),
});
/** Summaries a day at most, whoever saves: a limit on what a day can cost. */
const SUMMARIES_A_DAY = 200;

export async function startVersion(searchId: string, query: string, by: string, pages?: { steps: SearchStep[]; snapshot?: SearchSnapshot }): Promise<{ id: string; number: number }> {
  const last = await db.savedSearchVersion.findFirst({ where: { searchId }, orderBy: { number: "desc" }, select: { number: true } });
  const number = (last?.number ?? 0) + 1;
  const v = await db.savedSearchVersion.create({ data: { searchId, number, query: cleanQuery(query), createdBy: by, ...(pages ? { steps: pages.steps as object[] } : {}), ...(pages?.snapshot ? { snapshot: JSON.parse(JSON.stringify(pages.snapshot)), status: "summary" } : {}) } });
  return { id: v.id, number };
}

/**
 * Saves a search: a new one for a customer, or the child of the one it was run again from, which brings the comments (what the
 * customer wants to know) and the people it is shared with. The parent stays as it is.
 */
export async function newSearch(x: { /** Its pages in order; a search of one page (from before January 2027) has its query only. */ steps?: SearchStep[]; /** What they found, when it is at hand. */ snapshot?: SearchSnapshot; query: string; by: string; customer: string; comment?: string; parentId?: string }): Promise<{ id: string; versionId: string }> {
  const { id } = await db.savedSearch.create({ data: { title: titleOf(paramsOf(x.query)), customer: x.customer, parentId: x.parentId ?? null, createdBy: x.by, updatedBy: x.by } });
  const v = await startVersion(id, x.query, x.by, x.steps && { steps: x.steps, snapshot: x.snapshot });
  if (x.parentId) {
    const from = await db.savedSearch.findUniqueOrThrow({ where: { id: x.parentId }, select: { comments: { orderBy: { createdAt: "asc" } }, members: { select: { username: true } } } });
    await db.savedSearchComment.createMany({ data: from.comments.map((c) => ({ searchId: id, version: 1, author: c.author, body: c.body, createdAt: c.createdAt })) });
    await db.savedSearchMember.createMany({ data: from.members.filter((m) => m.username !== x.by).map((m) => ({ searchId: id, username: m.username })), skipDuplicates: true });
  }
  if (x.comment) await db.savedSearchComment.create({ data: { searchId: id, version: 1, author: x.by, body: x.comment } });
  await addMember(id, x.by, true);
  return { id, versionId: v.id };
}

/** The search one was run again from, with its last version, and those run again from it: as far as this person may open them. */
export async function familyOf(username: string, s: { id: string; parentId: string | null }) {
  const with_ = { id: true, title: true, versions: { orderBy: { number: "desc" as const }, take: 1, select: { id: true, createdAt: true } } };
  const [parent, children] = await Promise.all([
    s.parentId ? db.savedSearch.findFirst({ where: { id: s.parentId, ...orLinked(username) }, select: with_ }) : null,
    db.savedSearch.findMany({ where: { parentId: s.id, ...orLinked(username) }, orderBy: { createdAt: "asc" }, select: with_ }),
  ]);
  const plain = (x: NonNullable<typeof parent>) => ({ id: x.id, title: x.title, versionId: x.versions[0]?.id ?? "", on: x.versions[0]?.createdAt ?? new Date(0) });
  return { parent: parent && plain(parent), children: children.map(plain) };
}

/** The disease a search names, "" for a list without one: its overview is saved with the search. */
export function diseaseOf(query: string): string {
  const c = paramsOf(query).condition?.[0] ?? "";
  return c && overviewKey(c, allNamesOf(c)) ? c : "";
}
/** An overview nobody has read yet takes about five minutes; the results and the summary show meanwhile. */
const OVERVIEW_WAIT_MS = 8 * 60 * 1000;

/** The overview kept with a version; none when its treatments were checked with rules that proved faulty: it is then added again. */
export const keptOverview = (v: { overview: unknown }): DiseaseOverviewAnswer | null => {
  const o = v.overview as DiseaseOverviewAnswer | null;
  return o && isSound(o.care as Parameters<typeof isSound>[0]) ? o : null;
};
const KEPT_BACKGROUNDS = 12;
const backgroundsOf = (v: { background: unknown }) => (v.background as Background[] | null) ?? [];
/** The comments a version's background is written from: those on it and the versions before. */
const commentsFor = (searchId: string, number: number) => db.savedSearchComment.findMany({ where: { searchId, version: { lte: number } }, orderBy: { createdAt: "asc" }, take: 60 });
/** Whether the background is missing or a comment was written since. */
export const backgroundDue = (v: { background: unknown }, comments: { createdAt: Date }[]): boolean => {
  const last = backgroundsOf(v).at(-1);
  return !last || comments.some((c) => c.createdAt.toISOString() > last.commentsUntil);
};

/** Puts the results together, adds the overview of the disease, then has the project background written (a plain summary when that fails): whatever is not there yet. Never throws. */
export async function buildVersion(id: string): Promise<void> {
  const v = await db.savedSearchVersion.findUnique({ where: { id }, include: { search: { select: { customer: true } } } });
  if (!v) return;
  const keep = (data: Prisma.SavedSearchVersionUpdateInput) => db.savedSearchVersion.update({ where: { id }, data });
  let snapshot = v.snapshot as unknown as SearchSnapshot | null;
  if (!snapshot) {
    try {
      const pages = v.steps as unknown as SearchStep[] | null;
      if (pages?.length) {
        const found = await foundBy(pages);
        snapshot = asOne(found);
        if (!snapshot) throw new SnapshotError(found[0].error);
      } else snapshot = await takeSnapshot(v.query);
      await keep({ snapshot: JSON.parse(JSON.stringify(snapshot)), status: "summary" });
    } catch (e) {
      const said = e instanceof SnapshotError || e instanceof SiteQueryError || e instanceof OverviewQueryError;
      if (!said) console.error("[saved] results", e);
      await keep({ status: "failed", error: said ? (e as Error).message : "The results could not be put together. Try again." }).catch(() => {});
      return;
    }
  }
  let results = snapshot;
  const writeSummary = async (): Promise<string> => {
    if (v.summary) return "";
    try {
      const comments = await db.savedSearchComment.findMany({ where: { searchId: v.searchId, version: v.number, author: v.createdBy }, orderBy: { createdAt: "asc" }, take: 1 });
      const summary = await summarise(results, comments[0]?.body ?? "", v.search.customer);
      await keep({ summary: JSON.parse(JSON.stringify(summary)) });
      return "";
    } catch (e) {
      // The search and its results stand without the summary; the page offers to write it again.
      console.warn(`[saved] summary: ${e instanceof Error ? e.message.slice(0, 200) : e}`);
      return e instanceof SummaryError ? e.message : "Claude could not be reached. Try again in a few minutes.";
    }
  };
  const addOverview = async (): Promise<DiseaseOverviewAnswer | null> => {
    const disease = diseaseOf(v.query);
    const kept = keptOverview(v);
    if (kept || !disease) return kept;
    try {
      const overview = await finishedOverview(disease, paramsOf(v.query).countries ?? [], OVERVIEW_WAIT_MS);
      if (overview) await keep({ overview: JSON.parse(JSON.stringify(overview)) });
      return overview;
    } catch (e) {
      console.warn(`[saved] disease overview: ${e instanceof Error ? e.message.slice(0, 200) : e}`);
      return null;
    }
  };
  const addBackground = async (overview: Promise<DiseaseOverviewAnswer | null>): Promise<string> => {
    if (!backgroundDue(v, await commentsFor(v.searchId, v.number))) return overview.then(() => "");
    try {
      // Run once and kept with the results, whose dashboard shows them too.
      const beside = results.beside ?? (await besideSearches(v.query));
      if (!results.beside) {
        results = { ...results, beside };
        await keep({ snapshot: JSON.parse(JSON.stringify(results)) });
      }
      const about = await overview;
      // Read again: a comment written meanwhile counts too.
      const comments = (await commentsFor(v.searchId, v.number)).map((c) => ({ at: c.createdAt.toISOString(), body: c.body }));
      const written = await writeBackground({ customer: v.search.customer, comments, overview: about, snapshot: results, beside, searched: !!v.steps });
      await keep({ background: JSON.parse(JSON.stringify([...backgroundsOf(v), written].slice(-KEPT_BACKGROUNDS))) });
      return "";
    } catch (e) {
      console.warn(`[saved] background: ${e instanceof Error ? e.message.slice(0, 300) : e}`);
      await overview;
      return "The project background could not be written. Try again in a few minutes.";
    }
  };
  let error = await addBackground(addOverview());
  // The background says for the customer's own questions what a summary of the results would: one is written only in its place.
  if (error && !backgroundsOf(v).length) error = (await writeSummary()) && error;
  await keep({ status: "done", error }).catch(() => {});
}

class SummaryError extends Error {}

async function summarise(s: SearchSnapshot, comment: string, customer: string): Promise<StoredSearchSummary> {
  if (!aiConfigured()) throw new SummaryError("The hub has no key for Claude, so no summary was written.");
  const prompt = loadSearchSummaryPrompt();
  const given = forClaude(s, comment, customer);
  const { raw, model } = process.env.PROTOCOL_AI_FIXTURE ? fixture(s) : await ask(prompt.text, given);
  const checked = checkSearchSummary(raw, given);
  if (!checked) throw new SummaryError("Claude's summary did not agree with the results, so it is not shown. Try again.");
  if (checked.dropped) console.warn(`[saved] ${checked.dropped} sentence(s) of a summary left out: a number or a name is not in the results`);
  return { ...checked, at: new Date().toISOString(), model, promptVersion: prompt.version };
}

let client: Anthropic | null = null;
async function ask(system: string, given: string): Promise<{ raw: RawSearchSummary; model: string }> {
  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);
  if ((await db.savedSearchVersion.count({ where: { startedAt: { gte: today } } })) > SUMMARIES_A_DAY) throw new SummaryError("Today's limit of summaries is reached. Try again tomorrow.");
  client ??= new Anthropic({ maxRetries: 2, timeout: 180_000 });
  const msg = await client.beta.messages.parse({
    model: MODEL,
    max_tokens: 12_000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    system,
    output_config: { effort: "medium", format: betaZodOutputFormat(Answer) },
    messages: [{ role: "user", content: `The saved search follows as JSON between the markers.\n<search>\n${given}\n</search>` }],
  });
  console.log(`[saved] summary: ${msg.usage.input_tokens} tokens in, ${msg.usage.output_tokens} out`);
  if (msg.stop_reason === "refusal" || msg.stop_reason === "max_tokens" || !msg.parsed_output) throw new SummaryError("Claude's answer could not be used. Try again.");
  return { raw: msg.parsed_output, model: msg.model };
}
/** The e2e server's canned, fictional answer, checked like Claude's: no request leaves the server. */
function fixture(s: SearchSnapshot): { raw: RawSearchSummary; model: string } {
  const text = (JSON.parse(readFileSync(process.env.PROTOCOL_AI_FIXTURE!, "utf8")) as { searchSummary: unknown }).searchSummary;
  const first = s.tables[0]?.rows[0]?.[0];
  const words: Record<string, string> = { TITLE: s.title, FIRST: typeof first === "object" ? first.t : String(first ?? ""), TOTAL: s.figures[0]?.value.split(" ")[0] ?? "0" };
  return { raw: JSON.parse(JSON.stringify(text).replace(/\{(TITLE|FIRST|TOTAL)\}/g, (_, k: string) => JSON.stringify(words[k]).slice(1, -1))), model: "fixture" };
}

// ---------- who may open one ----------

/** Its author and those it was shared with (or who opened one of its links while signed in). */
const mine = (username: string) => ({ OR: [{ createdBy: username }, { members: { some: { username } } }] });

/** One that a feasibility study links to can be opened by everyone in the hub, as the study can. */
const orLinked = (username: string) => ({ OR: [...mine(username).OR, { studies: { some: {} } }] });
export async function searchFor(username: string, id: string) {
  return db.savedSearch.findFirst({
    where: { id, ...orLinked(username) },
    include: {
      versions: { orderBy: { number: "asc" }, select: { id: true, number: true, query: true, steps: true, status: true, startedAt: true, error: true, createdBy: true, createdAt: true } },
      comments: { orderBy: { createdAt: "asc" } },
      members: { orderBy: { addedAt: "asc" } },
      links: { orderBy: { createdAt: "desc" }, include: { _count: { select: { views: { where: { outcome: "ok" } } } }, views: { where: { outcome: "ok" }, orderBy: { viewedAt: "desc" }, take: 1 } } },
    },
  });
}
export async function searchesOf(username: string) {
  const rows = await db.savedSearch.findMany({
    where: mine(username),
    orderBy: { updatedAt: "desc" },
    include: { versions: { orderBy: { number: "desc" }, take: 1, select: { number: true, query: true, steps: true, status: true, startedAt: true, createdAt: true } }, parent: { select: { versions: { orderBy: { number: "desc" }, take: 1, select: { createdAt: true } } } }, members: { select: { username: true, seenAt: true, addedAt: true } }, _count: { select: { comments: true } } },
  });
  return rows.map((r) => {
    const me = r.members.find((m) => m.username === username);
    return { ...r, fresh: r.updatedBy !== username && !!me && (!me.seenAt || me.seenAt < r.updatedAt) };
  });
}
/** Makes someone a member (so they see it in their list), and notes that they have opened it when they have. */
export async function addMember(searchId: string, username: string, seen: boolean) {
  const at = seen ? new Date() : undefined;
  await db.savedSearchMember.upsert({ where: { searchId_username: { searchId, username } }, create: { searchId, username, seenAt: at ?? null }, update: at ? { seenAt: at } : {} });
}
export const touch = (id: string, by: string) => db.savedSearch.update({ where: { id }, data: { updatedAt: new Date(), updatedBy: by } });

export const versionContent = (v: { snapshot: unknown; summary: unknown; overview: unknown; background: unknown }, sharedAt?: Date) => ({
  snapshot: v.snapshot as SearchSnapshot | null,
  summary: v.summary as StoredSearchSummary | null,
  overview: keptOverview(v),
  background: backgroundFor(v.background as Background[] | null, sharedAt?.toISOString()),
});

/** What a link opens: its version as it was, with the comments written up to the day it was shared. Null for an unknown, expired or switched-off link. */
export async function linkContent(raw: string) {
  if (!isWellFormedToken(raw)) return null;
  const link = await db.savedSearchLink.findUnique({ where: { tokenHash: hashToken(raw) }, include: { search: { select: { id: true, customer: true } } } });
  if (!link) return null;
  const outcome = link.revokedAt ? "revoked" : link.expiresAt < new Date() ? "expired" : "ok";
  await db.savedSearchView.create({ data: { linkId: link.id, outcome } });
  if (outcome !== "ok") return null;
  const [version, comments] = await Promise.all([
    db.savedSearchVersion.findUnique({ where: { searchId_number: { searchId: link.searchId, number: link.version } } }),
    db.savedSearchComment.findMany({ where: { searchId: link.searchId, version: { lte: link.version }, createdAt: { lte: link.createdAt } }, orderBy: { createdAt: "asc" } }),
  ]);
  if (!version?.snapshot) return null;
  return { searchId: link.searchId, version: link.version, customer: link.search.customer, comments, ...versionContent(version, link.createdAt), expiresAt: link.expiresAt };
}
export { paramsOf, titleOf, versionStatus };
