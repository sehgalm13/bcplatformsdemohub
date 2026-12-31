import "server-only";
import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { db } from "./db";
import { logStudy, type Proposal, type StoredReading } from "./feasibility";
import { ProtocolAiError, citeSections } from "./protocol-ai";
import { findQuote } from "./protocol-check";
import { ExtractError, JOB_STALE_MS, extractConfigured, extractPdf } from "./protocol-extract";
import { defaultSections, fromExtraction, looksScanned } from "./protocol-layout";

/**
 * A protocol PDF uploaded to a study (`/feasibility/<id>/protocol-pdf`). It has a route of its own and is
 * not a server action: Render's firewall searches server-action requests for an attack on Next.js, and
 * found its pattern by chance in the bytes of a customer's PDF (31 December 2026), so the upload never
 * reached the hub and the page showed "couldn't load".
 */

/** The longest protocol text kept (about 250 pages). */
export const MAX_TEXT = 1_000_000;

/** Keep pending proposals in step with the text: those whose quote is no longer in it are dropped, spans move. */
export function rescope(reading: StoredReading | null, text: string): StoredReading | null {
  if (!reading) return null;
  const proposals: Proposal[] = [];
  for (const p of reading.proposals) {
    if (p.status !== "pending") {
      proposals.push(p);
      continue;
    }
    const span = findQuote(text, p.quote);
    if (span) proposals.push({ ...p, span });
    else reading.dropped.push({ wording: p.wording, quote: p.quote, why: "quote no longer in the protocol text after an edit" });
  }
  return { ...reading, proposals };
}

/** The PDF extraction job's record on the study (`protocolExtract`). */
export interface ExtractJob {
  status: "running" | "done" | "failed";
  file: string;
  startedAt: string;
  finishedAt?: string;
  pages?: number;
  sections?: number;
  tables?: number;
  picked?: number;
  error?: string;
}

/** Runs after the upload's answer is sent: extracts the PDF and stores its text and layout on the study. */
async function extractJob(id: string, by: string, file: string, pdf: Buffer, startedAt: string) {
  const t0 = Date.now();
  const mine = async () => ((await db.feasibilityStudy.findUnique({ where: { id }, select: { protocolExtract: true } }))?.protocolExtract as unknown as ExtractJob | null)?.startedAt === startedAt;
  try {
    const x = await extractPdf(pdf, file);
    const { text, layout } = fromExtraction(x);
    if (looksScanned(text, x.pageCount)) throw new ExtractError("This PDF has no text layer (a scanned document?). Paste the text instead.");
    if (!(await mine())) return;
    const s = await db.feasibilityStudy.findUniqueOrThrow({ where: { id }, select: { reading: true } });
    const picked = defaultSections(layout.sections).length;
    const job: ExtractJob = { status: "done", file, startedAt, finishedAt: new Date().toISOString(), pages: x.pageCount, sections: layout.sections.length, tables: layout.tables, picked };
    await db.feasibilityStudy.update({
      where: { id },
      data: {
        protocolText: text.slice(0, MAX_TEXT),
        protocolSource: `pdf:${file}`,
        protocolPages: layout as object,
        protocolExtract: job as object,
        reading: (rescope(s.reading as unknown as StoredReading | null, text) ?? undefined) as object | undefined,
      },
    });
    await logStudy(id, by, "PDF text extracted", `${file}; ${x.pageCount} pages, ${layout.sections.length} sections, ${layout.tables} tables; ${x.tool}; ${Math.round((Date.now() - t0) / 1000)} s`);
  } catch (e) {
    if (!(await mine().catch(() => false))) return;
    const error = e instanceof ExtractError ? e.message : "Extracting the text failed. Upload again, or paste the text.";
    await db.feasibilityStudy.update({ where: { id }, data: { protocolExtract: { status: "failed", file, startedAt, finishedAt: new Date().toISOString(), error } as object } }).catch(() => {});
    await logStudy(id, by, "PDF extraction failed", `${file}: ${error}`).catch(() => {});
  }
  revalidatePath(`/feasibility/${id}`);
}

/** Takes an uploaded PDF: what the page then says, as a message or an error in plain words. */
export async function takeProtocolPdf(id: string, by: string, fileName: string, pdf: Buffer): Promise<{ msg: string; extracting?: boolean } | { error: string }> {
  const s = await db.feasibilityStudy.findUnique({ where: { id }, select: { sample: true, reading: true, protocolExtract: true } });
  if (!s) return { error: "This study does not exist any more." };
  if (s.sample) return { error: "The sample study is view-only." };
  // The PDF format allows a little text before its mark
  if (!pdf.subarray(0, 1024).includes("%PDF-")) return { error: "The file is not a PDF." };
  const name = fileName.replace(/[\r\n]/g, " ").trim().slice(0, 160) || "protocol.pdf";
  if (extractConfigured()) {
    // Extracted on BC Platforms' own server (no AI). Runs after this answer is sent.
    const job = s.protocolExtract as unknown as ExtractJob | null;
    if (job?.status === "running" && Date.now() - Date.parse(job.startedAt) < JOB_STALE_MS) return { error: `The text of ${job.file} is still being extracted. Wait for it to finish.` };
    const startedAt = new Date().toISOString();
    await db.feasibilityStudy.update({ where: { id }, data: { protocolExtract: { status: "running", file: name, startedAt } as object } });
    await logStudy(id, by, "PDF uploaded for extraction", name);
    after(() => extractJob(id, by, name, pdf, startedAt));
    revalidatePath(`/feasibility/${id}`);
    return { msg: `Extracting the text from ${name}. This page updates by itself when it is done.`, extracting: true };
  }
  // Without the extraction service: Claude cites the study sections from the PDF.
  let out: Awaited<ReturnType<typeof citeSections>>;
  try {
    out = await citeSections(pdf);
  } catch (e) {
    return { error: e instanceof ProtocolAiError ? e.message : "Reading the PDF failed." };
  }
  await db.feasibilityStudy.update({
    where: { id },
    data: { protocolText: out.text, protocolSource: `pdf:${name}`, protocolPages: out.pages, reading: (rescope(s.reading as unknown as StoredReading | null, out.text) ?? undefined) as object | undefined },
  });
  await logStudy(id, by, "PDF read (cited sections)", `${name}; ${out.pages.length} passages; ${out.usage.model}; ${out.usage.inputTokens} in / ${out.usage.outputTokens} out`);
  revalidatePath(`/feasibility/${id}`);
  return { msg: `${out.pages.length} passages cited from the PDF. Check the text, then read it.` };
}
