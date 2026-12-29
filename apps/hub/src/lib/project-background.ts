import "server-only";
import { readFileSync } from "node:fs";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { loadBackgroundPrompts } from "@demo-hub/content";
import { z } from "zod";
import type { DiseaseOverviewAnswer } from "./disease-overview";
import { afterBackgroundReading, backgroundGiven, backgroundStatements, besideQueries, checkBackground, NEED_STATUS, RESEARCH_HEADINGS, type Background, type CommentGiven, type RawBackground } from "./project-background-model";
import { aiConfigured, MODEL } from "./protocol-ai";
import type { SearchSnapshot } from "./saved-search-model";
import { takeSnapshot } from "./search-snapshot";

/**
 * Writes the project background of a saved search (see `project-background-model.ts`): runs the searches beside the saved one,
 * has Claude write from all of it, checks every statement, and has Claude read it once more against the same data. The
 * customer's name and the comments are sent here (the user's request); nothing else of the hub is.
 */
const Point = z.object({ text: z.string(), names: z.array(z.string()) });
const Written = z.object({
  headline: Point,
  disease: z.array(Point),
  customer: z.array(Point),
  needs: z.array(z.object({ need: z.string(), quote: z.string(), status: z.enum(NEED_STATUS), found: z.array(Point), open: z.string() })),
  research: z.array(z.object({ heading: z.enum(RESEARCH_HEADINGS), points: z.array(Point) })),
  clarify: z.array(z.string()),
});
const Checked = z.object({ statements: z.array(z.object({ n: z.number().int(), start: z.string(), fix: z.string() })) });

let client: Anthropic | null = null;
async function ask<T extends z.ZodType>(schema: T, system: string, content: string, effort: "medium" | "high", what: string): Promise<{ answer: z.infer<T>; model: string }> {
  client ??= new Anthropic({ maxRetries: 2, timeout: 600_000 });
  const msg = await client.beta.messages
    .stream({ model: MODEL, max_tokens: 40_000, betas: ["server-side-fallback-2026-07-01"], fallbacks: "default", system, output_config: { effort, format: betaZodOutputFormat(schema) }, messages: [{ role: "user", content }] })
    .finalMessage();
  console.log(`[saved] ${what}: ${msg.usage.input_tokens} tokens in, ${msg.usage.output_tokens} out`);
  if (msg.stop_reason === "refusal" || msg.stop_reason === "max_tokens" || !msg.parsed_output) throw new Error(`Claude's answer could not be used (${msg.stop_reason})`);
  return { answer: msg.parsed_output as z.infer<T>, model: msg.model };
}

/** Kept of each list of a search run beside: enough for its dashboard. */
const BESIDE_ROWS = 300;
/** The searches run beside the saved one, one after the other; one that fails is said, never fatal. */
export async function besideSearches(query: string): Promise<{ snapshots: SearchSnapshot[]; not: string[] }> {
  const { queries, not } = besideQueries(query);
  const snapshots: SearchSnapshot[] = [];
  for (const q of queries)
    try {
      const s = await takeSnapshot(q);
      snapshots.push({ ...s, tables: s.tables.map((t) => ({ ...t, rows: t.rows.slice(0, BESIDE_ROWS), ...(t.geo ? { geo: t.geo.slice(0, BESIDE_ROWS) } : {}), ...(t.linked ? { linked: t.linked.map((l) => ({ ...l, rows: l.rows.slice(0, BESIDE_ROWS).map((x) => x.filter((i) => i < BESIDE_ROWS)) })) } : {}) })) });
    } catch (e) {
      console.warn(`[saved] search beside: ${e instanceof Error ? e.message.slice(0, 200) : e}`);
      not.push(q.startsWith("mode=rwd") ? "The real-world data sources could not be searched for this section." : "Trial registries and study papers could not be searched for this section.");
    }
  return { snapshots, not };
}

export async function writeBackground(o: { customer: string; comments: CommentGiven[]; overview: DiseaseOverviewAnswer | null; snapshot: SearchSnapshot; beside: { snapshots: SearchSnapshot[]; not: string[] } }): Promise<Background> {
  if (!aiConfigured() && !process.env.PROTOCOL_AI_FIXTURE) throw new Error("no key for Claude");
  const prompts = loadBackgroundPrompts();
  const results = [{ snapshot: o.snapshot, saved: true }, ...o.beside.snapshots.map((snapshot) => ({ snapshot, saved: false }))];
  const given = backgroundGiven({ customer: o.customer, comments: o.comments, overview: o.overview, results, notSearched: o.beside.not });
  const { answer, model, fixes } = process.env.PROTOCOL_AI_FIXTURE ? fixture(o) : { ...(await ask(Written, prompts.write.text, `<data>\n${given}\n</data>`, "high", "background")), fixes: null };
  const checked = checkBackground(answer, given, (t) => console.log(`[saved] background, left out: "${t.slice(0, 200)}"`));
  if (!checked) throw new Error("too little of the background passed the checks");
  const statements = backgroundStatements(checked);
  const second = fixes ?? (await ask(Checked, prompts.check.text, `<data>\n${given}\n</data>\n<statements>\n${JSON.stringify(statements)}\n</statements>`, "high", "background check")).answer.statements;
  for (const f of second) if (f.fix) console.log(`[saved] background, second reading: "${f.start.slice(0, 80)}" -> "${f.fix.slice(0, 160)}"`);
  const text = afterBackgroundReading(checked, given, second);
  if (!text) throw new Error("too little of the background passed the second reading");
  return {
    ...text,
    at: new Date().toISOString(),
    commentsUntil: o.comments.map((c) => c.at).sort().pop() ?? "",
    read: results.map(({ snapshot: s, saved }) => ({ where: s.where, at: s.at, saved, figures: s.figures, gaps: s.gaps, sources: s.sources })),
    notSearched: o.beside.not,
    model,
    promptVersion: `${prompts.write.version}.${prompts.check.version}`,
  };
}

/** The e2e server's canned, fictional answer, through the same checks: no request leaves the server. */
function fixture(o: { comments: CommentGiven[]; snapshot: SearchSnapshot; customer: string }): { answer: RawBackground; model: string; fixes: { n: number; start: string; fix: string }[] } {
  const said = (JSON.parse(readFileSync(process.env.PROTOCOL_AI_FIXTURE!, "utf8")) as { projectBackground: { text: RawBackground; fixes: { text: string; fix: string }[] } }).projectBackground;
  const first = o.snapshot.tables[0]?.rows[0]?.[0];
  const words: Record<string, string> = { TITLE: o.snapshot.title, CUSTOMER: o.customer, FIRST: typeof first === "object" ? first.t : String(first ?? ""), TOTAL: o.snapshot.figures[0]?.value.split(" ")[0] ?? "0", COMMENT: o.comments.at(-1)?.body ?? "" };
  const answer = JSON.parse(JSON.stringify(said.text).replace(/\{(TITLE|CUSTOMER|FIRST|TOTAL|COMMENT)\}/g, (_, k: string) => JSON.stringify(words[k]).slice(1, -1))) as RawBackground;
  const given = backgroundGiven({ customer: o.customer, comments: o.comments, overview: null, results: [{ snapshot: o.snapshot, saved: true }], notSearched: [] });
  const kept = checkBackground(answer, given);
  return { answer, model: "fixture", fixes: kept ? backgroundStatements(kept).map((s) => ({ n: s.n, start: s.text, fix: said.fixes.find((f) => f.text === s.text)?.fix ?? "" })) : [] };
}
