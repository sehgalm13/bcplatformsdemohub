import { presenterOrNull } from "@/lib/session";
import { runSiteStudies, siteTopicGroups } from "@/lib/site-intel";
import { runPublications } from "@/lib/publications";
import { rankHospitals, whyOf, type Why } from "@/lib/ranking";
import { enterStudy } from "@/lib/study-place";
import { chosenNames, papersBySite, paperItem, withTrialSites } from "@/lib/publications-model";
import { parseSiteQuery, siteStudyList, siteTopicsByGroup, SiteQueryError, topicMatcher, type StudyListItem } from "@/lib/site-intel-model";

export const dynamic = "force-dynamic";

/** What the panel beside the map shows of an institution beyond its numbers. */
export interface Dossier {
  latest: StudyListItem[];
  topics: { label: string; n: number }[];
  sponsors: { name: string; n: number }[];
  variants: string[];
  alias: boolean;
  ror: { id: string; name: string; parent: string } | null;
  /** For a feasibility study: why the hospital stands where it does. */
  why: Why | null;
  customer: string;
}
/** The papers part, asked apart: the publication databases can still be read when the trials are there. */
export interface DossierPapers {
  /** null: no organisation of the papers was found to be this institution. */
  papers: { ror: string; n: number; trials: number; observational: number; unclear: number; open: number; latest: StudyListItem[] } | null;
  /** Not every paper found was read: the numbers are too low. */
  partial: boolean;
  failed?: string;
}

const LATEST = 3;
/** A large search's papers take minutes: past this the answer is "still reading" and the page asks again, so no request stays silent for long. */
const PATIENCE_MS = 20_000;

/** One institution of a search (`site=<key>`, the same cached search as the page); `part=papers` for the papers it co-wrote. */
export async function GET(req: Request) {
  if (!(await presenterOrNull())) return Response.json({ error: "Sign in required" }, { status: 401 });
  const sp: Record<string, string[]> = {};
  for (const [k, v] of new URL(req.url).searchParams) (sp[k] ??= []).push(v);
  const answer = (x: Dossier | DossierPapers) => Response.json(x, { headers: { "Cache-Control": "private, no-store" } });
  try {
    const q = parseSiteQuery(sp);
    if (!q) return Response.json({ error: "A condition is required" }, { status: 400 });
    const { result, recentFrom } = await runSiteStudies(q);
    const site = result.sites.find((x) => x.key === sp.site?.[0]);
    if (!site) return Response.json({ error: "This institution is no longer in the result of the search. Run the search again." }, { status: 404 });
    if (sp.part?.[0] === "papers") {
      const read = runPublications(q, chosenNames(sp.names)).catch((e: unknown) => (e instanceof Error ? e.message : String(e)));
      const p = await Promise.race([read, new Promise<null>((r) => setTimeout(r, PATIENCE_MS, null))]);
      if (!p) return Response.json({ pending: true }, { headers: { "Cache-Control": "private, no-store" } });
      if (typeof p === "string") return answer({ papers: null, partial: false, failed: p });
      if (p.orgsFailed) return answer({ papers: null, partial: false, failed: p.orgsFailed });
      const rows = withTrialSites(p.rows, result.sites);
      const mine = papersBySite(rows, p.papers).get(site.key);
      if (!mine) return answer({ papers: null, partial: !p.complete });
      const ids = new Set(rows.find((r) => r.ror === mine.ror && r.site?.keys.includes(site.key))?.confirmed ?? []);
      const latest = p.papers.filter((x) => ids.has(x.id)).sort((a, b) => b.year.localeCompare(a.year)).slice(0, LATEST).map((x) => paperItem(x));
      return answer({ papers: { ...mine, latest }, partial: !p.complete });
    }
    const study = await enterStudy(sp.study?.[0]);
    const ranking = study?.question ? await rankHospitals(q, result.sites, study).catch(() => null) : null;
    const groups = siteTopicGroups();
    const all = groups.flatMap((g) => g.topics);
    const label = new Map(all.map((t) => [t.id, t.label]));
    return answer({
      latest: siteStudyList(site, "all", recentFrom).slice(0, LATEST),
      topics: siteTopicsByGroup(site, groups, topicMatcher(all)).map((t) => ({ label: label.get(t.id) ?? t.id, n: t.n })),
      sponsors: site.sponsors.slice(0, 5),
      variants: site.variants,
      alias: !!site.alias,
      why: ranking && whyOf(ranking, site),
      customer: study?.customer ?? "",
      ror: site.ror ? { id: site.ror.id, name: site.ror.name, parent: site.ror.parent ?? "" } : null,
    });
  } catch (e) {
    if (e instanceof SiteQueryError) return Response.json({ error: e.message }, { status: 400 });
    console.error("site dossier", e);
    return Response.json({ error: "The details could not be loaded. Try again." }, { status: 500 });
  }
}
