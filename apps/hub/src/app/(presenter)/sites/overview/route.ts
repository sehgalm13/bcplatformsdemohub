import { diseaseOverview } from "@/lib/disease-overview";
import { ALL_COUNTRIES } from "@/lib/site-intel-model";
import { presenterOrNull } from "@/lib/session";

export const dynamic = "force-dynamic";

/** The overview of a search's disease (`condition=`, `countries=`): the panel asks until both parts are there. What is missing is written in the background. */
export async function GET(req: Request) {
  if (!(await presenterOrNull())) return Response.json({ error: "Sign in required" }, { status: 401 });
  const p = new URL(req.url).searchParams;
  const answer = await diseaseOverview((p.get("condition") ?? "").slice(0, 200), true, p.getAll("countries").filter((c) => ALL_COUNTRIES.includes(c)));
  return Response.json(answer ?? { error: "No single disease is named" }, { status: answer ? 200 : 400, headers: { "Cache-Control": "private, no-store" } });
}
