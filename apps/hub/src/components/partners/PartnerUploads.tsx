import { FIELD_LABEL, LIST_LABEL, PARTNER_LISTS, PARTNER_NETWORK_URL, type NetworkMeta, type PartnerField, type PartnerList } from "@/lib/partner-import-model";
import { MEMBER_LABEL, type MembersMeta } from "@/lib/partner-match-model";
import { uploadNetworkMembers, uploadPartnerList } from "@/app/(presenter)/partners/actions";

const FIELDS = Object.keys(FIELD_LABEL) as PartnerField[];
const day = (iso: string) => iso.slice(0, 10);

const WHAT: Record<PartnerList | "members", { title: string; from: React.ReactNode; does: string }> = {
  direct: {
    title: LIST_LABEL.direct,
    from: (
      <>
        Export &quot;Direct data partners&quot; from the{" "}
        <a href={PARTNER_NETWORK_URL} target="_blank" rel="noreferrer">
          Unify data partner app ↗
        </a>{" "}
        as CSV.
      </>
    ),
    does: "Names are matched (case ignored): new ones are added, known ones updated with the facts the file gives; a partner no longer in the file leaves this list.",
  },
  network: {
    title: LIST_LABEL.network,
    from: (
      <>
        Export &quot;Data networks&quot; from the{" "}
        <a href={PARTNER_NETWORK_URL} target="_blank" rel="noreferrer">
          Unify data partner app ↗
        </a>{" "}
        as CSV.
      </>
    ),
    does: "Updates only the data networks list, the same way. The direct partners are not touched.",
  },
  members: {
    title: "Members of the data networks",
    from: <>The file the team keeps, read from each network&apos;s own public pages: one row per member, with the columns {Object.values(MEMBER_LABEL).join(", ")}.</>,
    does: "Replaces the previous members file. A row without a member name records a network whose members are not published.",
  },
};

/**
 * The three files the hub's partner information comes from, uploaded here and nowhere else. The Feasibility module
 * (partner picker, partner marks in the public search) reads only what was uploaded here.
 */
export function PartnerUploads({ meta, members, isAdmin, now }: { meta: Record<PartnerList, NetworkMeta | null>; members: MembersMeta | null; isAdmin: boolean; now: Record<PartnerList, number> }) {
  const status = (k: PartnerList | "members") => {
    if (k === "members")
      return members
        ? `${members.members - members.unnamed} named members of ${members.networks.length} networks · uploaded ${day(members.at)} by ${members.by} (${members.file})`
        : null;
    const m = meta[k];
    if (!m) return null;
    // A name in both exports belongs to the list uploaded last, so a list can now hold fewer than its file's rows.
    const other = k === "direct" ? "network" : "direct";
    const gone = m.partners - now[k];
    const o = meta[other];
    const tookThem = gone > 0 && !!o && o.at > m.at && o.moved === gone;
    const why = gone > 0 ? (tookThem ? ` (the file had ${m.partners} rows; ${gone} ${gone === 1 ? "is" : "are"} also in the ${other === "network" ? "data networks" : "direct data partners"} file, uploaded later, and count there)` : ` (the file had ${m.partners} rows)`) : "";
    return `${now[k]} in the list${why} · uploaded ${day(m.at)} by ${m.by} (${m.file})`;
  };
  const missing = [...PARTNER_LISTS, "members" as const].filter((k) => !status(k));
  return (
    <section className="card dp-uploads" id="uploads" data-testid="dp-uploads">
      <h2>The three files</h2>
      <p className="small">
        Everything on this page, and every partner the Feasibility module offers or marks, comes from these three files. Upload the latest export whenever the lists change in Unify.
        {missing.length > 0 && <strong> Still to upload: {missing.map((k) => WHAT[k].title.toLowerCase()).join(", ")}.</strong>}
      </p>
      <div className="dp-upload-grid">
        {([...PARTNER_LISTS, "members"] as const).map((k, i) => {
          const s = status(k);
          return (
            <div key={k} className={`dp-upload ${s ? "dp-upload-done" : "dp-upload-todo"}`} data-testid={`dp-upload-${k}`}>
              <h3>
                <span className="fz-stepno">{i + 1}</span> {WHAT[k].title}
              </h3>
              <p className="small" data-testid={`dp-upload-status-${k}`}>
                {s ? <>✓ {s}</> : <strong>Not uploaded yet</strong>}
              </p>
              <p className="small muted">{WHAT[k].from}</p>
              {isAdmin ? (
                <form action={k === "members" ? uploadNetworkMembers : uploadPartnerList} className="dp-upload-form">
                  {k !== "members" && <input type="hidden" name="list" value={k} />}
                  <input type="file" name="file" accept=".csv,.tsv,.txt,.xlsx" required aria-label={`${WHAT[k].title}: CSV or Excel file`} data-testid={`dp-file-${k}`} />
                  <button type="submit" data-testid={`dp-submit-${k}`}>
                    {s ? "Upload the latest file" : "Upload"}
                  </button>
                </form>
              ) : null}
              <p className="small muted">{WHAT[k].does}</p>
              {k !== "members" && meta[k] && (
                <p className="small muted" data-testid={`dp-columns-${k}`}>
                  Last upload read {Object.entries(meta[k]!.used).map(([f, h]) => `${FIELD_LABEL[f as PartnerField]} from "${h}"`).join(", ")}
                  {meta[k]!.ignored.length ? `; not used: ${meta[k]!.ignored.join(", ")}` : ""}
                  {meta[k]!.personal.length ? `; not read (about people): ${meta[k]!.personal.join(", ")}` : ""}.
                </p>
              )}
            </div>
          );
        })}
      </div>
      {!isAdmin && <p className="small muted">An admin uploads the files.</p>}
      <p className="small muted">
        From the two Unify files the hub reads {FIELDS.map((f) => FIELD_LABEL[f]).join(", ")}, finding columns by their names (e.g. &quot;Partner&quot;, &quot;Network&quot; or &quot;Organisation&quot; for the name; the header may sit below a title row). Columns about people (contacts, emails, phones, owners, leads, addresses) are never read, and a cell holding an email address or a phone number is left out. The files themselves are not kept: only what was read from them.
      </p>
    </section>
  );
}
