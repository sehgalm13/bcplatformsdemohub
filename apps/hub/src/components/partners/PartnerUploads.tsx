import { FIELD_LABEL, PARTNER_LISTS, PARTNER_NETWORK_URL, type NetworkMeta, type PartnerField, type PartnerList } from "@/lib/partner-import-model";
import { MEMBER_LABEL, type MembersMeta } from "@/lib/partner-match-model";
import { uploadNetworkMembers, uploadPartnerList } from "@/app/(presenter)/partners/actions";

const day = (iso: string) => iso.slice(0, 10);
const KEYS = [...PARTNER_LISTS, "members"] as const;
type Key = (typeof KEYS)[number];
const TITLE: Record<Key, string> = { direct: "Direct data partners", network: "Data networks", members: "Network members" };
const UNIT: Record<Key, string> = { direct: "partners", network: "networks", members: "members" };

/**
 * The three files the hub's partner information comes from, uploaded here and nowhere else. The Feasibility module
 * (partner picker, partner marks in the public search) reads only what was uploaded here. Kept to one line per file;
 * how the files are read is folded away.
 */
export function PartnerUploads({ meta, members, isAdmin, now }: { meta: Record<PartnerList, NetworkMeta | null>; members: MembersMeta | null; isAdmin: boolean; now: Record<PartnerList, number> }) {
  const last = (k: Key) => (k === "members" ? members : meta[k]);
  const count = (k: Key) => (k === "members" ? (members ? members.members - members.unnamed : 0) : now[k]);
  // A name in both Unify exports belongs to the list uploaded last, so a list can hold fewer than its file's rows.
  const moved = PARTNER_LISTS.flatMap((k) => {
    const m = meta[k];
    const gone = m ? m.partners - now[k] : 0;
    return m && gone > 0 ? [`${TITLE[k]}: the file had ${m.partners} rows; ${gone} ${gone === 1 ? "is" : "are"} in the other list too and count${gone === 1 ? "s" : ""} there.`] : [];
  });
  return (
    <section className="card dp-uploads" id="uploads" data-testid="dp-uploads">
      <div className="dp-uploads-head">
        <h2>Source files</h2>
        <a className="small" href={PARTNER_NETWORK_URL} target="_blank" rel="noreferrer">
          Export from Unify ↗
        </a>
      </div>
      <div className="dp-upload-grid">
        {KEYS.map((k) => {
          const m = last(k);
          return (
            <div key={k} className={`dp-upload ${m ? "dp-upload-done" : "dp-upload-todo"}`} data-testid={`dp-upload-${k}`}>
              <div className="dp-upload-top">
                <strong>{TITLE[k]}</strong>
                <span className="small muted" data-testid={`dp-upload-status-${k}`} title={m ? `${m.file}, uploaded by ${m.by}` : undefined}>
                  {m ? `✓ ${count(k)} ${UNIT[k]} · ${day(m.at)}` : "Not uploaded"}
                </span>
              </div>
              {isAdmin && (
                <form action={k === "members" ? uploadNetworkMembers : uploadPartnerList} className="dp-upload-form">
                  {k !== "members" && <input type="hidden" name="list" value={k} />}
                  <input type="file" name="file" accept=".csv,.tsv,.txt,.xlsx" required aria-label={`${TITLE[k]}: CSV or Excel file`} data-testid={`dp-file-${k}`} />
                  <button type="submit" data-testid={`dp-submit-${k}`}>
                    Upload
                  </button>
                </form>
              )}
            </div>
          );
        })}
      </div>
      <details className="small muted dp-uploads-more">
        <summary>How the files are read</summary>
        <ul>
          <li>The Feasibility module offers and marks only partners from these files.{!isAdmin && " An admin uploads them."}</li>
          <li>Unify files: names matched, new added, known updated; a name no longer in the file leaves its list.</li>
          <li>Members file: the team&apos;s list from each network&apos;s public pages ({Object.values(MEMBER_LABEL).join(", ")}); each upload replaces it.</li>
          <li>Columns about people, and cells with an email or phone number, are never read. The files are not kept.</li>
          {PARTNER_LISTS.map((k) => {
            const m = meta[k];
            return m ? (
              <li key={k} data-testid={`dp-columns-${k}`}>
                {TITLE[k]} ({m.file}, {m.by}): read {Object.entries(m.used).map(([f, h]) => `${FIELD_LABEL[f as PartnerField]} ← "${h}"`).join(", ")}
                {m.personal.length ? `; not read: ${m.personal.join(", ")}` : ""}.
              </li>
            ) : null;
          })}
          {moved.map((t) => (
            <li key={t}>{t}</li>
          ))}
        </ul>
      </details>
    </section>
  );
}
