import Link from "next/link";
import { memberLabel, type ErnBadgeInfo } from "@/lib/ern-model";

/**
 * "ERN member: EURACAN, PaedCAN (full member); coordinates EURACAN" on a row whose ROR organisation is a member hospital of a
 * European Reference Network. Links to the hospital in the ERN tab. Memberships of one type are grouped.
 */
export function ErnBadge({ info }: { info?: ErnBadgeInfo }) {
  if (!info?.members.length) return null;
  const byType = new Map<string, string[]>();
  for (const m of info.members) byType.set(m.type, [...(byType.get(m.type) ?? []), m.network]);
  const parts = [...byType.entries()].map(([t, nets]) => `${nets.slice(0, 4).join(", ")}${nets.length > 4 ? ` and ${nets.length - 4} more` : ""} (${memberLabel(t).toLowerCase()})`);
  const coord = info.members.filter((m) => m.coordinator).map((m) => m.network);
  if (coord.length) parts.push(`coordinates ${coord.join(", ")}`);
  return (
    <span className="si-place small" data-testid="si-ern">
      <span className="chip">ERN member</span>{" "}
      <Link href={`/sites?mode=rwd&cat=ern&hospital=${encodeURIComponent(info.hospitalId)}`} title={`${info.hospital}: its European Reference Networks`}>
        {parts.join("; ")}
      </Link>
    </span>
  );
}
