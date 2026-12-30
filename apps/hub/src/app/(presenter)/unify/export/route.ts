import { detailedPatient } from "@/lib/detailed-patients";
import { whoIs } from "@/lib/detailed-patients-model";
import { rawAccount, rawPatient } from "@/lib/raw-patients";
import { storyCsv } from "@/lib/raw-story-model";
import { presenterOrNull } from "@/lib/session";
import { rawStoryText } from "@/lib/unify";

export const dynamic = "force-dynamic";

/** Every raw record of one uploaded synthetic patient and what became of it in OMOP. */
export async function GET(req: Request) {
  if (!(await presenterOrNull())) return new Response("Sign in required", { status: 401 });
  const d = await detailedPatient(new URL(req.url).searchParams.get("patient"));
  const account = d && (await rawAccount());
  const raw = account && (await rawPatient(account, d.patient.no));
  if (!d || !raw) return new Response("No raw files are uploaded for this patient.", { status: 404 });
  return new Response(storyCsv(raw, rawStoryText(), `${whoIs(d.entry)}, SYN-D${String(d.patient.no).padStart(4, "0")}`), {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="raw-to-omop-${d.key}.csv"`, "Cache-Control": "private, no-store" },
  });
}
