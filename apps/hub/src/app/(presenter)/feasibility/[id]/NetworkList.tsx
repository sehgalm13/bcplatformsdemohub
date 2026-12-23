import Link from "next/link";
import { LIST_LABEL, PARTNER_LISTS, PARTNER_NETWORK_URL, type NetworkMeta, type PartnerList } from "@/lib/partner-import-model";
import type { MembersMeta } from "@/lib/partner-match-model";

/**
 * BC Platforms' partner lists as the Feasibility module sees them: each file's last upload, read only.
 * The files are uploaded on the Data partners page (`/partners`), the single source for partners.
 */
export function NetworkList({ meta, members }: { meta: Record<PartnerList, NetworkMeta | null>; members: MembersMeta | null }) {
  const line = (l: PartnerList) => {
    const m = meta[l];
    return m ? `${LIST_LABEL[l]}: ${m.partners}, uploaded on ${m.at.slice(0, 10)} by ${m.by} (${m.file}).` : `${LIST_LABEL[l]}: not uploaded to the hub yet.`;
  };
  return (
    <div className="fz-network" data-testid="fz-network">
      <p>
        <strong>Our data partners and data networks</strong> come from the files uploaded on the{" "}
        <Link href="/partners" data-testid="fz-network-manage">
          Data partners page
        </Link>{" "}
        (exports of the{" "}
        <a href={PARTNER_NETWORK_URL} target="_blank" rel="noreferrer" data-testid="fz-network-link">
          Unify data partner app ↗
        </a>
        ).
      </p>
      {PARTNER_LISTS.map((l) => (
        <p key={l} className="small muted" data-testid={`fz-network-meta-${l}`}>
          {line(l)}
        </p>
      ))}
      <p className="small muted" data-testid="fz-network-meta-members">
        {members
          ? `Network members: ${members.members - members.unnamed} named members of ${members.networks.join(", ")}, uploaded on ${members.at.slice(0, 10)} by ${members.by} (${members.file}).`
          : "Network members: not uploaded to the hub yet."}
      </p>
    </div>
  );
}
