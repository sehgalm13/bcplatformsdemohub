import Link from "next/link";
import { PageBand } from "@/components/brand/PageBand";
import { Flash } from "@/components/feasibility/Flash";
import { FIELD_LABEL, PARTNER_NETWORK_URL } from "@/lib/partner-import-model";
import { buildDirectory, byCountry, directoryHref, parseDirectoryQuery, SHOW_LABEL, SHOWS, type DirectoryPartner } from "@/lib/partner-directory-model";
import { loadDirectory } from "@/lib/partner-network";
import { currentPresenter, requirePresenter } from "@/lib/session";
import { PartnerUploads } from "@/components/partners/PartnerUploads";

export const dynamic = "force-dynamic";

const host = (u: string) => {
  try {
    return new URL(u).host.replace(/^www\./, "");
  } catch {
    return u;
  }
};

/**
 * Data partners: BC Platforms' direct data partners and data networks (uploaded from the Unify data partner app)
 * and the networks' members (from each network's own public pages), to look at outside a feasibility study. Internal.
 */
export default async function PartnersPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requirePresenter();
  const isAdmin = (await currentPresenter())?.isAdmin ?? false;
  const sp = await searchParams;
  const q = parseDirectoryQuery(sp);
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  const error = one(sp.error);
  const msg = one(sp.msg);
  const { partners, members, meta, membersMeta } = await loadDirectory();
  const d = buildDirectory(partners, members, q);
  const filtered = !!(q.q || q.country || q.show !== "all");
  const nothing = !d.totals.direct && !d.totals.networks && !d.totals.hand;
  const countries = byCountry(partners.filter((p) => p.list === "direct"));

  const partnerTable = (rows: DirectoryPartner[], testid: string) => (
    <div className="table-scroll">
      <table className="dp-table" data-testid={testid}>
        <thead>
          <tr>
            <th scope="col">Name</th>
            <th scope="col">Country</th>
            {d.fields.map((f) => (
              <th key={f} scope="col">
                {FIELD_LABEL[f]}
              </th>
            ))}
            <th scope="col">Feasibility studies</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((p) => (
            <tr key={p.id} data-testid="dp-row">
              <td>
                <strong>{p.name}</strong>
              </td>
              <td>{p.country || <span className="muted">Not stated</span>}</td>
              {d.fields.map((f) => (
                <td key={f}>{p[f] || <span className="muted">–</span>}</td>
              ))}
              <td>
                {p.studies.length ? (
                  p.studies.map((s, i) => (
                    <span key={s.id}>
                      {i > 0 && ", "}
                      <Link href={`/feasibility/${s.id}?tab=partners`}>{s.title}</Link>
                    </span>
                  ))
                ) : (
                  <span className="muted">–</span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );

  return (
    <div className="dp" data-testid="dp-page">
      <PageBand
        eyebrow="Prepare"
        icon="network"
        title="Data partners"
        testid="dp-band"
        actions={
          !nothing && (
            <a className="btn" href={directoryHref(q, {}, "/partners/export")} data-testid="dp-csv">
              Download CSV
            </a>
          )
        }
      >
        <p>
          Our direct data partners and data networks, as uploaded from the{" "}
          <a href={PARTNER_NETWORK_URL} target="_blank" rel="noreferrer">
            Unify data partner app ↗
          </a>
          , and the networks&apos; members as each network publishes them. Internal: never on slides, decks, account pages or the home page.
        </p>
      </PageBand>
      {error && <Flash kind="error">{error}</Flash>}
      {msg && <Flash kind="ok">{msg}</Flash>}
      <PartnerUploads meta={meta} members={membersMeta} isAdmin={isAdmin} now={{ direct: partners.filter((p) => p.list === "direct").length, network: partners.filter((p) => p.list === "network").length }} />

      {nothing ? (
        <section className="card" data-testid="dp-empty">
          <h2>Nothing to show yet</h2>
          <p>Upload the three files above, and the partners, networks and their members appear here.</p>
        </section>
      ) : (
        <>
          <dl className="si-kpis dp-kpis" data-testid="dp-kpis">
            <div>
              <dt>{d.totals.direct}</dt>
              <dd>direct data partners in {d.totals.directCountries} countries</dd>
            </div>
            <div>
              <dt>{d.totals.networks}</dt>
              <dd>data networks</dd>
            </div>
            <div>
              <dt>{d.totals.members}</dt>
              <dd>named network members</dd>
            </div>
            <div>
              <dt>{d.totals.hand}</dt>
              <dd>in studies, not in the lists</dd>
            </div>
          </dl>

          <form className="card dp-form" method="get" action="/partners" data-testid="dp-form">
            <label>
              Name or words
              <input type="search" name="q" defaultValue={q.q} placeholder="e.g. Charité, oncology, OMOP" data-testid="dp-q" />
            </label>
            <label>
              Country
              <select name="country" defaultValue={q.country} data-testid="dp-country">
                <option value="">Any country</option>
                {d.countries.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Show
              <select name="show" defaultValue={q.show} data-testid="dp-show">
                {SHOWS.map((s) => (
                  <option key={s} value={s}>
                    {SHOW_LABEL[s]}
                  </option>
                ))}
              </select>
            </label>
            <div className="dp-form-actions">
              <button type="submit">Show</button>
              {filtered && <Link href="/partners">Clear</Link>}
            </div>
            <p className="small muted dp-form-hint">Words are looked for in the name (spelling and accents evened out) and in the other columns; a network shows when its name matches or one of its members does.</p>
          </form>

          {(q.show === "all" || q.show === "direct") && (
            <section className="card" data-testid="dp-direct">
              <h2>
                Direct data partners <span className="muted dp-count">{filtered ? `${d.direct.length} of ${d.totals.direct}` : d.totals.direct}</span>
              </h2>
              {!filtered && countries.length > 0 && (
                <p className="dp-countries" data-testid="dp-by-country">
                  {countries.map((c) => (
                    <Link key={c.country} className="dp-country-chip" href={directoryHref(q, { country: c.country === "Not stated" ? "" : c.country, show: "direct" })}>
                      {c.country} <strong>{c.n}</strong>
                    </Link>
                  ))}
                </p>
              )}
              {d.direct.length ? partnerTable(d.direct, "dp-direct-table") : <p className="muted">No direct data partner matches.</p>}
            </section>
          )}

          {(q.show === "all" || q.show === "networks") && (
            <section className="card" data-testid="dp-networks">
              <h2>
                Data networks and their members <span className="muted dp-count">{filtered ? `${d.networks.length} of ${d.totals.networks}` : d.totals.networks}</span>
              </h2>
              <p className="small muted">
                Members are listed as each network publishes them on its own pages, with the page and the date it was read. Being a member does not show that the member&apos;s data is in the network.
              </p>
              {d.networks.length === 0 && <p className="muted">No data network or member matches.</p>}
              {d.networks.map((g) => {
                const memberFilter = filtered && !g.matchedNetwork;
                return (
                  <details key={g.name} className="dp-network" open={memberFilter || (filtered && g.shownMembers.length <= 30) || undefined} data-testid="dp-network">
                    <summary>
                      <strong>{g.name}</strong>
                      <span className="muted">
                        {" · "}
                        {g.members.length
                          ? memberFilter
                            ? `${g.shownMembers.length} of ${g.members.length} members match`
                            : `${g.shownMembers.length === g.members.length ? g.members.length : `${g.shownMembers.length} of ${g.members.length}`} named members`
                          : "no member list"}
                        {g.countries.length ? ` · ${g.countries.join(", ")}` : ""}
                      </span>
                      {!g.partner && <span className="dp-tag">not in the Unify list</span>}
                    </summary>
                    <div className="dp-network-body">
                      {g.partner && (
                        <p className="small">
                          In the Unify list
                          {d.fields
                            .filter((f) => g.partner![f])
                            .map((f) => (
                              <span key={f}>
                                {" · "}
                                {FIELD_LABEL[f]}: {g.partner![f]}
                              </span>
                            ))}
                          {g.partner.studies.length > 0 && (
                            <span>
                              {" · "}asked in{" "}
                              {g.partner.studies.map((s, i) => (
                                <span key={s.id}>
                                  {i > 0 && ", "}
                                  <Link href={`/feasibility/${s.id}?tab=partners`}>{s.title}</Link>
                                </span>
                              ))}
                            </span>
                          )}
                        </p>
                      )}
                      {g.alsoNamed.length > 0 && <p className="small muted">Named in the members file as {g.alsoNamed.join(", ")}.</p>}
                      {g.notes.length > 0 && (
                        <ul className="small dp-notes" data-testid="dp-network-notes">
                          {g.notes.slice(0, 6).map((n, i) => (
                            <li key={i}>
                              {[n.kind, n.town, n.country].filter(Boolean).join(" · ") || "No member list published"}
                              {n.source && (
                                <>
                                  {" "}
                                  (
                                  <a href={n.source} target="_blank" rel="noreferrer">
                                    {host(n.source)}
                                  </a>
                                  {n.readOn ? `, read ${n.readOn}` : ""})
                                </>
                              )}
                            </li>
                          ))}
                          {g.notes.length > 6 && <li className="muted">and {g.notes.length - 6} more rows without a member name (in the CSV)</li>}
                        </ul>
                      )}
                      {g.shownMembers.length > 0 && (
                        <div className="table-scroll">
                          <table className="dp-table" data-testid="dp-members">
                            <thead>
                              <tr>
                                <th scope="col">Member</th>
                                <th scope="col">Town</th>
                                <th scope="col">Country</th>
                                <th scope="col">Kind (as the source says)</th>
                                <th scope="col">Source</th>
                              </tr>
                            </thead>
                            <tbody>
                              {g.shownMembers.map((m, i) => (
                                <tr key={`${m.name}|${m.town}|${i}`}>
                                  <td>{m.name}</td>
                                  <td>{m.town || <span className="muted">Not given</span>}</td>
                                  <td>{m.country}</td>
                                  <td>{m.kind || <span className="muted">–</span>}</td>
                                  <td className="small">
                                    {m.source ? (
                                      <a href={m.source} target="_blank" rel="noreferrer">
                                        {host(m.source)}
                                      </a>
                                    ) : (
                                      "–"
                                    )}
                                    {m.readOn ? `, read ${m.readOn}` : ""}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  </details>
                );
              })}
            </section>
          )}

          {(q.show === "all" || q.show === "hand") && d.totals.hand > 0 && (
            <section className="card" data-testid="dp-hand">
              <h2>
                In studies, not in the lists <span className="muted dp-count">{filtered ? `${d.hand.length} of ${d.totals.hand}` : d.totals.hand}</span>
              </h2>
              <p className="small muted">Partners asked in a study that are not, or no longer, in either list (added by hand before the lists became the only source, or dropped from a later export). Studies keep them; new ones cannot be added.</p>
              {d.hand.length ? partnerTable(d.hand, "dp-hand-table") : <p className="muted">None matches.</p>}
            </section>
          )}
        </>
      )}

    </div>
  );
}
