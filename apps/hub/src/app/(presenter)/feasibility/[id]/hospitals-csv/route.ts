import { hospitalsCsv } from "@/lib/hospital-csv";
import { askedHospitals, hospitalStudy, setOf } from "@/lib/hospitals";
import { presenterOrNull } from "@/lib/session";

/** What the hospitals answered, as a file for the team (signed-in only). */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await presenterOrNull())) return new Response("Sign in first", { status: 401 });
  const { id } = await params;
  const s = await hospitalStudy(id);
  const set = s && setOf(s.hospitalQuestions);
  if (!s || !set) return new Response("Not found", { status: 404 });
  const on = new Date().toISOString().slice(0, 10);
  return new Response(`\uFEFF${hospitalsCsv(s.title, set, await askedHospitals(id), on)}`, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="hospital-answers-${on}.csv"`, "Cache-Control": "private, no-store" } });
}
