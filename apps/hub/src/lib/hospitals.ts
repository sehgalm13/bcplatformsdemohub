import "server-only";
import { loadHospitalQuestions, loadSiteSponsors } from "@demo-hub/content";
import { db } from "./db";
import { toStudyItem } from "./feasibility";
import type { CandidateData } from "./feasibility-public-model";
import { lintCustomerText } from "./feasibility-text";
import { byRank, checkWritten, medicinesNamed, names, plainText, rewritten, sameText, strings, studyCodes, textProblems, withStandard, type Answers, type AskedHospital, type HospitalStatus, type HospitalText, type QuestionSet, type Secret } from "./hospital-questions-model";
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
    select: { id: true, accountId: true, title: true, protocolRef: true, condition: true, countries: true, sample: true, search: true, hospitalQuestions: true, summary: true, account: { select: { name: true } }, items: { orderBy: { order: "asc" } } },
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
export async function askedHospitals(studyId: string): Promise<AskedHospital[]> {
  const rows = await db.feasibilityHospital.findMany({ where: { studyId }, include: { candidate: { select: { name: true, country: true, data: true } } }, orderBy: [{ addedAt: "asc" }, { id: "asc" }] });
  return rows
    .map((r): AskedHospital => {
      const d = r.candidate.data as unknown as CandidateData;
      const country = r.candidate.country;
      // "Town, Country": the country stands apart.
      const city = country && d.holder.endsWith(`, ${country}`) ? d.holder.slice(0, -country.length - 2) : d.holder === country ? "" : d.holder;
      return { id: r.id, name: r.candidate.name, city, country, rank: d.rank ?? null, ror: /^https:\/\/ror\.org\//.test(d.url) ? d.url : "", status: r.status as HospitalStatus, version: r.version, sentOn: iso(r.sentAt), answers: (r.answers ?? {}) as unknown as Answers, notes: r.notes };
    })
    .sort(byRank);
}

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
  /** Kept institutions not asked yet. */
  others: { id: string; name: string; place: string; rank: number | null }[];
  problems: string[];
  medicines: string[];
  /** The draft differs from the newest approved text. */
  changed: boolean;
}
export async function loadHospitals(studyId: string): Promise<HospitalsView | null> {
  const s = await studyOf(studyId);
  if (!s) return null;
  const set = setOf(s.hospitalQuestions);
  const [rows, free] = await Promise.all([
    askedHospitals(studyId),
    db.feasibilityCandidate.findMany({ where: { studyId, hospital: null }, select: { id: true, name: true, country: true, data: true }, orderBy: [{ addedAt: "asc" }, { id: "asc" }] }),
  ]);
  const changed = !!set && !sameText(set.draft, set.versions.at(-1));
  const check = set && changed ? await checkText(s, set.draft) : { problems: [], medicines: [] };
  return {
    study: s,
    set,
    rows,
    others: free
      .map((c) => ({ ...c, d: c.data as unknown as CandidateData }))
      .filter((c) => c.d.kind === "institution")
      .map((c) => ({ id: c.id, name: c.name, place: c.d.holder, rank: c.d.rank?.place ?? null }))
      .sort((a, b) => (a.rank ?? Infinity) - (b.rank ?? Infinity) || 0),
    changed,
    ...check,
  };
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
