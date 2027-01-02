import "server-only";
import { createReadStream, createWriteStream } from "node:fs";
import { mkdtemp, open, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { ReadableStream as WebReadableStream } from "node:stream/web";
import { createInflateRaw } from "node:zlib";
import { db } from "./db";
import { pause, readJsonArrayGz, RETRY_AFTER_FAILURE_MS, RETRY_SMALL_MS, writeJsonArrayGz } from "./snapshot-io";
import { compactDrks, drksMatches, fromDrks, JsonArraySplitter, placeDrksSites, unplacedSites, type DrksRaw, type DrksRecord, type RegStudy, type SiteQuery } from "./site-intel-model";
import { nf, say } from "./progress";
import { droppable, shared, breather } from "./shared";

/**
 * DRKS (German Clinical Trials Register, drks.de, run by BfArM) for Site Intelligence. DRKS has no
 * search API; its help documents a download of all records as JSON (a zip of about 90 MB). Once a day
 * the server downloads it, keeps only the fields the tool reads (`compactDrks`: no summaries, no contact
 * people) and stores that compact copy, gzipped, in the database (`RegistrySnapshot`), so a restart
 * does not download it again. Searches are matched against the copy (`drksMatches`). BfArM's terms:
 * entries registered or updated from 2025 are CC BY 4.0; older ones may be under copyright, so their
 * titles are never shown (`titleHidden`). DRKS is always credited with the date of the export. With
 * CTGOV_FIXTURE set, the fixture's `drks` part (raw records) is used and nothing is downloaded.
 */

const EXPORT_URL = "https://drks.de/search/en/download/all-json";
const SOURCE = "drks";
const REFRESH_MS = 24 * 60 * 60 * 1000;
const DOWNLOAD_TIMEOUT_MS = 20 * 60 * 1000;
const UA = "site-intelligence-tool/1.0 (internal research tool)";

export interface DrksFetch {
  studies: RegStudy[];
  /** Site records of matching multi-country studies, left out because DRKS gives no country per institute. */
  unplaced: number;
  /** When the export the search used was downloaded. */
  retrievedAt: string;
  /** Studies in that export. */
  records: number;
  fixture: boolean;
}

export class DrksError extends Error {}
/** No copy yet: the first download has started. */
export class DrksLoading extends DrksError {}

/** Kept once per server (see shared.ts). */
const mem = shared("drks", () => ({
  snapshot: null as { at: Date; records: DrksRecord[] } | null,
  refreshing: null as Promise<void> | null,
  lastError: null as string | null,
  failedAt: 0,
  /** One load from the database at a time (two searches arriving together share it). */
  loading: null as Promise<{ at: Date; records: DrksRecord[] } | null> | null,
}));

droppable("drks", () => {
  if (!mem.refreshing) mem.snapshot = null;
});

/** The stored copy (about 63 MB of JSON), parsed in slices so the server keeps answering meanwhile. */
async function fromDatabase(): Promise<{ at: Date; records: DrksRecord[] } | null> {
  const row = await db.registrySnapshot.findUnique({ where: { source: SOURCE } });
  if (!row) return null;
  const records = await readJsonArrayGz<DrksRecord>(row.data);
  await pause();
  return { at: row.fetchedAt, records: placeDrksSites(records) };
}

/** Finds the first .json entry of a zip file: where its data starts, its size and compression. */
async function zipEntry(file: string): Promise<{ start: number; size: number; method: number }> {
  const fh = await open(file, "r");
  try {
    const { size } = await fh.stat();
    const tailLen = Math.min(size, 66_000);
    const tail = Buffer.alloc(tailLen);
    await fh.read(tail, 0, tailLen, size - tailLen);
    const eocd = tail.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
    if (eocd < 0) throw new DrksError("The DRKS download is not a zip file.");
    const cdSize = tail.readUInt32LE(eocd + 12);
    const cdOffset = tail.readUInt32LE(eocd + 16);
    const cd = Buffer.alloc(cdSize);
    await fh.read(cd, 0, cdSize, cdOffset);
    for (let p = 0; p + 46 <= cd.length && cd.readUInt32LE(p) === 0x02014b50; ) {
      const method = cd.readUInt16LE(p + 10);
      const compSize = cd.readUInt32LE(p + 20);
      const nameLen = cd.readUInt16LE(p + 28);
      const extraLen = cd.readUInt16LE(p + 30);
      const commentLen = cd.readUInt16LE(p + 32);
      const local = cd.readUInt32LE(p + 42);
      const name = cd.subarray(p + 46, p + 46 + nameLen).toString("utf8");
      if (name.toLowerCase().endsWith(".json")) {
        const lh = Buffer.alloc(30);
        await fh.read(lh, 0, 30, local);
        if (lh.readUInt32LE(0) !== 0x04034b50) throw new DrksError("The DRKS zip file is damaged.");
        return { start: local + 30 + lh.readUInt16LE(26) + lh.readUInt16LE(28), size: compSize, method };
      }
      p += 46 + nameLen + extraLen + commentLen;
    }
    throw new DrksError("The DRKS download holds no JSON file.");
  } finally {
    await fh.close();
  }
}

/** Downloads the export, keeps the compact records and stores them. */
async function refresh(): Promise<void> {
  const dir = await mkdtemp(path.join(tmpdir(), "drks-"));
  try {
    const res = await fetch(EXPORT_URL, { headers: { "user-agent": UA }, signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS), cache: "no-store" });
    if (!res.ok || !res.body) throw new DrksError(`DRKS answered ${res.status}.`);
    const file = path.join(dir, "drks.zip");
    await pipeline(Readable.fromWeb(res.body as WebReadableStream<Uint8Array>), createWriteStream(file));
    const entry = await zipEntry(file);
    if (entry.method !== 8 && entry.method !== 0) throw new DrksError("The DRKS zip file uses an unknown compression.");
    const raw = createReadStream(file, { start: entry.start, end: entry.start + entry.size - 1 });
    const stream = entry.method === 8 ? raw.pipe(createInflateRaw()) : raw;
    const decoder = new TextDecoder("utf-8");
    const splitter = new JsonArraySplitter();
    const records: DrksRecord[] = [];
    for await (const chunk of stream as AsyncIterable<Buffer>) {
      for (const text of splitter.push(decoder.decode(chunk, { stream: true }))) {
        const r = compactDrks(JSON.parse(text) as DrksRaw);
        if (r) records.push(r);
      }
      await pause();
    }
    if (records.length < 1000) throw new DrksError(`The DRKS export held only ${records.length} studies; the previous copy is kept.`);
    const at = new Date();
    const data = await writeJsonArrayGz(records);
    await db.registrySnapshot.upsert({
      where: { source: SOURCE },
      create: { source: SOURCE, fetchedAt: at, records: records.length, data },
      update: { fetchedAt: at, records: records.length, data },
    });
    await pause();
    mem.snapshot = { at, records: placeDrksSites(records) };
    mem.lastError = null;
    mem.failedAt = 0;
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/** Refreshes in the background, never twice at once, and not again for six hours after a failure (each try downloads 90 MB). */
function startRefresh() {
  if (mem.failedAt && Date.now() - mem.failedAt < (mem.snapshot ? RETRY_AFTER_FAILURE_MS : RETRY_SMALL_MS)) return;
  mem.refreshing ??= refresh()
    .catch((e) => {
      mem.failedAt = Date.now();
      mem.lastError = e instanceof Error ? e.message : String(e);
      console.error("DRKS download failed:", mem.lastError);
    })
    .finally(() => {
      mem.refreshing = null;
    });
}

async function finish(records: DrksRecord[], q: SiteQuery, at: Date, fixture: boolean): Promise<DrksFetch> {
  // In short turns: comparing all of them at once kept the live server from answering anyone for two seconds.
  const breathe = breather();
  const matched: DrksRecord[] = [];
  for (let i = 0; i < records.length; i++) {
    if (drksMatches(records[i], q)) matched.push(records[i]);
    if (i % 50 === 0) await breathe();
    if (i % 2000 === 0) say("drks", `${nf(i)} of ${nf(records.length)} studies compared`, i, records.length);
  }
  return {
    studies: matched.map(fromDrks),
    unplaced: matched.reduce((a, r) => a + unplacedSites(r), 0),
    retrievedAt: at.toISOString(),
    records: records.length,
    fixture,
  };
}

export async function searchDrks(q: SiteQuery, opts: { refresh?: boolean } = {}): Promise<DrksFetch> {
  if (process.env.CTGOV_FIXTURE) {
    const data = JSON.parse(await readFile(process.env.CTGOV_FIXTURE, "utf8")) as { drks?: DrksRaw[]; version?: { dataTimestamp?: string } };
    const records = placeDrksSites((data.drks ?? []).map(compactDrks).filter((r): r is DrksRecord => !!r));
    return finish(records, q, new Date(data.version?.dataTimestamp ?? "2026-01-01T00:00:00Z"), true);
  }
  if (!mem.snapshot) {
    say("drks", "opening the hub's daily copy");
    mem.loading ??= fromDatabase().finally(() => {
      mem.loading = null;
    });
    mem.snapshot = (await mem.loading) ?? mem.snapshot;
  }
  if (!mem.snapshot) {
    startRefresh();
    throw new DrksLoading(
      mem.lastError
        ? `DRKS could not be read (${mem.lastError}). It is tried again ${mem.failedAt ? "in about half an hour" : "on the next search"}.`
        : "DRKS is being read for the first time (its full export, about 90 MB); search again in a few minutes to include it.",
    );
  }
  // A day old, or asked to read again and older than an hour: refresh in the background and use this copy now.
  const age = Date.now() - mem.snapshot.at.getTime();
  // A copy made before participants were kept is read anew at once.
  if (age > REFRESH_MS || !mem.snapshot.records.some((r) => r.planned !== undefined) || (opts.refresh && age > 60 * 60 * 1000)) startRefresh();
  return finish(mem.snapshot.records, q, mem.snapshot.at, false);
}
