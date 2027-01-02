import "server-only";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { loadDiseasePrompts } from "@demo-hub/content";
import { z } from "zod";
import { findFigures, official } from "./disease-figures";
import { checkFigure, FIGURE_RULES, figureCountries, firstOfEach, forSearch, WIDE, withFound, type CommonFigure, type CommonFigures, type FigureSource, type RawFigure, type StoredFigures } from "./disease-figures-model";
import { emaMedicines, fdaMedicines } from "./approved-medicines";
import { db } from "./db";
import {
  afterSecondReading,
  candidates,
  checkOverview,
  choosePapers,
  CLINICAL_HEADINGS,
  medicineList,
  MEDICINE_RULES,
  overviewKey,
  overviewSearches,
  parseSources,
  statementsOf,
  TREATMENT_HEADINGS,
  treatmentSearches,
  USES,
  type Candidate,
  type MedicineList,
  type OverviewText,
  type Product,
  type RawOverview,
  type SourceText,
  type Verdict,
} from "./disease-overview-model";
import { allNamesOf, getJson } from "./epi-fetch";
import { EUTILS, inTurn, ncbiQuery } from "./ncbi";
import { pmcText } from "./pmc-model";
import { aiConfigured, MODEL } from "./protocol-ai";
import { readOnce, shared } from "./shared";
import { findTreatments } from "./treatments";
import { afterCareReading, CARE_RULES, checkCare, isSound, withElsewhere, withoutListed, type Care, type CareTrial, type CareVerdict, type Page, type RawCare } from "./treatments-model";

/**
 * The overview of a disease over a Site Intelligence search (the user's request, 29 December 2026): a plain-language summary, a
 * clinical summary and how it is treated, written by Claude from PubMed papers, the medicines EMA and FDA list for it, and what else
 * is used or being developed (`treatments.ts`: papers, trials and web pages). Written
 * once per disease, whichever of its names was typed, and kept in Postgres for everyone. The work runs in the background:
 * the search never waits for it. Only the disease's names and public texts are sent to Claude, never the search.
 */
export type PartState<T> = { state: "ready"; data: T; at: string } | { state: "working"; doing: string } | { state: "none" | "failed"; message: string };
export interface DiseaseOverviewAnswer {
  text: PartState<OverviewText>;
  medicines: PartState<MedicineList>;
  /** Used in practice, in development; missing in overviews kept with a saved search before that day. */
  care?: PartState<Care>;
  /** How common it is in the searched countries; missing in overviews kept with a saved search before 2 January 2027. */
  figures?: PartState<CommonFigures>;
}

const DAY = 24 * 60 * 60 * 1000;
/** Shown as it is while a newer one is written. */
const TEXT_AGE = 120 * DAY;
const MEDICINES_AGE = 14 * DAY;
/** What is being developed changes faster than what is known. */
const CARE_AGE = 60 * DAY;
const FIGURES_AGE = 180 * DAY;
/** Diseases written a day at most, whoever searches: a limit on what a day can cost. */
const DISEASES_A_DAY = 60;
const RETRY_MS = 10 * 60 * 1000;
/** Full articles read, and how much of each (characters). */
const FULL_ARTICLES = 3;
const FULL_LENGTH = 24_000;

interface Job {
  text?: { doing: string };
  medicines?: { doing: string };
  care?: { doing: string };
  figures?: { doing: string };
  /** What did not work, and what is shown meanwhile (one agency's list, medicines nobody sorted). */
  textFailed?: { at: number; message: string; none?: true };
  medicinesFailed?: { at: number; message: string; data?: MedicineList };
  careFailed?: { at: number; message: string };
  figuresFailed?: { at: number; message: string };
}
const jobs = shared("disease-overviews", () => new Map<string, Job>());
const prompts = () => readOnce("disease-prompts", () => loadDiseasePrompts());

/** The message of a failure the page may show. */
class Said extends Error {}
class Nothing extends Error {}

