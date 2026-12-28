import { presenterOrNull } from "@/lib/session";
import { runOverview } from "@/lib/rwd-overview";
import { OverviewQueryError, parseOverviewQuery, sourceDef } from "@/lib/rwd-overview-model";
import type { StudyListItem } from "@/lib/site-intel-model";

export const dynamic = "force-dynamic";

/**
 * The records behind one count of the real-world data institutions: `inst=<key>`, and `which=` all of them, the data it holds
 * (`held`), the studies it conducted (`conducted`) or one source's; `weaker=1` for the weaker matches that are not counted.
 * From the same search, so the list always has as many as the number shows. Loaded when a count is opened.
 */
export async function GET(req: Request) {
  if (!(await presenterOrNull())) return Response.json({ error: "Sign in required" }, { status: 401 });
  const sp: Record<string, string[]> = {};
  for (const [k, v] of new URL(req.url).searchParams) (sp[k] ??= []).push(v);
  try {
    const q = parseOverviewQuery(sp);
    const o = await runOverview(q);
    const i = o.institutions.find((x) => x.key === sp.inst?.[0]);
    if (!i) return Response.json({ error: "This institution is no longer in the result of the search. Run the search again." }, { status: 404 });
    const which = sp.which?.[0] ?? "all";
    const weaker = sp.weaker?.[0] === "1";
    const wanted = i.sources.filter((s) => which === "all" || (which === "held" ? s.source !== "emaStudies" : which === "conducted" ? s.source === "emaStudies" : s.source === which));
    const ids = new Set(wanted.flatMap((s) => (weaker ? s.ids.weak : [...s.ids.strong, ...(q.weak ? s.ids.weak : [])]).map((id) => `${s.source}:${id}`)));
    const studies = o.records
      .filter((r) => ids.has(`${r.source}:${r.id}`))
      .sort((a, b) => Number(b.kind.strong) - Number(a.kind.strong))
      .map((r): StudyListItem => ({
        key: `${r.source}:${r.id}`,
        links: [{ label: sourceDef(r.source).short, href: r.url }],
        title: r.title,
        type: "",
        phase: "",
        start: "",
        sponsor: "",
        status: "",
        note: [q.condition ? r.kind.label : "", r.size].filter(Boolean).join(", "),
      }));
    return Response.json({ studies }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (e) {
    if (e instanceof OverviewQueryError) return Response.json({ error: e.message }, { status: 400 });
    console.error("site records", e);
    return Response.json({ error: "The records could not be loaded. Try again." }, { status: 500 });
  }
}
