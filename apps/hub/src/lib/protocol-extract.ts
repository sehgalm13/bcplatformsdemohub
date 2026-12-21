import "server-only";
import { readFileSync } from "node:fs";
import type { Extraction } from "./protocol-layout";

/**
 * Text, headings, tables and pages of an uploaded protocol PDF, from BC Platforms' own extraction service
 * (`services/protocol-extract`, PyMuPDF, a separate Render web service; no AI, nothing sent to a third
 * party). The hub calls it with a key (PROTOCOL_EXTRACT_URL, PROTOCOL_EXTRACT_KEY). On Render's free plan it
 * sleeps when idle, so `warmExtractor` wakes it when someone opens the Protocol step, and it converts about
 * 8 to 11 seconds a page (December 2026), so a long protocol takes many minutes: the service answers at once
 * and keeps the answer open with spaces until the result.
 * With PROTOCOL_EXTRACT_FIXTURE set (the e2e server), a fictional extraction is returned and no request is
 * made; a file named "fail…" fails, to test the message.
 */

export class ExtractError extends Error {}

/** The service gives up after 40 minutes; the hub waits a little longer. */
const TIMEOUT_MS = 45 * 60_000;
/** A job still "running" after this long was interrupted (the hub restarted). */
export const JOB_STALE_MS = 50 * 60_000;

export function extractConfigured(): boolean {
  return !!process.env.PROTOCOL_EXTRACT_FIXTURE || (!!process.env.PROTOCOL_EXTRACT_URL && !!process.env.PROTOCOL_EXTRACT_KEY);
}

const base = () => (process.env.PROTOCOL_EXTRACT_URL ?? "").replace(/\/+$/, "");

let lastWake = 0;
/** Wakes the sleeping free service (fire and forget, at most once a minute). */
export function warmExtractor(): void {
  if (process.env.PROTOCOL_EXTRACT_FIXTURE || !extractConfigured()) return;
  if (Date.now() - lastWake < 60_000) return;
  lastWake = Date.now();
  fetch(`${base()}/health`, { signal: AbortSignal.timeout(90_000) }).catch(() => {});
}

const MESSAGES: Record<number, string> = {
  401: "The extraction service refused the hub's key. Ask an admin to check PROTOCOL_EXTRACT_KEY.",
  413: "The PDF is larger than 20 MB.",
  415: "The file is not a PDF.",
  429: "Several protocols are waiting to be extracted. Upload again in a few minutes.",
  504: "The PDF took too long to convert. Paste the study sections as text instead.",
};

export async function extractPdf(pdf: Buffer, fileName: string): Promise<Extraction> {
  if (process.env.PROTOCOL_EXTRACT_FIXTURE) {
    await new Promise((r) => setTimeout(r, 1500));
    if (/^fail/i.test(fileName)) throw new ExtractError("The PDF could not be read (fictional failure for testing).");
    return JSON.parse(readFileSync(process.env.PROTOCOL_EXTRACT_FIXTURE, "utf8")) as Extraction;
  }
  if (!extractConfigured()) throw new ExtractError("The extraction service is not set up.");
  // A free Render service pauses after 15 minutes without incoming requests: keep it awake during a long job.
  const keepAwake = setInterval(() => fetch(`${base()}/health`, { signal: AbortSignal.timeout(60_000) }).catch(() => {}), 4 * 60_000);
  try {
    return await request(pdf);
  } finally {
    clearInterval(keepAwake);
  }
}

async function request(pdf: Buffer): Promise<Extraction> {
  let res: Response;
  try {
    res = await fetch(`${base()}/extract`, {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env.PROTOCOL_EXTRACT_KEY}`, "Content-Type": "application/pdf" },
      body: new Uint8Array(pdf),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (e) {
    if (e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError")) throw new ExtractError(MESSAGES[504]);
    throw new ExtractError("The hub could not reach the extraction service. Try again in a minute (it may be starting up).");
  }
  // The answer arrives at once and stays open: spaces while the PDF waits and converts, then the JSON.
  let body: (Extraction & { error?: string }) | null = null;
  try {
    body = JSON.parse((await res.text()).trim());
  } catch (e) {
    if (e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError")) throw new ExtractError(MESSAGES[504]);
    if (!res.ok) body = null;
    else throw new ExtractError("The connection to the extraction service was lost before it finished. Upload again.");
  }
  if (!res.ok) throw new ExtractError((res.status === 401 ? MESSAGES[401] : body?.error) || MESSAGES[res.status] || `The extraction service answered with an error (${res.status}).`);
  if (body?.error) throw new ExtractError(body.error);
  if (!body || !Array.isArray(body.pages)) throw new ExtractError("The extraction service sent an answer the hub could not read.");
  return body;
}