/** What there is for the disease; `start`: what is missing or old is written in the background. Null when the search names no single disease. */
export async function diseaseOverview(condition: string, start: boolean | "figures", countries: string[] = []): Promise<DiseaseOverviewAnswer | null> {
  const names = allNamesOf(condition);
  const key = overviewKey(condition, names);
  if (!key) return null;
  if (process.env.CTGOV_FIXTURE) return fixture(key, names, countries);
  const row = await db.diseaseOverview.findUnique({ where: { key } });
  const p = prompts();
  const job = jobs.get(key) ?? {};
  const old = (at: Date | null | undefined, age: number) => !at || Date.now() - at.getTime() > age;
  const rested = (f?: { at: number }) => !f || Date.now() - f.at > RETRY_MS;
  // A newer version of the instructions looks for every country again.
  const figures = row?.figuresVersion === figuresVersion(p) ? (row.figures as unknown as StoredFigures | null) : null;
  const wanted = [...figureCountries(countries), ...WIDE].filter((c) => old(figures?.areas[c] ? new Date(figures.areas[c]) : null, FIGURES_AGE));
  if (start) {
    jobs.set(key, job);
    const all = start === true;
    if (all && !job.text && rested(job.textFailed) && (old(row?.textAt, TEXT_AGE) || row?.textVersion !== textVersion(p))) {
      job.text = { doing: "Looking for reviews and guidelines in PubMed" };
      void writeText(key, names, job).finally(() => (job.text = undefined));
    }
    if (all && !job.medicines && rested(job.medicinesFailed) && (old(row?.medicinesAt, MEDICINES_AGE) || row?.medVersion !== medVersion(p))) {
      job.medicines = { doing: "Reading EMA's and FDA's lists of medicines" };
      void readMedicines(key, names, job).finally(() => (job.medicines = undefined));
    }
    // After the approved medicines: what is approved is not looked for again.
    const list = (row?.medicines as MedicineList | null | undefined) ?? job.medicinesFailed?.data;
    if (all && !job.care && !job.medicines && list && rested(job.careFailed) && (old(row?.careAt, CARE_AGE) || row?.careVersion !== careVersion(p))) {
      job.care = { doing: "Looking for guidelines on the treatment in PubMed" };
      void lookForCare(key, names, list, job).finally(() => (job.care = undefined));
    }
    if (!job.figures && wanted.length && rested(job.figuresFailed)) {
      job.figures = { doing: "Reading official statistics on how common it is" };
      void lookForFigures(key, names, wanted, job).finally(() => (job.figures = undefined));
    }
  }
  const stored = <T,>(data: unknown, at?: Date | null): PartState<T> | null => (data && at ? { state: "ready", data: data as T, at: at.toISOString() } : null);
  const waiting = (part?: { doing: string }, f?: { at: number; message: string; none?: true }): PartState<never> =>
    part ? { state: "working", doing: part.doing } : f && !rested(f) ? { state: f.none ? "none" : "failed", message: f.message } : { state: "working", doing: "" };
  const medicines = stored<MedicineList>(row?.medicines, row?.medicinesAt);
  const kept = stored<Care>(row?.care, row?.careAt);
  const care = isSound(kept as { state: string; data?: Care } | undefined) ? kept : null;
  const half = job.medicinesFailed && !rested(job.medicinesFailed) ? job.medicinesFailed : undefined;
  return {
    text: stored<OverviewText>(row?.text, row?.textAt) ?? waiting(job.text, job.textFailed),
    medicines: medicines ?? (half?.data && !job.medicines ? { state: "ready", data: half.data, at: new Date(half.at).toISOString() } : waiting(job.medicines, job.medicinesFailed)),
    care:
      care?.state === "ready"
        ? { ...care, data: withoutListed(care.data, medicines?.state === "ready" ? medicines.data : null) }
        : job.medicinesFailed && !half?.data && !rested(job.medicinesFailed) && !job.medicines
          ? { state: "failed", message: "" }
          : waiting(job.care, job.careFailed),
    // What is known already shows when a newer look fails.
    // While the live server tries the figures (`search-trial.ts`), nobody is shown them.
    figures: process.env.SEARCH_TRIAL && start !== "figures" ? { state: "none", message: "" } : figures && (!wanted.length || (!job.figures && !rested(job.figuresFailed))) ? { state: "ready", data: forSearch(figures, countries), at: row!.figuresAt!.toISOString() } : waiting(job.figures, job.figuresFailed),
  };
}
const careVersion = (p: ReturnType<typeof prompts>) => `${p.treatments.version}.${p.treatmentsCheck.version}.${CARE_RULES}`;
const figuresVersion = (p: ReturnType<typeof prompts>) => `${p.figures.version}.${p.figuresCheck.version}.${FIGURE_RULES}`;
const medVersion = (p: ReturnType<typeof prompts>) => `${p.medicines.version}.${MEDICINE_RULES}`;
/** Every part, waited for (some minutes for a disease nobody has searched yet); null when the text or the medicines are not there in time or failed. The other treatments, which rest on a web search, and the figures on how common it is may be missing. */
export async function finishedOverview(condition: string, countries: string[], patience: number): Promise<DiseaseOverviewAnswer | null> {
  const until = Date.now() + patience;
  for (;;) {
    const a = await diseaseOverview(condition, true, countries);
    if (!a) return null;
    const states = [a.text.state, a.medicines.state];
    const there = !states.includes("working");
    if (there && (states.includes("failed") || !states.includes("ready"))) return null;
    if (there && a.care?.state !== "working" && a.figures?.state !== "working") return a;
    if (Date.now() > until) return there ? a : null;
    await new Promise((r) => setTimeout(r, 3000));
  }
}
const textVersion = (p: ReturnType<typeof prompts>) => `${p.overview.version}.${p.check.version}`;

