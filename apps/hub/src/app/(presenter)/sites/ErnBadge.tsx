import { SiteLink } from "@/components/sites/SiteLink";
import { memberLabel, type ErnBadgeInfo } from "@/lib/ern-model";

/**
 * "ERN member: EURACAN, PaedCAN (full member); coordinates EURACAN" on a row whose ROR organisation is a member hospital of a
 * European Reference Network. Links to the hospital in the ERN tab. Memberships of one type are grouped.
 */
/** `of`: the address of the search the row belongs to, so that the hospital opens within it. */
export function ErnBadge({ info, compact, of }: { info?: ErnBadgeInfo; compact?: boolean; of: string }) {
  if (!info?.members.length) return null;
  const byType = new Map<string, string[]>();
  for (const m of info.members) byType.set(m.type, [...(byType.get(m.type) ?? []), m.network]);
  const parts = [...byType.entries()].map(([t, nets]) => `${nets.slice(0, 4).join(", ")}${nets.length > 4 ? ` and ${nets.length - 4} more` : ""} (${memberLabel(t).toLowerCase()})`);
  const coord = info.members.filter((m) => m.coordinator).map((m) => m.network);
  if (coord.length) parts.push(`coordinates ${coord.join(", ")}`);
  const scope = new URLSearchParams([...new URLSearchParams(of)].filter(([k]) => k === "condition" || k === "countries"));
  const query = `mode=rwd&cat=ern&${scope}&whole=countries&hospital=${encodeURIComponent(info.hospitalId)}`;
  if (compact) {
    const nets = info.members.map((m) => m.network);
    const full = `ERN member: ${parts.join("; ")}`;
    return (
      <SiteLink query={query} className="si-rwd-chip si-rwd-badge" data-testid="si-ern" aria-label={full} title={full}>
        ERN: {nets.slice(0, 3).join(", ")}
        {nets.length > 3 ? ` +${nets.length - 3}` : ""}
      </SiteLink>
    );
  }
  return (
    <span className="si-place small" data-testid="si-ern">
      <span className="chip">ERN member</span>{" "}
      <SiteLink query={query} title={`${info.hospital}: its European Reference Networks`}>
        {parts.join("; ")}
      </SiteLink>
    </span>
  );
}
