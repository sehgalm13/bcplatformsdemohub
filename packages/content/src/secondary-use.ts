/**
 * EHDS Secondary use (roadmap offering): content schema, loader, cross-checks and the workflow
 * timeline (pure). Content lives in content/ehds/secondary-use.yaml.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { parse } from "yaml";
import { z } from "zod";
import type { EhdsRegulation } from "./ehds";
import type { Issue } from "./lint";

const id = z.string().regex(/^[a-z0-9-]+$/);
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const titleText = z.object({ title: z.string().min(1), text: z.string().min(1) }).strict();
const text = z.string().min(1);
const refs = z.array(id).default([]);
const point = z.string().regex(/^[a-q]$/);

export const SU_ROLES = ["hospital", "hdab", "researcher"] as const;
export type SuRole = (typeof SU_ROLES)[number];

export const SecondaryUseSchema = z
  .object({
    offering: z
      .object({
        status: z.literal("roadmap"),
        summary: text,
        in_brief: z.array(titleText).length(3),
        roles: z.array(z.object({ id: z.enum(SU_ROLES), name: text, text, refs: z.array(id).min(1) }).strict()).length(3),
        not_shown: z.array(text).min(1),
        bc_statement: id,
      })
      .strict(),
    timeline: z.array(z.object({ date: isoDate, title: text, text, refs: z.array(id).min(1) }).strict()).min(1),
    workflow: z
      .array(
        z
          .object({
            id,
            title: text,
            who: z.array(z.enum(SU_ROLES)).min(1),
            hospital: text,
            researcher: text,
            limit: z.object({ months: z.number().int().positive(), extend: z.number().int().min(0), ref: id, from: text }).strict().optional(),
            refs: z.array(id).min(1),
          })
          .strict(),
      )
      .length(8),
    workflow_note: z.object({ text, refs: z.array(id).min(1) }).strict(),
    needs: z
      .array(z.object({ step: id, questions: z.array(z.object({ q: text, refs: z.array(id).min(1) }).strict()).min(1) }).strict())
      .min(1),
    needs_note: text,
    enablement: z
      .array(
        z
          .object({
            id,
            title: text,
            text,
            activities: z.array(text).min(1),
            deliverables: z.array(text).min(1),
            roles: z.object({ bc: text, client: text }).strict(),
            done_when: text,
          })
          .strict(),
      )
      .min(1),
    product: z
      .object({
        today: z.array(z.object({ name: text, source: z.literal("unify").optional(), text: text.optional() }).strict()).min(1),
        planned: z.array(titleText).min(1),
      })
      .strict(),
    catalogue: z
      .object({
        hospital: z.string().regex(/\(fictional\)$/),
        countries: z.array(z.string().regex(/^[A-Z]{2}$/)).min(1),
        datasets: z
          .array(
            z
              .object({
                id,
                name: text,
                indications: z.array(id).min(1),
                categories: z.array(point).min(1),
                sources: z.array(text).min(1),
                model: text,
                mapped: z.boolean(),
                data_types: z.array(z.enum(["diagnoses", "stage", "medications", "labs", "genomics", "imaging"])).min(1),
                mortality_link: z.boolean(),
                conditions: text,
                declared: z.object({ refresh: text, provision: text }).strict(),
              })
              .strict(),
          )
          .min(1),
        not_described: z.array(z.object({ name: text, category: point }).strict()).default([]),
        label: z.array(z.object({ point: z.enum(["a", "b", "c", "d", "e", "f"]), name: text, how: text }).strict()).length(6),
        flag_below: z.number().gt(0).lt(1),
      })
      .strict(),
    request: z
      .object({
        researcher: z.string().regex(/\(fictional\)$/),
        dataset: id,
        indication: id,
        title: text,
        received: isoDate,
        processing_months: z.number().int().positive(),
        purpose: z.object({ point, ref: id }).strict(),
        application: z.array(z.object({ point, label: text, text }).strict()).length(11),
        permit_checks: z.array(z.object({ point, text }).strict()).length(8),
        variables: z.object({ requested: z.array(text).min(1), left_out: z.array(text).min(1) }).strict(),
        opt_out_scenario: z.number().min(0).lt(0.5),
        statistics: z
          .object({
            title: text,
            text,
            variables: z.array(text).min(1),
            refs: z.array(id).min(1),
            steps: z.record(
              id,
              z.object({ title: text.optional(), who: z.array(z.enum(SU_ROLES)).min(1).optional(), hospital: text, researcher: text, refs: z.array(id).min(1) }).strict(),
            ),
          })
          .strict(),
        people: z.array(z.object({ role: text, account: z.string().regex(/^user-\d{2}$/) }).strict()).min(1),
        outputs: z
          .array(z.object({ id: z.enum(["survival", "counts", "listing"]), title: text, decision: z.enum(["release", "refuse"]), reason: text }).strict())
          .length(3),
        publication: z.object({ acknowledgement: text }).strict(),
        notes: z.record(id, z.object({ say: text, point: z.array(text).min(1) }).strict()),
      })
      .strict(),
    opt_out: z
      .object({
        rates: z.array(z.number().min(0).max(0.5)).min(2),
        default_rate: z.number().min(0).max(0.5),
        patterns: z
          .array(
            z
              .object({
                id,
                name: text,
                text,
                multipliers: z.object({ "under-50": z.number().positive(), "50-64": z.number().positive(), "65-79": z.number().positive(), "80-plus": z.number().positive() }).strict(),
              })
              .strict(),
          )
          .min(1),
        shift_note: z.number().positive(),
        rules: z.array(z.object({ title: text, text, refs: z.array(id).min(1) }).strict()).min(1),
        timing: z
          .object({
            person: text,
            events: z.array(z.object({ date: isoDate, text, included: z.boolean().nullable() }).strict()).min(2),
            note: text,
          })
          .strict(),
        assumptions: z.array(z.object({ text, refs }).strict()).min(1),
        notes: z.object({ hospital: z.object({ say: text, point: z.array(text).min(1) }).strict(), researcher: z.object({ say: text, point: z.array(text).min(1) }).strict() }).strict(),
      })
      .strict(),
    faq: z.array(z.object({ q: text, a: text, refs }).strict()).default([]),
    glossary: z
      .array(
        z
          .object({ term: text, match: z.array(text).min(1), ref: id.optional(), quote: text.optional(), text: text.optional() })
          .strict()
          .refine((g) => !!g.quote !== !!g.text, "a term has either a verbatim quote or plain text")
          .refine((g) => !g.quote || !!g.ref, "a quote needs its excerpt ref"),
      )
      .default([]),
  })
  .strict();

export type SecondaryUseContent = z.infer<typeof SecondaryUseSchema>;
export type SuWorkflowStep = SecondaryUseContent["workflow"][number];

export const loadSecondaryUse = (root: string): SecondaryUseContent =>
  SecondaryUseSchema.parse(parse(readFileSync(path.join(root, "content", "ehds", "secondary-use.yaml"), "utf8")));

/** Cross-file checks: every citation resolves, quotes are verbatim, the workflow and catalogue are consistent. */
export function checkSecondaryUse(c: SecondaryUseContent, regulation: EhdsRegulation, statementIds: string[], indications: string[], countries: string[]): Issue[] {
  const issues: Issue[] = [];
  const file = "content/ehds/secondary-use.yaml";
  const err = (message: string) => issues.push({ level: "error", rule: "secondary-use", message, file });
  const excerpt = new Set(regulation.excerpts.map((e) => e.id));
  const cite = (where: string, ids: string[]) => {
    for (const r of ids) if (!excerpt.has(r)) err(`${where}: unknown excerpt ${r}`);
  };
  const dup = (list: string[]) => list.filter((x, i) => list.indexOf(x) !== i);

  for (const r of c.offering.roles) cite(`Role ${r.id}`, r.refs);
  if (!statementIds.includes(c.offering.bc_statement)) err(`offering.bc_statement: unknown BC statement ${c.offering.bc_statement}`);
  for (const t of c.timeline) cite(`Timeline ${t.date}`, t.refs);
  for (const d of dup(c.workflow.map((s) => s.id))) err(`Duplicate workflow step ${d}`);
  for (const s of c.workflow) {
    cite(`Step ${s.id}`, s.refs);
    if (s.limit) cite(`Step ${s.id} limit`, [s.limit.ref]);
  }
  cite("workflow_note", c.workflow_note.refs);
  for (const n of c.needs) {
    const st = c.workflow.find((s) => s.id === n.step);
    if (!st) err(`needs: unknown step ${n.step}`);
    else if (!st.who.includes("hospital")) err(`needs: the hospital does not act at step ${n.step}`);
    for (const q of n.questions) cite(`needs ${n.step}`, q.refs);
  }
  for (const d of dup(c.enablement.map((p) => p.id))) err(`Duplicate enablement phase ${d}`);
  if (c.catalogue.label.map((l) => l.point).join("") !== "abcdef") err("catalogue.label must list Article 78(3) points a to f in order");
  const known = new Set(indications);
  for (const d of c.catalogue.datasets) for (const i of d.indications) if (!known.has(i)) err(`Dataset ${d.id}: unknown indication ${i}`);
  for (const d of dup(c.catalogue.datasets.flatMap((x) => x.indications))) err(`Indication ${d} is in two datasets`);
  for (const cc of c.catalogue.countries) if (!countries.includes(cc)) err(`catalogue.countries: ${cc} is not in the synthetic extract`);
  const ds = c.catalogue.datasets.find((d) => d.id === c.request.dataset);
  if (!ds) err(`request.dataset: unknown dataset ${c.request.dataset}`);
  else if (!ds.indications.includes(c.request.indication)) err(`request.indication ${c.request.indication} is not in dataset ${ds.id}`);
  cite("request.purpose", [c.request.purpose.ref]);
  cite("request.statistics", c.request.statistics.refs);
  for (const [k, v] of Object.entries(c.request.statistics.steps)) {
    if (!c.workflow.some((s) => s.id === k)) err(`request.statistics.steps: unknown step ${k}`);
    cite(`Statistics step ${k}`, v.refs);
  }
  if (c.request.application.map((a) => a.point).join("") !== "abcdefghijk") err("request.application must follow Article 67(2), points a to k");
  if (c.request.permit_checks.map((a) => a.point).join("") !== "abcdefgh") err("request.permit_checks must follow Article 68(1), points a to h");
  for (const s of c.workflow) if (!c.request.notes[s.id]) err(`request.notes: no presenter notes for step ${s.id}`);
  for (const k of Object.keys(c.request.notes)) if (!c.workflow.some((s) => s.id === k)) err(`request.notes: unknown step ${k}`);
  if (c.request.received < "2029-03-26") err("request.received must be after the secondary-use chapter applies (26 March 2029)");
  const oo = c.opt_out;
  if (!oo.rates.includes(oo.default_rate)) err("opt_out.default_rate must be one of opt_out.rates");
  if (oo.default_rate !== c.request.opt_out_scenario) err("opt_out.default_rate must equal request.opt_out_scenario, so the tool and the walkthrough agree");
  if (oo.patterns[0]?.id !== "even" || Object.values(oo.patterns[0].multipliers).some((m) => m !== 1)) err("opt_out.patterns must start with an even pattern (all multipliers 1)");
  for (const r of oo.rules) cite(`opt_out rule "${r.title}"`, r.refs);
  for (const a of oo.assumptions) cite("opt_out assumption", a.refs);
  if (oo.timing.events.some((e, i, a) => i > 0 && e.date < a[i - 1].date)) err("opt_out.timing.events must be in date order");
  for (const f of c.faq) cite(`FAQ "${f.q}"`, f.refs);
  const norm = (t: string) => t.replace(/\s+/g, " ").trim();
  for (const g of c.glossary) {
    if (g.ref) cite(`Glossary ${g.term}`, [g.ref]);
    const ex = regulation.excerpts.find((e) => e.id === g.ref);
    if (g.quote && ex && !norm(ex.text).includes(norm(g.quote))) err(`Glossary ${g.term}: the quote is not verbatim from ${g.ref}`);
  }
  for (const d of dup(c.glossary.flatMap((g) => g.match.map((m) => m.toLowerCase())))) err(`Glossary: "${d}" is matched by two terms`);
  return issues;
}

