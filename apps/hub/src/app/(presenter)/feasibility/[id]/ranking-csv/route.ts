import { db } from "@/lib/db";
import { askedHospitals } from "@/lib/hospitals";
import { siteMarks } from "@/lib/partner-match-model";
import { loadPartnerIndex } from "@/lib/partner-network";
import { presenterOrNull } from "@/lib/session";
import { currentRun } from "@/lib/study-keep";
import { rankingCsv, type StudyRanking } from "@/lib/study-ranking-model";

/** A study's ranking as a file (signed-in only, internal). */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await presenterOrNull())) return new Response("Sign in first", { status: 401 });
  const { id } = await params;
  const s = await db.feasibilityStudy.findUnique({ where: { id }, select: { id: true, title: true, search: true, condition: true, countries: true, account: { select: { name: true } } } });
  const run = s && (await currentRun(s));
  const r = run && ((await db.feasibilityPublicRun.findUnique({ where: { id: run.id }, select: { ranking: true } }))?.ranking as unknown as StudyRanking | null);
  if (!s || !r) return new Response("Not found", { status: 404 });
  const [idx, asked] = await Promise.all([loadPartnerIndex(), askedHospitals(id)]);
  const keys = new Set(asked.map((a) => a.key));
  const csv = rankingCsv(
    r,
    { title: s.title, customer: s.account.name, search: `${s.condition}, ${s.countries.join(", ") || "all countries"}` },
    (h) => siteMarks(idx, { name: h.name, variants: h.names, city: h.city, country: h.country }).map((m) => m.text).join("; "),
    (h) => keys.has(`inst:${h.key}`),
  );
  return new Response(`\uFEFF${csv}`, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="ranking-${r.at.slice(0, 10)}.csv"`, "Cache-Control": "private, no-store" } });
}
