import { db } from "@/lib/db";
import { packCsv, type Metric, type PackItem } from "@/lib/feasibility-partner-model";
import { presenterOrNull } from "@/lib/session";

/** The query pack as a CSV template for one partner (signed-in only). */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await presenterOrNull())) return new Response("Sign in first", { status: 401 });
  const { id } = await params;
  const spId = new URL(req.url).searchParams.get("sp") ?? "";
  const [study, pack, sp] = await Promise.all([
    db.feasibilityStudy.findUnique({ where: { id }, select: { title: true } }),
    db.feasibilityPack.findFirst({ where: { studyId: id }, orderBy: { version: "desc" } }),
    db.feasibilityStudyPartner.findFirst({ where: { id: spId, studyId: id }, include: { partner: true } }),
  ]);
  if (!study || !pack || !sp) return new Response("Not found", { status: 404 });
  const csv = packCsv({ study: study.title, partner: sp.partner.name, version: pack.version, created: pack.createdAt.toISOString() }, pack.items as unknown as PackItem[], pack.metrics as unknown as Metric[]);
  const name = `feasibility-pack-v${pack.version}-${sp.partner.name.replace(/[^\w]+/g, "-").slice(0, 40)}.csv`;
  return new Response(`\uFEFF${csv}\r\n`, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${name}"`, "Cache-Control": "private, no-store" } });
}
