import { diseaseOverview } from "@/lib/disease-overview";
import { presenterOrNull } from "@/lib/session";

export const dynamic = "force-dynamic";

/** The overview of a search's disease (`condition=`): the panel asks until both parts are there. What is missing is written in the background. */
export async function GET(req: Request) {
  if (!(await presenterOrNull())) return Response.json({ error: "Sign in required" }, { status: 401 });
  const answer = await diseaseOverview((new URL(req.url).searchParams.get("condition") ?? "").slice(0, 200), true);
  return Response.json(answer ?? { error: "No single disease is named" }, { status: answer ? 200 : 400, headers: { "Cache-Control": "private, no-store" } });
}
