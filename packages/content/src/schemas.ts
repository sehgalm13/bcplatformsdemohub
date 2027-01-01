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
  // Hospitals (EHDS primary use)
  "partner-clinical",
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
  "partner-clinical": "For clinical informatics",
};


/** What the presenter says and does on one slide. Rendered into speaker notes and the run sheet. */
export const DemoNotesSchema = z
  .object({
    say: z.string().min(1).describe("Opening line, in the presenter's words"),
    show: z.array(z.string()).default([]).describe("Click path: what to open, point at or change"),
    ask: z.string().optional().describe("Question to the room"),
    if_asked: z
      .array(z.object({ q: z.string().min(1), a: z.string().min(1) }).strict())
      .default([])
      .describe("Likely questions with short, accurate answers"),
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
      .describe("Values for this slide's module (prompt, chart_query, caption, limits, steps...). "),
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
    /** Never on prospect-facing text. */
    competitors: z.array(z.string()),
    pricing_patterns: z.array(z.string()).describe("Regular expressions for pricing on prospect-facing text"),
  })
  .strict();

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
    harmonize: z
      .string()
      .min(1)
      .describe("Start state, before step 1: why harmonization to OMOP at each data holder matters in this pattern"),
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
    products: z
      .array(z.object({ product: z.string().min(1), name: z.string().min(1) }).strict())
      .default([])
      .describe("BC Platforms products in this pattern, and what each does here"),
    steps: z.array(PatternStepSchema).min(2),
  })
  .strict();

export const PatternsFileSchema = z
  .object({
    footer: z.string(),
    at_data_holder: z.object({ product: z.string().min(1), name: z.string().min(1) }).strict(),
    patterns: z.array(PatternSchema).min(1),
  })
  .strict();

/** A link inside the hub: an internal path only. */
const HubLinkSchema = z
  .object({
    label: z.string().min(1),
    href: z.string().regex(/^\/(?!\/)/, "Use a path inside the hub, starting with /"),
  })
  .strict();

const TitleTextSchema = { title: z.string().min(1), text: z.string().min(1) };

/** The hub's home page (content/home.yaml). Plain text only; every link stays inside the hub. */
export const HomeFileSchema = z
  .object({
    hero: z
      .object({
        eyebrow: z.string().min(1),
        title: z.string().min(1),
        lead: z.string().min(1),
        primary: HubLinkSchema,
        secondary: HubLinkSchema,
      })
      .strict(),
    journey: z
      .object({
        heading: z.string().min(1),
        intro: z.string().min(1),
        steps: z.array(z.object({ ...TitleTextSchema, link: HubLinkSchema }).strict()).min(2).max(6),
      })
      .strict(),
    offerings: z
      .object({
        heading: z.string().min(1),
        intro: z.string().min(1),
        items: z
          .array(
            z
              .object({
                name: z.string().min(1),
                text: z.string().min(1),
                points: z.array(z.string().min(1)).max(4).default([]),
                /** Shown as a chip: available today, or a planned offering on the roadmap. */
                status: z.enum(["available", "roadmap"]).optional(),
                /** Only where a hub page shows how the offering's concept works. Never imply a product demo. */
                link: HubLinkSchema.optional(),
              })
              .strict(),
          )
          .min(1)
          .max(8),
      })
      .strict(),
    explore: z
      .object({
        heading: z.string().min(1),
        intro: z.string().min(1),
        items: z
          .array(
            z.object({ ...TitleTextSchema, icon: z.enum(["simulator", "patterns", "data", "slides", "harmonize", "explore"]), link: HubLinkSchema }).strict(),
          )
          .min(1)
          .max(6),
      })
      .strict(),
    principles: z
      .object({ heading: z.string().min(1), intro: z.string().min(1), items: z.array(z.object(TitleTextSchema).strict()).min(1).max(8) })
      .strict(),
    note: z.string().min(1),
  })
  .strict();

export type HomeFile = z.infer<typeof HomeFileSchema>;

const UnifyDiagnosisSchema = z.object({ code: z.string().regex(/^[A-Z]\d{2}(\.\d+)?$/), text: z.string().min(1) }).strict();

/**
 * The BC Unify walkthrough (content/unify/unify.yaml). product.* and each stage's `product` are
 * verbatim quotes from product.source; everything else is plain explanation on synthetic data.
 */
