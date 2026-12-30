/**
 * Reads the chosen raw folder or zip in the browser and packs it (`raw-pack.ts`). Uses only what browsers and Node both have
 * (Blob, streams), so the tests run the same code. Files the walkthrough does not need are never opened.
 */
import { RAW_FILES, RAW_ORDER, rawFileOf, RawFilesError, RawPacker, type RawFile, type RawHead } from "./raw-pack";

interface Entry {
  path: string;
  size: number;
  open: () => ReadableStream<Uint8Array>;
}

export const fromFolder = (files: File[]): Entry[] => files.map((f) => ({ path: (f as { webkitRelativePath?: string }).webkitRelativePath || f.name, size: f.size, open: () => f.stream() as ReadableStream<Uint8Array> }));

/** The entries of a zip, read from its directory at the end; nothing is unpacked until it is opened. */
export async function fromZip(zip: Blob): Promise<Entry[]> {
  const damaged = () => new RawFilesError("This zip cannot be read. It may be damaged or still uploading from another place: make it again, or choose the folder itself.");
  const tailAt = Math.max(0, zip.size - 66_000);
  const tail = new DataView(await zip.slice(tailAt).arrayBuffer());
  let end = tail.byteLength - 22;
  while (end >= 0 && tail.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw damaged();
  const count = tail.getUint16(end + 10, true);
  const size = tail.getUint32(end + 12, true);
  const at = tail.getUint32(end + 16, true);
  if (count === 0xffff || at === 0xffffffff || at + size > zip.size) throw damaged();
  const dir = new DataView(await zip.slice(at, at + size).arrayBuffer());
  const out: Entry[] = [];
  for (let i = 0, p = 0; i < count; i++) {
    if (p + 46 > dir.byteLength || dir.getUint32(p, true) !== 0x02014b50) throw damaged();
    const method = dir.getUint16(p + 10, true);
    const packed = dir.getUint32(p + 20, true);
    const full = dir.getUint32(p + 24, true);
    const nameLength = dir.getUint16(p + 28, true);
    const start = dir.getUint32(p + 42, true);
    const path = new TextDecoder().decode(new Uint8Array(dir.buffer, p + 46, nameLength));
    out.push({
      path,
      size: full,
      open: () => {
        const unpacked = async function* () {
          const head = new DataView(await zip.slice(start, start + 30).arrayBuffer());
          if (head.byteLength < 30 || head.getUint32(0, true) !== 0x04034b50 || (method !== 0 && method !== 8)) throw damaged();
          const from = start + 30 + head.getUint16(26, true) + head.getUint16(28, true);
          const raw = zip.slice(from, from + packed).stream() as ReadableStream<Uint8Array<ArrayBuffer>>;
          const reader = (method === 8 ? raw.pipeThrough(new DecompressionStream("deflate-raw")) : raw).getReader();
          for (;;) {
            const { done, value } = await reader.read().catch(() => {
              throw damaged();
            });
            if (done) return;
            yield value;
          }
        };
        const parts = unpacked();
        return new ReadableStream<Uint8Array>({
          async pull(c) {
            const { done, value } = await parts.next();
            if (done) c.close();
            else c.enqueue(value);
          },
        });
      },
    });
    p += 46 + nameLength + dir.getUint16(p + 30, true) + dir.getUint16(p + 32, true);
  }
  return out;
}

export interface RawPack {
  blob: Blob;
  head: RawHead;
  /** Records left out on purpose, never sent. */
  left: number;
}

/** Packs what is needed. `say` gets the file being read and the share done (0 to 1). */
export async function packRaw(entries: Entry[], say: (file: string, share: number) => void = () => {}): Promise<RawPack> {
  const by = new Map<RawFile | "patients", Entry>();
  for (const e of entries) {
    const f = rawFileOf(e.path);
    if (!f) continue;
    if (by.has(f)) throw new RawFilesError(`${f}.csv is there twice (${by.get(f)!.path} and ${e.path}). Choose only the csv folder of one run.`);
    by.set(f, e);
  }
  const missing = RAW_ORDER.filter((f) => !by.has(f));
  if (missing.length) throw new RawFilesError(missing.length > RAW_FILES.length ? "These are not Synthea's raw files. Choose its output folder “csv”, or a zip of it." : `Missing: ${missing.map((m) => `${m}.csv`).join(", ")}. Choose the whole csv folder that Synthea wrote.`);
  const total = [...by.values()].reduce((n, e) => n + e.size, 0) || 1;
  const packer = new RawPacker();
  let read = 0;
  for (const f of RAW_ORDER) {
    const e = by.get(f)!;
    const file = packer.file(f);
    const text = new TextDecoder();
    const reader = e.open().getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      file.push(text.decode(value, { stream: true }));
      read += value.byteLength;
      say(`${f}.csv`, Math.min(1, read / total));
    }
    file.push(text.decode());
    file.end();
  }
  const lines = packer.lines();
  let left = 0;
  const packed = new ReadableStream<Uint8Array<ArrayBuffer>>({
    pull(c) {
      const { done, value } = lines.next();
      if (done) return c.close();
      left += Object.values((JSON.parse(value) as { left?: Record<string, number> }).left ?? {}).reduce((n, x) => n + x, 0);
      c.enqueue(new TextEncoder().encode(value) as Uint8Array<ArrayBuffer>);
    },
  });
  const blob = await new Response(packed.pipeThrough(new CompressionStream("gzip"))).blob();
  return { blob, head: packer.head, left };
}
