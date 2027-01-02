import { runExperts } from "@/lib/experts";
import { presenterOrNull } from "@/lib/session";
import { papersById, PublicationsError, runPublications } from "@/lib/publications";
import { chosenNames, isChoice, isTrial, PAPER_CHOICES, paperItem, unconfirmed, type PaperChoice } from "@/lib/publications-model";
import { parseSiteQuery, PAPER_KINDS, SiteQueryError, type StudyListItem, type TrialPaperKind } from "@/lib/site-intel-model";

export const dynamic = "force-dynamic";

const SAYS: Record<TrialPaperKind, string> = {
  named: "names this study's number",
  sponsor: "entered by the sponsor as a results paper; it does not name the study's number",
  background: "background reading the record cites",
};

/**
 * The papers behind a count in Site Intelligence, loaded when the count is opened: a study's own (`named`, `sponsor`,
 * `background`: the PubMed numbers its registry record lists), or an organisation's in the publications view (`org`,
 * from the same search, kept for 12 hours, so the list matches the number; `which`: confirmed, open, trials, or one study type of the confirmed ones).
 */
export async function GET(req: Request) {
  if (!(await presenterOrNull())) return Response.json({ error: "Sign in required" }, { status: 401 });
  const sp: Record<string, string[]> = {};
  for (const [k, v] of new URL(req.url).searchParams) (sp[k] ??= []).push(v);
  const answer = (studies: StudyListItem[]) => Response.json({ studies }, { headers: { "Cache-Control": "private, no-store" } });
  try {
    if (sp.person) {
      const q = parseSiteQuery(sp);
      if (!q) return Response.json({ error: "A condition is required" }, { status: 400 });
      const { p, x } = await runExperts(q, chosenNames(sp.names));
      const e = x.rows.find((r) => r.id === sp.person[0]);
      if (!e) return Response.json({ error: "This person is no longer in the result of the search. Open the view again." }, { status: 404 });
      const which = sp.which?.[0];
      if (which === "guidelines") {
        const found = new Map((await papersById(e.guidelines)).map((g) => [g.id, g]));
        return answer(e.guidelines.map((id) => paperItem(found.get(id) ?? { id, title: "", journal: "", year: "", trials: [], types: [] })));
      }
      const want = which === "recent" ? e.recent : which === "lead" ? e.lead : e.papers;
      const all = new Map(p.papers.map((y) => [y.id, y]));
      return answer(want.flatMap((id) => (all.has(id) ? [paperItem(all.get(id)!)] : [])));
    }
    if (sp.org) {
      const q = parseSiteQuery(sp);
      if (!q) return Response.json({ error: "A condition is required" }, { status: 400 });
      const p = await runPublications(q, chosenNames(sp.names));
      const row = p.rows.find((r) => r.ror === sp.org[0]);
      if (!row) return Response.json({ error: "This organisation is no longer in the result of the search. Open the view again." }, { status: 404 });
      const which = sp.which?.[0] ?? "confirmed";
      const want = new Set(which === "open" ? unconfirmed(row) : row.confirmed);
      return answer(p.papers.filter((x) => want.has(x.id) && (which === "trials" ? isTrial(x) : Object.hasOwn(PAPER_CHOICES, which) ? isChoice(x, which as PaperChoice) : true)).map((x) => paperItem(x)));
    }
    const asked = PAPER_KINDS.flatMap((kind) => (sp[kind]?.[0] ?? "").split(",").filter((x) => /^\d{1,9}$/.test(x)).map((pmid) => ({ pmid, kind }))).slice(0, 300);
    if (!asked.length) return Response.json({ error: "Name the papers" }, { status: 400 });
    const found = new Map((await papersById(asked.map((x) => x.pmid))).map((p) => [p.id, p]));
    // A paper PubMed did not return keeps its link, so the list has as many entries as the number shown.
    return answer(asked.map(({ pmid, kind }) => paperItem(found.get(pmid) ?? { id: pmid, title: "", journal: "", year: "", trials: [], types: [] }, SAYS[kind])));
  } catch (e) {
    if (e instanceof SiteQueryError) return Response.json({ error: e.message }, { status: 400 });
    if (e instanceof PublicationsError) return Response.json({ error: `PubMed could not be read: ${e.message}` }, { status: 502 });
    console.error("site publications", e);
    return Response.json({ error: "The papers could not be loaded. Try again." }, { status: 500 });
  }
}