// ---------- the workflow timeline (pure) ----------

export const addMonths = (iso: string, months: number) => {
  const [y, m, d] = iso.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1 + months, 1));
  const last = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 0)).getUTCDate();
  return new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), Math.min(d, last))).toISOString().slice(0, 10);
};

export interface TimelineStep {
  id: string;
  title: string;
  /** The latest date the cited text allows, if every earlier step also took its full time. */
  latest: string | null;
  /** The same, where the cited text allows an extension. */
  latestExtended: string | null;
  ref: string | null;
  from: string | null;
}

/**
 * Latest dates for each step, from the legal maxima only (no estimated durations): starting from
 * a complete application, each limit counts from the previous step's latest date. The processing
 * period is the one the researcher asked for. Statistics-only route: assessment within three
 * months, the response within a further three, publication within 18 months of the response.
 */
export function workflowTimeline(c: SecondaryUseContent, route: "permit" | "statistics"): TimelineStep[] {
  const start = c.request.received;
  if (route === "statistics") {
    const assessed = addMonths(start, 3);
    const answered = addMonths(assessed, 3);
    return [
      { id: "ask", title: "Data request received", latest: start, latestExtended: null, ref: "ehds-a69-1", from: null },
      { id: "decide", title: "Request assessed", latest: assessed, latestExtended: null, ref: "ehds-a69-4", from: "receipt of the request" },
      { id: "answer", title: "Anonymised statistics provided", latest: answered, latestExtended: null, ref: "ehds-a69-4", from: "the assessment" },
      { id: "publish", title: "Results published", latest: addMonths(answered, 18), latestExtended: null, ref: "ehds-a61-4", from: "receiving the response" },
    ];
  }
  const out: TimelineStep[] = [{ id: "ask", title: "Complete application received", latest: start, latestExtended: null, ref: "ehds-a67-2", from: null }];
  let at = start;
  let atExt = start;
  for (const s of c.workflow.filter((x) => x.limit)) {
    const l = s.limit!;
    const next = addMonths(at, l.months);
    const nextExt = addMonths(atExt, l.months + l.extend);
    if (s.id === "publish") {
      // Processing runs for the period the researcher asked for before publication counts.
      const end = addMonths(at, c.request.processing_months);
      const endExt = addMonths(atExt, c.request.processing_months);
      out.push({ id: "processing", title: "Processing ends", latest: end, latestExtended: endExt === end ? null : endExt, ref: "ehds-a67-2", from: "access to the data" });
      out.push({ id: s.id, title: s.title, latest: addMonths(end, l.months), latestExtended: endExt === end ? null : addMonths(endExt, l.months), ref: l.ref, from: l.from });
      continue;
    }
    out.push({ id: s.id, title: s.title, latest: next, latestExtended: nextExt === next ? null : nextExt, ref: l.ref, from: l.from });
    at = next;
    atExt = nextExt;
  }
  return out;
}
