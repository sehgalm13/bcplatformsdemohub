import { db } from "@/lib/db";
import { presenterOrNull } from "@/lib/session";
import { shortlistCsv } from "@/lib/site-intel-model";

export const dynamic = "force-dynamic";

/** A shortlist as CSV for the team (internal: status and notes included). */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await presenterOrNull())) return new Response("Sign in required", { status: 401 });
  const { id } = await params;
  const list = await db.siteShortlist.findUnique({ where: { id }, include: { entries: { orderBy: [{ studies: "desc" }, { addedAt: "asc" }] } } });
  if (!list) return new Response("Not found", { status: 404 });
  const csv = shortlistCsv(
    list,
    list.entries.map((e) => ({ ...e, addedAt: e.addedAt.toISOString() })),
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
