import { presenterOrNull } from "@/lib/session";
import { runSiteSearch, siteTopicGroups, siteTopicList, sourceLines } from "@/lib/site-intel";
import { siteTopicsByGroup, sponsorRows, studyRows, topicMatcher, viewCsv, RWE_TERMS, parseSiteQuery, REGISTRIES, SiteQueryError, SORTS, sortSites, sitesCsv, type SiteSort } from "@/lib/site-intel-model";

export const dynamic = "force-dynamic";

/** Every candidate site of a Site Intelligence search as CSV, with the sources and our changes stated. */
export async function GET(req: Request) {
  if (!(await presenterOrNull())) return new Response("Sign in required", { status: 401 });
  const url = new URL(req.url);
  const sp: Record<string, string[]> = {};
  for (const [k, v] of url.searchParams) (sp[k] ??= []).push(v);
  try {
    const q = parseSiteQuery(sp);
    if (!q) return new Response("A condition is required", { status: 400 });
    const { fetched: f, result: r, ror, papers, recentFrom, toYear, topic } = await runSiteSearch(q);
    const topics = siteTopicList();
    const matchAll = topicMatcher(topics);
    const label = new Map(topics.map((t) => [t.id, t.label]));
    if (!f.ctgov && !f.ctis && !f.isrctn) return new Response(f.notes.map((n) => n.message).join(" ") || "No registry could be searched", { status: 502 });
    const sort = (sp.sort?.[0] && sp.sort[0] in SORTS ? sp.sort[0] : "studies") as SiteSort;
    const counts = [
      f.ctgov && (f.ctgov.capped ? `ClinicalTrials.gov: first ${f.ctgov.studies.length} of ${f.ctgov.total} studies` : `ClinicalTrials.gov: ${f.ctgov.total} studies`),
      f.ctis && (f.ctis.capped ? `CTIS: latest ${f.ctis.read} of ${f.ctis.matched} trials` : `CTIS: ${f.ctis.studies.length} trials`),
      f.isrctn && (f.isrctn.capped ? `ISRCTN: first ${f.isrctn.read} of ${f.isrctn.total} studies` : `ISRCTN: ${f.isrctn.studies.length} studies`),
      ...f.notes.map((n) => `${REGISTRIES[n.registry].label}: ${n.message}`),
      ror.error ?? `ROR: ${ror.matched} of the ${ror.checked} institutions with the most studies matched, ${ror.combined} rows combined`,
      papers.error ? `OpenAlex: ${papers.error}` : `OpenAlex: real-world papers counted for ${papers.counted} rows matched to ROR`,
    ];
    const queryText = [
        `condition "${q.condition}"`,
        q.terms && `terms "${q.terms}"`,
        `countries ${q.countries.length ? q.countries.join("; ") : "all"}`,
        q.types.length ? `type ${q.types.join("; ").toLowerCase()}` : "",
        `status ${q.status}`,
        q.since ? `started ${q.since} or later` : "",
        topic ? `topic "${topic.def.label}" in the study title (${f.studies.length} of ${topic.before} studies)` : "",
        ...counts,
      ]
        .filter(Boolean)
        .join(", ");
    const sources = [
        ...sourceLines(f),
        "ROR (Research Organization Registry), ror.org, institution identifiers; data CC0.",
        "Data from Wikidata (wikidata.org), CC0: institution type and beds (bed counts dated before 2010 left out).",
        `Data from OpenAlex (openalex.org), CC0: papers ${recentFrom}-${toYear} with the condition and one of ${RWE_TERMS.join(", ")} in the title or abstract, by author institution.`,
      ];
    const view = sp.view?.[0] === "sponsors" || sp.view?.[0] === "studies" ? sp.view[0] : null;
    const studies = studyRows(f.studies, q.countries);
    const csv = view
      ? viewCsv(view, view === "studies" ? studies : sponsorRows(studies, r.sites), { query: queryText, sources: sourceLines(f), retrieved: f.retrievedAt })
      : sitesCsv(sortSites(r.sites, sort), {
      query: queryText,
      sources,
      ...(papers.error ? {} : { papersLabel: `Real-world papers ${recentFrom}-${toYear} (OpenAlex)` }),
      topicsOf: (s) => siteTopicsByGroup(s, siteTopicGroups(), matchAll).map((t) => `${label.get(t.id)} (${t.n})`).join("; "),
      retrieved: f.retrievedAt,
    });
    const slug = q.condition.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40);
    return new Response("﻿" + csv, {
      headers: {
        "content-type": "text/csv; charset=utf-8",
        "content-disposition": `attachment; filename="${view ?? "sites"}-${slug || "search"}-${f.retrievedAt.slice(0, 10)}.csv"`,
        "cache-control": "private, no-store",
      },
    });
  } catch (e) {
    if (e instanceof SiteQueryError) return new Response(e.message, { status: 400 });
    throw e;
  }
}
