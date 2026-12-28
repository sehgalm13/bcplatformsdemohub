import { siteExport } from "@/lib/site-export";
import { presenterOrNull } from "@/lib/session";

export const dynamic = "force-dynamic";

/** The open search as a CSV download, for signed-in presenters. */
export async function GET(req: Request) {
  if (!(await presenterOrNull())) return new Response("Sign in required", { status: 401 });
  const sp: Record<string, string[]> = {};
  for (const [k, v] of new URL(req.url).searchParams) (sp[k] ??= []).push(v);
  return siteExport(sp);
}
