import "server-only";
import { promisify } from "node:util";
import { gunzip as gunzipCb, gzip as gzipCb } from "node:zlib";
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
const BATCH = 500;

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
  const text = (await gunzip(Buffer.from(data))).toString("utf8");
  const splitter = new JsonArraySplitter();
  const out: T[] = [];
  for (let i = 0; i < text.length; i += SLICE) {
    for (const item of splitter.push(text.slice(i, i + SLICE))) out.push(JSON.parse(item) as T);
    await pause();
  }
  return out;
}

/** An array of objects as gzipped JSON, written in batches, pausing between them. */
export async function writeJsonArrayGz(items: unknown[]): Promise<Buffer<ArrayBuffer>> {
  const parts: string[] = [];
  for (let i = 0; i < items.length; i += BATCH) {
    parts.push(items.slice(i, i + BATCH).map((x) => JSON.stringify(x)).join(","));
    await pause();
  }
  return (await gzip(Buffer.from(`[${parts.join(",")}]`, "utf8"))) as Buffer<ArrayBuffer>;
}

/** After a failed read of a source, wait this long before trying again (each try can be a large download). */
export const RETRY_AFTER_FAILURE_MS = 6 * 60 * 60 * 1000;
/** For sources read in one to a few requests. */
export const RETRY_SMALL_MS = 30 * 60 * 1000;
