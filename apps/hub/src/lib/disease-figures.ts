import "server-only";
import type Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { asSentence, checkFigure, firstOfEach, fromOrphanet, fromStatistics, inWords, MEASURES, near, PERS, WIDE, type CommonFigure, type FigureSource, type RawFigure } from "./disease-figures-model";
import { runEpiSearch } from "./epi";
import { epiFile, getJson } from "./epi-fetch";
import { EPI_SOURCES, matchCondition } from "./epi-model";
import { EUTILS, inTurn, ncbiQuery } from "./ncbi";
import { parsePmcXml, reusable } from "./pmc-model";
import { MODEL } from "./protocol-ai";
import { parsePubmedXml, type PubmedRecord } from "./pubmed-model";
import { bareText, BLOCKED_SITES, siteOf } from "./treatments-model";
import type { Asker } from "./treatments";

/**
 * How common a disease is in some countries, for the disease overview: official statistics first, then Claude's own research. It
 * searches PubMed in its own words, reads the results of free articles, searches the web and opens pages (Anthropic's search tools:
 * the hub itself opens none), and reports figures; the hub checks each against its source (`checkFigure`) and a second reading judges
 * what the passage means. In the background, once per disease and country. Only the disease's names, the countries and public texts
 * are sent.
 */
const PAPER_SEARCHES = 6;
/** And these when something did not stand or a country has nothing yet. */
const MORE = 4;
const FOUND = 12;
const ARTICLES = 4;
const WEB_SEARCHES = 5;
const PAGES = 5;
/** Registers' pages begin with long menus: cut at 7,000, two lacked the number that stood further down. */
const PAGE_TOKENS = 14_000;
const TURNS = 16;
/** Of an abstract, and of an article's results. */
const LENGTH = 1800;
const RESULTS = 9000;

const Report = z.object({
  figures: z.array(z.object({ area: z.string(), measure: z.enum(MEASURES), value: z.string(), per: z.enum(PERS), people: z.string(), year: z.string(), who: z.string(), refs: z.array(z.object({ id: z.string(), quote: z.string() })) })),
});
const Judged = z.object({ entries: z.array(z.object({ n: z.number().int(), ok: z.boolean(), why: z.string() })) });
function toolSchema(): Anthropic.Beta.BetaTool.InputSchema {
  const { $schema: _, ...rest } = z.toJSONSchema(Report) as Record<string, unknown>;
  return rest as Anthropic.Beta.BetaTool.InputSchema;
}

export async function official(names: string[], countries: string[]): Promise<{ figures: CommonFigure[]; failed: boolean }> {
  const typed = names.find((n) => matchCondition(n, epiFile().conditions)) ?? names[0];
  const r = await runEpiSearch({ condition: typed, countries, sources: [...EPI_SOURCES] });
  const failed = [r.orpha, r.sources.who, r.sources.eurostat].some((s) => s.status === "failed");
  return { failed, figures: firstOfEach([...(r.orpha.disease ? fromOrphanet(r.orpha.rows, r.orpha.disease) : []), ...fromStatistics([...r.sources.who.figs, ...r.sources.eurostat.figs], r.condition?.covers ?? "")]) };
}

/** The papers of one PubMed search in Claude's words. */
async function papers(term: string): Promise<{ total: number; records: PubmedRecord[] }> {
  const common = ncbiQuery("pubmed");
  const found = await inTurn(() => getJson<{ esearchresult?: { count?: string; idlist?: string[] } }>("pubmed", `${EUTILS}/esearch.fcgi?${common}&retmode=json&sort=relevance&retmax=${FOUND}&term=${encodeURIComponent(`(${term}) AND hasabstract NOT retracted publication[pt]`)}`));
  const ids = (found.esearchresult?.idlist ?? []).filter((x) => /^\d+$/.test(x));
  const records = ids.length ? await inTurn(() => getJson<PubmedRecord[]>("pubmed", `${EUTILS}/efetch.fcgi?${common}&retmode=xml&id=${ids.join(",")}`, "application/xml", async (res) => parsePubmedXml(await res.text()), false)) : [];
  return { total: Number(found.esearchresult?.count ?? 0) || 0, records };
}

