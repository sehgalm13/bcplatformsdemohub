import "server-only";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { db } from "./db";
import { shared } from "./shared";
import { readJsonArrayGz, writeJsonArrayGz } from "./snapshot-io";

/**
 * What a search read, kept in the database for as long as it counts as current. Memory alone is not enough: the free server
 * sleeps after 15 idle minutes, and every search was then read again from its sources, for minutes (2 January 2027). Searches
 * are kept whole for twelve hours (`KeptSearch`); the small answers of ROR, Wikidata and OpenAlex, which many searches ask for
 * alike, a week at most (`SourceAnswer`). Nothing here stops a search: what cannot be read or written is logged and asked again.
 * KOLs are never kept (experts.ts).
 */
export const KEPT_MS = 12 * 60 * 60 * 1000;
const ANSWERS_MS = 8 * 24 * 60 * 60 * 1000;
/** All kept searches together; the oldest go first. The database has 1 GB. */
const KEPT_BYTES = 200 * 1024 * 1024;
const ONE_BYTES = 40 * 1024 * 1024;
const off = () => !!process.env.CTGOV_FIXTURE;
const said = (e: unknown) => (e instanceof Error ? e.message.slice(0, 200) : e);

/** Another version of the hub may group or match differently: it reads anew. */
const version = shared("search-store.version", () => {
  if (process.env.RENDER_GIT_COMMIT) return process.env.RENDER_GIT_COMMIT;
  try {
    return readFileSync(".next/BUILD_ID", "utf8");
  } catch {
    return String(Date.now());
  }
});
const idOf = (kind: string, key: string) => createHash("sha256").update(JSON.stringify([version, kind, key])).digest("hex");

/** A kept search as it was packed, and when it was read from its sources; null without a current one. */
export async function keptSearch(kind: string, key: string): Promise<{ at: number; items: unknown[] } | null> {
  if (off()) return null;
  try {
    const row = await db.keptSearch.findFirst({ where: { key: idOf(kind, key), at: { gt: new Date(Date.now() - KEPT_MS) } } });
    return row && { at: row.at.getTime(), items: await readJsonArrayGz(row.data) };
  } catch (e) {
    console.warn("[kept] not read:", said(e));
    return null;
  }
}
/** One after the other: several large ones at once are more than the server's memory. */
const line = shared("search-store.line", () => ({ last: Promise.resolve() as Promise<unknown> }));
/** Keeps a search; `pack` is asked for its parts only when it is its turn. */
export function keepSearch(kind: string, key: string, at: number, pack: () => Iterable<unknown>): Promise<unknown> {
  if (off()) return Promise.resolve();
  return (line.last = line.last.then(async () => {
    try {
      const data = await writeJsonArrayGz(pack());
      if (data.length > ONE_BYTES) return;
      const row = { kind, at: new Date(at), size: data.length, data };
      await db.keptSearch.upsert({ where: { key: idOf(kind, key) }, create: { key: idOf(kind, key), ...row }, update: row, select: { key: true } });
      await tidyKept();
    } catch (e) {
      console.warn("[kept] not written:", said(e));
    }
  }));
}

/** What a source answered before to these questions, by key; `v` is null where it had nothing. */
export async function knownAnswers<T>(kind: string, keys: string[], ttlMs: number): Promise<Map<string, { at: number; v: T | null }>> {
  const out = new Map<string, { at: number; v: T | null }>();
  if (off() || !keys.length) return out;
  try {
    for (let i = 0; i < keys.length; i += 5000)
      for (const r of await db.sourceAnswer.findMany({ where: { kind, key: { in: keys.slice(i, i + 5000) }, at: { gt: new Date(Date.now() - ttlMs) } }, select: { key: true, at: true, answer: true } })) out.set(r.key, { at: r.at.getTime(), v: (r.answer as { v: T | null }).v });
  } catch (e) {
    console.warn(`[kept] answers of ${kind} not read:`, said(e));
  }
  return out;
}
export async function keepAnswers(kind: string, answers: Iterable<[string, unknown]>): Promise<void> {
  const rows = [...answers].map(([key, v]) => ({ key, answer: { v: v ?? null } }));
  if (off() || !rows.length) return;
  try {
    for (let i = 0; i < rows.length; i += 500)
      await db.$executeRaw`INSERT INTO "SourceAnswer" ("kind", "key", "at", "answer") SELECT ${kind}, x."key", now() AT TIME ZONE 'UTC', x."answer" FROM jsonb_to_recordset(${JSON.stringify(rows.slice(i, i + 500))}::jsonb) AS x("key" text, "answer" jsonb) ON CONFLICT ("kind", "key") DO UPDATE SET "at" = excluded."at", "answer" = excluded."answer"`;
  } catch (e) {
    console.warn(`[kept] answers of ${kind} not written:`, said(e));
  }
}

const tidied = shared("search-store.tidied", () => ({ at: 0 }));
async function tidyKept() {
  await db.$executeRaw`DELETE FROM "KeptSearch" WHERE "at" < ${new Date(Date.now() - KEPT_MS)} OR "key" IN (SELECT "key" FROM (SELECT "key", sum("size") OVER (ORDER BY "at" DESC) AS total FROM "KeptSearch") k WHERE total > ${KEPT_BYTES})`;
  if (Date.now() - tidied.at < 24 * 60 * 60 * 1000) return;
  tidied.at = Date.now();
  await db.sourceAnswer.deleteMany({ where: { at: { lt: new Date(Date.now() - ANSWERS_MS) } } });
}