// ---------- the text ----------

async function writeText(key: string, names: string[], job: Job) {
  try {
    if (!aiConfigured()) throw new Said("The hub has no key for Claude, so no overview is written.");
    const today = new Date();
    today.setUTCHours(0, 0, 0, 0);
    if ((await db.diseaseOverview.count({ where: { textAt: { gte: today } } })) >= DISEASES_A_DAY) throw new Said("Today's limit of new overviews is reached. It is written tomorrow.");
    const papers = await findPapers(names, overviewSearches(names, new Date().getUTCFullYear()), FULL_ARTICLES, (doing) => job.text && (job.text.doing = doing));
    if (!papers.length) throw new Nothing("PubMed has no review or guideline with this name in its title, so no overview is written.");
    const { text, model } = await write(names, papers, job);
    const data = { text: JSON.parse(JSON.stringify(text)), textAt: new Date(), textVersion: textVersion(prompts()), model };
    await db.diseaseOverview.upsert({ where: { key }, create: { key, ...data }, update: data });
    job.textFailed = undefined;
  } catch (e) {
    console.warn(`[overview] ${key}: ${e instanceof Error ? e.message.slice(0, 300) : e}`);
    job.textFailed = { at: Date.now(), message: e instanceof Said || e instanceof Nothing ? e.message : "The overview could not be written. Open the search again in a few minutes.", ...(e instanceof Nothing ? { none: true as const } : {}) };
  }
}

const papersOf = (n: number) => (n === 1 ? "1 review or guideline" : `${n} reviews and guidelines`);

async function findPapers(names: string[], searches: ReturnType<typeof overviewSearches>, articles: number, say: (doing: string) => void): Promise<SourceText[]> {
  const taken = new Set<string>();
  const papers: SourceText[] = [];
  const common = ncbiQuery("pubmed");
  for (const s of searches) {
    const found = await inTurn(() => getJson<{ esearchresult?: { idlist?: string[] } }>("pubmed", `${EUTILS}/esearch.fcgi?${common}&retmode=json&sort=relevance&retmax=${s.look}&term=${encodeURIComponent(s.term)}`));
    const ids = (found.esearchresult?.idlist ?? []).filter((x) => /^\d+$/.test(x));
    if (!ids.length) continue;
    const read = await inTurn(() => getJson<ReturnType<typeof parseSources>>("pubmed", `${EUTILS}/efetch.fcgi?${common}&retmode=xml&id=${ids.join(",")}`, "application/xml", async (res) => parseSources(await res.text()), false));
    const kept = choosePapers(read.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id)), names, s.keep, taken);
    kept.forEach((p) => taken.add(p.id));
    papers.push(...kept.map((p) => ({ ...p, kind: s.kind })));
    say(`Reading ${papersOf(papers.length)}`);
  }
  // The full article where its licence allows reuse: abstracts say little about symptoms and diagnosis.
  const open = papers.filter((p) => p.pmcid);
  let full = 0;
  for (let i = 0; i < open.length && i < 9 && full < articles; i += 3)
    try {
      const texts = await inTurn(() => getJson<ReturnType<typeof pmcText>>("pmc", `${EUTILS}/efetch.fcgi?${ncbiQuery("pmc")}&retmode=xml&id=${open.slice(i, i + 3).map((p) => p.pmcid).join(",")}`, "application/xml", async (res) => pmcText(await res.text(), FULL_LENGTH), false));
      for (const t of texts) {
        const p = open.find((x) => x.pmcid === t.pmcid);
        if (!p || !t.text || full >= articles) continue;
        p.text = `${p.text}\n\n${t.text}`;
        p.full = t.licence;
        full++;
      }
    } catch (e) {
      console.warn(`[overview] full articles not read: ${e instanceof Error ? e.message : e}`);
      break;
    }
  return papers;
}