export const UnifyFileSchema = z
  .object({
    product: z
      .object({
        name: z.string().min(1),
        source: z.string().url(),
        retrieved: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        definition: z.string().min(1),
        standards: z.array(z.string().min(1)).min(1),
        not_shown: z.array(z.object({ title: z.string().min(1), text: z.string().min(1) }).strict()).default([]),
      })
      .strict(),
    framing: z.string().min(1),
    stages: z
      .array(
        z
          .object({
            id: z.enum(["ingest", "extract", "link", "map", "validate", "review", "ready"]),
            title: z.string().min(1),
            question: z.string().min(1),
            explain: z.string().min(1),
            product: z.string().min(1).describe("Verbatim from product.source"),
          })
          .strict(),
      )
      .length(7),
    date_formats: z.record(z.string(), z.enum(["DD.MM.YYYY", "YYYY/MM/DD", "MM/DD/YYYY", "DD/MM/YYYY", "YYYY-MM-DD", "DD-MM-YYYY"])),
    diagnoses: z.record(
      z.string(),
      UnifyDiagnosisSchema.extend({ by_subtype: z.record(z.string(), UnifyDiagnosisSchema).optional() }).strict(),
    ),
  })
  .strict();

export type UnifyFile = z.infer<typeof UnifyFileSchema>;

const RawFileName = z.enum(["encounters", "conditions", "medications", "observations", "procedures", "immunizations", "allergies", "careplans", "devices", "supplies", "imaging_studies"]);
const Pattern = z.string().refine((s) => { try { new RegExp(s, "i"); return true; } catch { return false; } }, "a valid pattern");
const QualityWords = z.object({ headline: z.string().min(3), explain: z.string().min(10), say: z.string().min(10), show: z.string().min(10) }).strict();
/** A data quality check on the raw files (step 5 of the walkthrough), and what a person can answer. */
const QualityCheckSchema = z
  .object({
    id: z.string().regex(/^[a-z0-9-]+$/),
    kind: z.enum(["range", "sex", "without", "age", "twice", "unit", "time"]),
    match: Pattern.optional(),
    below: z.number().optional(),
    above: z.number().optional(),
    sex: z.enum(["F", "M"]).optional(),
    files: z.array(RawFileName).min(1).optional(),
    needs: Pattern.optional(),
    under: z.number().int().positive().optional(),
    explained_by: Pattern.optional(),
    explained_name: z.string().optional(),
    code: z.string().optional(),
    decision: z.string().optional(),
    when: z.enum(["before_birth", "after_death", "end_first"]).optional(),
    except: Pattern.optional(),
    title: z.string().min(3),
    why: z.string().min(10),
    suggest: z.enum(["aside", "ask", "keep"]).optional().describe("The answer proposed in the review step"),
    aside: z.string().min(10).optional().describe("What setting the records aside does"),
  })
  .strict();
