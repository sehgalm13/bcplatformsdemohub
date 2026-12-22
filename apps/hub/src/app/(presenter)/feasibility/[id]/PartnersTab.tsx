import { ConfirmButton } from "@/components/feasibility/ConfirmButton";
import Link from "next/link";
import { T } from "@/components/feasibility/Term";
import type { PartnerData } from "@/lib/feasibility-partners";
import { FIELD_LABEL, LIST_LABEL, PARTNER_LISTS, PARTNER_NETWORK_URL, type PartnerField, type PartnerList } from "@/lib/partner-import-model";
import { attachPartner, createPack, detachPartner, updateRequest, uploadPartnerNetwork } from "../actions";

const STATUS_TEXT: Record<string, string> = { not_sent: "Not sent", sent: "Sent", received: "Received", declined: "Declined", excluded: "Excluded" };
const day = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : "");

const FIELDS = Object.keys(FIELD_LABEL) as PartnerField[];

/** BC Platforms' two partner lists: the link to them in Unify, each list's last upload, and (admins) one upload per list. */
function NetworkList({ studyId, meta, isAdmin }: { studyId: string; meta: PartnerData["network"]; isAdmin: boolean }) {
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
      {!isAdmin && PARTNER_LISTS.some((l) => !meta[l]) && <p className="small muted">An admin uploads the lists; until then the partner list below holds what is there.</p>}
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
          </ol>
          <p className="small muted">
            Read from each file: {FIELDS.map((f) => FIELD_LABEL[f]).join(", ")} (columns found by their names, e.g. &quot;Partner&quot;, &quot;Network&quot; or &quot;Organisation&quot; for the name). Columns about people (contacts, emails, phones, owners, leads) are never read, and a cell holding an email address or a phone number is left out. The files themselves are not kept.
          </p>
          {PARTNER_LISTS.map((l) => (
            <form key={l} action={uploadPartnerNetwork} className="fz-network-form" data-testid={`fz-network-form-${l}`}>
              <input type="hidden" name="id" value={studyId} />
              <input type="hidden" name="list" value={l} />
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
        </details>
      )}
    </div>
  );
}

