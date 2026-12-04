/**
 * "New storyline" requests: the standard intake form presenters fill in the hub.
 * A request turns into (1) a storyline skeleton that already meets the demo principles
 * and (2) a Markdown brief for /new-storyline, which fills in slide text and scripts.
 */
import { stringify } from "yaml";
import { z } from "zod";
import { storylineQuery } from "./preset";
import { PERSONAS, PERSONA_EYEBROW, type Storyline } from "./schemas";
import { biomarkerResult, type SyntheticConfig } from "./synthetic";

const text = (min = 1) => z.string().trim().min(min);

export const REQUEST_STATUSES = ["draft", "submitted", "in_progress", "done", "declined"] as const;
export type RequestStatus = (typeof REQUEST_STATUSES)[number];

export const StorylineRequestSchema = z
  .object({
    meeting: z
      .object({
        title: text(5).describe("Working title for the storyline"),
        prospect: text(2),
        fictional: z.boolean().default(false).describe("A practice or example prospect, not a real one"),
        kind: z.enum(["flagship", "offering", "supply-side"]),
        duration_minutes: z.number().int().min(20).max(120),
        meeting_date: z.string().optional(),
      })
      .strict(),
    situation: text(40).describe("Three to five sentences, in the prospect's words"),
    priorities: z.array(text(3)).min(2).max(5).describe("In the prospect's order"),
    buying_group: z.array(z.enum(PERSONAS)).min(1).max(5).describe("In order of their priority; one proof slide each"),
    decision_maker: z.string().default(""),
    question: z
      .object({
        indication: text(),
        countries: z.array(z.string()).min(1),
        min_age: z.number().int().min(0).max(120).default(18),
        max_age: z.number().int().min(0).max(120).default(120),
        stages: z.array(z.string()).default([]),
        subtypes: z.array(z.string()).default([]),
        biomarkers: z.array(z.object({ id: z.string(), status: z.enum(["tested", "positive", "negative"]) }).strict()).default([]),
        treatment: z.string().optional(),
        data_types: z.array(z.string()).default([]),
        min_follow_up: z.number().min(0).max(240).default(0),
        survival_by: z.string().default("treatment"),
      })
      .strict(),
    // No longer on the form (kept so earlier requests still open). Limits and claims are handled
    // when the storyline is built: the limits slide has defaults, and claims:check flags figures.
    sensitivities: z.string().default(""),
    procurement_route: z.string().default(""),
    known_limits: z.array(z.object({ title: text(), text: text() }).strict()).max(3).default([]),
    next_step: z
      .object({
        description: text(5),
        owners: z.array(text(2)).min(1),
        date: text(),
      })
      .strict(),
    claims_needed: z
      .array(z.object({ statement: text(), source: z.string().default(""), owner: z.string().default("") }).strict())
      .default([]),
    open_questions: z.array(text(3)).default([]),
  })
  .strict();

export type StorylineRequest = z.output<typeof StorylineRequestSchema>;
export type StorylineRequestInput = z.input<typeof StorylineRequestSchema>;