export type QualityCheck = z.infer<typeof QualityCheckSchema>;
/** The BC Unify walkthrough on the raw files of the uploaded patients: our own words; every number is counted from the files. */
export const RawStoryFileSchema = z
  .object({
    opens_on: z.string().min(1),
    framing: z.string().min(1),
    stages: z.array(z.object({ id: z.enum(["ingest", "extract", "link", "map", "validate", "review", "ready"]), headline: z.string().min(3), explain: z.string().min(10), say: z.string().min(10), show: z.string().min(10) }).strict()).length(7),
    files: z.record(RawFileName, z.string().min(3)),
    decisions: z.array(z.object({ id: z.string().regex(/^[a-z-]+$/), kind: z.enum(["detail", "aside", "death", "unit"]), file: RawFileName.optional(), match: Pattern.optional(), code: z.string().optional(), title: z.string().min(3), why: z.string().min(10), approve: z.string().min(10) }).strict()).min(1),
    questions: z.array(z.object({ id: z.string().regex(/^[a-z-]+$/), kind: z.enum(["found", "death", "unit"]), question: z.string().regex(/\?$/), file: RawFileName.optional(), match: Pattern.optional(), code: z.string().optional(), decision: z.string().optional(), why: z.string().min(5) }).strict()).min(1),
    unit_notes: z.record(z.string(), z.string().min(5)),
    quality: z
      .object({
        about: z.string().min(10),
        validate: QualityWords,
        review: QualityWords,
        checks: z.array(QualityCheckSchema).min(1),
        questions: z.array(z.object({ id: z.string().regex(/^[a-z0-9-]+$/), kind: z.enum(["mean", "youngest"]), check: z.string(), question: z.string().regex(/\?$/), unit: z.string(), decimals: z.number().int().min(0).max(2), why: z.string().min(5) }).strict()),
      })
      .strict(),
  })
  .strict()
  .superRefine((f, ctx) => {
    const say = (message: string) => ctx.addIssue({ code: "custom", message });
    const ids = new Set(f.decisions.map((d) => d.id));
    if (ids.size !== f.decisions.length) say("two decisions have one id");
    for (const d of f.decisions) {
      if ((d.kind === "detail" || d.kind === "aside") && !d.file) say(`decision ${d.id} names no file`);
      if (d.kind === "detail" && !d.match) say(`decision ${d.id} names no words`);
      if (d.kind === "unit" && !d.code) say(`decision ${d.id} names no test`);
    }
    for (const q of f.questions) {
      if (q.decision && !ids.has(q.decision)) say(`question ${q.id} names an unknown decision: ${q.decision}`);
      if (q.kind === "found" && (!q.file || !q.match)) say(`question ${q.id} needs a file and words to look for`);
      if (q.kind === "unit" && !q.code) say(`question ${q.id} names no test`);
    }
    const checks = new Map(f.quality.checks.map((q) => [q.id, q]));
    if (checks.size !== f.quality.checks.length) say("two quality checks have one id");
    for (const q of f.quality.checks) {
      if (ids.has(q.id)) say(`quality check ${q.id} has the id of a decision`);
      const needs: Record<QualityCheck["kind"], boolean> = {
        range: !!q.match && (q.below !== undefined || q.above !== undefined),
        sex: !!q.match && !!q.sex && !!q.files,
        without: !!q.match && !!q.needs,
        age: !!q.match && !!q.under,
        twice: !!q.files,
        unit: !!q.code && !!q.decision && ids.has(q.decision),
        time: !!q.when,
      };
      if (!needs[q.kind]) say(`quality check ${q.id} lacks what a check of the kind ${q.kind} needs`);
      if (q.kind !== "unit" && (!q.suggest || !q.aside)) say(`quality check ${q.id} needs suggest and aside`);
      if (q.explained_by && !q.explained_name) say(`quality check ${q.id} needs explained_name`);
    }
    for (const q of f.quality.questions) if (checks.get(q.check)?.kind !== (q.kind === "mean" ? "range" : "age")) say(`quality question ${q.id} needs a check of the kind ${q.kind === "mean" ? "range" : "age"}`);
  });
export type RawStoryFile = z.infer<typeof RawStoryFileSchema>;

const Icd10Category = z.string().regex(/^[A-Z]\d{2}(\.\d)?$/, "an ICD-10 category such as E11, or a code such as U07.1");
/**
 * The diseases of the uploaded detailed synthetic patients (content/synthea/diseases.yaml): our own names, OHDSI concept
 * numbers and hand-checked ICD-10 categories. The patients themselves are never in the repository.
 */
export const DetailedDiseaseSchema = z
  .object({
    id: z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/),
    name: z.string().min(2),
    area: z.string().min(2),
    icd10: Icd10Category,
    icd10_text: z.string().min(3),
    concepts: z.array(z.number().int().positive()).default([]),
    icd10_match: z.array(z.string().regex(/^[A-Z]\d{2}(\.\d{1,2})?$/)).default([]),
    typical: z
      .object({ test: z.enum(["HbA1c", "eGFR", "Systolic blood pressure", "LDL cholesterol", "Hemoglobin", "Body mass index", "Ejection fraction"]), from: z.number().optional(), to: z.number().optional() })
      .strict()
      .optional()
      .describe("Patients whose newest value lies here are shown first"),
    rare: z.boolean().default(false),
    rest: z.boolean().default(false).describe("The patients without any of the other diseases"),
    from_age: z.number().int().positive().optional().describe("A first diagnosis before this age is not plausible: flagged, never shown first"),
    first_sex: z.enum(["F", "M"]).optional().describe("A disease mostly of one sex: its patients come first"),
    comes_with: z.string().optional().describe("The id of the disease this one follows from: patients who also have that diagnosis come first"),
  })
  .strict();