const sentBack = (kept: number, wrong: string[], without: string[]) =>
  [
    `${kept} of the figures stand and are kept.`,
    wrong.length ? `These do not:\n${wrong.map((w) => `- ${w}`).join("\n")}\nCorrect what can be corrected. Where a page does not show its number, a paper in PubMed often states the same one.` : "",
    without.length ? `Still without any figure: ${without.join(", ")}. Look once more for each, with other words, in the country's own language, and on the website of its register or health institute.` : "",
    `You have ${MORE} more PubMed searches. Then call \`report\` once more with the corrected and new figures only, without those that are kept; with an empty list when nothing good exists.`,
  ]
    .filter(Boolean)
    .join("\n");
type Judge = (figures: RawFigure[], sources: Map<string, FigureSource>) => Promise<{ good: CommonFigure[]; wrong: string[] }>;
/** Claude's research: what it reports is checked at once, and what did not stand goes back to it once, with the reason. */
async function research(client: Anthropic, prompt: string, names: string[], areas: string[], known: string[], judge: Judge, say: (doing: string) => void): Promise<CommonFigure[]> {
  const sources = new Map<string, FigureSource>();
  const articles = new Map<string, string>();
  const did = { papers: 0, articles: 0, web: 0, pages: 0 };
  const tell = () => say(`Claude is looking up how common it is (${sources.size - did.pages} ${sources.size - did.pages === 1 ? "paper" : "papers"}, ${did.pages} web ${did.pages === 1 ? "page" : "pages"} read)`);
  const run = async (name: string, input: unknown): Promise<string> => {
    try {
      if (name === "search_pubmed") {
        if (did.papers++ >= PAPER_SEARCHES + (first ? MORE : 0)) return "No more PubMed searches for now. Call `report` with what you have.";
        const { total, records } = await papers(String((input as { query?: unknown }).query ?? "").slice(0, 1500));
        const given = records.map((r) => {
          const text = r.abstract.map((p) => p.text).join(" ");
          sources.set(r.pmid, sources.get(r.pmid) ?? { id: r.pmid, name: r.journal, title: r.title, year: r.year, url: `https://pubmed.ncbi.nlm.nih.gov/${r.pmid}/`, text });
          if (r.pmcid) articles.set(r.pmid, r.pmcid);
          return { id: r.pmid, title: r.title, journal: r.journal, year: r.year, ...(r.pmcid ? { free_article: true } : {}), text: text.slice(0, LENGTH) };
        });
        return JSON.stringify({ found: total, papers: given });
      }
      const id = String((input as { id?: unknown }).id ?? "");
      const pmcid = articles.get(id);
      if (!pmcid) return "PubMed Central has no free article for this number.";
      if (did.articles++ >= ARTICLES) return "No more articles.";
      const [a] = await inTurn(() => getJson<ReturnType<typeof parsePmcXml>>("pmc", `${EUTILS}/efetch.fcgi?${ncbiQuery("pmc")}&retmode=xml&id=${pmcid}`, "application/xml", async (res) => parsePmcXml(await res.text()), false));
      if (!a || !reusable(a.licence) || !a.results.length) return "Its licence does not allow it to be read here, or it has no results section.";
      const text = a.results.join("\n").slice(0, RESULTS);
      sources.set(id, { ...sources.get(id)!, text: `${sources.get(id)!.text}\n\n${text}` });
      return JSON.stringify({ id, results: text });
    } catch (e) {
      console.warn(`[overview] ${names[0]}, ${name}: ${e instanceof Error ? e.message.slice(0, 200) : e}`);
      return "It did not answer. Go on with something else.";
    } finally {
      tell();
    }
  };
  const messages: Anthropic.Beta.BetaMessageParam[] = [{ role: "user", content: `<disease>${JSON.stringify(names)}</disease>\n<areas>${JSON.stringify(areas)}</areas>\n<today>${new Date().toISOString().slice(0, 10)}</today>\n<official>${JSON.stringify(known)}</official>` }];
  const used = { in: 0, written: 0, cached: 0, out: 0 };
  let asked = false;
  let first: CommonFigure[] | null = null;
  for (let turn = 0; turn < TURNS; turn++) {
    const stream = client.beta.messages.stream({
      model: MODEL,
      max_tokens: 24_000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      cache_control: { type: "ephemeral" },
      system: prompt,
      output_config: { effort: "medium" },
      tools: [
        { name: "search_pubmed", description: `Search PubMed in its own search language, for example: "multiple myeloma"[ti] AND (incidence[tiab] OR prevalence[tiab]) AND (Germany[tiab] OR German[tiab]). Gives the ${FOUND} most relevant papers with their abstracts.`, input_schema: { type: "object", properties: { query: { type: "string" } }, required: ["query"], additionalProperties: false }, strict: true },
        { name: "read_article", description: "The results section of a paper marked `free_article`, for a figure its abstract does not give.", input_schema: { type: "object", properties: { id: { type: "string", description: "The paper's PubMed number" } }, required: ["id"], additionalProperties: false }, strict: true },
        // Called directly: the pages come back whole, which the hub needs to check the quotes.
        { type: "web_search_20260318", name: "web_search", max_uses: WEB_SEARCHES, blocked_domains: BLOCKED_SITES, allowed_callers: ["direct"] },
        { type: "web_fetch_20260318", name: "web_fetch", max_uses: PAGES, blocked_domains: BLOCKED_SITES, max_content_tokens: PAGE_TOKENS, allowed_callers: ["direct"] },
        { name: "report", description: "Give the figures. Call it once, at the end.", input_schema: toolSchema(), strict: true },
      ],
      messages,
    });
    stream.on("contentBlock", (b) => {
      if (b.type === "web_search_tool_result") did.web++;
      if (b.type !== "web_fetch_tool_result" || b.content.type !== "web_fetch_result" || b.content.content.source.type !== "text") return;
      const { url, content: doc } = b.content;
      if (!siteOf(url)) return;
      if (!sources.has(url)) did.pages++;
      sources.set(url, { id: url, name: siteOf(url), title: doc.title ?? "", year: "", url, text: bareText(doc.source.type === "text" ? doc.source.data : ""), page: true });
      tell();
    });
    const msg = await stream.finalMessage();
    used.in += msg.usage.input_tokens;
    used.written += msg.usage.cache_creation_input_tokens ?? 0;
    used.cached += msg.usage.cache_read_input_tokens ?? 0;
    used.out += msg.usage.output_tokens;
    if (msg.stop_reason === "refusal" || msg.stop_reason === "max_tokens") throw new Error(`Claude's answer could not be used (${msg.stop_reason})`);
    const calls = msg.content.flatMap((b) => (b.type === "tool_use" ? [b] : []));
    const report = calls.find((b) => b.name === "report");
    if (report) {
      console.log(`[overview] ${names[0]}, how common: ${used.in} tokens in, ${used.written} new in the cache, ${used.cached} from it, ${used.out} out; ${did.papers} PubMed searches, ${did.articles} articles, ${did.web} web searches, ${did.pages} pages: ${[...sources.values()].filter((s) => s.page).map((s) => s.url).join(" ")}`);
      const { good, wrong } = await judge(Report.parse(report.input).figures, sources);
      const all = firstOfEach([...good, ...(first ?? [])]);
      const without = areas.filter((a) => !WIDE.includes(a) && !all.some((f) => f.area === a) && !known.some((k) => k.includes(a)));
      if (first || (!wrong.length && !without.length) || turn > TURNS - 4) return all;
      first = good;
      messages.push({ role: "assistant", content: msg.content as Anthropic.Beta.BetaContentBlockParam[] });
      messages.push({ role: "user", content: calls.map((c) => ({ type: "tool_result" as const, tool_use_id: c.id, content: c === report ? sentBack(good.length, wrong, without) : "Not run." })) });
      continue;
    }
    messages.push({ role: "assistant", content: msg.content as Anthropic.Beta.BetaContentBlockParam[] });
    if (calls.length) {
      // One after the other: PubMed allows few requests at a time.
      const results: Anthropic.Beta.BetaToolResultBlockParam[] = [];
      for (const c of calls) results.push({ type: "tool_result", tool_use_id: c.id, content: await run(c.name, c.input) });
      messages.push({ role: "user", content: turn >= TURNS - 3 ? [...results, { type: "text", text: "Call `report` now with what you have found." }] : results });
      continue;
    }
    if (msg.stop_reason === "pause_turn") continue;
    if (asked) break;
    asked = true;
    messages.push({ role: "user", content: "Call `report` now with what you have found." });
  }
  if (first) return first;
  throw new Error("Claude gave no report of how common it is");
}

