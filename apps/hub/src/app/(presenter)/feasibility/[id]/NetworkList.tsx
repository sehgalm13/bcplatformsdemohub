import Link from "next/link";
import { PARTNER_LISTS, type NetworkMeta, type PartnerList } from "@/lib/partner-import-model";
import type { MembersMeta } from "@/lib/partner-match-model";

const SHORT: Record<PartnerList, string> = { direct: "direct partners", network: "data networks" };

/**
 * BC Platforms' partner lists as the Feasibility module sees them, on one line: what each file holds and when it was
 * uploaded. The files are uploaded on the Data partners page (`/partners`), the single source for partners.
 */
export function NetworkList({ meta, members }: { meta: Record<PartnerList, NetworkMeta | null>; members: MembersMeta | null }) {
  return (
    <p className="small muted fz-network" data-testid="fz-network">
      Partner lists:{" "}
      {PARTNER_LISTS.map((l) => {
        const m = meta[l];
        return (
          <span key={l} data-testid={`fz-network-meta-${l}`} title={m ? `${m.file}, uploaded by ${m.by}` : undefined}>
            {m ? `${m.partners} ${m.partners === 1 ? SHORT[l].slice(0, -1) : SHORT[l]} (${m.at.slice(0, 10)})` : `${SHORT[l]} not uploaded`}
            {" · "}
          </span>
        );
      })}
      <span data-testid="fz-network-meta-members">{members ? `${members.members - members.unnamed} network members (${members.at.slice(0, 10)})` : "network members not uploaded"}</span>
      {" · "}
      <Link href="/partners" data-testid="fz-network-manage">
        Data partners page
      </Link>
    </p>
  );
}
