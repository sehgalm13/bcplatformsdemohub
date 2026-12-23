import { presenterOrNull } from "@/lib/session";
import { loadDirectory } from "@/lib/partner-network";
import { buildDirectory, directoryCsv, parseDirectoryQuery, SHOW_LABEL } from "@/lib/partner-directory-model";
import { LIST_LABEL, PARTNER_LISTS } from "@/lib/partner-import-model";

export const dynamic = "force-dynamic";

/** The Data partners page as CSV (internal), with the search and where each list came from. */
export async function GET(req: Request) {
  if (!(await presenterOrNull())) return new Response("Sign in required", { status: 401 });
  const sp: Record<string, string> = {};
  for (const [k, v] of new URL(req.url).searchParams) sp[k] ??= v;
  const q = parseDirectoryQuery(sp);
  const { partners, members, meta, membersMeta } = await loadDirectory();
  const d = buildDirectory(partners, members, q);
  const lines = [
    ...PARTNER_LISTS.map((l) => (meta[l] ? `${LIST_LABEL[l]}: exported from the Unify data partner app, uploaded on ${meta[l]!.at.slice(0, 10)}.` : `${LIST_LABEL[l]}: not uploaded.`)),
    membersMeta ? `Network members: read from each network's own public pages (source page and date per row), uploaded on ${membersMeta.at.slice(0, 10)}. Membership does not show that the member's data is in the network.` : "Network members: not uploaded.",
    "Internal: never on slides, decks, account pages or the home page.",
  ];
  const query = [q.q && `words "${q.q}"`, q.country && `country ${q.country}`, SHOW_LABEL[q.show]].filter(Boolean).join(", ");
  return new Response("\ufeff" + directoryCsv(d, { query, lines }), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="bc-data-partners-${new Date().toISOString().slice(0, 10)}.csv"`,
      "Cache-Control": "private, no-store",
    },
  });
}
