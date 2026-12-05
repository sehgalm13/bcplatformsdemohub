import "server-only";
import { PERSONA_EYEBROW, loadPatterns } from "@demo-hub/content";
import { getContent, simulatorPreset } from "./content";
import { evidenceFor, type Evidence } from "./evidence";
import { SimulatorError } from "./simulator";
import { fromSearchParams } from "./simulator-query";

export interface PatternView {
  id: string;
  title: string;
  tagline: string;
  /** Start state: harmonization to OMOP at each data holder, before any request. */
  harmonize: string;
  hub: string;
  rulesEditable: boolean;
  nodes: { kind: "holder" | "tre" | "platform"; label?: string; mode?: "pooled" | "code" }[];
  typicalUse: string;
  travels: string;
  returns: string;
  evidence: { persona: string; use: string; question: string }[];
  compare: { leaves_holder: string; sees_records: string; holder_approves: string };
  products: { product: string; name: string }[];
  steps: {
    caption: string;
    send?: string;
    dir?: "out" | "in";
    who: "all" | "pooled" | "code";
    local?: string;
    hub?: string;
    export?: string;
  }[];
}

export interface FederatedCounts {
  /** One per data holder in the federated query pattern: synthetic sites from the simulator. */
  sites: { name: string; display: string }[];
  total: string;
  question: string;
}

export interface PatternsProps {
  patterns: PatternView[];
  footer: string;
  atDataHolder: { product: string; text: string };
  counts: FederatedCounts | null;
  /** The in-depth evidence view for the current question (null if the extract is missing). */
  evidence: Evidence | null;
  indications: { id: string; name: string }[];
  indication: string;
}

/**
 * Everything the data access patterns page and embed need. `query` is a simulator question:
 * the federated query pattern shows real counts from the synthetic extract for it.
 */
export async function patternsProps(query: URLSearchParams): Promise<PatternsProps> {
  const c = getContent();
  const file = loadPatterns(c.root);
  const plain = (t: string) => t;

  const patterns: PatternView[] = file.patterns.map((p) => ({
    id: p.id,
    title: plain(p.title),
    tagline: plain(p.tagline),
    harmonize: plain(p.harmonize),
    hub: plain(p.hub),
    rulesEditable: p.rules_editable,
    nodes: p.nodes.map((n) => ({ kind: n.kind, label: n.label && plain(n.label), mode: n.mode })),
    typicalUse: plain(p.typical_use),
    travels: plain(p.travels),
    returns: plain(p.returns),
    evidence: p.evidence.map((e) => ({
      persona: PERSONA_EYEBROW[e.persona].replace(/^For /, ""),
      use: plain(e.use),
      question: plain(e.question),
    })),
    compare: {
      leaves_holder: plain(p.compare.leaves_holder),
      sees_records: plain(p.compare.sees_records),
      holder_approves: plain(p.compare.holder_approves),
    },
    products: p.products,
    steps: p.steps.map((s) => ({
      caption: plain(s.caption),
      send: s.send,
      dir: s.dir,
      who: s.who,
      local: s.local && plain(s.local),
      hub: s.hub && plain(s.hub),
      export: s.export && plain(s.export),
    })),
  }));

  const atDataHolder = { product: file.at_data_holder.product, text: file.at_data_holder.name };

  return {
    patterns,
    footer: plain(file.footer),
    atDataHolder,
    ...(await evidenceProps(query, c)),
  };
}

/** The question: from the query, or the flagship storyline's question by default; all countries unless given. */
async function evidenceProps(query: URLSearchParams, c: ReturnType<typeof getContent>) {
  let q = query;
  if (!q.get("indication")) {
    const flagship = c.storylines.find((s) => s.kind === "flagship" && s.audience.indication);
    q = new URLSearchParams(flagship ? simulatorPreset(flagship, c) : `indication=${c.synthetic.indications[0].id}`);
  }
  const input = fromSearchParams(q);
  if (!input.countries.length) input.countries = c.synthetic.countries.map((x) => x.code);
  const indications = c.synthetic.indications.map((i) => ({ id: i.id, name: i.name }));
  let evidence: Evidence | null = null;
  try {
    evidence = await evidenceFor(input);
  } catch (e) {
    if (!(e instanceof SimulatorError)) throw e;
  }
  // Federated query nodes: two of the largest sites and, where there is one, a small site.
  let counts: FederatedCounts | null = null;
  if (evidence && evidence.sites.length >= 2) {
    const picked = [
      ...evidence.sites.slice(0, 2).map((s) => ({ name: s.name, display: s.n.display, value: s.n.value ?? 0 })),
      evidence.small
        ? { ...evidence.small, value: 0 }
        : evidence.sites[2] && { name: evidence.sites[2].name, display: evidence.sites[2].n.display, value: evidence.sites[2].n.value ?? 0 },
    ].filter(Boolean) as { name: string; display: string; value: number }[];
    if (picked.length === 3) {
      const sum = picked.reduce((n, s) => n + s.value, 0);
      counts = {
        sites: picked.map(({ name, display }) => ({ name, display })),
        total: `${sum.toLocaleString("en-GB")}${evidence.small ? " plus <10" : ""}`,
        question: evidence.question.join(" · "),
      };
    }
  }
  return { evidence, counts, indications, indication: input.indication };
}
