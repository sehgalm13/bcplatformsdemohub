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
  partners: "Feasible to pursue: partner counts needed",
  "not-feasible": "Not feasible with the sources found",
};
export const PARTNER_VERDICT: Record<string, string> = { feasible: "Feasible", conditions: "Feasible with conditions", "not-feasible": "Not feasible" };

/** Version 2's part of the report: partners named, counts by partner and pooled, precision, fit, timelines. */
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
  candidates: { title: string; data: CandidateData; fit: Record<string, string>; notes: string }[];
  assessment: Assessment | null;
  aiRead: boolean;
  /** The protocol text was extracted from the PDF by the extraction service (software, no AI). */
  pdfExtracted?: boolean;
  /** Version 2: the partner part as built, and the partner assessment. */
  partners?: { part: PartnerPart; assessment: Assessment | null; open: number; packs: number; countSources: { name: string; source: string; enteredBy: string[] }[] } | null;
}

const RATING: Record<string, string> = { yes: "Yes", partly: "Partly", no: "No", unknown: "Unknown" };

/** A reason a report cannot be issued yet, and the step (and Criteria view) that settles it. */
export interface IssueBlocker {
  text: string;
  tab: "criteria" | "public" | "assessment" | "partners" | "partner-assessment";
  view?: string;
}

export function issueBlockers(input: {
  criteriaIssues: Issue[];
  items: StudyItem[];
  snapshot: PublicSnapshot | null;
  assessment: Assessment | null;
  candidates: number;
  partners?: { open: number; packs: number; assessment: Assessment | null; count: number } | null;
}): IssueBlocker[] {
  const out: IssueBlocker[] = [];
  const blockers = input.criteriaIssues.filter((i) => i.level === "blocker");
  if (blockers.length) out.push({ text: `The criteria are not ready: ${blockers.length} thing${blockers.length === 1 ? "" : "s"} to settle.`, tab: "criteria" });
  const aiCodes = input.items.filter((i) => i.codes.some((c) => c.origin === "ai"));
  if (aiCodes.length) out.push({ text: `${aiCodes.length} item${aiCodes.length === 1 ? " has" : "s have"} AI-suggested codes not yet manually confirmed.`, tab: "criteria", view: "codes" });
  if (!input.snapshot) out.push({ text: "Search for the study.", tab: "public" });
  if (!input.candidates) out.push({ text: "Keep at least one candidate source or institution.", tab: "public" });
  if (!input.assessment) out.push({ text: "Save the public assessment.", tab: "assessment" });
  if (input.partners) {
    if (!input.partners.count) out.push({ text: "Add the data partners asked.", tab: "partners" });
    if (!input.partners.packs) out.push({ text: "Create the query pack.", tab: "partners" });
    if (input.partners.open) out.push({ text: `${input.partners.open} partner${input.partners.open === 1 ? " has" : "s have"} not answered: mark each received, declined or excluded.`, tab: "partners" });
    if (!input.partners.assessment) out.push({ text: "Save the partner assessment.", tab: "partner-assessment" });
  }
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
  const v2 = input.partners ?? null;
  const a = v2 ? (v2.assessment ?? input.assessment) : input.assessment;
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
      v2
        ? "Data partners ran the frozen criteria (query pack) on their own data and returned aggregate counts only; counts of 1 to 9 are shown as <10 and left out of pooled totals."
        : "This report uses public data only: it shows where relevant data and experience are and what sources declare, not how many patients meet the criteria.",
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
          candidates: input.candidates.map((c) => ({
            title: c.title,
            type: c.data.kind === "source" ? c.data.sourceLabel : institutionType(c.data.matchLabel),
            holder: c.data.holder,
            size: c.data.size,
            url: fixLink(c.data.url),
            evidence: c.data.evidence,
            fit: FIT_ITEMS.filter((f) => c.fit[f.id]).map((f) => ({ label: f.label, rating: RATING[c.fit[f.id]] ?? "Unknown" })),
          })),
          limits: [...publicLimits(snap, mx.notCheckable), ...(input.assessment?.limits ? input.assessment.limits.split(/\n+/).map((l) => l.trim()).filter(Boolean) : [])],
          sources: [...new Set([...snap.registries.sourceLines, ...snap.rwd.sourceLines])],
        }
      : null,
    partners: v2 ? { ...v2.part, limits: [...v2.part.limits, ...(v2.assessment?.limits ? v2.assessment.limits.split(/\n+/).map((l) => l.trim()).filter(Boolean) : [])] } : null,
    verdict: a ? ((v2 ? PARTNER_VERDICT[a.verdict] : VERDICT_TEXT[a.verdict]) ?? a.verdict) : "",
    rationale: a?.rationale ?? "",
    approach: a?.approach ?? "",
    nextSteps: a?.nextSteps ?? [],
  };
}

export function buildInternalReport(input: ReportInput, extra: { reading: string; notes: string; log: InternalFeasibility["log"] }): InternalFeasibility {
  return {
    reading: extra.reading,
    countSources: input.partners?.countSources ?? [],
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
    ...Object.fromEntries((r.partners?.limits ?? []).map((l, i) => [`Partner limit ${i + 1}`, l])),
  };
}
