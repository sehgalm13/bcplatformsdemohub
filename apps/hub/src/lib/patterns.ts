import "server-only";
import { REF_RE, loadPatterns, renderRefs, type Capability } from "@demo-hub/content";
import { getContent, simulatorPreset } from "./content";
import { SimulatorError, runFeasibility } from "./simulator";
import { fromSearchParams } from "./simulator-query";

/** Product names per offering, for the "How BC Platforms supports this" line. */
const PRODUCT: Record<Capability["offering"], string> = {
  network: "Partner network",
  mosaic: "BC Mosaic",
  unify: "BC Unify",
  catalyst: "BC Catalyst",
  common: "BC Platforms",
};

export interface PatternView {
  id: string;
  title: string;
  tagline: string;
  hub: string;
  rulesEditable: boolean;
  nodes: { kind: "holder" | "tre" | "platform"; label?: string; mode?: "pooled" | "code" }[];
  typicalUse: string;
  compare: { leaves_holder: string; sees_records: string; holder_approves: string };
  products: { product: string; name: string; roadmap: boolean }[];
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
  pending: string[];
  counts: FederatedCounts | null;
}

/**
 * Everything the data access patterns page and embed need. `query` is a simulator question:
 * the federated query pattern shows real counts from the synthetic extract for it.
 */
export async function patternsProps(query: URLSearchParams): Promise<PatternsProps> {
  const c = getContent();
  const file = loadPatterns(c.root);
  const plain = (t: string) => renderRefs(t, { claims: c.claims, capabilities: c.capabilities });
  const caps = new Map(c.capabilities.map((x) => [x.id, x]));

  const patterns: PatternView[] = file.patterns.map((p) => ({
    id: p.id,
    title: plain(p.title),
    tagline: plain(p.tagline),
    hub: plain(p.hub),
    rulesEditable: p.rules_editable,
    nodes: p.nodes.map((n) => ({ kind: n.kind, label: n.label && plain(n.label), mode: n.mode })),
    typicalUse: plain(p.typical_use),
    compare: {
      leaves_holder: plain(p.compare.leaves_holder),
      sees_records: plain(p.compare.sees_records),
      holder_approves: plain(p.compare.holder_approves),
    },
    products: p.products.map((id) => {
      const cap = caps.get(id)!;
      return { product: PRODUCT[cap.offering], name: cap.name, roadmap: cap.status === "roadmap" };
    }),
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

  // The product behind the data-holder line is the offering of its first capability reference.
  const firstCap = [...file.at_data_holder.matchAll(REF_RE)].find((m) => m[1] === "cap")?.[2];
  const atDataHolder = {
    product: firstCap && caps.get(firstCap) ? PRODUCT[caps.get(firstCap)!.offering] : "",
    text: plain(file.at_data_holder),
  };

  return {
    patterns,
    footer: plain(file.footer),
    atDataHolder,
    // The marker stays in the YAML for claims:check; the page shows a "Claim pending approval" tag.
    pending: file.pending.map((t) => plain(t).replace(/^TODO-CLAIM:?\s*/, "")),
    counts: await federatedCounts(query, c),
  };
}

async function federatedCounts(query: URLSearchParams, c: ReturnType<typeof getContent>): Promise<FederatedCounts | null> {
  let q = query;
  if (!q.get("indication")) {
    const flagship = c.storylines.find((s) => s.kind === "flagship" && s.audience.indication);
    q = new URLSearchParams(flagship ? simulatorPreset(flagship, c) : `indication=${c.synthetic.indications[0].id}`);
  }
  const input = fromSearchParams(q);
  if (!input.countries.length) input.countries = c.synthetic.countries.map((x) => x.code);
  try {
    const r = await runFeasibility(input);
    const known = r.bySite.filter((s) => s.count.value !== null && s.count.value > 0).sort((a, b) => b.count.value! - a.count.value!);
    const small = r.bySite.find((s) => s.count.value === null);
    // Two of the largest sites and, where there is one, a small site to show suppression.
    const picked = [known[0], known[1], small ?? known[2]].filter(Boolean);
    if (picked.length < 3) return null;
    const sum = picked.reduce((n, s) => n + (s.count.value ?? 0), 0);
    return {
      sites: picked.map((s) => ({ name: s.name, display: s.count.display })),
      total: `${sum.toLocaleString("en-GB")}${small ? " plus <10" : ""}`,
      question: r.criteria.join(" · "),
    };
  } catch (e) {
    if (e instanceof SimulatorError) return null;
    throw e;
  }
}
