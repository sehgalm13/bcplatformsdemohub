import "server-only";
import type Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import type { MedicineList, SourceText } from "./disease-overview-model";
import { productsOf } from "./approved-medicines";
import { isShortForm } from "./disease-names";
import { getJson } from "./epi-fetch";
import { MODEL } from "./protocol-ai";
import { afterCareReading, BLOCKED_SITES, careEntries, careStart, careTrial, checkCare, PRACTICE_KINDS, TRIAL_FIELDS, trialsToRead, trialText, withElsewhere, type Care, type CareTrial, type Found, type Page, type RawCare } from "./treatments-model";

/**
 * The treatments of a disease beyond the approved medicines (see `treatments-model.ts`): Claude reads papers and the trials
 * ClinicalTrials.gov lists, then searches the web and opens pages with Anthropic's own search tools, and reports rows whose every
 * fact quotes one of them. The search runs at Anthropic: the hub itself opens no page. Only the disease's names and public texts are sent.
 */

const SEARCHES = 8;
const PAGES = 9;
/** Of each page; its text comes back with the answer, so the hub can check the quotes in it. */
const PAGE_TOKENS = 9_000;
const TURNS = 6;

const Fact = z.object({ text: z.string(), refs: z.array(z.object({ id: z.string(), quote: z.string() })), medicines: z.array(z.string()) });
const Report = z.object({
  specific: z.array(Fact),
  practice: z.array(z.object({ setting: z.string(), treatment: z.string(), kind: z.enum(PRACTICE_KINDS), on_list: z.array(z.string()), facts: z.array(Fact) })),
  pipeline: z.array(z.object({ name: z.string(), brand: z.string(), company: z.string(), what: z.string(), trials: z.array(z.string()), facts: z.array(Fact), stopped: z.boolean() })),
});
export const CareChecked = z.object({ rows: z.array(z.object({ n: z.number().int(), start: z.string(), label: z.boolean(), fixes: z.array(z.string()) })) });

const API = "https://clinicaltrials.gov/api/v2/studies";
/** Trials of medicines for the disease: the running ones of phase 2 and 3 (else any phase), and those stopped in the last years. */
export async function trialsFor(names: string[]): Promise<CareTrial[]> {
  const full = names.filter((n) => !isShortForm(n));
  const cond = (full.length ? full : names).map((n) => `"${n.replace(/["\\]/g, " ").trim()}"`).join(" OR ");
  const since = new Date().getUTCFullYear() - 5;
  const list = async (advanced: string, status: string, size: number) => {
    const p = new URLSearchParams({ "query.cond": cond, "filter.advanced": `AREA[StudyType]INTERVENTIONAL AND AREA[InterventionType](DRUG OR BIOLOGICAL OR GENETIC)${advanced}`, "filter.overallStatus": status, fields: TRIAL_FIELDS, pageSize: String(size) });
    const r = await getJson<{ studies?: unknown[] }>("ctgov", `${API}?${p}`, "application/json", undefined, false);
    return (r.studies ?? []).flatMap((s) => careTrial(s, names) ?? []);
  };
  const running = "RECRUITING,NOT_YET_RECRUITING,ENROLLING_BY_INVITATION,ACTIVE_NOT_RECRUITING";
  const [late, middle, stopped] = await Promise.all([
    list(" AND AREA[Phase]PHASE3", running, 100),
    list(" AND AREA[Phase](PHASE2 OR PHASE1)", running, 60),
    list(` AND AREA[LastUpdatePostDate]RANGE[${since}-01-01,MAX]`, "TERMINATED,WITHDRAWN,SUSPENDED", 40),
  ]);
  const seen = new Set<string>();
  return trialsToRead([...late, ...middle, ...stopped].filter((t) => !seen.has(t.id) && !!seen.add(t.id)));
}

/** A strict tool's schema: no `$schema`, no extra fields. */
function toolSchema(): Anthropic.Beta.BetaTool.InputSchema {
  const { $schema: _, ...rest } = z.toJSONSchema(Report) as Record<string, unknown>;
  return rest as Anthropic.Beta.BetaTool.InputSchema;
}