/** The figures of some countries and wider areas: official ones first. No client: no key for Claude, official ones only. */
export async function findFigures(o: { names: string[]; areas: string[]; client: Anthropic | null; ask: Asker; prompts: { figures: { text: string }; figuresCheck: { text: string } }; say: (doing: string) => void }): Promise<{ figures: CommonFigure[]; /** Something did not answer: asked again soon. */ partly: boolean }> {
  const { names, areas, say } = o;
  const countries = areas.filter((a) => !WIDE.includes(a));
  say("Reading official statistics on how common it is");
  const { figures: stated, failed } = await official(names, countries);
  if (!o.client) return { figures: stated, partly: true };
  say("Claude is looking up how common it is");
  const known = inWords({ figures: stated, none: [], left: 0 });
  const judge: Judge = async (raw, sources) => {
    const wrong: string[] = [];
    const stands = raw.flatMap((f) => {
      const r = checkFigure(f, sources, names, areas);
      if (typeof r !== "string") return [r];
      const src = sources.get(f.refs[0]?.id ?? "");
      const there = /passage/.test(r) && src ? near(src.text, f.value) : "";
      wrong.push(`${f.area}, ${f.measure}, ${f.value} ${f.per}, ${f.refs[0]?.id ?? "no source"}: ${r}.${there ? ` The source says: "${there}"` : /passage/.test(r) && src?.page ? " The number is not in the part of the page that was opened; what a search result showed is no source." : ""}`);
      if (/passage/.test(r) && !there && src) console.log(`[overview] ${names[0]}: ${src.id} was read with ${src.text.length} characters, ending "${src.text.slice(-120)}"`);
      return [];
    });
    if (!stands.length) return { good: [], wrong };
    say("Checking every figure against its source");
    const list = stands.map((f, n) => ({ n, statement: asSentence(f, names[0]), passages: [{ source: `${sources.get(f.source.id!)!.title} (${[f.source.name, f.source.year].filter(Boolean).join(", ")})`, text: f.source.said }] }));
    const { answer } = await o.ask(Judged, o.prompts.figuresCheck.text, `<disease>${JSON.stringify(names)}</disease>\nThe entries follow as JSON between the markers.\n<entries>\n${JSON.stringify(list)}\n</entries>`, "medium", `${names[0]}, figures checked`);
    const read = new Map(answer.entries.map((e) => [e.n, e]));
    for (const [n, e] of list.entries()) if (!read.get(n)?.ok) wrong.push(`${e.statement} (${stands[n].source.id}) A second reader of your passages says no: ${read.get(n)?.why || "not answered"}`);
    for (const w of wrong) console.log(`[overview] ${names[0]}, figure sent back: ${w}`);
    return { good: stands.filter((_, n) => read.get(n)?.ok), wrong };
  };
  const good = await research(o.client, o.prompts.figures.text, names, areas, known, judge, say);
  // A figure evened out for age does not say how many people have it: what was counted in the country goes before it.
  const all = firstOfEach([...stated.filter((f) => !f.standardised), ...good, ...stated.filter((f) => f.standardised)]);
  console.log(`[overview] ${names[0]}, how common, for ${areas.join(", ")}: ${inWords({ figures: all, none: [], left: 0 }).join(" ") || "nothing found"}`);
  return { figures: all, partly: failed };
}
