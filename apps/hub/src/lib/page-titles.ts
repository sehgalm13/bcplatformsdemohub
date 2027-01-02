import { SOURCE_NAMES } from "./saved-search-model";

/** The title of a Site Intelligence page: the disease, then what is shown of it. Pure; unit-tested. */
const HUB = "BC Platforms Demo Hub";
const VIEWS: Record<string, string> = { studies: "Studies", publications: "Publications", experts: "KOLs", sponsors: "Sponsors" };
type Params = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
const named = (words: Record<string, string>, key: string) => (Object.hasOwn(words, key) ? words[key] : "");

export function sitesTitle(sp: Params): string {
  const condition = one(sp.condition).replace(/[\0-\x1f\x7f]/g, " ").trim().replace(/\s+/g, " ").slice(0, 80);
  const disease = condition && condition.charAt(0).toUpperCase() + condition.slice(1);
  const mode = one(sp.mode);
  const view = one(sp.view);
  const cat = one(sp.cat) || "ema";
  const page =
    mode === "results"
      ? "Results"
      : mode === "rwd"
        ? cat === "all"
          ? view === "sources" ? "Real-world data by source" : "Real-world data sources"
          : named(SOURCE_NAMES, cat === "ema" && view === "studies" ? "emaStudies" : cat) || "Real-world data sources"
        : disease
          ? named(VIEWS, view) || "Hospitals"
          : "New search";
  return [disease, page, HUB].filter(Boolean).join(" · ");
}