export function PartnersTab({ studyId, pd, isAdmin, criteriaReady, candidates, readonly }: { studyId: string; pd: PartnerData; isAdmin: boolean; criteriaReady: boolean; candidates: { name: string; country: string }[]; readonly: boolean }) {
  const today = new Date().toISOString().slice(0, 10);
  const attached = new Set(pd.rows.map((r) => r.sp.partnerId));
  const suggest = candidates.filter((c) => !pd.shared.some((p) => p.name === c.name));
  const offered = pd.shared.filter((p) => !attached.has(p.id) && !p.name.endsWith("(fictional, sample)"));
  const inList = (l: PartnerList) => offered.filter((p) => p.list === l);
  const byHand = offered.filter((p) => !p.list);
  const net = pd.network;
  return (
    <>
      <p className="fz-intro small muted">
        <T>{"Choose the data partners, freeze the criteria in a query pack and send it to each partner. Partners run it on their own data and return aggregate counts; track each request and its governance steps here."}</T>
      </p>
      <section className="card" data-testid="fz-add-partner">
        <h2>
          {!readonly && <span className="fz-stepno">1</span>} Partners to ask
        </h2>
        <NetworkList studyId={studyId} meta={net} isAdmin={isAdmin && !readonly} />
        {pd.rows.length ? (
          <p data-testid="fz-partner-names">{pd.rows.map(({ sp }) => `${sp.partner.name} (${sp.partner.country})`).join("; ")}</p>
        ) : (
          <p className="muted">No partners yet.</p>
        )}
        {!readonly && (
          <>
            <h3>Add a partner</h3>
              <form action={attachPartner} className="fz-form">
                <input type="hidden" name="id" value={studyId} />
                <label>
                  From BC Platforms&apos; partner list
                  <select name="partnerId" defaultValue="" data-testid="fz-partner-pick">
                    <option value="">Choose…</option>
                    {PARTNER_LISTS.map(
                      (l) =>
                        inList(l).length > 0 && (
                          <optgroup key={l} label={`${LIST_LABEL[l]} (Unify list${net[l] ? `, uploaded ${net[l]!.at.slice(0, 10)}` : ""})`}>
                            {inList(l).map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.name} ({p.country})
                              </option>
                            ))}
                          </optgroup>
                        ),
                    )}
                    {byHand.length > 0 && (
                      <optgroup label={offered.some((p) => p.list) ? "Added by hand in the hub" : "Partners in the hub"}>
                        {byHand.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name} ({p.country})
                          </option>
                        ))}
                      </optgroup>
                    )}
                  </select>
                </label>
                <details>
                  <summary>Or a partner not on the list yet (fill at least Name and Country)</summary>
                  <div className="fz-row">
                    <label>
                      Name
                      <input name="name" maxLength={160} list="fz-cand-names" data-testid="fz-partner-name" />
                      <datalist id="fz-cand-names">
                        {suggest.map((c) => (
                          <option key={c.name} value={c.name} />
                        ))}
                      </datalist>
                    </label>
                    <label>
                      Country
                      <input name="country" maxLength={80} placeholder="e.g. Finland" data-testid="fz-partner-country" />
                    </label>
                    <label>
                      Setting <span className="muted small">e.g. university hospital, registry</span>
                      <input name="setting" maxLength={120} />
                    </label>
                    <label>
                      Data model
                      <input name="dataModel" maxLength={120} placeholder="e.g. OMOP CDM 5.4" />
                    </label>
                    <label>
                      Data period
                      <input name="dataPeriod" maxLength={120} placeholder="e.g. 2012 to now" />
                    </label>
                    <label>
                      Access route
                      <input name="accessRoute" maxLength={300} placeholder="e.g. federated through BC Mosaic" />
                    </label>
                  </div>
                  <p className="small muted">Candidate sources from Version 1 are suggested as names.</p>
                </details>
                <div>
                  <button type="submit" data-testid="fz-add-partner-button">
                    Add partner
                  </button>
                </div>
              </form>
          </>
        )}
      </section>

      <section className="card" data-testid="fz-pack">
        <h2>
          {!readonly && <span className="fz-stepno">2</span>} Query pack: the criteria, frozen
        </h2>
        {pd.current ? (
          <p>
            Current: <strong>v{pd.current.version}</strong>, created {day(pd.current.createdAt)} by {pd.current.createdBy}: {pd.metrics.length} counts asked ({pd.metrics.filter((m) => m.required).length} required).
            {pd.packs.length > 1 && ` Earlier versions: ${pd.packs.slice(1).map((p) => `v${p.version}`).join(", ")}.`}
          </p>
        ) : (
          <p className="muted">No pack yet. The pack freezes the criteria and lists exactly the counts each partner returns.</p>
        )}
        {!criteriaReady && <p className="issue-warning">The criteria are not ready yet: settle them on the <Link href={`/feasibility/${studyId}?tab=criteria`}>Criteria step</Link> before creating the pack.</p>}
        {!readonly && (
          <form action={createPack} className="fz-inline">
            <input type="hidden" name="id" value={studyId} />
            <button type="submit" disabled={!criteriaReady} data-testid="fz-create-pack">
              {pd.current ? "Create a new pack version (after changing the criteria)" : "Create the query pack"}
            </button>
          </form>
        )}
      </section>

      <section className="card" data-testid="fz-partners">
        <h2>
          {!readonly && <span className="fz-stepno">3</span>} Send the pack and track each request
        </h2>
        {pd.rows.length === 0 ? (
          <p className="muted">Add the partners first (step 1).</p>
        ) : !pd.current ? (
          <p className="muted">Create the query pack first (step 2); then download it for each partner here, send it and mark it sent.</p>
        ) : (
          <p className="small muted">For each partner: download its pack (printable or CSV template), send it, then set the status to Sent. When the counts come back, enter them on the Counts step.</p>
        )}
        {pd.rows.map(({ sp, counts }) => {
          const overdue = sp.status === "sent" && sp.dueAt && day(sp.dueAt) < today;
          return (
            <article key={sp.id} id={`sp-${sp.id}`} className="fz-partner" data-testid="fz-partner">
              <div className="fz-head">
                <h3>
                  {sp.partner.name} <span className="muted small">{sp.partner.country}</span>
                </h3>
                <span className={`fz-status fz-status-${sp.status}${overdue ? " fz-status-overdue" : ""}`} data-testid="fz-partner-status">
                  {STATUS_TEXT[sp.status]}
                  {overdue ? ": overdue" : ""}
                  {sp.packVersion ? ` · pack v${sp.packVersion}` : ""}
                </span>
              </div>
              <p className="small muted">
                {[sp.partner.setting, sp.partner.dataModel && `Data model: ${sp.partner.dataModel}`, sp.partner.dataPeriod && `Data: ${sp.partner.dataPeriod}`, sp.partner.accessRoute && `Access: ${sp.partner.accessRoute}`]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
              {pd.current && (
                <p className="small">
                  Pack for this partner:{" "}
                  <Link href={`/feasibility/${studyId}/pack?sp=${sp.id}`} target="_blank">
                    printable
                  </Link>{" "}
                  ·{" "}
                  <a href={`/feasibility/${studyId}/pack-csv?sp=${sp.id}`} data-testid="fz-pack-csv">
                    CSV template
                  </a>{" "}
                  · {counts.size} value{counts.size === 1 ? "" : "s"} entered (<Link href={`/feasibility/${studyId}?tab=counts&p=${sp.id}`}>Counts</Link>)
                </p>
              )}
              <details className="fz-edit" open={sp.status === "not_sent" && !!pd.current}>
                <summary className="small">Request: status, dates and governance</summary>
                <form action={updateRequest} className="fz-form">
                  <input type="hidden" name="id" value={studyId} />
                  <input type="hidden" name="spId" value={sp.id} />
                  <div className="fz-row">
                    <label>
                      Status
                      <select name="status" defaultValue={sp.status} disabled={readonly} data-testid="fz-request-status">
                        {Object.entries(STATUS_TEXT).map(([v, t]) => (
                          <option key={v} value={v}>
                            {t}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      Sent on
                      <input type="date" name="sentAt" defaultValue={day(sp.sentAt)} disabled={readonly} />
                    </label>
                    <label>
                      Due by
                      <input type="date" name="dueAt" defaultValue={day(sp.dueAt)} disabled={readonly} data-testid="fz-request-due" />
                    </label>
                  </div>
                  <label>
                    Reason <span className="muted small">(needed when declined or excluded)</span>
                    <input name="reason" defaultValue={sp.reason} maxLength={500} disabled={readonly} />
                  </label>
                  <label>
                    Governance steps{" "}
                    <span className="muted small">the approvals the partner says the study needs, one per line: the step, a | sign, then the time the partner gives for it (never estimated by the hub)</span>
                    <textarea name="governance" rows={2} placeholder={"e.g. Ethics committee approval | 8 weeks\nData access committee | 4 weeks"} defaultValue={((sp.governance ?? []) as { step: string; duration: string }[]).map((g) => `${g.step} | ${g.duration}`).join("\n")} disabled={readonly} />
                  </label>
                  <label>
                    Notes <span className="muted small">(internal)</span>
                    <input name="notes" defaultValue={sp.notes} maxLength={2000} disabled={readonly} />
                  </label>
                  {!readonly && (
                    <div className="fz-inline">
                      <button type="submit" data-testid="fz-request-save">
                        Save
                      </button>
                    </div>
                  )}
                </form>
                {!readonly && (
                  <form action={detachPartner} className="fz-delete">
                    <input type="hidden" name="id" value={studyId} />
                    <input type="hidden" name="spId" value={sp.id} />
                    <ConfirmButton className="secondary" confirm={`Remove ${sp.partner.name} from this study? Its request record is removed with it.`}>
                      Remove from this study
                    </ConfirmButton>
                  </form>
                )}
              </details>
            </article>
          );
        })}
      </section>

    </>
  );
}