export const DetailedDiseasesFileSchema = z
  .object({
    areas: z.array(z.string().min(2)).min(1),
    diseases: z.array(DetailedDiseaseSchema).min(1),
    other_codes: z.array(z.object({ icd10: Icd10Category, icd10_text: z.string().min(3), concepts: z.array(z.number().int().positive()).min(1) }).strict()).default([]),
  })
  .strict()
  .superRefine((f, ctx) => {
    const say = (message: string) => ctx.addIssue({ code: "custom", message });
    const twice = <T>(xs: T[]) => [...new Set(xs.filter((x, i) => xs.indexOf(x) !== i))];
    for (const id of twice(f.diseases.map((d) => d.id))) say(`Disease id "${id}" is used twice`);
    for (const id of twice([...f.diseases, ...f.other_codes].flatMap((d) => d.concepts))) say(`Concept ${id} is listed twice`);
    for (const d of f.diseases) {
      if (!f.areas.includes(d.area)) say(`"${d.name}": the area "${d.area}" is not in the list of areas`);
      if (d.comes_with && (d.comes_with === d.id || !f.diseases.some((x) => x.id === d.comes_with))) say(`"${d.name}": comes_with "${d.comes_with}" is not another disease of the list`);
      if (!d.rest && !d.concepts.length && !d.icd10_match.length) say(`"${d.name}" needs concepts or icd10_match`);
    }
  });
export type DetailedDisease = z.infer<typeof DetailedDiseaseSchema>;
export type DetailedDiseasesFile = z.infer<typeof DetailedDiseasesFileSchema>;

const CatalystCapabilityId = z.enum(["catalyst-360", "biomarker", "composer", "trials", "icd10"]);

/**
 * The BC Catalyst walkthrough (content/catalyst/catalyst.yaml). product.*, capability text, benefit
 * text and questions are verbatim from product.source; the rest is plain explanation.
 */
export const CatalystFileSchema = z
  .object({
    product: z
      .object({
        name: z.string().min(1),
        source: z.string().url(),
        retrieved: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        tagline: z.string().min(1),
        definition: z.string().min(1),
        foundation: z.string().min(1),
      })
      .strict(),
    framing: z.string().min(1),
    capabilities: z
      .array(
        z
          .object({
            id: CatalystCapabilityId,
            name: z.string().min(1),
            text: z.string().min(1).describe("Verbatim from product.source"),
            status: z.enum(["shown", "illustrative", "not_shown"]),
            note: z.string().min(1),
          })
          .strict(),
      )
      .length(5),
    benefits: z.array(z.object({ title: z.string().min(1), text: z.string().min(1) }).strict()).min(1),
    questions: z.array(z.object({ title: z.string().min(1), question: z.string().min(1), capability: CatalystCapabilityId }).strict()).min(1),
    prompts: z.array(z.string().min(1)).min(1),
    aliases: z.record(z.string(), z.array(z.string().min(1))),
  })
  .strict();

export type CatalystFile = z.infer<typeof CatalystFileSchema>;
export type CatalystCapability = z.infer<typeof CatalystCapabilityId>;
export type UnifyStageId = UnifyFile["stages"][number]["id"];
export type Pattern = z.infer<typeof PatternSchema>;
export type PatternStep = Pattern["steps"][number];
export type PatternsFile = z.infer<typeof PatternsFileSchema>;

/** Site Intelligence topics (content/sites/topics.yaml): what a site's studies are about, from their titles. */
export const SiteTopicSchema = z
  .object({
    id: z.string().regex(/^[a-z0-9-]{1,40}$/),
    label: z.string().min(1),
    keywords: z.array(z.string().min(1)).min(1),
  })
  .strict();
export const SiteTopicsFileSchema = z
  .object({ groups: z.array(z.object({ label: z.string().min(1), topics: z.array(SiteTopicSchema).min(1) }).strict()).min(1) })
  .strict()
  .superRefine((f, ctx) => {
    const ids = f.groups.flatMap((g) => g.topics.map((t) => t.id));
    for (const id of new Set(ids)) if (ids.filter((x) => x === id).length > 1) ctx.addIssue({ code: "custom", message: `Topic id "${id}" is used twice` });
  });
export type SiteTopicsFile = z.infer<typeof SiteTopicsFileSchema>;

/** Names one company registers its trials under (content/sites/sponsors.yaml). */
export const SiteSponsorsFileSchema = z
  .object({ companies: z.array(z.object({ name: z.string().min(2), names: z.array(z.string().min(2)).min(1) }).strict()).min(1) })
  .strict()
  .superRefine((f, ctx) => {
    const all = f.companies.flatMap((c) => c.names.map((n) => n.toLowerCase()));
    for (const n of new Set(all)) if (all.filter((x) => x === n).length > 1) ctx.addIssue({ code: "custom", message: `"${n}" is claimed by two companies` });
  });