async function research(client: Anthropic, prompt: string, names: string[], papers: SourceText[], trials: CareTrial[], meds: MedicineList, say: (doing: string) => void): Promise<{ raw: RawCare; pages: Page[]; searches: number }> {
  const given = {
    approved: meds.treats.map((m) => ({ name: m.name, brands: [...(m.eu?.brands ?? []), ...(m.us?.brands ?? [])].map((b) => b.name).slice(0, 6), kind: m.kind, eu: !!m.eu && !m.eu.related, us: !!m.us && !m.us.related })),
    papers: papers.map(({ id, title, journal, year, kind, text }) => ({ id, title, journal, year, kind, text })),
    trials: trials.map((t) => ({ id: t.id, text: trialText(t) })),
  };
  const messages: Anthropic.Beta.BetaMessageParam[] = [{ role: "user", content: `<disease>${JSON.stringify(names)}</disease>\n<today>${new Date().toISOString().slice(0, 10)}</today>\nWhat is known already follows as JSON between the markers.\n<given>\n${JSON.stringify(given)}\n</given>` }];
  const pages = new Map<string, Page>();
  const now = new Date().toISOString();
  let searches = 0;
  let asked = false;
  let used = { in: 0, written: 0, cached: 0, out: 0 };
  for (let turn = 0; turn < TURNS; turn++) {
    const stream = client.beta.messages.stream({
      model: MODEL,
      max_tokens: 48_000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      cache_control: { type: "ephemeral" },
      system: prompt,
      output_config: { effort: "medium" },
      tools: [
        // Called directly, not through code: the pages then come back whole, which the hub needs to check the quotes.
        { type: "web_search_20260318", name: "web_search", max_uses: SEARCHES, blocked_domains: BLOCKED_SITES, allowed_callers: ["direct"] },
        { type: "web_fetch_20260318", name: "web_fetch", max_uses: PAGES, blocked_domains: BLOCKED_SITES, max_content_tokens: PAGE_TOKENS, allowed_callers: ["direct"] },
        { name: "report", description: "Give the finished rows. Call it once, after the reading.", input_schema: toolSchema(), strict: true },
      ],
      messages,
    });
    stream.on("contentBlock", (b) => {
      if (b.type === "web_search_tool_result") searches++;
      if (b.type === "web_fetch_tool_result" && b.content.type === "web_fetch_result") {
        const doc = b.content.content;
        if (doc.source.type === "text") pages.set(b.content.url, { url: b.content.url, title: doc.title ?? "", text: doc.source.data, read: b.content.retrieved_at ?? now });
      } else if (b.type === "web_fetch_tool_result" && b.content.type === "web_fetch_tool_result_error") console.log(`[overview] ${names[0]}, a page could not be opened: ${b.content.error_code}`);
      if (searches || pages.size) say(`Claude is searching the web for treatments (${searches} ${searches === 1 ? "search" : "searches"}, ${pages.size} ${pages.size === 1 ? "page" : "pages"} read)`);
    });
    const msg = await stream.finalMessage();
    used = { in: used.in + msg.usage.input_tokens, written: used.written + (msg.usage.cache_creation_input_tokens ?? 0), cached: used.cached + (msg.usage.cache_read_input_tokens ?? 0), out: used.out + msg.usage.output_tokens };
    if (msg.stop_reason === "refusal" || msg.stop_reason === "max_tokens") throw new Error(`Claude's answer could not be used (${msg.stop_reason})`);
    const call = msg.content.find((b) => b.type === "tool_use" && b.name === "report");
    if (call?.type === "tool_use") {
      console.log(`[overview] ${names[0]}, treatments: ${used.in} tokens in, ${used.written} new in the cache, ${used.cached} from it, ${used.out} out, ${searches} searches, ${pages.size} pages: ${[...pages.keys()].join(" ")}`);
      return { raw: Report.parse(call.input), pages: [...pages.values()], searches };
    }
    messages.push({ role: "assistant", content: msg.content as Anthropic.Beta.BetaContentBlockParam[] });
    // Paused by the server: sent back as it is, and it goes on.
    if (msg.stop_reason === "pause_turn") continue;
    if (asked) break;
    asked = true;
    messages.push({ role: "user", content: "Call `report` now with what you have read." });
  }
  throw new Error("Claude gave no report of the treatments");
}

export type Asker = <T extends z.ZodType>(schema: T, system: string, content: string, effort: "low" | "medium" | "high", what: string) => Promise<{ answer: z.infer<T>; model: string }>;

export async function findTreatments(o: { client: Anthropic; ask: Asker; prompts: Record<"treatments" | "treatmentsCheck", { text: string }>; names: string[]; papers: SourceText[]; meds: MedicineList; say: (doing: string) => void }): Promise<Care> {
  const { names, papers, meds, say } = o;
  say("Reading the trials on ClinicalTrials.gov");
  const trials = await trialsFor(names);
  say("Claude is searching the web for treatments");
  const { raw, pages, searches } = await research(o.client, o.prompts.treatments.text, names, papers, trials, meds, say);
  const found: Found = { papers, trials, pages };
  const checked = checkCare(raw, found, meds, names, searches, (text, why) => console.log(`[overview] ${names[0]}, treatments, left out: "${text.slice(0, 160)}" (${why})`));
  const entries = careEntries(checked);
  let care = checked;
  if (entries.length) {
    say("Checking every treatment against its sources");
    const { answer } = await o.ask(CareChecked, o.prompts.treatmentsCheck.text, `<disease>${JSON.stringify(names)}</disease>\nThe rows follow as JSON between the markers.\n<rows>\n${JSON.stringify(entries.map((e) => ({ ...e, start: careStart(e) })))}\n</rows>`, "medium", `${names[0]}, treatments check`);
    for (const v of answer.rows) if (!v.label || v.fixes.some(Boolean)) console.log(`[overview] ${names[0]}, treatments, second reading: ${v.label ? "" : "label not shown, "}"${v.start.slice(0, 60)}" ${JSON.stringify(v.fixes).slice(0, 400)}`);
    care = afterCareReading(checked, found, answer.rows, names);
  }
  console.log(`[overview] ${names[0]}: ${care.practice.length} treatments in practice, ${care.pipeline.length} in development, ${care.sources.length} sources, ${care.dropped} left out`);
  return withElsewhere(care, await productsOf(care.pipeline.map((p) => p.name)));
}