/** Choices must exist in the synthetic data, so the simulator and slides can show them. */
export function checkRequestChoices(req: StorylineRequest, cfg: SyntheticConfig): string[] {
  const problems: string[] = [];
  const q = req.question;
  const ind = cfg.indications.find((i) => i.id === q.indication);
  if (!ind) return [`Indication "${q.indication}" is not in the synthetic data. Ask for it with /synthetic-cohort first.`];
  for (const c of q.countries)
    if (!cfg.countries.some((x) => x.code === c)) problems.push(`Country "${c}" is not in the synthetic data.`);
  if (q.min_age > q.max_age) problems.push("Minimum age is above maximum age.");
  for (const s of q.stages) if (!ind.stages || !(s in ind.stages)) problems.push(`Stage "${s}" is not available for ${ind.name}.`);
  for (const s of q.subtypes)
    if (!ind.subtypes || !(s in ind.subtypes.values)) problems.push(`"${s}" is not available for ${ind.name}.`);
  for (const b of q.biomarkers)
    if (!ind.biomarkers.some((x) => x.id === b.id)) problems.push(`Biomarker "${b.id}" is not available for ${ind.name}.`);
  if (q.treatment && !ind.treatments.some((t) => t.id === q.treatment))
    problems.push(`Treatment "${q.treatment}" is not available for ${ind.name}.`);
  for (const d of q.data_types) if (!cfg.data_types.some((x) => x.id === d)) problems.push(`Data type "${d}" is unknown.`);
  if (q.survival_by.startsWith("biomarker:") && !ind.biomarkers.some((b) => `biomarker:${b.id}` === q.survival_by))
    problems.push("Survival comparison uses an unknown biomarker.");
  const supply = req.buying_group.filter((p) => p.startsWith("partner-")).length;
  if (req.meeting.kind === "supply-side" && supply !== req.buying_group.length)
    problems.push("A supply-side storyline uses the partner-side personas only.");
  if (req.meeting.kind !== "supply-side" && supply > 0)
    problems.push("Partner-side personas belong to supply-side storylines.");
  return problems;
}

export function slugify(s: string): string {
  return s
    .toLowerCase()
    .replace(/\(fictional\)/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48)
    .replace(/-+$/g, "");
}

/** Plain-language prompt built from the criteria, as a starting point for the funnel slide. */
export function questionInWords(req: StorylineRequest, cfg: SyntheticConfig): string {
  const q = req.question;
  const ind = cfg.indications.find((i) => i.id === q.indication);
  const parts: string[] = [];
  const age = q.min_age > (ind?.min_age ?? 0) || q.max_age < 120 ? "in the target age range" : "";
  parts.push(`Adults ${age} with ${ind?.name.toLowerCase() ?? q.indication}`.replace(/\s+/g, " "));
  if (q.stages.length) parts.push(`stage ${q.stages.join(" or ")}`);
  if (q.subtypes.length) parts.push(q.subtypes.join(" or ").toLowerCase());
  for (const b of q.biomarkers) {
    const def = ind?.biomarkers.find((x) => x.id === b.id);
    const name = def?.name ?? b.id;
    parts.push(b.status === "tested" ? `tested for ${name}` : def ? biomarkerResult(def, b.status === "positive") : `${name} ${b.status}`);
  }
  if (q.treatment) parts.push(`treated first line with ${ind?.treatments.find((t) => t.id === q.treatment)?.name ?? q.treatment}`);
  for (const d of q.data_types) parts.push(`with ${cfg.data_types.find((x) => x.id === d)?.name.toLowerCase() ?? d}`);
  const countries = q.countries.map((c) => cfg.countries.find((x) => x.code === c)?.name ?? c);
  const list = countries.length > 1 ? `${countries.slice(0, -1).join(", ")} and ${countries.at(-1)}` : countries[0];
  return `${parts.join(", ")}, in ${list}.`;
}

type Item = Storyline["agenda"][number];

/** Which slide layout proves what each persona cares about. */
interface Proof {
  title: string;
  heading?: string;
  module: string;
  slide?: Record<string, unknown>;
}

