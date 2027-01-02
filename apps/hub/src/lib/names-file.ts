import "server-only";
import { loadSiteEpidemiology } from "@demo-hub/content";
import { readOnce } from "./shared";

/** content/sites/epidemiology.yaml: the official statistics per condition, and the team's own groups of disease names. */
export const epiFile = () => readOnce("epidemiology", () => loadSiteEpidemiology(undefined, process.env.SITE_EPI_FILE || undefined));
