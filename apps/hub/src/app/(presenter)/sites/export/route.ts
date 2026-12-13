import { CtgovError, searchStudies } from "@/lib/ctgov";
import { presenterOrNull } from "@/lib/session";
import { aggregateSites, parseSiteQuery, SiteQueryError, SORTS, sortSites, sitesCsv, type SiteSort } from "@/lib/site-intel-model";

export const dynamic = "force-dynamic";

/** Every candidate site of a Site Intelligence search as CSV, with the source and our changes stated. */
export async function GET(req: Request) {
  if (!(await presenterOrNull())) return new Response("Sign in required", { status: 401 });
  const url = new URL(req.url);
  const sp: Record<string, string[]> = {};
  for (const [k, v] of url.searchParams) (sp[k] ??= []).push(v);
  try {
    const q = parseSiteQuery(sp);
    if (!q) return new Response("A condition is required", { status: 400 });
    const fetched = await searchStudies(q);
    const r = aggregateSites(fetched.studies, q.countries, new Date().getUTCFullYear() - 4);
    const sort = (sp.sort?.[0] && sp.sort[0] in SORTS ? sp.sort[0] : "studies") as SiteSort;
    const csv = sitesCsv(sortSites(r.sites, sort), {
      query: [
        `condition "${q.condition}"`,
        q.terms && `terms "${q.terms}"`,
        `countries ${q.countries.length ? q.countries.join("; ") : "all"}`,
        q.types.length ? `type ${q.types.join("; ").toLowerCase()}` : "",
        `status ${q.status}`,
        q.since ? `started ${q.since} or later` : "",
        fetched.capped ? `first ${fetched.studies.length} of ${fetched.total} studies` : `${fetched.total} studies`,
      ]
        .filter(Boolean)
        .join(", "),
      dataTimestamp: fetched.dataTimestamp,
      retrieved: fetched.retrievedAt,
    });
    const slug = q.condition.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40);
    return new Response("﻿" + csv, {
      headers: {
        "content-type": "text/csv; charset=utf-8",
        "content-disposition": `attachment; filename="sites-${slug || "search"}-${fetched.retrievedAt.slice(0, 10)}.csv"`,
        "cache-control": "private, no-store",
      },
    });
  } catch (e) {
    if (e instanceof SiteQueryError) return new Response(e.message, { status: 400 });
    if (e instanceof CtgovError) return new Response(e.message, { status: 502 });
    throw e;
  }
}