function proofFor(persona: (typeof PERSONAS)[number], req: StorylineRequest, cfg: SyntheticConfig): Proof {
  const ind = cfg.indications.find((i) => i.id === req.question.indication);
  const bm = req.question.biomarkers[0];
  switch (persona) {
    case "heor-rwe":
      return {
        title: "From a plain-language question to a defensible cohort",
        heading: "From a plain-language question to a cohort you can defend",
        module: "modules/catalyst/cohort-prompt.md",
        slide: { prompt: questionInWords(req, cfg) },
      };
    case "data-science":
      return {
        title: "Harmonized data, with the gaps in plain view",
        heading: "Harmonized to OMOP, with the gaps in plain view",
        module: "modules/unify/omop-harmonization.md",
        slide: { source: ["TODO: one synthetic source line"], omop: ["TODO: the same line in OMOP"] },
      };
    case "translational":
      return ind?.survival
        ? {
            title: "Comparing a biomarker-defined subgroup",
            heading: "Compare a biomarker-defined subgroup",
            module: "modules/catalyst/biomarker.md",
            slide: {
              chart_query: bm ? `biomarkers=${bm.id}:tested&survivalBy=biomarker:${bm.id}` : `survivalBy=${req.question.survival_by}`,
              caption: "Same cohort, split by biomarker status among tested patients.",
            },
          }
        : {
            title: "A biomarker-defined cohort",
            module: "modules/catalyst/cohort-prompt.md",
            slide: { prompt: questionInWords(req, cfg) },
          };
    case "governance-dpo":
      return { title: "Who ran what, on which data", module: "modules/mosaic/audit-lineage.md" };
    case "it-procurement":
      return {
        title: "How you would buy it and run it",
        module: "modules/mosaic/deployment.md",
        slide: {
          steps: [
            { title: "Procure", text: "Confirm your buying route. Marketplace availability is shown above." },
            { title: "Review", text: "We propose to include your security review in the scope." },
            { title: "Use", text: "Your analysts work inside a governed workspace." },
          ],
        },
      };
    case "medical-affairs":
      return {
        title: "First-line treatment, country by country",
        module: "modules/catalyst/standard-of-care.md",
        slide: { caption: "Shares are configured in the synthetic data, not observed." },
      };
    case "partner-research":
      return {
        title: "What the hospital could gain",
        module: "modules/network/partner-value.md",
        slide: {
          chart_query: `indication=${req.question.indication}`,
          values: [
            { title: "Research collaborations", text: "TODO-CLAIM: how partners take part in studies that use their data." },
            { title: "Visibility", text: "TODO-CLAIM: how partner sites are presented to research sponsors." },
            { title: "Return for the partner", text: "TODO-CLAIM: the partner model and what partners receive." },
          ],
        },
      };
    case "partner-dpo":
      return { title: "Audit logging and lineage in BC Mosaic", module: "modules/mosaic/audit-lineage.md" };
    case "partner-it":
      return {
        title: "From your source systems to federated access",
        module: "modules/unify/partner-onboarding.md",
        slide: {
          steps: [
            { title: "Assess", text: "Map your source systems and the data they hold." },
            { title: "Harmonize", text: "Your data is mapped to OMOP. TODO-CLAIM: where harmonization runs." },
            { title: "Connect", text: "Federated access only. [[claim:network-data-stays]]." },
            { title: "Operate", text: "TODO-CLAIM: support model and ongoing effort for partner IT." },
          ],
        },
      };
  }
}

/**
 * A storyline skeleton from a request: recap, payoff, one proof per persona in the
 * requested order, one trust slide, one limits slide, next step, architecture and data access patterns appendix.
 * Slide text that needs a writer is marked TODO; /new-storyline fills it in.
 */
