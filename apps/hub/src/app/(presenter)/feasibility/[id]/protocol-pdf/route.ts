import { takeProtocolPdf } from "@/lib/protocol-upload";
import { presenterOrNull } from "@/lib/session";

export const dynamic = "force-dynamic";

const LIMIT = 20 * 1024 * 1024;
const TOO_LARGE = "The file must be a PDF of 20 MB or less.";
const no = (error: string, status: number) => Response.json({ error }, { status, headers: { "Cache-Control": "no-store" } });

/** The file, read piece by piece so that nothing over the limit is ever held; null when it is larger. */
async function read(req: Request): Promise<Buffer | null> {
  if (Number(req.headers.get("content-length") ?? 0) > LIMIT) return null;
  const parts: Uint8Array[] = [];
  let size = 0;
  if (req.body)
    for await (const part of req.body as unknown as AsyncIterable<Uint8Array>) {
      size += part.byteLength;
      if (size > LIMIT) return null;
      parts.push(part);
    }
  return Buffer.concat(parts);
}

/** A protocol PDF for a study, sent as a plain PDF (why not as a server action: see `lib/protocol-upload.ts`). */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const by = await presenterOrNull();
  if (!by) return no("You are signed out. Sign in again, then upload the PDF.", 401);
  // Only the hub's own page may send one: a form of another site cannot send this type of content.
  if (req.headers.get("content-type") !== "application/pdf") return no("The file must be sent as a PDF.", 415);
  const pdf = await read(req);
  if (!pdf) return no(TOO_LARGE, 413);
  if (!pdf.length) return no("Choose a PDF file.", 400);
  const { id } = await params;
  const taken = await takeProtocolPdf(id, by, new URL(req.url).searchParams.get("name") ?? "", pdf);
  if ("error" in taken) return no(taken.error, 422);
  return Response.json({ to: `/feasibility/${id}?tab=protocol&msg=${encodeURIComponent(taken.msg)}${taken.extracting ? "#fz-extract" : ""}` }, { headers: { "Cache-Control": "no-store" } });
}