export type SiteSponsorsFile = z.infer<typeof SiteSponsorsFileSchema>;

/** Site Intelligence alias list (content/sites/aliases.yaml): registry spellings of one institution. */
export const SiteAliasSchema = z
  .object({
    name: z.string().min(2),
    country: z.string().min(2),
    city: z.string().min(1),
    city_spellings: z.array(z.string().min(1)).optional(),
    ror: z
      .string()
      .regex(/^0[a-z0-9]{6}[0-9]{2}$/, "a ROR id is 9 characters, for example 001w7jn25 (without https://ror.org/)")
      .optional(),
    spellings: z.array(z.string().min(2)).min(1),
  })
  .strict();
export const SiteAliasesFileSchema = z.object({ institutions: z.array(SiteAliasSchema) }).strict();
export type SiteAliasesFile = z.infer<typeof SiteAliasesFileSchema>;

/**
 * Site Intelligence curated claims list (content/sites/claims.yaml): national, regional, insurers' and
 * commercial claims and administrative databases that public catalogues do not describe. Every fact is a
 * statement quoted verbatim from the holder's own public page (`text`, in the page's language, with `en`
 * our translation when it is not English), with the page's address and the date it was read.
 */
export const ClaimsStatementSchema = z
  .object({
    about: z.enum(["data", "holder", "coverage", "period", "access", "use"]),
    text: z.string().min(10),
    lang: z.string().regex(/^[a-z]{2}$/).default("en"),
    en: z.string().min(10).optional(),
    url: z.string().url().startsWith("https://"),
  })
  .strict()
  .refine((s) => s.lang === "en" || !!s.en, { message: "a statement not in English needs `en` (a translation)" });
export const ClaimsDatabaseSchema = z
  .object({
    id: z.string().regex(/^[a-z0-9-]+$/),
    name: z.string().min(2),
    name_en: z.string().min(2).optional(),
    countries: z.array(z.string().min(2)).min(1),
    holder: z.string().min(2),
    kind: z.enum(["national", "regional", "insurers", "commercial", "other"]),
    website: z.string().url().startsWith("https://"),
    /** The same database's record in the HMA-EMA catalogue (its data source ID), so it is listed once. */
    ema_id: z.string().regex(/^\d{1,15}$/).optional(),
    retrieved: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    statements: z.array(ClaimsStatementSchema).min(1),
  })
  .strict()
  .refine((d) => d.statements.some((s) => s.about === "access"), { message: "every database needs an `access` statement" });
export const SiteClaimsFileSchema = z
  .object({ databases: z.array(ClaimsDatabaseSchema) })
  .strict()
  .superRefine((f, ctx) => {
    const seen = (xs: string[], what: string) => {
      for (const x of new Set(xs)) if (xs.filter((y) => y === x).length > 1) ctx.addIssue({ code: "custom", message: `${what} "${x}" is used twice` });
    };
    seen(f.databases.map((d) => d.id), "Database id");
    seen(f.databases.flatMap((d) => (d.ema_id ? [d.ema_id] : [])), "ema_id");
  });
export type SiteClaimsFile = z.infer<typeof SiteClaimsFileSchema>;
export type ClaimsDatabase = z.infer<typeof ClaimsDatabaseSchema>;

/**
 * Site Intelligence disease epidemiology (content/sites/epidemiology.yaml): which prevalence or incidence statistic
 * each public source publishes for a condition, by the source's own code (Eurostat EHIS codes, WHO GHO indicators,
 * Orphanet ORPHAcodes). `covers` says what the statistics count. No death figures: they do not help size a study.
 */
export const EpiWhoIndicatorSchema = z
  .object({
    code: z.string().regex(/^[A-Za-z0-9_]+$/),
    /** The indicator's name as the GHO gives it (IndicatorName), copied exactly. */
    name: z.string().min(5),
  })
  .strict();
export const EpiConditionSchema = z
  .object({
    id: z.string().regex(/^[a-z0-9-]+$/),
    name: z.string().min(2),
    /** Spellings a presenter may type (case and accents ignored); the name always counts. */
    spellings: z.array(z.string().min(2)).default([]),
    /** What the statistics count (e.g. "self-reported asthma (EHIS)"). */
    covers: z.string().min(5),
    eurostat: z
      .object({
        /** Code in the European Health Interview Survey (dimension hlth_pb of hlth_ehis_cd1e). */
        ehis: z.string().regex(/^[A-Z_]+$/),
      })
      .strict()
      .optional(),
    who: z.array(EpiWhoIndicatorSchema).default([]),
    orpha: z.array(z.number().int().positive()).default([]),
  })
  .strict();