export function requestToStoryline(req: StorylineRequest, cfg: SyntheticConfig): Storyline {
  const q = req.question;
  const supply = req.meeting.kind === "supply-side";
  const fixed = 2 + 4 + 3 + 3 + 5;
  const per = Math.max(3, Math.floor((req.meeting.duration_minutes - fixed) / req.buying_group.length));

  const proofs: Item[] = req.buying_group.map((persona) => {
    const p = proofFor(persona, req, cfg);
    return {
      id: `${persona}-proof`,
      title: p.title,
      ...(p.heading ? { heading: p.heading } : {}),
      kind: "proof" as const,
      persona,
      minutes: per,
      module: p.module,
      slide: p.slide ?? {},
    };
  });
  const trust: Item = {
    id: "trust",
    title: "Partners keep ownership of their data",
    kind: "trust",
    minutes: 3,
    module: "modules/network/federation.md",
    slide: supply ? { asker: "A life-science research team" } : {},
  };
  // Trust sits right before the governance proof (the DPO's question), otherwise after the proofs.
  const dpoAt = proofs.findIndex((p) => p.persona === "governance-dpo" || p.persona === "partner-dpo");
  const middle = dpoAt >= 0 ? [...proofs.slice(0, dpoAt), trust, ...proofs.slice(dpoAt)] : [...proofs, trust];

  const agenda: Item[] = [
    { id: "recap", title: "Your situation, as we heard it", heading: "Your situation", kind: "recap", minutes: 2, module: "modules/common/recap.md", slide: {} },
    {
      id: "payoff",
      title: "Where the patients are, by site (synthetic example)",
      heading: "What a feasibility answer looks like",
      kind: "payoff",
      minutes: 4,
      module: "modules/catalyst/feasibility-payoff.md",
      slide: { caption: "[[cap:catalyst-prompt-cohorts]]" },
    },
    ...middle,
    {
      id: "limits",
      title: supply ? "What joining does not change" : "What this data cannot answer",
      kind: "limits",
      minutes: 3,
      module: "modules/common/cannot-answer.md",
      slide: {
        limits: [
          { title: "Real patient numbers today", text: "The demo runs on synthetic data. A scoped study gives real counts." },
          ...req.known_limits,
          ...(req.known_limits.length < 3 ? [{ title: "Causation", text: "Comparing groups needs a pre-specified study design." }] : []),
        ].slice(0, 4),
      },
    },
    {
      id: "next-step",
      title: `Proposed next step: ${req.next_step.description.replace(/\.$/, "").toLowerCase()}`,
      kind: "next-step",
      minutes: 5,
      module: "modules/common/next-step.md",
      slide: {
        steps: [
          { title: "Scope", text: "Agree the question, criteria and countries." },
          { title: "Run", text: "Federated analysis across partner sites that hold relevant data. Data stays with partners." },
          { title: "Read out", text: "Results by site, data completeness, and what the data cannot answer." },
        ],
      },
    },
  ];
  if (!supply)
    agenda.push({ id: "architecture", title: "Architecture (appendix)", kind: "appendix", minutes: 0, module: "modules/mosaic/architecture.md", slide: {} });
  // Every storyline can answer "where does our data go?" with the data access patterns slide.
  agenda.push({
    id: "data-access-patterns",
    title: "How data moves, and where it stays (appendix)",
    kind: "appendix",
    minutes: 0,
    module: "modules/network/access-patterns.md",
    heading: "How data moves, and where it stays",
    slide: { pattern: supply ? "federated-tre" : "federated-query" },
  });
  agenda.push({
    id: "evidence-returned",
    title: "What comes back (appendix)",
    kind: "appendix",
    minutes: 0,
    module: "modules/network/evidence-returned.md",
    heading: "What travels out, and what comes back",
    slide: { pattern: supply ? "federated-tre" : "federated-analysis" },
  });

  const prospect = req.meeting.fictional && !/fictional/i.test(req.meeting.prospect) ? `${req.meeting.prospect} (fictional)` : req.meeting.prospect;
  return {
    id: slugify(`${req.meeting.prospect} ${q.indication}`),
    title: req.meeting.title,
    kind: req.meeting.kind,
    audience: {
      prospect,
      situation: req.situation,
      indication: q.indication,
      countries: q.countries.map((c) => cfg.countries.find((x) => x.code === c)?.name ?? c),
      priorities: req.priorities,
      buying_group: req.buying_group,
    },
    simulator: {
      stages: q.stages,
      subtypes: q.subtypes,
      biomarkers: q.biomarkers,
      ...(q.treatment ? { treatment: q.treatment } : {}),
      data_types: q.data_types,
      min_follow_up: q.min_follow_up,
      ...(q.min_age !== 18 || q.max_age !== 120 ? { min_age: q.min_age, max_age: q.max_age } : {}),
    },
    duration_minutes: req.meeting.duration_minutes,
    agenda,
    next_step: req.next_step,
    prep_checklist: [
      "Confirm the discovery answers with the account owner",
      "Open the deck from the Slides page and click through it once",
      "Open the simulator from the run sheet and check that the numbers load",
      "Rehearse the payoff and limits slides out loud",
      "Draft the account page from the leave-behind",
    ],
    discovery_questions: req.open_questions,
  };
}