const Statement = z.object({ text: z.string(), refs: z.array(z.object({ id: z.string(), quote: z.string() })), medicines: z.array(z.string()) });
const Overview = z.object({
  plain: z.array(Statement),
  clinical: z.array(z.object({ heading: z.enum(CLINICAL_HEADINGS), points: z.array(Statement) })),
  treatment: z.array(z.object({ heading: z.enum(TREATMENT_HEADINGS), points: z.array(Statement) })),
});
const Checked = z.object({ entries: z.array(z.object({ n: z.number().int(), ok: z.boolean(), fixed: z.string() })) });
const Sorted = z.object({ medicines: z.array(z.object({ id: z.string(), use: z.enum(USES), quote: z.string(), kind: z.string() })) });

let client: Anthropic | null = null;
const claude = () => (client ??= new Anthropic({ maxRetries: 2, timeout: 600_000 }));
async function ask<T extends z.ZodType>(schema: T, system: string, content: string, effort: "low" | "medium" | "high", what: string): Promise<{ answer: z.infer<T>; model: string }> {
  // Streamed: with the copied passages an answer is long, and thinking counts towards its limit (16,000 cut one off).
  const msg = await claude().beta.messages
    .stream({
      model: MODEL,
      max_tokens: 40_000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      system,
      output_config: { effort, format: betaZodOutputFormat(schema) },
      messages: [{ role: "user", content }],
    })
    .finalMessage();
  console.log(`[overview] ${what}: ${msg.usage.input_tokens} tokens in, ${msg.usage.output_tokens} out`);
  if (msg.stop_reason === "refusal" || msg.stop_reason === "max_tokens" || !msg.parsed_output) throw new Error(`Claude's answer could not be used (${msg.stop_reason})`);
  return { answer: msg.parsed_output as z.infer<T>, model: msg.model };
}

async function write(names: string[], papers: SourceText[], job: Job): Promise<{ text: OverviewText; model: string }> {
  if (job.text) job.text.doing = `Claude is writing from ${papersOf(papers.length)}`;
  const given = papers.map(({ id, title, journal, year, kind, full, text }) => ({ id, title, journal, year, kind, ...(full ? { full: true } : {}), text }));
  const { answer, model } = await ask(Overview, prompts().overview.text, `<disease>${JSON.stringify(names)}</disease>\nThe papers follow as JSON between the markers.\n<papers>\n${JSON.stringify(given)}\n</papers>`, "medium", `${names[0]}, text`);
  const checked = checkOverview(answer, papers, names, (text, why) => console.log(`[overview] ${names[0]}, left out: "${text.slice(0, 160)}" (${why})`));
  if (!checked) throw new Error("too little of the overview passed the checks");
  if (job.text) job.text.doing = "Checking every statement against its papers";
  const from = new Map(papers.map((p) => [p.id, `${p.title} (${p.journal}, ${p.year})`]));
  const list = statementsOf(checked).map((s, n) => ({ n, statement: s.text, passages: s.refs.map((r) => ({ paper: from.get(r.id), text: r.quote })) }));
  const { answer: second } = await ask(Checked, prompts().check.text, `The entries follow as JSON between the markers.\n<entries>\n${JSON.stringify(list)}\n</entries>`, "medium", `${names[0]}, check`);
  const read = new Map(second.entries.map((e) => [e.n, e]));
  // One the second reading did not answer for is not shown.
  const doubtful = new Map(list.flatMap((e) => (read.get(e.n)?.ok ? [] : [[e.n, read.get(e.n)?.fixed ?? ""] as const])));
  for (const [n, fixed] of doubtful) console.log(`[overview] ${names[0]}, second reading: "${list[n].statement.slice(0, 200)}" -> "${fixed.slice(0, 200)}"`);
  const text = afterSecondReading(checked, papers, names, doubtful);
  if (!text) throw new Error("too little of the overview passed the second reading");
  console.log(`[overview] ${names[0]}: ${statementsOf(text).length} statements from ${papers.length} papers, ${text.dropped} left out`);
  return { text, model };
}

// ---------- the medicines ----------

const PER_REQUEST = 20;
type StoredList = MedicineList & { basis?: string };

