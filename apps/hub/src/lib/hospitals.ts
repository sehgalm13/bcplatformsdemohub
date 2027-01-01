import "server-only";
import { loadHospitalQuestions, loadSiteSponsors } from "@demo-hub/content";
import { db } from "./db";
import { feasibilityTerms, toStudyItem } from "./feasibility";
import type { StudyItem, StudyType } from "./feasibility-model";
import { freezeItems, packMetrics, sameQueries, type Queries } from "./feasibility-partner-model";
import type { CandidateData } from "./feasibility-public-model";
import { lintCustomerText } from "./feasibility-text";
import { approvedAsIs, byRank, checkWritten, medicinesNamed, names, plainText, queryProblems, type QueryProblem, rewritten, strings, studyCodes, textProblems, withStandard, type Answers, type AskedHospital, type HospitalStatus, type HospitalText, type QuestionSet, type Secret } from "./hospital-questions-model";
import { writeHospitalQuestions } from "./protocol-ai";
import { customerNames } from "./ranking-model";
import { readOnce } from "./shared";
import { summaryOf } from "./study-summary";

/** The hospitals a feasibility study asks, as stored, and what they are told and asked. */

export const standard = () => readOnce("hospital-questions", () => loadHospitalQuestions());
export const newId = () => `q${crypto.randomUUID().replace(/-/g, "").slice(0, 10)}`;
export const setOf = (stored: unknown): QuestionSet | null => {
  const s = stored as QuestionSet | null;
  return s && typeof s === "object" && s.draft ? s : null;
};

async function studyOf(id: string) {
  const s = await db.feasibilityStudy.findUnique({
    where: { id },
    select: { id: true, accountId: true, title: true, protocolRef: true, condition: true, countries: true, sample: true, search: true, studyTypes: true, hospitalQuestions: true, summary: true, account: { select: { name: true } }, items: { orderBy: { order: "asc" } } },
  });
  if (!s) return null;
  const items = s.items.map(toStudyItem);
  const secret: Secret = {
    names: [...new Set([s.account.name, ...customerNames(s.account.name, readOnce("sponsors", () => loadSiteSponsors()).companies), ...studyCodes(s.protocolRef, s.title, items.map((i) => `${i.wording} ${i.quote}`).join(" "))])].filter((n) => n.trim().length > 1),
  };
  return { ...s, items, secret, condition: s.condition.trim() || "this disease" };
}
export type HospitalStudy = NonNullable<Awaited<ReturnType<typeof studyOf>>>;
export const hospitalStudy = studyOf;

const iso = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : "");
/** Everybody a study asks, best placed first: the hospitals chosen from its ranking or added by hand, then data partners from our lists. */
export async function askedHospitals(studyId: string): Promise<AskedHospital[]> {
  const rows = await db.feasibilityHospital.findMany({ where: { studyId }, include: { candidate: { select: { key: true, name: true, country: true, data: true } }, partner: true }, orderBy: [{ addedAt: "asc" }, { id: "asc" }] });
  return rows
    .map((r): AskedHospital => {
      const d = r.candidate?.data as unknown as CandidateData | undefined;
      const country = r.candidate?.country ?? r.partner?.country ?? "";
      // "Town, Country": the country stands apart.
      const city = !d ? "" : country && d.holder.endsWith(`, ${country}`) ? d.holder.slice(0, -country.length - 2) : d.holder === country ? "" : d.holder;
      const p = r.partner;
      return {
        id: r.id,
        key: r.candidate?.key ?? `partner:${r.partnerId}`,
        name: r.candidate?.name ?? p?.name ?? "",
        city,
        country,
        rank: d?.rank ?? null,
        ror: d && /^https:\/\/ror\.org\//.test(d.url) ? d.url : "",
        status: r.status as HospitalStatus,
        version: r.version,
        sentOn: iso(r.sentAt),
        answers: (r.answers ?? {}) as unknown as Answers,
        notes: r.notes,
        partner: p && { id: p.id, setting: p.setting, dataModel: p.dataModel, dataPeriod: p.dataPeriod, accessRoute: p.accessRoute },
        packVersion: r.packVersion,
        reason: r.reason,
        governance: (r.governance ?? []) as unknown as AskedHospital["governance"],
        fit: (r.fit ?? {}) as Record<string, string>,
        countSource: r.countSource,
        dataAsOf: r.dataAsOf,
      };
    })
    .sort(byRank);
}

