import { db } from "@/lib/db";
import { queryFile } from "@/lib/query-file";
import { presenterOrNull } from "@/lib/session";

/** The queries as the Excel file that goes with the emails (signed-in only). */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await presenterOrNull())) return new Response("Sign in first", { status: 401 });
  const { id } = await params;
  const s = await db.feasibilityStudy.findUnique({ where: { id }, select: { condition: true } });
  const file = s && (await queryFile(id, s.condition));
  if (!file) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(file.data), { headers: { "Content-Type": file.type, "Content-Disposition": `attachment; filename="${file.name}"`, "Cache-Control": "private, no-store" } });
}
