import Link from "next/link";
import { InfoTip } from "@/components/sites/SourceNote";
import { notFound } from "next/navigation";
import { SiShell } from "../../SiShell";
import { db } from "@/lib/db";
import { requirePresenter, requireSignedIn } from "@/lib/session";
import { entriesBySearch, SHORTLIST_STATUS, studyRefLinks, SiteQueryError, type EntryChange, type ShortlistStatus } from "@/lib/site-intel-model";
import { registryChangesFor } from "@/lib/shortlist-check";
import { acceptChanges, deleteShortlist, removeEntry, updateEntry, updateShortlist } from "../actions";
import { rwdChangesFor } from "@/lib/rwd-shortlist";
import { type RwdChange, type RwdEvidence } from "@/lib/rwd-shortlist-model";
import { OverviewQueryError, sourceDef } from "@/lib/rwd-overview-model";
import { STATUS_CLASS } from "../status";
import { loadPartnerIndex } from "@/lib/partner-network";
import { siteMarks } from "@/lib/partner-match-model";
import { PartnerBadges } from "@/components/partners/PartnerBadges";
import { StudyCount } from "@/components/sites/StudyCount";
import { ConfirmButton } from "@/components/feasibility/ConfirmButton";
import { StudyLinks } from "@/components/sites/StudyLinks";

export const dynamic = "force-dynamic";

const day = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : "");

/** A stored search in words, for a link's tooltip: "lung cancer · Germany, France". */
function searchLabel(search: string) {
  const p = new URLSearchParams(search);
  const countries = p.getAll("countries");
  return [p.get("condition") || "any condition", countries.length ? countries.join(", ") : "all countries"].join(" · ");
}