/** The queries as the criteria stand now, and the pack that holds them already. */
export const queriesNow = (items: StudyItem[], studyTypes: string[]): Queries => ({ items: freezeItems(items), metrics: packMetrics(items, studyTypes as StudyType[], feasibilityTerms().biomarker_words) });
export const packOf = (packs: { version: number; items: unknown; metrics: unknown }[], now: Queries): number | null => packs.find((p) => sameQueries(p, now))?.version ?? null;

/** What stands in the way of approving a text, and what to agree with the customer. */
export async function checkText(s: HospitalStudy, t: HospitalText): Promise<{ problems: string[]; medicines: string[] }> {
  const problems = [...textProblems(t, s.secret, iso(new Date())), ...(await lintCustomerText(strings(t), s.accountId)).map((p) => `${p}.`)];
  const sum = summaryOf(s.summary);
  return { problems: [...new Set(problems)], medicines: medicinesNamed(t, (sum?.drugs ?? []).map((d) => d.name)) };
}

export interface HospitalsView {
  study: HospitalStudy;
  set: QuestionSet | null;
  rows: AskedHospital[];
  problems: string[];
  medicines: string[];
  /** The queries as they stand, what keeps them from being sent, and the pack that holds them already. */
  queries: Queries & { problems: QueryProblem[]; pack: number | null };
  /** What stands there differs from the newest approved version: the text, or the queries with it. */
  changed: boolean;
}
/** `blockers`: what is still to settle in the criteria. */
export async function loadHospitals(studyId: string, blockers: number): Promise<HospitalsView | null> {
  const s = await studyOf(studyId);
  if (!s) return null;
  const set = setOf(s.hospitalQuestions);
  const now = queriesNow(s.items, s.studyTypes);
  const [rows, packs] = await Promise.all([askedHospitals(studyId), db.feasibilityPack.findMany({ where: { studyId }, orderBy: { version: "desc" } })]);
  const pack = packOf(packs, now);
  const changed = !!set && !approvedAsIs(set, pack);
  const check = set && changed ? await checkText(s, set.draft) : { problems: [], medicines: [] };
  return { study: s, set, rows, queries: { ...now, problems: queryProblems(s.items, blockers, s.secret), pack }, changed, ...check };
}

/** The set's start without Claude. */
export const plainSet = (s: HospitalStudy): QuestionSet => ({ draft: plainText(standard(), s.items, s.condition, s.countries), versions: [] });

/**
 * The points of the study at a glance: they say what kind of study it is, which no criterion does. It is written in the background
 * after the reading, so one still on its way is waited for.
 */
async function overviewOf(s: HospitalStudy) {
  let sum = summaryOf(s.summary);
  for (const end = Date.now() + 90_000; sum?.status === "running" && Date.now() < end; ) {
    await new Promise((r) => setTimeout(r, 2000));
    sum = summaryOf((await db.feasibilityStudy.findUnique({ where: { id: s.id }, select: { summary: true } }))?.summary);
  }
  return sum?.overview ?? [];
}

/** Claude writes the study's part; checked before it is stored. Neither the customer, the title nor the protocol's text is sent. */
export async function writtenSet(s: HospitalStudy, by: string): Promise<QuestionSet> {
  const old = setOf(s.hospitalQuestions);
  const std = withStandard(standard(), s.condition, []);
  const hidden = (t: string) => s.secret.names.some((n) => names(t, n));
  const overview = await overviewOf(s);
  const study = overview.filter((p) => p.topic !== "question" && !hidden(p.text)).map((p) => `${p.topic}: ${p.text}`);
  const { output, usage, promptVersion } = await writeHospitalQuestions({
    disease: s.condition,
    countries: s.countries,
    study,
    criteria: s.items.map((i) => ({ kind: i.kind, wording: s.secret.names.reduce((t, n) => (names(t, n) ? t.replace(new RegExp(n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi"), "the study") : t), i.wording), window: i.window })),
    standard_questions: std.map((q) => q.text),
  });
  const checked = checkWritten(output, s.items, [s.condition, ...study].join(" "), s.secret, std, newId);
  return {
    draft: rewritten(old?.draft ?? plainSet(s).draft, std, checked),
    versions: old?.versions ?? [],
    ai: { at: new Date().toISOString(), by, model: usage.model, promptVersion, dropped: checked.dropped, ...(overview.some((p) => p.topic === "design") ? {} : { noDesign: true }) },
  };
}
