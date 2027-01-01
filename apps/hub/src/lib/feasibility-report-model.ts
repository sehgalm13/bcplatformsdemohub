/**
 * The feasibility report (pure, unit-tested): what may be issued, and the two versions. The customer
 * version is an allowlist (`PublicFeasibility`): no internal notes, sources of counts, audit log, trial
 * sponsors or AI reading details. Issued reports are frozen copies; the workspace keeps changing.
 */
import { KIND_LABEL, KIND_ORDER, codeLines, valuesText, type Issue, type StudyItem } from "./feasibility-model";
import {
  FIT_ITEMS,
  fixLink,
  coverageMatrix,
  landscape,
  publicLimits,
  type CandidateData,
  type CountryLandscape,
  type PublicSnapshot,
} from "./feasibility-public-model";
import type { CellState } from "./feasibility-model";

export const VERDICT_TEXT: Record<string, string> = {
  enough: "Public data answers this question",
  partners: "Feasible to pursue: numbers from hospitals needed",
  "not-feasible": "Not feasible with the sources found",
};
export const PARTNER_VERDICT: Record<string, string> = { feasible: "Feasible", conditions: "Feasible with conditions", "not-feasible": "Not feasible" };

/** Everybody who was asked, hospitals and data partners alike, with what they answered: their own estimates, never added to counts. */
export interface HospitalPart {
  asked: number;
  answered: number;
  declined: number;
  /** Null when nobody said. */
  interested: number | null;
  /** "37 to 42", or "" when nobody gave a number; and how many gave one. */
  eligible: string;
  eligibleFrom: number;
  rows: { name: string; place: string; experience: string; status: string; reason: string; interest: string; eligible: string; counted: string }[];
}

/** Who ran the queries: named, with the counts of each and pooled, precision, fit, access steps. (Reports from before January 2027 call all of them data partners.) */
export interface PartnerPart {
  packVersion: number;
  partners: { name: string; country: string; setting: string; dataModel: string; dataAsOf: string; status: string; reason: string; governance: { step: string; duration: string }[]; fit: { label: string; rating: string }[] }[];
  pooled: { names: string[]; rows: { label: string; perPartner: string[]; pooled: string }[] };
  /** `plain` (the same in plain words) is absent from reports issued before it existed. */
  precision: { title: string; text: string; formula: string; plain?: string }[];
  limits: string[];
}

export interface Assessment {
  verdict: string;
  rationale: string;
  approach: string;
  limits: string;
  nextSteps: { action: string; owner: string; date: string }[];
}

export interface PublicFeasibility {
  kind: "public" | "partners";
  version: number;
  issuedAt: string;
  customer: string;
  title: string;
  protocolRef: string;
  studyTypes: string[];
  method: string[];
  criteria: { group: string; wording: string; detail: string; codes: string }[];
  public: {
    searchedAt: string;
    condition: string;
    countries: string[];
    landscape: CountryLandscape[];
    matrix: { columns: string[]; rows: { title: string; cells: { state: CellState; text: string }[] }[]; notCheckable: string[] };
    candidates: { title: string; type: string; holder: string; size: string; url: string; evidence: string[]; fit: { label: string; rating: string }[] }[];
    limits: string[];
    sources: string[];
  } | null;
  partners: PartnerPart | null;
  /** Missing in reports issued before hospitals' answers were part of them. */
  hospitals?: HospitalPart | null;
  verdict: string;
  rationale: string;
  approach: string;
  nextSteps: { action: string; owner: string; date: string }[];
}

export interface InternalFeasibility {
  countSources?: { name: string; source: string; enteredBy: string[] }[];
  reading: string;
  notes: string;
  candidateNotes: { title: string; notes: string }[];
  sponsors: { institution: string; sponsors: string[] }[];
  log: { at: string; by: string; action: string; detail: string }[];
}

export interface ReportInput {
  customer: string;
  title: string;
  protocolRef: string;
  studyTypeLabels: string[];
  items: StudyItem[];
  countries: string[];
  biomarkerWords: string[];
  snapshot: PublicSnapshot | null;
  candidates: { title: string; data: CandidateData; fit: Record<string, string>; notes: string; /** Somebody the study asks: shown with the answers then, not again as a candidate. */ asked?: boolean }[];
  /** The verdict on public data, and the one once somebody answered. */
  assessment: Assessment | null;
  aiRead: boolean;
  /** The protocol text was extracted from the PDF by the extraction service (software, no AI). */
  pdfExtracted?: boolean;
  /** Once somebody answered. `counts`: null when nobody ran the queries. */
  answers?: { hospitals: HospitalPart; counts: PartnerPart | null; assessment: Assessment | null; countSources: { name: string; source: string; enteredBy: string[] }[] } | null;
}