export const SiteEpiFileSchema = z
  .object({
    conditions: z.array(EpiConditionSchema),
    /** Names that mean the same condition in a study's title (PubMed is searched for all of a group). */
    title_names: z.array(z.array(z.string().min(2)).min(2)).default([]),
  })
  .strict()
  .superRefine((f, ctx) => {
    const fold = (x: string) => x.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
    const names = f.title_names.flat().map(fold);
    for (const x of new Set(names)) if (names.filter((y) => y === x).length > 1) ctx.addIssue({ code: "custom", message: `Title name "${x}" is listed twice` });
    const ids = f.conditions.map((c) => c.id);
    for (const x of new Set(ids)) if (ids.filter((y) => y === x).length > 1) ctx.addIssue({ code: "custom", message: `Condition id "${x}" is used twice` });
    const owner = new Map<string, string>();
    for (const c of f.conditions)
      for (const sp of new Set([c.name, ...c.spellings].map(fold))) {
        const o = owner.get(sp);
        if (o && o !== c.id) ctx.addIssue({ code: "custom", message: `Spelling "${sp}" is claimed by ${o} and ${c.id}` });
        owner.set(sp, c.id);
      }
  });
export type SiteEpiFile = z.infer<typeof SiteEpiFileSchema>;
export type EpiCondition = z.infer<typeof EpiConditionSchema>;


/**
 * Feasibility workflow (content/feasibility/terms.yaml): the study types with what each needs, the
 * words that mark a biomarker criterion and the terms explained (no code list: every code is checked
 * by a person).
 */
export const FEASIBILITY_NEEDS = ["condition", "index", "two_arms", "outcome", "period", "biomarker"] as const;
export const FEASIBILITY_GLOSSARY_GROUPS = ["Protocol and criteria", "Public data", "Questions, queries and counts", "Statistics"] as const;
export const FeasibilityTermsFileSchema = z
  .object({
    study_types: z
      .array(
        z
          .object({
            id: z.enum(["descriptive", "comparative", "burden", "biomarker"]),
            label: z.string().min(3),
            what: z.string().min(10),
            needs: z.array(z.enum(FEASIBILITY_NEEDS)).min(1),
          })
          .strict(),
      )
      .length(4),
    biomarker_words: z.array(z.string().min(2)).min(1),
    glossary: z
      .array(
        z
          .object({
            term: z.string().min(2),
            group: z.enum(FEASIBILITY_GLOSSARY_GROUPS),
            match: z.array(z.string().min(2)).min(1),
            text: z.string().min(20).max(400),
          })
          .strict(),
      )
      .min(1),
  })
  .strict()
  .superRefine((f, ctx) => {
    const seen = new Map<string, string>();
    for (const g of f.glossary)
      for (const m of g.match) {
        const k = m.toLowerCase();
        if (seen.has(k)) ctx.addIssue({ code: "custom", message: `Glossary: "${m}" is matched by both "${seen.get(k)}" and "${g.term}"` });
        seen.set(k, g.term);
      }
    const types = f.study_types.map((t) => t.id);
    if (new Set(types).size !== types.length) ctx.addIssue({ code: "custom", message: "Each study type once" });
  });
export type FeasibilityTermsFile = z.infer<typeof FeasibilityTermsFileSchema>;

/**
 * Suggestions for settling feasibility blockers (content/feasibility/guidance.yaml): cited references,
 * where to look codes up per domain, and a playbook of open decisions with options that settle them.
 */