async function readMedicines(key: string, names: string[], job: Job) {
  try {
    const [eu, us] = await Promise.allSettled([emaMedicines(), fdaMedicines(names)]);
    if (eu.status === "rejected" && us.status === "rejected") throw new Said("EMA's and FDA's lists could not be read. Open the search again in a few minutes.");
    const now = new Date().toISOString();
    const why = (r: PromiseSettledResult<{ read: string }>) => (r.status === "fulfilled" ? { read: r.value.read } : { read: now, failed: r.reason instanceof Error ? r.reason.message : String(r.reason) });
    const products: Product[] = [eu, us].flatMap((r) => (r.status === "fulfilled" ? r.value.products : []));
    const cands = candidates(products, names);
    const read = { eu: why(eu), us: why(us) };
    const basis = createHash("sha256").update(JSON.stringify([prompts().medicines.version, cands])).digest("hex");
    const before = (await db.diseaseOverview.findUnique({ where: { key }, select: { medicines: true } }))?.medicines as StoredList | null;
    let list: StoredList;
    // The same texts as last time: sorted already, only the date is new.
    if (before?.basis === basis) list = { ...before, ...read };
    else {
      if (job.medicines && cands.length) job.medicines.doing = `Claude is reading ${cands.length} official indications`;
      let verdicts: Verdict[] | null = null;
      if (!cands.length) verdicts = [];
      else if (aiConfigured())
        verdicts = await sort(names, cands).catch((e: unknown) => {
          console.warn(`[overview] ${key}, medicines not sorted: ${e instanceof Error ? e.message.slice(0, 200) : e}`);
          return null;
        });
      list = { ...medicineList(cands, verdicts, names, read), basis };
    }
    if (read.eu.failed || read.us.failed || !list.sorted) {
      job.medicinesFailed = { at: Date.now(), message: "", data: list };
      return;
    }
    const data = { medicines: JSON.parse(JSON.stringify(list)), medicinesAt: new Date(), medVersion: medVersion(prompts()) };
    await db.diseaseOverview.upsert({ where: { key }, create: { key, ...data }, update: data });
    job.medicinesFailed = undefined;
    console.log(`[overview] ${key}: ${list.treats.length} medicines for it, ${list.related.length} related, from ${cands.length} indications`);
  } catch (e) {
    console.warn(`[overview] ${key}, medicines: ${e instanceof Error ? e.message.slice(0, 300) : e}`);
    job.medicinesFailed = { at: Date.now(), message: e instanceof Said ? e.message : "The lists of medicines could not be read. Open the search again in a few minutes." };
  }
}

async function sort(names: string[], cands: Candidate[]): Promise<Verdict[]> {
  const batches: Candidate[][] = [];
  for (let i = 0; i < cands.length; i += PER_REQUEST) batches.push(cands.slice(i, i + PER_REQUEST));
  const out: Verdict[] = [];
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(3, batches.length) }, async () => {
      while (next < batches.length) {
        const batch = batches[next++];
        const list = batch.map((c) => ({ id: c.id, brand: c.product.brand, substance: c.product.substance, agency: c.product.agency === "eu" ? "EMA" : "FDA", text: c.text }));
        const { answer } = await ask(Sorted, prompts().medicines.text, `<disease>${JSON.stringify(names)}</disease>\nThe products follow as JSON between the markers.\n<products>\n${JSON.stringify(list)}\n</products>`, "low", `${names[0]}, ${batch.length} medicines`);
        out.push(...answer.medicines.filter((v) => batch.some((c) => c.id === v.id)));
      }
    }),
  );
  return out;
}

// ---------- used in practice, in development ----------

async function lookForCare(key: string, names: string[], meds: MedicineList, job: Job) {
  try {
    if (!aiConfigured()) throw new Said("The hub has no key for Claude, so other treatments are not looked for.");
    const today = new Date();
    today.setUTCHours(0, 0, 0, 0);
    if ((await db.diseaseOverview.count({ where: { careAt: { gte: today } } })) >= DISEASES_A_DAY) throw new Said("Today's limit of new overviews is reached. Other treatments are looked for tomorrow.");
    const say = (doing: string) => job.care && (job.care.doing = doing);
    const papers = await findPapers(names, treatmentSearches(names, today.getUTCFullYear()), 2, say);
    const care = await findTreatments({ client: claude(), ask, prompts: prompts(), names, papers, meds, say });
    const data = { care: JSON.parse(JSON.stringify(care)), careAt: new Date(), careVersion: careVersion(prompts()) };
    await db.diseaseOverview.upsert({ where: { key }, create: { key, ...data }, update: data });
    job.careFailed = undefined;
  } catch (e) {
    console.warn(`[overview] ${key}, treatments: ${e instanceof Error ? e.message.slice(0, 500) : e}`);
    job.careFailed = { at: Date.now(), message: e instanceof Said ? e.message : "Other treatments could not be looked for just now. Open the search again in a few minutes." };
  }
}