const RATING: Record<string, string> = { yes: "Yes", partly: "Partly", no: "No", unknown: "Unknown" };

/** A reason a report cannot be issued yet, and the step (and its view) that settles it. */
export interface IssueBlocker {
  text: string;
  tab: "criteria" | "ranking" | "assessment";
  view?: string;
}

export function issueBlockers(input: { criteriaIssues: Issue[]; items: StudyItem[]; snapshot: PublicSnapshot | null; /** The verdict that counts now: on the answers once there are some. */ assessment: Assessment | null; /** Hospitals asked and data sources kept. */ chosen: number }): IssueBlocker[] {
  const out: IssueBlocker[] = [];
  const blockers = input.criteriaIssues.filter((i) => i.level === "blocker");
  if (blockers.length) out.push({ text: `The criteria are not ready: ${blockers.length} thing${blockers.length === 1 ? "" : "s"} to settle.`, tab: "criteria" });
  const aiCodes = input.items.filter((i) => i.codes.some((c) => c.origin === "ai"));
  if (aiCodes.length) out.push({ text: `${aiCodes.length} item${aiCodes.length === 1 ? " has" : "s have"} AI-suggested codes not yet manually confirmed.`, tab: "criteria", view: "codes" });
  if (!input.snapshot) out.push({ text: "The hospitals are not ranked yet.", tab: "ranking" });
  else if (!input.chosen) out.push({ text: "Choose at least one hospital, or keep one data source.", tab: "ranking" });
  if (!input.assessment) out.push({ text: "Give your verdict.", tab: "assessment" });
  return out;
}

/**
 * Whether a draft says what an issued version already says (the version number and issue time aside):
 * issuing it again would give the customer the same report.
 */
export function sameReport(a: PublicFeasibility, b: PublicFeasibility | null | undefined): boolean {
  if (!b) return false;
  // Stored reports come back from Postgres jsonb with its own key order (and undefined fields gone): compare canonically.
  const canon = (v: unknown): unknown =>
    Array.isArray(v) ? v.map(canon) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).filter(([, x]) => x !== undefined).sort(([x], [y]) => (x < y ? -1 : x > y ? 1 : 0)).map(([k, x]) => [k, canon(x)])) : v;
  const body = (r: PublicFeasibility) => JSON.stringify(canon({ ...r, version: 0, issuedAt: "" }));
  return body(a) === body(b);
}

/** What an institution was kept for: registries list its studies, a catalogue names it as the holder of data, or both. */
export const INSTITUTION = { trials: "Institution with trial experience", both: "Institution with trial experience and real-world data", data: "Institution holding or studying real-world data" } as const;
const institutionType = (match: string) => {
  const trials = !match || match.includes("Trial experience");
  return !trials ? INSTITUTION.data : match.includes(";") ? INSTITUTION.both : INSTITUTION.trials;
};

