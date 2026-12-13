import "server-only";
import { CtgovError, searchStudies, type CtFetch } from "./ctgov";
import { CtisError, searchCtis, type CtisFetch } from "./ctis";
import { COUNTRY_GROUPS, fromCtgov, mergeStudies, type RegStudy, type SiteQuery } from "./site-intel-model";

/** EU and EEA countries: the only ones CTIS covers. */
const EEA = new Set(COUNTRY_GROUPS[0].countries);

export interface RegistriesFetch {
  studies: RegStudy[];
  ctgov?: CtFetch;
  ctis?: CtisFetch;
  /** Why a chosen registry was not searched, or why it failed. */
  notes: { registry: "ctgov" | "ctis"; kind: "skipped" | "error"; message: string }[];
  /** Studies found in both registries (CTIS trials that record the NCT number). */
  inBoth: number;
  retrievedAt: string;
}

/** Searches the chosen registries in parallel; one failing does not hide the other's results. */
export async function searchRegistries(q: SiteQuery, opts: { refresh?: boolean } = {}): Promise<RegistriesFetch> {
  const notes: RegistriesFetch["notes"] = [];
  let useCtis = q.registries.includes("ctis");
  if (useCtis && q.types.length === 1 && q.types[0] === "OBSERVATIONAL") {
    useCtis = false;
    notes.push({ registry: "ctis", kind: "skipped", message: "CTIS was not searched: it holds interventional trials of medicines only, and only observational studies were asked for." });
  } else if (useCtis && q.countries.length && !q.countries.some((c) => EEA.has(c))) {
    useCtis = false;
    notes.push({ registry: "ctis", kind: "skipped", message: "CTIS was not searched: it covers trials in the EU and EEA, and none of the selected countries is there." });
  }
  const [ctgov, ctis] = await Promise.allSettled([
    q.registries.includes("ctgov") ? searchStudies(q, opts) : Promise.resolve(undefined),
    useCtis ? searchCtis(q, opts) : Promise.resolve(undefined),
  ]);
  const fail = (registry: "ctgov" | "ctis", r: PromiseRejectedResult) => {
    if (r.reason instanceof CtgovError || r.reason instanceof CtisError) notes.push({ registry, kind: "error", message: r.reason.message });
    else throw r.reason;
  };
  if (ctgov.status === "rejected") fail("ctgov", ctgov);
  if (ctis.status === "rejected") fail("ctis", ctis);
  const g = ctgov.status === "fulfilled" ? ctgov.value : undefined;
  const c = ctis.status === "fulfilled" ? ctis.value : undefined;
  const fromG = (g?.studies ?? []).map(fromCtgov);
  const merged = mergeStudies(fromG, c?.studies ?? []);
  return {
    studies: merged,
    ctgov: g,
    ctis: c,
    notes,
    inBoth: merged.filter((s) => s.registries.length === 2).length,
    retrievedAt: new Date().toISOString(),
  };
}

/** The source lines for the page and the CSV: one per registry that answered. */
export function sourceLines(f: RegistriesFetch): string[] {
  const fmt = (iso: string) => (iso ? iso.replace("T", " ").slice(0, 16) + " UTC" : "not given");
  return [
    ...(f.ctgov
      ? [
          `ClinicalTrials.gov, a database of the U.S. National Library of Medicine. Data processed by ClinicalTrials.gov: ${fmt(f.ctgov.dataTimestamp)}. Read: ${fmt(f.ctgov.retrievedAt)}${f.ctgov.fixture ? " (test fixture, not live data)" : ""}.`,
        ]
      : []),
    ...(f.ctis
      ? [
          `EU Clinical Trials Information System (CTIS), euclinicaltrials.eu, maintained by the European Medicines Agency (EMA). © EMA; EMA is acknowledged as the source. Read: ${fmt(f.ctis.retrievedAt)}${f.ctis.fixture ? " (test fixture, not live data)" : ""}.`,
        ]
      : []),
  ];
}