export default async function ShortlistPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ added?: string; check?: string; accepted?: string; saved?: string; error?: string }>;
}) {
  const username = await requirePresenter();
  const me = await requireSignedIn();
  const { id } = await params;
  const sp = await searchParams;
  const list = await db.siteShortlist.findUnique({
    where: { id },
    include: { account: true, entries: { orderBy: [{ studies: "desc" }, { addedAt: "asc" }] } },
  });
  if (!list) notFound();
  // BC Platforms' partner lists (internal), matched as in the search results.
  const partnerIdx = await loadPartnerIndex();
  const pmarks = (e: { name: string; city: string; country: string }) => siteMarks(partnerIdx, { name: e.name, city: e.city, country: e.country });
  const accounts = await db.account.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } });

  // "Check for changes": re-run the search and compare with what was recorded.
  const regEntries = list.entries.filter((e) => e.kind !== "rwd");
  const rwdEntries = list.entries.filter((e) => e.kind === "rwd");
  const regSearches = entriesBySearch(list.entries, list, "registry");
  const rwdSearches = entriesBySearch(list.entries, list, "rwd");
  const canCheck = regSearches.size > 0 || rwdSearches.size > 0;
  let changes: EntryChange[] | null = null;
  let rwdChanges: RwdChange[] | null = null;
  let checkError: string | null = null;
  let incomplete: string[] = [];
  if (sp.check === "1" && canCheck) {
    try {
      const reg = await registryChangesFor(list);
      const rwd = await rwdChangesFor(list);
      changes = reg.changes;
      rwdChanges = rwd.changes;
      incomplete = [...reg.incomplete, ...rwd.incomplete];
      // Remember the outcome for the shortlists page.
      if (!incomplete.length) await db.siteShortlist.update({ where: { id: list.id }, data: { changeCount: changes.length + rwdChanges.length, changesCheckedAt: new Date() } });
    } catch (e) {
      if (e instanceof SiteQueryError || e instanceof OverviewQueryError) checkError = e.message;
      else throw e;
    }
  }
  const counts = (Object.keys(SHORTLIST_STATUS) as ShortlistStatus[]).map((k) => [k, list.entries.filter((e) => e.status === k).length] as const);

  return (
    <>
      <SiShell
        mode={null}
        title={list.name}
        crumb={
          <>
            Prepare · <Link href="/sites">Site Intelligence</Link> / <Link href="/sites/shortlists">Shortlists</Link>
          </>
        }
        testid="sl-detail-band"
        actions={
          <span className="si-actions">
            {(regSearches.size ? [...regSearches.keys()] : list.search ? [list.search] : []).map((s, i, all) => (
              <Link key={s} className="btn secondary" href={`/sites?${s}`} title={searchLabel(s)}>
                Open the registry search{all.length > 1 ? ` ${i + 1}` : ""}
              </Link>
            ))}
            {(rwdSearches.size ? [...rwdSearches.keys()] : list.rwdSearch ? [list.rwdSearch] : []).map((s, i, all) => (
              <Link key={s} className="btn secondary" href={`/sites?${s}`} data-testid="sl-rwd-search" title={searchLabel(s)}>
                Open the real-world data search{all.length > 1 ? ` ${i + 1}` : ""}
              </Link>
            ))}
            <a className="btn secondary" href={`/sites/shortlists/${list.id}/export`} data-testid="sl-csv">
              Download CSV
            </a>
          </span>
        }
        intro={
          <p>
            {list.purpose || "No purpose given."}
            {list.account && <> · Account: {list.account.name}</>} · By {list.createdBy} · Internal record: not shown on account pages or slides.
          </p>
        }
      >
      {sp.added !== undefined && (
        <p className="card ok" data-testid="sl-added">
          {sp.added === "0" ? "Those institutions were already on the shortlist." : `${sp.added} institution${sp.added === "1" ? "" : "s"} added.`}
        </p>
      )}
      {sp.accepted && <p className="card ok">The current registry figures are now the recorded ones.</p>}
      {sp.saved && <p className="card ok">Saved.</p>}
      {sp.error && <p className="card issue-error">{sp.error}</p>}

      <section className="card" aria-labelledby="sl-changes-h" data-testid="sl-changes">
        <div className="chart-head">
          <h2 id="sl-changes-h">
            What changed{" "}
            <InfoTip
              text={`Compares each institution with what was recorded when it was added${list.checkedAt ? ` or at the last accepted check (${day(list.checkedAt)})` : ""}: new studies, studies no longer listed, recruiting now and real-world papers for registry institutions; records new or no longer listed per source for real-world data institutions. Re-runs the searches, which can take up to a minute.`}
            />
          </h2>
          {canCheck ? (
            <Link className="btn secondary" href={`/sites/shortlists/${list.id}?check=1`} prefetch={false} data-testid="sl-check">
              Check for changes
            </Link>
          ) : (
            <span className="muted small">No search recorded: add sites from a search to compare later.</span>
          )}
        </div>
        {checkError && <p className="issue-error">{checkError}</p>}
        {incomplete.length > 0 && (
          <div className="issue-warning small" data-testid="sl-incomplete">
            <p>Not every source could be read in full, so only what is new is shown, and nothing is reported as no longer listed. Check again later.</p>
            <ul>
              {incomplete.map((m) => (
                <li key={m}>{m}</li>
              ))}
            </ul>
          </div>
        )}
        {changes && changes.length === 0 && (!rwdChanges || rwdChanges.length === 0) && <p data-testid="sl-no-changes">{incomplete.length ? "Nothing new in the sources that were read." : "Nothing changed for the institutions on this shortlist."}</p>}
        {rwdChanges && rwdChanges.length > 0 && (
          <ul className="sl-change-list" data-testid="sl-rwd-changes">
            {rwdChanges.map((c) => (
              <li key={c.siteKey} data-testid="sl-rwd-change">
                <strong>{c.name}</strong> <span className="muted small">(real-world data)</span>:{" "}
                {!c.found ? (
                  <span className="issue-warning">not in the current result of the real-world data search (its records no longer match, or its holder is matched differently).</span>
                ) : (
                  <>
                    {[c.added.length ? `${c.added.length} new ${c.added.length === 1 ? "record" : "records"}` : "", c.removed.length ? `${c.removed.length} no longer listed` : ""].filter(Boolean).join("; ")}
                    {c.added.length > 0 && (
                      <ul className="si-studies">
                        {c.added.map((r) => (
                          <li key={r.key}>
                            <span className="muted">{r.source}:</span>{" "}
                            {r.url ? (
                              <a href={r.url} target="_blank" rel="noreferrer">
                                {r.title}
                              </a>
                            ) : (
                              r.title
                            )}
                          </li>
                        ))}
                      </ul>
                    )}
                    {c.removed.length > 0 && <p className="small muted">No longer listed: {c.removed.map((r) => `${r.title} (${r.source})`).join("; ")}</p>}
                  </>
                )}
              </li>
            ))}
          </ul>
        )}
        {!incomplete.length && ((changes && changes.length > 0) || (rwdChanges && rwdChanges.length > 0)) && (
          <form action={acceptChanges}>
            <input type="hidden" name="id" value={list.id} />
            <button type="submit" data-testid="sl-accept">
              Record these as the current figures
            </button>
          </form>
        )}
        {changes && changes.length > 0 && (
          <>
            <ul className="sl-change-list">
              {changes.map((c) => (
                <li key={c.siteKey} data-testid="sl-change">
                  <strong>{c.name}</strong>:{" "}
                  {!c.found ? (
                    <span className="issue-warning">not in the current result of the search (renamed, regrouped, or its studies no longer match).</span>
                  ) : (
                    <>
                      {[
                        c.added.length ? `${c.added.length} new ${c.added.length === 1 ? "study" : "studies"}` : "",
                        c.removed.length ? `${c.removed.length} no longer listed` : "",
                        c.recruiting[0] !== c.recruiting[1] ? `recruiting now ${c.recruiting[0]} → ${c.recruiting[1]}` : "",
                        c.papers[0] !== null && c.papers[1] !== null && c.papers[0] !== c.papers[1] ? `real-world papers ${c.papers[0]} → ${c.papers[1]}` : "",
                      ]
                        .filter(Boolean)
                        .join("; ")}
                      {c.added.length > 0 && (
                        <ul className="si-studies">
                          {c.added.map((s) => (
                            <li key={s.key}>
                              <StudyLinks links={s.links} />{" "}
                              {s.title} <span className="muted small">(start {s.start || "not given"})</span>
                            </li>
                          ))}
                        </ul>
                      )}
                      {c.removed.length > 0 && <p className="small muted">No longer listed: {c.removed.join(", ")}</p>}
                    </>
                  )}
                </li>
              ))}
            </ul>
          </>
        )}
      </section>

      <section className="card" aria-labelledby="sl-sites-h">
        <div className="chart-head">
          <h2 id="sl-sites-h">Sites ({list.entries.length})</h2>
          <span>
            {counts
              .filter(([, n]) => n > 0)
              .map(([k, n]) => (
                <span key={k} className={STATUS_CLASS[k]} style={{ marginLeft: 4 }}>
                  {n} {SHORTLIST_STATUS[k].toLowerCase()}
                </span>
              ))}
          </span>
        </div>
        <p className="chart-sub">Figures as recorded when added or last checked.</p>
        {list.entries.length === 0 && <p>No sites yet.</p>}
        {regEntries.length > 0 && <h3 className="sl-kind-h">From the clinical trial registries{rwdEntries.length > 0 ? ` (${regEntries.length})` : ""}</h3>}
        {regEntries.length === 0 ? null : (
          <div className="table-scroll">
            <table className="si-table" data-testid="sl-entries">
              <thead>
                <tr>
                  <th scope="col">Institution</th>
                  <th scope="col">Status and notes</th>
                  <th scope="col">Studies</th>
                  <th scope="col">Recruiting now</th>
                  <th scope="col">Real-world papers</th>
                  <th scope="col">Added</th>
                  <th scope="col">
                    <span className="sr-only">Remove</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {regEntries.map((e) => (
                  <tr key={`${e.id}:${e.updatedAt.getTime()}`} data-testid="sl-entry">
                    <td className="si-name">
                      <span className="si-inst">{e.name}</span>
                      <span className="si-place">
                        {e.city ? `${e.city}, ` : ""}
                        {e.country}
                      </span>
                      <PartnerBadges marks={pmarks(e)} block short />
                      {e.rorId && (
                        <span className="si-place">
                          ROR:{" "}
                          <a href={e.rorId} target="_blank" rel="noreferrer">
                            {e.rorId.replace("https://ror.org/", "")}
                          </a>
                        </span>
                      )}
                    </td>
                    <td>
                      <form action={updateEntry} className="sl-entry-form">
                        <input type="hidden" name="id" value={e.id} />
                        <select name="status" defaultValue={e.status} aria-label={`Status of ${e.name}`}>
                          {(Object.keys(SHORTLIST_STATUS) as ShortlistStatus[]).map((k) => (
                            <option key={k} value={k}>
                              {SHORTLIST_STATUS[k]}
                            </option>
                          ))}
                        </select>
                        <textarea name="notes" defaultValue={e.notes} rows={2} maxLength={2000} placeholder="Internal notes" aria-label={`Notes on ${e.name}`} />
                        <button type="submit" className="secondary">
                          Save
                        </button>
                      </form>
                    </td>
                    <td>
                      <StudyCount
                        n={e.studyKeys.length}
                        heading={`${e.name}: ${e.studyKeys.length === 1 ? "the study" : `${e.studyKeys.length} studies`} as recorded on this shortlist`}
                        refs={e.studyKeys.map((k) => ({ key: k, links: studyRefLinks(k) }))}
                        testId="sl-studies"
                      />
                    </td>
                    <td>{e.recruiting}</td>
                    <td>{e.papers ?? "–"}</td>
                    <td className="small si-nowrap">
                      {day(e.addedAt)}
                      <br />
                      {e.addedBy}
                    </td>
                    <td>
                      <form action={removeEntry}>
                        <input type="hidden" name="id" value={e.id} />
                        <button type="submit" className="secondary sl-remove" aria-label={`Remove ${e.name}`}>
                          Remove
                        </button>
                      </form>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {rwdEntries.length > 0 && (
          <>
            <h3 className="sl-kind-h">From the real-world data sources{regEntries.length > 0 ? ` (${rwdEntries.length})` : ""}</h3>
            <div className="table-scroll">
              <table className="si-table" data-testid="sl-rwd-entries">
                <thead>
                  <tr>
                    <th scope="col">Institution</th>
                    <th scope="col">Status and notes</th>
                    <th scope="col">Records</th>
                    <th scope="col">By source</th>
                    <th scope="col">Added</th>
                    <th scope="col">
                      <span className="sr-only">Remove</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {rwdEntries.map((e) => {
                    const ev = e.evidence as RwdEvidence | null;
                    return (
                      <tr key={`${e.id}:${e.updatedAt.getTime()}`} data-testid="sl-rwd-entry">
                        <td className="si-name">
                          <span className="si-inst">{e.name}</span>
                          <span className="si-place">{[e.city, e.country].filter(Boolean).join(", ") || "Place not given"}</span>
                          <PartnerBadges marks={pmarks(e)} block short />
                          {e.rorId && (
                            <span className="si-place">
                              ROR:{" "}
                              <a href={e.rorId} target="_blank" rel="noreferrer">
                                {e.rorId.replace("https://ror.org/", "")}
                              </a>
                            </span>
                          )}
                          {(ev?.ern?.length || ev?.ehden) && (
                            <span className="si-place small muted">
                              {[ev?.ern?.length ? `ERN: ${ev.ern.join(", ")}` : "", ev?.ehden ? "EHDEN data partner" : ""].filter(Boolean).join(" · ")}
                            </span>
                          )}
                        </td>
                        <td>
                          <form action={updateEntry} className="sl-entry-form">
                            <input type="hidden" name="id" value={e.id} />
                            <select name="status" defaultValue={e.status} aria-label={`Status of ${e.name}`}>
                              {(Object.keys(SHORTLIST_STATUS) as ShortlistStatus[]).map((k) => (
                                <option key={k} value={k}>
                                  {SHORTLIST_STATUS[k]}
                                </option>
                              ))}
                            </select>
                            <textarea name="notes" defaultValue={e.notes} rows={2} maxLength={2000} placeholder="Internal notes" aria-label={`Notes on ${e.name}`} />
                            <button type="submit" className="secondary">
                              Save
                            </button>
                          </form>
                        </td>
                        <td data-testid="sl-rwd-records">{e.studies}</td>
                        <td className="small sl-by-source">
                          <ul className="ov-ev">
                            {(ev?.sources ?? []).map((x) => (
                              <li key={x.source}>
                                {sourceDef(x.source).short}: {x.n}
                              </li>
                            ))}
                          </ul>
                        </td>
                        <td className="small si-nowrap">
                          {day(e.addedAt)}
                          <br />
                          {e.addedBy}
                        </td>
                        <td>
                          <form action={removeEntry}>
                            <input type="hidden" name="id" value={e.id} />
                            <button type="submit" className="secondary sl-remove" aria-label={`Remove ${e.name}`}>
                              Remove
                            </button>
                          </form>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>

      <section className="card" aria-labelledby="sl-edit-h">
        <h2 id="sl-edit-h">About this shortlist</h2>
        <form action={updateShortlist} className="si-row" style={{ gridTemplateColumns: "2fr 3fr 2fr auto" }}>
          <input type="hidden" name="id" value={list.id} />
          <label>
            Name
            <input name="name" required maxLength={120} defaultValue={list.name} />
          </label>
          <label>
            For
            <input name="purpose" maxLength={300} defaultValue={list.purpose} placeholder="study, question" />
          </label>
          <label>
            Account <span className="muted small">(optional)</span>
            <select name="accountId" defaultValue={list.accountId ?? ""}>
              <option value="">None</option>
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </label>
          <button type="submit" className="secondary">
            Save
          </button>
        </form>
        {(list.createdBy === username || me.isAdmin) && (
          <form action={deleteShortlist} style={{ marginTop: 12 }}>
            <input type="hidden" name="id" value={list.id} />
            <ConfirmButton className="secondary" confirm={`Delete the shortlist "${list.name}" with its ${list.entries.length} sites, statuses and notes? This cannot be undone.`} testid="sl-delete">
              Delete this shortlist
            </ConfirmButton>
          </form>
        )}
      </section>
      </SiShell>
    </>
  );
}