export function buildPublicReport(input: ReportInput, meta: { version: number; issuedAt: string }): PublicFeasibility {
  const snap = input.snapshot;
  const mx = coverageMatrix(input.items, input.candidates.map((c, i) => ({ id: String(i), title: c.title, data: c.data })), input.countries, input.biomarkerWords);
  const v2 = input.answers ?? null;
  const counts = v2?.counts ?? null;
  const a = v2 ? (v2.assessment ?? input.assessment) : input.assessment;
  const own = (a?.limits ?? "").split(/\n+/).map((l) => l.trim()).filter(Boolean);
  return {
    kind: v2 ? "partners" : "public",
    version: meta.version,
    issuedAt: meta.issuedAt,
    customer: input.customer,
    title: input.title,
    protocolRef: input.protocolRef,
    studyTypes: input.studyTypeLabels,
    method: [
      input.aiRead
        ? "The protocol's criteria were read with the help of an AI tool; every item quotes the protocol and was checked and confirmed by BC Platforms."
        : "The protocol's criteria were operationalised by BC Platforms.",
      ...(input.pdfExtracted ? ["The protocol text was extracted from the PDF by software (no AI)."] : []),
      "Public sources: the trial registries ClinicalTrials.gov, EU CTIS, ISRCTN and DRKS, and the public catalogues of real-world data sources, studies, biobanks and registries listed under Sources, as their holders and registrants declare them.",
      ...(v2 ? ["Hospitals were asked with the same questions. Their numbers of patients are their own estimates, shown as they gave them."] : []),
      ...(counts ? ["Those that could ran the criteria with their codes (queries) on their own records and returned aggregate counts only; counts of 1 to 9 are shown as <10 and left out of pooled totals."] : []),
      ...(v2 ? [] : ["This report uses public data only: it shows where relevant data and experience are and what sources declare, not how many patients meet the criteria."]),
    ],
    criteria: KIND_ORDER.flatMap((k) =>
      input.items
        .filter((i) => i.kind === k)
        .map((i) => ({
          group: KIND_LABEL[k],
          wording: i.wording,
          detail: [valuesText(i.values), i.window ? `window: ${i.window}` : "", i.arm ? `arm: ${i.arm}` : ""].filter(Boolean).join(" · "),
          codes: codeLines(i.codes.filter((c) => c.origin !== "ai")).replace(/\n/g, "; "),
        })),
    ),
    public: snap
      ? {
          searchedAt: snap.ranAt,
          condition: snap.params.condition,
          countries: snap.params.countries,
          landscape: landscape(snap),
          matrix: { columns: mx.columns.map((c) => c.label), rows: mx.rows.map((r) => ({ title: r.title, cells: r.cells })), notCheckable: mx.notCheckable },
          candidates: input.candidates.filter((c) => !(v2 && c.asked)).map((c) => ({
            title: c.title,
            type: c.data.kind === "source" ? c.data.sourceLabel : institutionType(c.data.matchLabel),
            holder: c.data.holder,
            size: c.data.size,
            url: fixLink(c.data.url),
            evidence: c.data.evidence,
            fit: FIT_ITEMS.filter((f) => c.fit[f.id]).map((f) => ({ label: f.label, rating: RATING[c.fit[f.id]] ?? "Unknown" })),
          })),
          limits: [...publicLimits(snap, mx.notCheckable), ...(counts ? [] : own)],
          sources: [...new Set([...snap.registries.sourceLines, ...snap.rwd.sourceLines])],
        }
      : null,
    partners: counts && { ...counts, limits: [...counts.limits, ...own] },
    hospitals: v2?.hospitals ?? null,
    verdict: a ? ((v2 ? PARTNER_VERDICT[a.verdict] : VERDICT_TEXT[a.verdict]) ?? a.verdict) : "",
    rationale: a?.rationale ?? "",
    approach: a?.approach ?? "",
    nextSteps: a?.nextSteps ?? [],
  };
}

export function buildInternalReport(input: ReportInput, extra: { reading: string; notes: string; log: InternalFeasibility["log"] }): InternalFeasibility {
  return {
    reading: extra.reading,
    countSources: input.answers?.countSources ?? [],
    notes: extra.notes,
    candidateNotes: input.candidates.filter((c) => c.notes).map((c) => ({ title: c.title, notes: c.notes })),
    sponsors: (input.snapshot?.registries.institutions ?? []).filter((i) => i.sponsors.length).slice(0, 40).map((i) => ({ institution: i.name, sponsors: i.sponsors })),
    log: extra.log,
  };
}

/** Every string the customer report shows, for the pricing / competitor / other-customer check. */
export function customerStrings(r: PublicFeasibility): Record<string, string> {
  return {
    Rationale: r.rationale,
    "Sources to approach": r.approach,
    ...Object.fromEntries(r.nextSteps.map((s, i) => [`Next step ${i + 1}`, s.action])),
    ...Object.fromEntries((r.public?.limits ?? []).map((l, i) => [`Limit ${i + 1}`, l])),
    ...Object.fromEntries((r.partners?.limits ?? []).map((l, i) => [`Limit of the counts ${i + 1}`, l])),
    ...Object.fromEntries((r.hospitals?.rows ?? []).filter((h) => h.reason).map((h) => [`Reason of ${h.name}`, h.reason])),
  };
}
