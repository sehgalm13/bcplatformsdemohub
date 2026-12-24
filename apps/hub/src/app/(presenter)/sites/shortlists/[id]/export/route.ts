import { db } from "@/lib/db";
import { presenterOrNull } from "@/lib/session";
import { entriesBySearch, shortlistCsv } from "@/lib/site-intel-model";
import { rwdShortlistCsv, type RwdSnapshot } from "@/lib/rwd-shortlist-model";

export const dynamic = "force-dynamic";

/** A shortlist as CSV for the team (internal: status and notes included). */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await presenterOrNull())) return new Response("Sign in required", { status: 401 });
  const { id } = await params;
  const list = await db.siteShortlist.findUnique({ where: { id }, include: { entries: { orderBy: [{ studies: "desc" }, { addedAt: "asc" }] } } });
  if (!list) return new Response("Not found", { status: 404 });
  const reg = list.entries.filter((e) => e.kind !== "rwd");
  const rwd = list.entries.filter((e) => e.kind === "rwd");
  const searches = (kind: "registry" | "rwd") => [...entriesBySearch(list.entries, list, kind).keys()].join("\n");
  let csv = shortlistCsv(
    { ...list, search: searches("registry") || list.search },
    reg.map((e) => ({ ...e, addedAt: e.addedAt.toISOString() })),
  );
  if (rwd.length)
    csv +=
      "\n" +
      rwdShortlistCsv(
        rwd.map((e) => ({ ...(e as unknown as RwdSnapshot), status: e.status, notes: e.notes, addedBy: e.addedBy, addedAt: e.addedAt.toISOString() })),
        searches("rwd") || list.rwdSearch,
      );
  const slug = list.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "shortlist";
  return new Response("﻿" + csv, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="shortlist-${slug}.csv"`,
      "cache-control": "private, no-store",
    },
  });
}
