import { z } from "zod";

const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD");

export const OFFERINGS = ["network", "mosaic", "unify", "catalyst", "common"] as const;
export const PERSONAS = [
  // Buying group (life-science customers)
  "heor-rwe",
  "data-science",
  "translational",
  "governance-dpo",
  "it-procurement",
  "medical-affairs",
  // Supply side (hospitals and data partners joining the network)
  "partner-research",
  "partner-dpo",
  "partner-it",
] as const;

/** Slide eyebrow per persona. */
export const PERSONA_EYEBROW: Record<(typeof PERSONAS)[number], string> = {
  "heor-rwe": "For HEOR / RWE",
  "data-science": "For data science",
  translational: "For translational science",
  "governance-dpo": "For governance / DPO",
  "it-procurement": "For IT / procurement",
  "medical-affairs": "For medical affairs",
  "partner-research": "For research leadership",
  "partner-dpo": "For your DPO",
  "partner-it": "For hospital IT",
};

export const ClaimSchema = z
  .object({
    id: z.string().regex(/^[a-z0-9-]+$/, "Use lowercase kebab-case ids"),
    kind: z.enum(["capability", "figure", "certification", "customer"]),
    statement: z.string().min(1).describe("Full sentence, as it may be shown to a prospect"),
    display: z.string().optional().describe("Short form rendered by [[claim:id]]; defaults to statement"),
    source: z.string().min(1).describe("Where this is evidenced (document, URL, contract ref)"),
    owner: z.string().min(1).describe("Person or team accountable for keeping it true"),
    review_by: isoDate,
  })
  .strict();

export const ClaimsFileSchema = z.object({ claims: z.array(ClaimSchema) }).strict();

export const CapabilitySchema = z
  .object({
    id: z.string().regex(/^[a-z0-9-]+$/),
    offering: z.enum(OFFERINGS),
    name: z.string().min(1),
    status: z.enum(["available", "roadmap"]),
    claim: z.string().optional().describe("Claim id that evidences this capability"),
  })
  .strict();

export const CapabilitiesFileSchema = z
  .object({ capabilities: z.array(CapabilitySchema) })
  .strict();

/** What the presenter says and does on one slide. Rendered into speaker notes and the run sheet. */
export const DemoNotesSchema = z
  .object({
    say: z.string().min(1).describe("Opening line, in the presenter's words"),
    show: z.array(z.string()).default([]).describe("Click path: what to open, point at or change"),
    ask: z.string().optional().describe("Question to the room"),
    if_asked: z
      .array(z.object({ q: z.string().min(1), a: z.string().min(1) }).strict())
      .default([])
      .describe("Likely questions with answers that stay within approved claims"),
    transition: z.string().optional().describe("Line that leads into the next slide"),
  })
  .strict();

export const LeaveBehindSchema = z
  .object({
    headline: z.string().min(1),
    summary: z.string().min(1),
    next_steps: z.array(z.object({ action: z.string().min(1), owner: z.string().min(1), date: z.string().min(1) }).strict()).min(1),
  })
  .strict()
  .describe("Draft for the prospect's account page; checked with the account-page rules");

export const AgendaItemSchema = z
  .object({
    id: z.string().regex(/^[a-z0-9-]+$/),
    title: z.string().min(1),
    kind: z.enum(["recap", "payoff", "proof", "trust", "limits", "next-step", "appendix"]),
    minutes: z.number().min(0).describe("0 for appendix"),
    persona: z.enum(PERSONAS).optional(),
    module: z.string().optional().describe("Path from decks/, e.g. modules/common/recap.md"),
    talk_track: z.string().optional(),
    heading: z.string().optional().describe("Slide heading; defaults to title"),
    demo: DemoNotesSchema.optional(),
    slide: z
      .record(z.string(), z.unknown())
      .default({})
      .describe("Values for this slide's module (prompt, chart_query, caption, limits, steps...). All text is claims-linted."),
  })
  .strict();

export const StorylineSchema = z
  .object({
    id: z.string().regex(/^[a-z0-9-]+$/),
    title: z.string().min(1),
    kind: z.enum(["flagship", "offering", "supply-side"]),
    audience: z
      .object({
        prospect: z.string().min(1),
        situation: z.string().min(1),
        indication: z.string().optional(),
        countries: z.array(z.string()).default([]),
        priorities: z.array(z.string()).min(1).describe("In the prospect's stated order"),
        buying_group: z.array(z.enum(PERSONAS)).min(1),
      })
      .strict(),
    simulator: z
      .object({
        stages: z.array(z.string()).default([]),
        subtypes: z.array(z.string()).default([]),
        biomarkers: z.array(z.object({ id: z.string(), status: z.enum(["tested", "positive", "negative"]) }).strict()).default([]),
        treatment: z.string().optional(),
        data_types: z.array(z.string()).default([]),
        min_follow_up: z.number().min(0).default(0),
        min_age: z.number().int().min(0).max(120).optional(),
        max_age: z.number().int().min(0).max(120).optional(),
      })
      .strict()
      .optional()
      .describe("Feasibility question for the payoff; indication and countries come from audience"),
    duration_minutes: z.number().positive(),
    agenda: z.array(AgendaItemSchema).min(1),
    next_step: z
      .object({
        description: z.string().min(1),
        owners: z.array(z.string()).min(1),
        date: z.string().min(1),
      })
      .strict(),
    prep_checklist: z.array(z.string()).default([]),
    discovery_questions: z.array(z.string()).default([]).describe("Confirm these with the prospect before the meeting"),
    leave_behind: LeaveBehindSchema.optional(),
  })
  .strict();

