import { presenterOrNull } from "@/lib/session";
import { searchRegistries, sourceLines } from "@/lib/site-intel";
import { withRor } from "@/lib/ror";
import { aggregateSites, parseSiteQuery, REGISTRIES, SiteQueryError, SORTS, sortSites, sitesCsv, type SiteSort } from "@/lib/site-intel-model";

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
    const f = await searchRegistries(q);
    if (!f.ctgov && !f.ctis) return new Response(f.notes.map((n) => n.message).join(" ") || "No registry could be searched", { status: 502 });
    const recentFrom = new Date().getUTCFullYear() - 4;
    const { result: r, ror } = await withRor(aggregateSites(f.studies, q.countries, recentFrom), recentFrom);
    const sort = (sp.sort?.[0] && sp.sort[0] in SORTS ? sp.sort[0] : "studies") as SiteSort;
    const counts = [
      f.ctgov && (f.ctgov.capped ? `ClinicalTrials.gov: first ${f.ctgov.studies.length} of ${f.ctgov.total} studies` : `ClinicalTrials.gov: ${f.ctgov.total} studies`),
      f.ctis && (f.ctis.capped ? `CTIS: latest ${f.ctis.read} of ${f.ctis.matched} trials` : `CTIS: ${f.ctis.studies.length} trials`),
      ...f.notes.map((n) => `${REGISTRIES[n.registry].label}: ${n.message}`),
      ror.error ?? `ROR: ${ror.matched} of the ${ror.checked} institutions with the most studies matched, ${ror.combined} rows combined`,
    ];
    const csv = sitesCsv(sortSites(r.sites, sort), {
      query: [
        `condition "${q.condition}"`,
        q.terms && `terms "${q.terms}"`,
        `countries ${q.countries.length ? q.countries.join("; ") : "all"}`,
        q.types.length ? `type ${q.types.join("; ").toLowerCase()}` : "",
        `status ${q.status}`,
        q.since ? `started ${q.since} or later` : "",
        ...counts,
      ]
        .filter(Boolean)
        .join(", "),
      sources: [...sourceLines(f), "ROR (Research Organization Registry), ror.org, institution identifiers; data CC0."],
      retrieved: f.retrievedAt,
    });
    const slug = q.condition.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40);
    return new Response("﻿" + csv, {
      headers: {
        "content-type": "text/csv; charset=utf-8",
        "content-disposition": `attachment; filename="sites-${slug || "search"}-${f.retrievedAt.slice(0, 10)}.csv"`,
        "cache-control": "private, no-store",
      },
    });
  } catch (e) {
    if (e instanceof SiteQueryError) return new Response(e.message, { status: 400 });
    throw e;
  }
}
