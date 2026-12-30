import "server-only";
import { createInterface } from "node:readline";
import { Readable } from "node:stream";
import { createGunzip } from "node:zlib";
import { db } from "./db";
import { detailedIndex, eachPatient, onePatient } from "./detailed-patients";
import { personalText } from "./detailed-patients-model";
import type { RawStoryFile } from "@demo-hub/content";
import { RAW_FILES, RawFilesError } from "./raw-pack";
import { buildStory, type RawStory } from "./raw-story-model";
import { AccountBook, marksOf, pairWith, readRawHead, readRawPatient, traceRaw, type RawAccount, type TracedPatient } from "./raw-trace-model";
import { breather, shared } from "./shared";
import { readJsonGz, writeJsonGz } from "./snapshot-io";

/**
 * The raw files of the uploaded detailed patients, traced record by record to OMOP (`raw-trace-model.ts`) and kept in
 * `RegistrySnapshot`: one account of everybody ("synthea-raw-index") and one copy per patient. They belong to one OMOP upload
 * (`batch`); after another one they are asked for again and not shown. One patient is worked on at a time.
 */
export const RAW_INDEX = "synthea-raw-index";
const PREFIX = "synthea-raw:";
const KEPT = 8;
type Stored = RawAccount & { rawBatch: string };
const state = () => shared("raw-patients", () => ({ at: 0, account: null as Stored | null, stories: new Map<string, Promise<RawStory | null>>() }));

export async function importRawFiles(data: Buffer): Promise<{ patients: number; records: number; unexplained: number }> {
  const index = await detailedIndex();
  if (!index) throw new RawFilesError("Upload the OMOP patients first (the box above): the raw files are checked against them.");
  const rest = breather();
  const marks = new Map<number, Set<number>>();
  await eachPatient(index, async (p) => void marks.set(p.no, marksOf(p)));
  const rawBatch = Date.now().toString(36);
  const at = new Date();
  const paired = new Set<number>();
  const checked = new Set<string>();
  let book: AccountBook | null = null;
  let announced = 0;
  let no = 0;
  let strangers = 0;
  const unzip = createGunzip();
  const broken = new Promise<never>((_, reject) => unzip.on("error", () => reject(new RawFilesError("The upload arrived damaged. Please choose the folder again."))));
  broken.catch(() => {});
  try {
    const lines = createInterface({ input: Readable.from([data]).pipe(unzip), crlfDelay: Infinity })[Symbol.asyncIterator]();
    for (;;) {
      const { done, value: line } = await Promise.race([lines.next(), broken]);
      if (done) break;
      if (!line) continue;
      if (!book) {
        const head = readRawHead(line);
        announced = head.patients;
        book = new AccountBook(head);
        continue;
      }
      const raw = readRawPatient(line, ++no);
      for (const f of RAW_FILES)
        for (const r of raw.rows[f])
          for (const c of r)
            if (typeof c === "string" && c.length > 7 && !/^\d{4}-/.test(c) && !checked.has(c)) {
              const what = personalText(c);
              if (what) throw new RawFilesError(`Refused: ${f} holds text that looks like ${what}. Only synthetic patients without names, addresses or numbers may be uploaded.`);
              checked.add(c);
            }
      const who = pairWith(raw, index.patients, marks);
      if (who === null || paired.has(who)) {
        strangers++;
        continue;
      }
      paired.add(who);
      const p = await onePatient(index, who);
      const traced = traceRaw(raw, p);
      book.add(traced, index.patients.find((e) => e.no === who)!.checks.rows);
      await db.registrySnapshot.create({ data: { source: `${PREFIX}${rawBatch}:${who}`, fetchedAt: at, records: 1, data: await writeJsonGz(traced) } });
      await rest();
    }
    if (!book || no !== announced) throw new RawFilesError("The upload arrived incomplete. Please choose the folder again.");
    if (strangers || paired.size !== index.patients.length)
      throw new RawFilesError(`These raw files do not belong to the uploaded OMOP patients: ${paired.size} of ${index.patients.length} were found in them${strangers ? `, and ${strangers} in them are somebody else` : ""}. Choose the csv folder of the same Synthea run, or upload the OMOP patients of this run first.`);
    const account: Stored = { ...book.account(index.batch), rawBatch };
    const packed = await writeJsonGz(account);
    await db.registrySnapshot.upsert({ where: { source: RAW_INDEX }, create: { source: RAW_INDEX, fetchedAt: at, records: paired.size, data: packed }, update: { fetchedAt: at, records: paired.size, data: packed } });
    await db.registrySnapshot.deleteMany({ where: { source: { startsWith: PREFIX }, NOT: { source: { startsWith: `${PREFIX}${rawBatch}:` } } } });
    Object.assign(state(), { at: at.getTime(), account });
    state().stories.clear();
    return { patients: paired.size, records: account.files.reduce((n, f) => n + f.rows, 0), unexplained: account.unexplained };
  } catch (e) {
    await db.registrySnapshot.deleteMany({ where: { source: { startsWith: `${PREFIX}${rawBatch}:` } } });
    throw e;
  }
}

/** The account of the raw files, whatever OMOP upload they belong to. */
async function stored(): Promise<Stored | null> {
  const s = state();
  const row = await db.registrySnapshot.findUnique({ where: { source: RAW_INDEX }, select: { fetchedAt: true } });
  if (!row) return null;
  if (s.account && s.at === row.fetchedAt.getTime()) return s.account;
  const full = await db.registrySnapshot.findUniqueOrThrow({ where: { source: RAW_INDEX } });
  Object.assign(s, { at: full.fetchedAt.getTime(), account: await readJsonGz<Stored>(full.data) });
  s.stories.clear();
  return s.account;
}
/** The account, when it belongs to the OMOP patients uploaded now. */
export async function rawAccount(): Promise<Stored | null> {
  const [a, index] = await Promise.all([stored(), detailedIndex()]);
  return a && index && a.batch === index.batch ? a : null;
}
/** Raw files are there, but the OMOP patients were replaced since. */
export async function rawOutdated(): Promise<boolean> {
  return !!(await stored()) && !(await rawAccount());
}

/** One patient's raw records with what became of them: read for the one who asks and not kept, since a long history takes many MB. */
export async function rawPatient(a: Stored, no: number): Promise<TracedPatient | null> {
  const row = await db.registrySnapshot.findUnique({ where: { source: `${PREFIX}${a.rawBatch}:${no}` } });
  return row ? await readJsonGz<TracedPatient>(row.data) : null;
}

/**
 * The walkthrough of one patient, worked out once and kept for the last few: it is small (at most 0.3 MB), and a presenter comes
 * back to the same patients. Several asking at once wait for the same work.
 */
export async function rawStory(a: Stored, no: number, words: RawStoryFile, label: string): Promise<RawStory | null> {
  const { stories } = state();
  const key = `${a.rawBatch}:${no}`;
  const had = stories.get(key);
  const work = had ?? rawPatient(a, no).then((t) => (t ? buildStory(t, a, words, label) : null));
  stories.delete(key);
  stories.set(key, work);
  while (stories.size > KEPT) stories.delete(stories.keys().next().value!);
  if (!had) work.catch(() => stories.delete(key));
  return work;
}
