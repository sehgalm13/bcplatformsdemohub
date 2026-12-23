import { FIELD_LABEL, LIST_LABEL, PARTNER_LISTS, PARTNER_NETWORK_URL, type NetworkMeta, type PartnerField, type PartnerList } from "@/lib/partner-import-model";
import { MEMBER_LABEL, type MembersMeta } from "@/lib/partner-match-model";
import { uploadNetworkMembers, uploadPartnerNetwork } from "../actions";

const FIELDS = Object.keys(FIELD_LABEL) as PartnerField[];

/**
 * BC Platforms' partner lists: the link to them in Unify, each list's last upload, the data networks' members,
 * and (admins) one upload per file. Shown in the Partners step and, folded, in the Public search step.
 */
export function NetworkList({ studyId, meta, members, isAdmin, tab }: { studyId: string; meta: Record<PartnerList, NetworkMeta | null>; members: MembersMeta | null; isAdmin: boolean; tab: "partners" | "public" }) {
  const line = (l: PartnerList) => {
    const m = meta[l];
    return m ? `${LIST_LABEL[l]}: ${m.partners}, uploaded on ${m.at.slice(0, 10)} by ${m.by} (${m.file}).` : `${LIST_LABEL[l]}: not uploaded to the hub yet.`;
  };
  return (
    <div className="fz-network" data-testid="fz-network">
      <p>
        <strong>Our data partners and data networks:</strong>{" "}
        <a href={PARTNER_NETWORK_URL} target="_blank" rel="noreferrer" data-testid="fz-network-link">
          open the lists in Unify ↗
        </a>{" "}
        <span className="small muted">(BC Platforms sign-in)</span>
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
      {!isAdmin && (PARTNER_LISTS.some((l) => !meta[l]) || !members) && <p className="small muted">An admin uploads the lists.</p>}
      {isAdmin && (
        <details className="fz-network-upload" data-testid="fz-network-upload">
          <summary>Upload or update the lists (admins)</summary>
          <ol className="small">
            <li>
              Open the{" "}
              <a href={PARTNER_NETWORK_URL} target="_blank" rel="noreferrer">
                data partner app in Unify
              </a>{" "}
              and export each list as CSV: direct data partners and data networks are two files.
            </li>
            <li>Upload each file in its own box below. A file updates only its own list: names are matched (case ignored), new ones are added, known ones updated, none are deleted.</li>
            <li>
              The networks&apos; members are a third file the team keeps, read from each network&apos;s own public pages: one row per member with the columns {Object.values(MEMBER_LABEL).join(", ")}. A row without a member name records a network whose members are not published. Each upload replaces the previous members file.
            </li>
          </ol>
          <p className="small muted">
            Read from the two Unify files: {FIELDS.map((f) => FIELD_LABEL[f]).join(", ")} (columns found by their names, e.g. &quot;Partner&quot;, &quot;Network&quot; or &quot;Organisation&quot; for the name). Columns about people (contacts, emails, phones, owners, leads) are never read, and a cell holding an email address or a phone number is left out. The files themselves are not kept.
          </p>
          {PARTNER_LISTS.map((l) => (
            <form key={l} action={uploadPartnerNetwork} className="fz-network-form" data-testid={`fz-network-form-${l}`}>
              <input type="hidden" name="id" value={studyId} />
              <input type="hidden" name="list" value={l} />
              <input type="hidden" name="tab" value={tab} />
              <label>
                {LIST_LABEL[l]} <span className="small muted">(CSV export)</span>
                <input type="file" name="file" accept=".csv,.tsv,.txt,.xlsx" required data-testid={`fz-network-file-${l}`} />
              </label>
              <button type="submit" className="secondary" data-testid={`fz-network-submit-${l}`}>
                Upload {LIST_LABEL[l].toLowerCase()}
              </button>
              {meta[l] && (
                <p className="small muted" data-testid={`fz-network-columns-${l}`}>
                  Last upload read {Object.entries(meta[l]!.used).map(([f, h]) => `${FIELD_LABEL[f as PartnerField]} from "${h}"`).join(", ")}
                  {meta[l]!.ignored.length ? `; not used: ${meta[l]!.ignored.join(", ")}` : ""}
                  {meta[l]!.personal.length ? `; not read (about people): ${meta[l]!.personal.join(", ")}` : ""}.
                </p>
              )}
            </form>
          ))}
          <form action={uploadNetworkMembers} className="fz-network-form" data-testid="fz-network-form-members">
            <input type="hidden" name="id" value={studyId} />
            <input type="hidden" name="tab" value={tab} />
            <label>
              Members of the data networks <span className="small muted">(CSV the team keeps)</span>
              <input type="file" name="file" accept=".csv,.tsv,.txt,.xlsx" required data-testid="fz-network-file-members" />
            </label>
            <button type="submit" className="secondary" data-testid="fz-network-submit-members">
              Upload network members
            </button>
          </form>
        </details>
      )}
    </div>
  );
}
