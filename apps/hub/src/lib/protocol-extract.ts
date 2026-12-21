import "server-only";
import { readFileSync } from "node:fs";
import type { Extraction } from "./protocol-layout";

/**
 * Text, headings, tables and pages of an uploaded protocol PDF, from BC Platforms' own extraction service
 * (`services/protocol-extract`, PyMuPDF, a separate Render web service; no AI, nothing sent to a third
 * party). The hub calls it with a key (PROTOCOL_EXTRACT_URL, PROTOCOL_EXTRACT_KEY). On Render's free plan it
 * sleeps when idle, so `warmExtractor` wakes it when someone opens the Protocol step.
 * With PROTOCOL_EXTRACT_FIXTURE set (the e2e server), a fictional extraction is returned and no request is
 * made; a file named "fail…" fails, to test the message.
 */

export class ExtractError extends Error {}

const TIMEOUT_MS = 12 * 60_000;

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
  429: "The extraction service is converting another PDF. Upload again in a minute.",
  504: "The PDF took too long to convert. Paste the study sections as text instead.",
};

export async function extractPdf(pdf: Buffer, fileName: string): Promise<Extraction> {
  if (process.env.PROTOCOL_EXTRACT_FIXTURE) {
    await new Promise((r) => setTimeout(r, 1500));
    if (/^fail/i.test(fileName)) throw new ExtractError("The PDF could not be read (fictional failure for testing).");
    return JSON.parse(readFileSync(process.env.PROTOCOL_EXTRACT_FIXTURE, "utf8")) as Extraction;
  }
  if (!extractConfigured()) throw new ExtractError("The extraction service is not set up.");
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
  const body = (await res.json().catch(() => null)) as (Extraction & { error?: string }) | null;
  if (!res.ok) throw new ExtractError((res.status === 401 ? MESSAGES[401] : body?.error) || MESSAGES[res.status] || `The extraction service answered with an error (${res.status}).`);
  if (!body || !Array.isArray(body.pages)) throw new ExtractError("The extraction service sent an answer the hub could not read.");
  return body;
}