export const PersonaFrontmatterSchema = z
  .object({
    id: z.enum(PERSONAS),
    title: z.string().min(1),
    cares_about: z.array(z.string()).min(1),
    proof_moment: z.string().min(1),
  })
  .strict();

export const BannedTermsSchema = z
  .object({
    hype: z.array(z.string()),
    retired_products: z.array(z.string()),
    competitors: z.array(z.string()).describe("Never shown on account pages"),
    pricing_patterns: z.array(z.string()).describe("Regex sources; never shown on account pages"),
    allowed_names: z
      .array(z.string())
      .default([])
      .describe("Established names that contain a number (e.g. type 2 diabetes); not treated as figures"),
  })
  .strict();

export type Claim = z.infer<typeof ClaimSchema>;
export type Capability = z.infer<typeof CapabilitySchema>;
export type AgendaItem = z.infer<typeof AgendaItemSchema>;
export type Storyline = z.infer<typeof StorylineSchema>;
export type PersonaFrontmatter = z.infer<typeof PersonaFrontmatterSchema>;
export type BannedTerms = z.infer<typeof BannedTermsSchema>;

// ---- Data access patterns (content/patterns/patterns.yaml) ----

export const TOKEN_KINDS = ["query", "code", "model", "data", "counts", "aggregates", "updates", "results"] as const;

const PatternStepSchema = z
  .object({
    caption: z.string().min(1).describe("One plain sentence shown under the diagram for this step"),
    send: z.enum(TOKEN_KINDS).optional(),
    dir: z.enum(["out", "in"]).optional(),
    who: z.enum(["all", "pooled", "code"]).default("all"),
    local: z.string().optional(),
    hub: z.string().optional(),
    export: z.string().optional(),
  })
  .strict()
  .refine((s) => [s.send, s.local, s.hub, s.export].filter((x) => x !== undefined).length === 1, {
    message: "Each step has exactly one of send, local, hub or export",
  })
  .refine((s) => !s.send || s.dir, { message: "A send step needs dir: out or in" });

export const PatternSchema = z
  .object({
    id: z.string().regex(/^[a-z0-9-]+$/),
    title: z.string().min(1),
    tagline: z.string().min(1),
    hub: z.string().min(1).describe("Label of the analysis-side box"),
    rules_editable: z.boolean().default(false).describe("Presenters can switch each node between pooled and code-only"),
    nodes: z
      .array(
        z
          .object({
            kind: z.enum(["holder", "tre", "platform"]),
            label: z.string().optional(),
            mode: z.enum(["pooled", "code"]).optional(),
          })
          .strict(),
      )
      .min(2)
      .max(5),
    typical_use: z.string().min(1),
    compare: z
      .object({ leaves_holder: z.string(), sees_records: z.string(), holder_approves: z.string() })
      .strict(),
    travels: z.string().min(1).describe("What travels out to the data holders, in one or two sentences"),
    returns: z.string().min(1).describe("What comes back, in one or two sentences"),
    evidence: z
      .array(z.object({ persona: z.enum(PERSONAS), use: z.string().min(1), question: z.string().min(1) }).strict())
      .min(1)
      .describe("Pharma evidence questions this pattern answers"),
    products: z.array(z.string()).default([]).describe("Capability ids from capabilities.yaml"),
    steps: z.array(PatternStepSchema).min(2),
  })
  .strict();

export const PatternsFileSchema = z
  .object({
    footer: z.string(),
    at_data_holder: z.string(),
    pending: z.array(z.string()).default([]),
    patterns: z.array(PatternSchema).min(1),
  })
  .strict();

export type Pattern = z.infer<typeof PatternSchema>;
export type PatternStep = Pattern["steps"][number];
export type PatternsFile = z.infer<typeof PatternsFileSchema>;

/** Every text field of the patterns file, for claims:check. */
export function patternsProse(f: PatternsFile): { field: string; text: string }[] {
  const out: { field: string; text: string }[] = [
    { field: "footer", text: f.footer },
    { field: "at_data_holder", text: f.at_data_holder },
    ...f.pending.map((text, i) => ({ field: `pending[${i}]`, text })),
  ];
  for (const p of f.patterns) {
    const at = (k: string) => `${p.id}.${k}`;
    out.push(
      { field: at("title"), text: p.title },
      { field: at("tagline"), text: p.tagline },
      { field: at("hub"), text: p.hub },
      { field: at("typical_use"), text: p.typical_use },
      { field: at("travels"), text: p.travels },
      { field: at("returns"), text: p.returns },
      ...p.evidence.flatMap((e, i) => [
        { field: at(`evidence[${i}].use`), text: e.use },
        { field: at(`evidence[${i}].question`), text: e.question },
      ]),
      ...Object.entries(p.compare).map(([k, text]) => ({ field: at(`compare.${k}`), text })),
      ...p.nodes.filter((n) => n.label).map((n, i) => ({ field: at(`nodes[${i}].label`), text: n.label! })),
    );
    p.steps.forEach((s, i) => {
      for (const k of ["caption", "local", "hub", "export"] as const) {
        const text = s[k];
        if (text) out.push({ field: at(`steps[${i}].${k}`), text });
      }
    });
  }
  return out;
}
