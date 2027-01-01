import { hospitalEmail } from "@/lib/hospital-email";
import { askedHospitals, hospitalStudy, setOf } from "@/lib/hospitals";
import { emlDraft } from "@/lib/leave-behind-email";
import { queryFile } from "@/lib/query-file";
import { presenterOrNull } from "@/lib/session";
import { zipStore } from "@/lib/zip-store";

/** The approved questions, with the queries attached, as Outlook drafts: one hospital's (`?h=`), or one for each not written to yet, in a zip. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await presenterOrNull())) return new Response("Sign in first", { status: 401 });
  const { id } = await params;
  const one = new URL(req.url).searchParams.get("h");
  const [s, all] = await Promise.all([hospitalStudy(id), askedHospitals(id)]);
  const set = s && setOf(s.hospitalQuestions);
  const text = set?.versions.at(-1);
  const rows = one ? all.filter((h) => h.id === one) : all.filter((h) => h.status === "not_sent");
  if (!s || !text || !rows.length) return new Response("Nothing to send: approve the questions and add hospitals first.", { status: 404 });
  // The queries approved with the text travel as a file to fill in.
  const queries = text.pack ? await queryFile(id, s.condition, text.pack) : null;
  const files = rows.map((h, i) => ({
    name: `${one ? "" : `${String(i + 1).padStart(2, "0")} `}${h.name.replace(/[^\p{L}\p{N} .,()'-]+/gu, " ").replace(/\s+/g, " ").trim().slice(0, 80)}.eml`,
    data: emlDraft(hospitalEmail({ hospital: h.name, condition: s.condition, text, counts: queries?.counts }), [], queries ? [queries] : []),
  }));
  const head = (type: string, name: string) => ({ "Content-Type": type, "Content-Disposition": `attachment; filename="${name.normalize("NFKD").replace(/[^\x20-\x7e]/g, "")}"; filename*=UTF-8''${encodeURIComponent(name)}`, "Cache-Control": "private, no-store" });
  return one ? new Response(files[0].data, { headers: head("message/rfc822", files[0].name) }) : new Response(new Uint8Array(zipStore(files)), { headers: head("application/zip", "questions-to-hospitals.zip") });
}
