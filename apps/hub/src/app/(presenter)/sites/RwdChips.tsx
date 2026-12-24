import Link from "next/link";
import type { ErnBadgeInfo } from "@/lib/ern-model";
import { rwdChipText, type EvidenceSource, type RwdChip } from "@/lib/rwd-overview-model";
import { ErnBadge } from "./ErnBadge";
import { EhdenBadge } from "./EhdenBadge";

const q = (o: Record<string, string | string[] | undefined>) => {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(o)) for (const x of Array.isArray(v) ? v : v ? [v] : []) if (x) p.append(k, x);
  return p.toString();
};
const TESTID: Record<EvidenceSource, string> = {
  ema: "si-rwd-xref",
  emaStudies: "si-emastudy-xref",
  hdruk: "si-hdr-xref",
  hdhfr: "si-hdh-xref",
  hri: "si-hri-xref",
  bbmri: "si-bbmri-xref",
  erdri: "si-erdri-xref",
};

/**
 * One line of real-world data on a registry row: a chip per source with the institution's records that
 * name the searched condition (each opens that source's tab with the same search, filtered to the
 * institution), and "All sources". ERN and EHDEN memberships are not about one condition, so they sit
 * apart and say so.
 */
export function RwdChips(p: { rorId: string; condition: string; countries: string[]; chips?: RwdChip[]; ern?: ErnBadgeInfo; ehden?: string[] }) {
  const chips = p.chips ?? [];
  const networks = !!p.ern || !!p.ehden?.length;
  if (!chips.length && !networks) return null;
  return (
    <span className="si-place si-rwd" data-testid="si-rwd">
      {chips.length > 0 && (
        <>
          <span className="muted">{p.condition ? `Real-world data on ${p.condition}:` : "Real-world data:"}</span>{" "}
          {chips.map((c) => {
            const t = rwdChipText(c, p.condition);
            return (
              <Link key={c.source} href={c.href} className="si-rwd-chip" data-testid={TESTID[c.source]} aria-label={t.full} title={t.full}>
                {t.text}
              </Link>
            );
          })}
          <Link href={`/sites?${q({ mode: "rwd", cat: "all", go: "1", condition: p.condition, countries: p.countries, weak: "1", focus: `ror:${p.rorId}` })}`} className="si-rwd-all" data-testid="si-rwd-all">
            All sources →
          </Link>
        </>
      )}
      {networks && (
        <span className="si-rwd-networks" data-testid="si-rwd-networks">
          <span className="muted" title="Membership of a network or partner list: not about one condition">{chips.length ? " · Networks (any condition):" : "Networks (any condition):"}</span>{" "}
          <ErnBadge info={p.ern} compact />
          <EhdenBadge names={p.ehden} compact />
        </span>
      )}
    </span>
  );
}