// ---------- how common it is ----------

/** `areas`: the countries, Europe and the world that were never looked for, or long ago. */
async function lookForFigures(key: string, names: string[], areas: string[], job: Job) {
  try {
    const today = new Date();
    today.setUTCHours(0, 0, 0, 0);
    if ((await db.diseaseOverview.count({ where: { figuresAt: { gte: today } } })) >= DISEASES_A_DAY) throw new Said("Today's limit of new overviews is reached. How common it is is looked for tomorrow.");
    const { figures: found, partly } = await findFigures({ names, areas, client: aiConfigured() ? claude() : null, ask, prompts: prompts(), say: (doing) => job.figures && (job.figures.doing = doing) });
    const version = figuresVersion(prompts());
    const row = await db.diseaseOverview.findUnique({ where: { key }, select: { figures: true, figuresVersion: true } });
    const kept = withFound(row?.figuresVersion === version ? (row.figures as unknown as StoredFigures | null) : null, areas, found, new Date(Date.now() - (partly ? FIGURES_AGE - DAY : 0)).toISOString());
    const data = { figures: JSON.parse(JSON.stringify(kept)), figuresAt: new Date(), figuresVersion: version };
    await db.diseaseOverview.upsert({ where: { key }, create: { key, ...data }, update: data });
    job.figuresFailed = undefined;
  } catch (e) {
    console.warn(`[overview] ${key}, figures: ${e instanceof Error ? e.message.slice(0, 500) : e}`);
    job.figuresFailed = { at: Date.now(), message: e instanceof Said ? e.message : "" };
  }
}

// ---------- the tests ----------

/** The e2e server's fictional papers, products and answers, through the same checks: no request leaves the server, nothing is stored. */
async function fixture(key: string, names: string[], countries: string[]): Promise<DiseaseOverviewAnswer> {
  const given = (JSON.parse(readFileSync(process.env.CTGOV_FIXTURE!, "utf8")) as { overview?: Record<string, { papers: SourceText[]; products: Product[]; trials: CareTrial[]; pages: Page[]; figureSources: FigureSource[] }> }).overview?.[key];
  const said = process.env.PROTOCOL_AI_FIXTURE
    ? (JSON.parse(readFileSync(process.env.PROTOCOL_AI_FIXTURE, "utf8")) as { diseaseOverview?: Record<string, { overview: RawOverview; doubtful: number[]; verdicts: (Omit<Verdict, "id"> & { brand: string })[]; care: RawCare; careVerdicts: CareVerdict[]; figures: RawFigure[]; doubtfulFigures: number[] }> }).diseaseOverview?.[key]
    : undefined;
  const line = (figures: CommonFigure[]): PartState<CommonFigures> => ({ state: "ready", data: forSearch({ areas: {}, figures: firstOfEach(figures) }, countries), at: "2026-12-01T09:00:00.000Z" });
  if (!given || !said) return { figures: line((await official(names, countries)).figures), text: { state: "none", message: "PubMed has no review or guideline with this name in its title, so no overview is written." }, medicines: { state: "none", message: "" } };
  const at = "2026-12-01T09:00:00.000Z";
  const checked = checkOverview(said.overview, given.papers, names);
  const text = checked && afterSecondReading(checked, given.papers, names, new Map(said.doubtful.map((n) => [n, ""])));
  const cands = candidates(given.products, names);
  const verdicts = cands.flatMap((c) => said.verdicts.filter((v) => v.brand === c.product.brand).map((v) => ({ ...v, id: c.id })));
  const list = medicineList(cands, verdicts, names, { eu: { read: at }, us: { read: at } });
  const care = withElsewhere(afterCareReading(checkCare(said.care, given, list, names, 3), given, said.careVerdicts, names), given.products);
  return {
    text: text ? { state: "ready", data: text, at } : { state: "failed", message: "too little of the overview passed the checks" },
    medicines: { state: "ready", data: list, at },
    care: { state: "ready", data: care, at },
    figures: line(said.figures.map((f) => checkFigure(f, new Map(given.figureSources.map((s) => [s.id, s])), names, [...countries, ...WIDE])).flatMap((f) => (typeof f === "string" ? [] : [f])).filter((_, n) => !said.doubtfulFigures.includes(n))),
  };
}
