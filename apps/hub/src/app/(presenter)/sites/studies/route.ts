import { presenterOrNull } from "@/lib/session";
import { runSiteStudies } from "@/lib/site-intel";
import { ctisPublished } from "@/lib/ctis";
import { parseSiteQuery, parseStudyWhich, siteStudyList, sponsorRows, sponsorStudyList, studyRows, SiteQueryError, ctisLinkFor, type StudyListItem } from "@/lib/site-intel-model";

export const dynamic = "force-dynamic";

/**
 * The studies behind one count in the Site Intelligence results: an institution's (`site=<key>`) or a sponsor's
 * (`sponsor=<key>`) studies, observational ones, those recruiting now or started recently (`which=`), from the same search
 * (cached for 12 hours), so the list always matches the number shown. Loaded when a count is opened, to keep the page small.
 */
export async function GET(req: Request) {
  if (!(await presenterOrNull())) return Response.json({ error: "Sign in required" }, { status: 401 });
  const url = new URL(req.url);
  const sp: Record<string, string[]> = {};
  for (const [k, v] of url.searchParams) (sp[k] ??= []).push(v);
  const which = parseStudyWhich(sp.which?.[0]);
  try {
    const q = parseSiteQuery(sp);
    if (!q) return Response.json({ error: "A condition is required" }, { status: 400 });
    const { fetched, result, recentFrom } = await runSiteStudies(q);
    const site = sp.site?.[0];
    const sponsor = sp.sponsor?.[0];
    if (site) {
      const s = result.sites.find((x) => x.key === site);
      if (!s) return Response.json({ error: "This institution is no longer in the result of the search. Run the search again." }, { status: 404 });
      return Response.json({ studies: await withCtisChecked(siteStudyList(s, which, recentFrom)) }, { headers: { "Cache-Control": "private, no-store" } });
    }
    if (sponsor) {
      const rows = studyRows(fetched.studies, q.countries);
      const row = sponsorRows(rows, result.sites).find((x) => x.key === sponsor);
      if (!row) return Response.json({ error: "This sponsor is no longer in the result of the search. Run the search again." }, { status: 404 });
      return Response.json({ studies: await withCtisChecked(sponsorStudyList(rows, row, which)) }, { headers: { "Cache-Control": "private, no-store" } });
    }
    return Response.json({ error: "Name an institution or a sponsor" }, { status: 400 });
  } catch (e) {
    if (e instanceof SiteQueryError) return Response.json({ error: e.message }, { status: 400 });
    console.error("site studies", e);
    return Response.json({ error: "The studies could not be loaded. Try again." }, { status: 500 });
  }
}

/** EU CT numbers that only another registry named are checked with CTIS: linked when CTIS publishes the trial, else said so. */
async function withCtisChecked(list: StudyListItem[]): Promise<StudyListItem[]> {
  const ids = list.flatMap((st) => st.links.filter((l) => !l.href && /^20\d{2}-\d{6}-\d{2}-\d{2}$/.test(l.label)).map((l) => l.label));
  if (!ids.length) return list;
  const pub = await ctisPublished(ids);
  return list.map((st) => ({ ...st, links: st.links.map((l) => (!l.href && pub.has(l.label) ? ctisLinkFor(l.label, pub.get(l.label)!) : l)) }));
}