/** The storyline skeleton as YAML, in the field order of the existing storylines. */
export function storylineYaml(s: Storyline): string {
  const clean = JSON.parse(JSON.stringify(s, (_k, v) => (Array.isArray(v) && v.length === 0 ? undefined : v)));
  for (const item of clean.agenda) if (item.slide && Object.keys(item.slide).length === 0) delete item.slide;
  if (clean.simulator && Object.keys(clean.simulator).every((k) => clean.simulator[k] === undefined || clean.simulator[k] === 0))
    delete clean.simulator;
  else if (clean.simulator?.min_follow_up === 0) delete clean.simulator.min_follow_up;
  return stringify(clean, { lineWidth: 100 });
}

/** The brief a presenter hands to /new-storyline (Claude Code). */
export function requestBrief(
  req: StorylineRequest,
  cfg: SyntheticConfig,
  meta: { id: string; createdBy: string; status: string; hubUrl?: string },
): string {
  const s = requestToStoryline(req, cfg);
  const ind = cfg.indications.find((i) => i.id === req.question.indication);
  const query = storylineQuery(s, cfg.countries).toString();
  const list = (xs: string[]) => (xs.length ? xs.map((x) => `- ${x}`).join("\n") : "- (none)");
  return `# New storyline request: ${req.meeting.title}

Request ${meta.id} · by ${meta.createdBy} · status ${meta.status}

Run \`/new-storyline\` with this brief. Keep the skeleton's structure (agenda order, modules,
simulator question). Fill in every TODO, write the \`demo:\` notes for each main slide, the
honest-limits cards for this indication, a \`leave_behind\`, and check claims. Any figure or
capability statement without an approved entry in content/claims/claims.yaml is TODO-CLAIM.

## Meeting
- Prospect: ${s.audience.prospect}
- Kind: ${req.meeting.kind} · ${req.meeting.duration_minutes} minutes${req.meeting.meeting_date ? ` · ${req.meeting.meeting_date}` : ""}
- Decision maker: ${req.decision_maker || "(not given)"}

## Their situation
${req.situation}

## Priorities, in their order
${req.priorities.map((p, i) => `${i + 1}. ${p}`).join("\n")}

## Buying group, in order of priority
${req.buying_group.map((p, i) => `${i + 1}. ${p} (${PERSONA_EYEBROW[p].replace(/^For /, "")})`).join("\n")}

## Feasibility question
${questionInWords(req, cfg)}

- Indication: ${ind?.name ?? req.question.indication}
- Simulator: ${meta.hubUrl ?? ""}/simulator?${query}
- Compare survival by: ${req.question.survival_by}

${req.sensitivities || req.procurement_route ? `## Sensitivities\n${req.sensitivities || "(none given)"}\n\nProcurement route: ${req.procurement_route || "(not given)"}\n\n` : ""}${req.known_limits.length ? `## Known limits\n${list(req.known_limits.map((l) => `${l.title}: ${l.text}`))}\n\n` : ""}## Next step to propose
${req.next_step.description} Owners: ${req.next_step.owners.join("; ")}. Date: ${req.next_step.date}.

${req.claims_needed.length ? `## Claims needed\n${list(req.claims_needed.map((c) => `${c.statement} (source: ${c.source || "?"}; owner: ${c.owner || "?"})`))}\n\n` : ""}## Still to confirm with the prospect
${list(req.open_questions)}

## Storyline skeleton (content/storylines/${s.id}.yaml)

\`\`\`yaml
${storylineYaml(s)}\`\`\`
`;
}