const FZ_KINDS = ["inclusion", "exclusion", "index", "arm", "outcome", "covariate", "period"] as const;
const FZ_DOMAINS = ["condition", "drug", "measurement", "procedure", "demographic", "observation", "death", "other"] as const;
const httpsUrl = z.string().regex(/^https:\/\/[^\s]+$/, "an https address");
export const FeasibilityGuidanceFileSchema = z
  .object({
    references: z.array(z.object({ id: z.string().regex(/^[a-z0-9-]+$/), title: z.string().min(10), url: httpsUrl }).strict()).min(1),
    code_help: z
      .array(
        z
          .object({
            domain: z.enum(FZ_DOMAINS),
            system: z.enum(["ICD-10", "ICD-10-CM", "ATC", "LOINC", "SNOMED CT", "OMOP"]),
            example: z.string().min(3),
            what: z.string().min(20).max(400),
            find_title: z.string().min(3),
            find_url: httpsUrl,
          })
          .strict(),
      )
      .min(1),
    playbook: z.array(
      z
        .object({
          id: z.string().regex(/^[a-z0-9-]+$/),
          title: z.string().min(5),
          match: z.array(z.string().min(2)).min(1),
          advice: z.string().min(20).max(1200),
          references: z.array(z.string()),
          options: z
            .array(
              z
                .object({
                  id: z.string().regex(/^[a-z0-9-]+$/),
                  label: z.string().min(5),
                  why: z.string().min(10).max(600).optional(),
                  reference: z.string().optional(),
                  settle: z.string().min(10).max(500),
                  placeholder: z.string().min(10).max(300).optional(),
                  add_items: z
                    .array(
                      z
                        .object({
                          kind: z.enum(FZ_KINDS),
                          domain: z.enum(FZ_DOMAINS),
                          wording: z.string().min(3).max(500),
                          window: z.string().max(300).optional(),
                        })
                        .strict(),
                    )
                    .optional(),
                })
                .strict(),
            )
            .min(1),
        })
        .strict(),
    ),
  })
  .strict()
  .superRefine((f, ctx) => {
    const refs = new Set(f.references.map((r) => r.id));
    if (refs.size !== f.references.length) ctx.addIssue({ code: "custom", message: "Guidance: each reference id once" });
    const ids = f.playbook.map((p) => p.id);
    if (new Set(ids).size !== ids.length) ctx.addIssue({ code: "custom", message: "Guidance: each playbook id once" });
    for (const p of f.playbook) {
      for (const r of p.references) if (!refs.has(r)) ctx.addIssue({ code: "custom", message: `Guidance ${p.id}: unknown reference "${r}"` });
      for (const o of p.options) if (o.reference && !refs.has(o.reference)) ctx.addIssue({ code: "custom", message: `Guidance ${p.id}/${o.id}: unknown reference "${o.reference}"` });
      const opts = p.options.map((o) => o.id);
      if (new Set(opts).size !== opts.length) ctx.addIssue({ code: "custom", message: `Guidance ${p.id}: each option id once` });
    }
    const domains = f.code_help.map((c) => c.domain);
    if (new Set(domains).size !== domains.length) ctx.addIssue({ code: "custom", message: "Guidance: one code_help entry per domain" });
  });
export type FeasibilityGuidanceFile = z.infer<typeof FeasibilityGuidanceFileSchema>;

/** The questions every hospital is asked (content/feasibility/hospital-questions.yaml). */
const HospitalStandard = z
  .object({ id: z.string().regex(/^[a-z]+$/), short: z.string().min(3).max(24), text: z.string().min(15).max(300).regex(/\?$/, "a question"), answer: z.enum(["number", "yesno", "text"]) })
  .strict();
export const HospitalQuestionsFileSchema = z
  .object({ before: z.array(HospitalStandard).min(1), after: z.array(HospitalStandard).min(1) })
  .strict()
  .superRefine((f, ctx) => {
    const ids = [...f.before, ...f.after].map((q) => q.id);
    if (new Set(ids).size !== ids.length) ctx.addIssue({ code: "custom", message: "Hospital questions: each id once" });
    for (const id of ["eligible", "interest"]) if (!ids.includes(id)) ctx.addIssue({ code: "custom", message: `Hospital questions: "${id}" is needed (the page's figures are worked out from it)` });
  });
export type HospitalQuestionsFile = z.infer<typeof HospitalQuestionsFileSchema>;

/** The fictional sample feasibility study (content/feasibility/sample-study.yaml). */
const SampleCode = z.object({ system: z.enum(["ICD-10", "ICD-10-CM", "ATC", "LOINC", "SNOMED CT", "OMOP"]), code: z.string() }).strict();
const SampleAssessment = z
  .object({
    verdict: z.string(),
    rationale: z.string().min(10),
    approach: z.string().default(""),
    limits: z.string().default(""),
    nextSteps: z.array(z.object({ action: z.string(), owner: z.string(), date: z.string() }).strict()).min(1),
  })
  .strict();
