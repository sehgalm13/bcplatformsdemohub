import Link from "next/link";
import type { ErnBadgeInfo } from "@/lib/ern-model";
import { ErnBadge } from "./ErnBadge";
import { EhdenBadge } from "./EhdenBadge";

type Held = { holderId: string; names: string[] };
const q = (o: Record<string, string | string[] | undefined>) => {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(o)) for (const x of Array.isArray(v) ? v : v ? [v] : []) if (x) p.append(k, x);
  return p.toString();
};
const n = (k: number, one: string, many: string) => `${k} ${k === 1 ? one : many}`;
const named = (names: string[]) => (names.length ? `: ${names.slice(0, 3).join("; ")}${names.length > 3 ? ` and ${names.length - 3} more` : ""}` : "");

/**
 * One line of real-world data on a registry row, instead of a line per source: a short chip per source
 * where the institution's ROR organisation appears (each opens that source's tab filtered to it, its full
 * sentence as label and tooltip), the ERN and EHDEN badges, and "All sources" (the overview focused on
 * this institution).
 */
export function RwdChips(p: {
  rorId: string;
  condition: string;
  countries: string[];
  ema?: Held;
  studies?: { key: string; n: number };
  hdr?: Held;
  hdh?: Held;
  hri?: Held;
  bbmri?: { biobankId: string; names: string[] };
  erdri?: Held;
  ern?: ErnBadgeInfo;
  ehden?: string[];
}) {
  const chips: { testid: string; href: string; text: string; full: string }[] = [];
  if (p.ema)
    chips.push({ testid: "si-rwd-xref", href: `/sites?${q({ mode: "rwd", go: "1", holder: p.ema.holderId })}`, text: n(p.ema.names.length, "EMA data source", "EMA data sources"), full: `Holds ${n(p.ema.names.length, "data source", "data sources")} in the EMA catalogue${named(p.ema.names)}` });
  if (p.studies)
    chips.push({ testid: "si-emastudy-xref", href: `/sites?${q({ mode: "rwd", view: "studies", go: "1", inst: p.studies.key })}`, text: n(p.studies.n, "EMA study", "EMA studies"), full: `Conducted ${n(p.studies.n, "real-world study", "real-world studies")} in the EMA catalogue` });
  if (p.hdr)
    chips.push({ testid: "si-hdr-xref", href: `/sites?${q({ mode: "rwd", cat: "hdruk", go: "1", holder: p.hdr.holderId })}`, text: n(p.hdr.names.length, "HDR UK dataset", "HDR UK datasets"), full: `Publishes ${n(p.hdr.names.length, "dataset", "datasets")} on the HDR UK Gateway${named(p.hdr.names)}` });
  if (p.hdh)
    chips.push({ testid: "si-hdh-xref", href: `/sites?${q({ mode: "rwd", cat: "hdhfr", go: "1", holder: p.hdh.holderId })}`, text: n(p.hdh.names.length, "French catalogue dataset", "French catalogue datasets"), full: `Holds ${n(p.hdh.names.length, "dataset", "datasets")} in the French national catalogue${named(p.hdh.names)}` });
  if (p.hri)
    chips.push({ testid: "si-hri-xref", href: `/sites?${q({ mode: "rwd", cat: "hri", go: "1", holder: p.hri.holderId })}`, text: n(p.hri.names.length, "Health-RI dataset", "Health-RI datasets"), full: `Holds ${n(p.hri.names.length, "dataset", "datasets")} in the Health-RI catalogue${named(p.hri.names)}` });
  if (p.bbmri)
    chips.push({ testid: "si-bbmri-xref", href: `/sites?${q({ mode: "rwd", cat: "bbmri", go: "1", condition: p.condition, biobank: p.bbmri.biobankId })}`, text: n(p.bbmri.names.length, "biobank collection", "biobank collections"), full: `${n(p.bbmri.names.length, "sample collection", "sample collections")} in the BBMRI-ERIC Directory` });
  if (p.erdri)
    chips.push({ testid: "si-erdri-xref", href: `/sites?${q({ mode: "rwd", cat: "erdri", go: "1", holder: p.erdri.holderId })}`, text: n(p.erdri.names.length, "rare disease registry", "rare disease registries"), full: `Holds ${n(p.erdri.names.length, "rare disease registry", "rare disease registries")} in ERDRI${named(p.erdri.names)}` });
  if (!chips.length && !p.ern && !p.ehden?.length) return null;
  return (
    <span className="si-place si-rwd" data-testid="si-rwd">
      <span className="muted">Real-world data:</span>{" "}
      {chips.map((c) => (
        <Link key={c.testid} href={c.href} className="si-rwd-chip" data-testid={c.testid} aria-label={c.full} title={c.full}>
          {c.text}
        </Link>
      ))}
      <ErnBadge info={p.ern} compact />
      <EhdenBadge names={p.ehden} compact />
      {chips.length > 0 && (
        <Link href={`/sites?${q({ mode: "rwd", cat: "all", go: "1", condition: p.condition, countries: p.countries, weak: "1", focus: `ror:${p.rorId}` })}`} className="si-rwd-all" data-testid="si-rwd-all">
          All sources →
        </Link>
      )}
    </span>
  );
}
