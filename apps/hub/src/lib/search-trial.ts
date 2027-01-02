import "server-only";
import { diseaseOverview } from "./disease-overview";
import { allNamesOf, learnNames } from "./learned-names";

/**
 * Tries Claude's part of a search on the live server, where its key is, before people rely on it: set SEARCH_TRIAL to
 * "disease @ country, country; disease" (without countries: its names only) and read the log ([names], [overview]). One disease after the other; what is found
 * is kept like that of any search.
 */
export async function searchTrial(list: string) {
  for (const one of list.split(";")) {
    const [condition, where = ""] = one.split("@").map((x) => x.trim());
    const countries = where.split(",").map((x) => x.trim()).filter(Boolean);
    if (!condition) continue;
    const at = Date.now();
    await learnNames(condition);
    // Without countries only its names.
    if (!one.includes("@")) continue;
    for (;;) {
      const a = await diseaseOverview(condition, "figures", countries).catch(() => null);
      if (!a || a.figures?.state !== "working" || Date.now() - at > 15 * 60_000) {
        console.log(`[trial] ${condition}: ${allNamesOf(condition).length} names, figures ${a?.figures?.state ?? "none"}, ${Math.round((Date.now() - at) / 1000)} s`);
        break;
      }
      await new Promise((r) => setTimeout(r, 4000));
    }
  }
  console.log("[trial] done");
}