const fictional = (s: string) => /\(fictional/.test(s);
/** What a place that ran the queries gave. */
const SampleCounts = {
  dataAsOf: z.string().optional(),
  governance: z.array(z.object({ step: z.string(), duration: z.string() }).strict()).optional(),
  fit: z.record(z.string(), z.enum(["yes", "partly", "no", "unknown"])).optional(),
  counts: z.record(z.string(), z.union([z.number().nonnegative(), z.literal("small")])).optional(),
};
export const FeasibilitySampleFileSchema = z
  .object({
    study: z
      .object({
        title: z.string().min(3),
        customer: z.string().refine(fictional, "the sample's customer must be marked (fictional)"),
        protocol_ref: z.string(),
        lead: z.string(),
        study_types: z.array(z.enum(["descriptive", "comparative", "burden", "biomarker"])).min(1),
        condition: z.string(),
        countries: z.array(z.string()),
        protocol: z.string().min(40),
      })
      .strict(),
    items: z.array(
      z
        .object({
          key: z.string().regex(/^[a-z0-9]+$/),
          kind: z.enum(["inclusion", "exclusion", "index", "arm", "outcome", "covariate", "period"]),
          domain: z.enum(["condition", "drug", "measurement", "procedure", "demographic", "observation", "death", "other"]),
          arm: z.string().optional(),
          wording: z.string().min(3),
          quote: z.string(),
          values: z.record(z.string(), z.union([z.number(), z.string()])).optional(),
          codes: z.array(SampleCode).optional(),
        })
        .strict(),
    ),
    public: z
      .object({
        records: z.array(
          z
            .object({
              id: z.string(),
              source: z.string(),
              label: z.string(),
              title: z.string().refine(fictional, "every sample record is marked (fictional)"),
              holder: z.string().refine(fictional, "every sample holder is marked (fictional)"),
              size: z.string(),
              countries: z.array(z.string()),
              dataModel: z.string().nullable(),
              genomic: z.boolean().nullable(),
              linkage: z.boolean().nullable(),
              from: z.string().nullable(),
            })
            .strict(),
        ),
        institutions: z.array(
          z
            .object({
              key: z.string(),
              name: z.string().refine(fictional, "every sample institution is marked (fictional)"),
              city: z.string(),
              country: z.string(),
              studies: z.number().int(),
              observational: z.number().int(),
              recruiting: z.number().int(),
              recent: z.number().int(),
              papers: z.number().int().nullable(),
            })
            .strict(),
        ),
        /** The studies behind the ranking, and the words they share with the criteria. */
        studies: z.array(z.object({ key: z.string(), title: z.string().refine(fictional, "every sample study is marked (fictional)"), type: z.string(), start: z.string(), words: z.array(z.string()), at: z.array(z.string()) }).strict()),
        candidates: z.array(z.string()),
        /** The hospitals asked, with their fictional answers by question id. */
        hospitals: z
          .object({
            about: z.string().min(40),
            criteria: z.array(z.string()).min(1),
            questions: z.array(z.object({ id: z.string().regex(/^q[a-z0-9]+$/), short: z.string().max(24), text: z.string(), answer: z.enum(["number", "yesno", "text"]), items: z.array(z.string()) }).strict()),
            asked: z.array(
              z
                .object({
                  key: z.string(),
                  rank: z.number().int().positive(),
                  status: z.enum(["sent", "answered", "declined"]),
                  reason: z.string().optional(),
                  ...SampleCounts,
                  answers: z.record(z.string(), z.object({ value: z.string().default(""), text: z.string().default("") }).strict()).default({}),
                })
                .strict(),
            ),
          })
          .strict(),
        fit: z.record(z.string(), z.record(z.string(), z.enum(["yes", "partly", "no", "unknown"]))),
        assessment: SampleAssessment,
      })
      .strict(),
    partners: z.array(
      z
        .object({
          name: z.string().refine((s) => /\(fictional, sample\)$/.test(s), 'sample partners end with "(fictional, sample)"'),
          country: z.string(),
          setting: z.string().optional(),
          dataModel: z.string().optional(),
          dataPeriod: z.string().optional(),
          status: z.enum(["received", "declined", "excluded"]),
          reason: z.string().optional(),
          ...SampleCounts,
        })
        .strict(),
    ),
    assessment: SampleAssessment,
  })
  .strict();
export type FeasibilitySampleFile = z.infer<typeof FeasibilitySampleFileSchema>;
