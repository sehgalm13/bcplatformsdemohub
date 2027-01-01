import { db } from "@/lib/db";
import { studiesFor, type StudyFilter } from "@/lib/feasibility-public-model";
import { presenterOrNull } from "@/lib/session";
import type { StudyListItem } from "@/lib/site-intel-model";
import { currentRun } from "@/lib/study-keep";
import type { StudyRanking } from "@/lib/study-ranking-model";

export const dynamic = "force-dynamic";

/** The studies behind one number of a study's ranking, as they were on the day it was made (`site=<key>&which=`). */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await presenterOrNull())) return Response.json({ error: "Sign in required" }, { status: 401 });
  const { id } = await params;
  const sp = new URL(req.url).searchParams;
  const s = await db.feasibilityStudy.findUnique({ where: { id }, select: { id: true, search: true } });
  const run = s && (await currentRun(s));
  const r = run && ((await db.feasibilityPublicRun.findUnique({ where: { id: run.id }, select: { ranking: true } }))?.ranking as unknown as StudyRanking | null);
  const h = r?.rows.find((x) => x.key === sp.get("site"));
  if (!r || !h?.studyRefs) return Response.json({ error: "These studies were not kept. Reload the page." }, { status: 404 });
  const which = (["observational", "recruiting", "recent"] as const).find((w) => w === sp.get("which")) ?? "all";
  const studies: StudyListItem[] = studiesFor(h, r.index, which satisfies StudyFilter, r.recentFrom).map(({ key, study }) => ({ key, links: study.links, title: study.title, type: study.type, phase: "", start: study.start, sponsor: study.sponsor, status: "" }));
  return Response.json({ studies }, { headers: { "Cache-Control": "private, no-store" } });
}
