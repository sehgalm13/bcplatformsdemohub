import "server-only";
import { Readable } from "node:stream";
import { promisify } from "node:util";
import { createGunzip, createGzip, gunzip as gunzipCb, gzip as gzipCb } from "node:zlib";
import { JsonArraySplitter } from "./site-intel-model";

/**
 * Reading and writing the registry and catalogue copies kept in `RegistrySnapshot` without freezing the
 * server. On Render's free plan the server has a small share of a CPU: parsing DRKS's 63 MB copy in one
 * go froze it for many seconds, so Render's health check (5 s) failed and the instance was restarted
 * (a 502 for everyone). Compression runs in Node's thread pool (async zlib); large arrays are parsed and
 * written in slices with a pause between them, so other requests are answered meanwhile.
 */
export const gunzip = promisify(gunzipCb);
export const gzip = promisify(gzipCb);

/** Lets other requests run between slices of work. */
export const pause = () => new Promise<void>((resolve) => setImmediate(resolve));

const SLICE = 256 * 1024;

/** A gzipped JSON copy, parsed after unzipping off the main thread. For small copies (a few MB). */
export async function readJsonGz<T>(data: Uint8Array): Promise<T> {
  return JSON.parse((await gunzip(Buffer.from(data))).toString("utf8")) as T;
}

/** A value as gzipped JSON, compressed off the main thread. For small copies. */
export async function writeJsonGz(value: unknown): Promise<Buffer<ArrayBuffer>> {
  return (await gzip(Buffer.from(JSON.stringify(value), "utf8"))) as Buffer<ArrayBuffer>;
}

/** A gzipped JSON array of objects, parsed one element at a time in slices, pausing between slices. */
export async function readJsonArrayGz<T>(data: Uint8Array): Promise<T[]> {
  const decoder = new TextDecoder("utf-8");
  const splitter = new JsonArraySplitter();
  const out: T[] = [];
  // Unpacked piece by piece: DRKS's 63 MB at once were twice that as text, more than a busy server has left.
  const unpacked = Readable.from([Buffer.from(data.buffer, data.byteOffset, data.byteLength)]).pipe(createGunzip({ chunkSize: SLICE }));
  for await (const piece of unpacked as AsyncIterable<Buffer>) {
    for (const item of splitter.push(decoder.decode(piece, { stream: true }))) out.push(JSON.parse(item) as T);
    await pause();
  }
  return out;
}

/** Objects as a gzipped JSON array, packed piece by piece: as one text DRKS's copy would take 63 MB of the server's memory. */
export async function writeJsonArrayGz(items: Iterable<unknown>): Promise<Buffer<ArrayBuffer>> {
  async function* pieces() {
    let part = "[";
    let first = true;
    for (const x of items) {
      part += (first ? "" : ",") + JSON.stringify(x);
      first = false;
      if (part.length < SLICE) continue;
      yield Buffer.from(part, "utf8");
      part = "";
      await pause();
    }
    yield Buffer.from(`${part}]`, "utf8");
  }
  const out: Buffer[] = [];
  for await (const piece of Readable.from(pieces(), { objectMode: false, highWaterMark: 1 }).pipe(createGzip()) as AsyncIterable<Buffer>) out.push(piece);
  return Buffer.concat(out) as Buffer<ArrayBuffer>;
}

/** After a failed read of a source, wait this long before trying again (each try can be a large download). */
export const RETRY_AFTER_FAILURE_MS = 6 * 60 * 60 * 1000;
/** For sources read in one to a few requests. */
export const RETRY_SMALL_MS = 30 * 60 * 1000;
