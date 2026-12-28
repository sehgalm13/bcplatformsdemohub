import { answer, runOf } from "@/lib/progress";
import { publicationsTrack } from "@/lib/publications";
import { chosenNames } from "@/lib/publications-model";
import { presenterOrNull } from "@/lib/session";
import { parseSiteQuery } from "@/lib/site-intel-model";

export const dynamic = "force-dynamic";

/** How far a running search is (its address, as the page has it); `part=papers` for the papers read behind it. Asked twice a second by the waiting screen. */
export async function GET(req: Request) {
  if (!(await presenterOrNull())) return Response.json({ error: "Sign in required" }, { status: 401 });
  const params = new URL(req.url).searchParams;
  const reply = (track: Parameters<typeof answer>[0]) => Response.json(answer(track), { headers: { "Cache-Control": "private, no-store" } });
  if (params.get("part") !== "papers") return reply(runOf(params));
  const sp: Record<string, string[]> = {};
  for (const [k, v] of params) (sp[k] ??= []).push(v);
  try {
    const q = parseSiteQuery(sp);
    return reply(q ? publicationsTrack(q, chosenNames(sp.names)) : undefined);
  } catch {
    return reply(undefined);
  }
}
