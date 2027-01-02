import type { Metadata } from "next";
import Link from "next/link";
import { SiShell } from "../../SiShell";
import { AutoRefresh } from "@/components/feasibility/AutoRefresh";
import { ConfirmButton } from "@/components/feasibility/ConfirmButton";
import { SavedSearchView } from "@/components/sites/SavedSearchView";
import { RunAgain } from "@/components/sites/SaveSearch";
import { PlanStudy } from "@/components/sites/PlanStudy";
import { ShareSearch } from "@/components/sites/ShareSearch";
import { db } from "@/lib/db";
import { longDate } from "@/lib/leave-behind-email";
import { agoWords, changesBetween, daysSince, OLD_DAYS, versionStatus, type SearchSnapshot } from "@/lib/saved-search-model";
import { addMember, backgroundDue, diseaseOf, familyOf, searchFor, versionContent } from "@/lib/saved-search";
import { presenterOrNull, requirePresenter, requireSignedIn } from "@/lib/session";
import { plannedFrom } from "@/lib/study-search-model";
import { addComment, deleteSearch, renameCustomer, switchOffLink, tryAgain } from "../actions";

export const dynamic = "force-dynamic";
/** The disease and the customer, for those who may open it. */
export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const me = await presenterOrNull();
  const s = me ? await searchFor(me, (await params).id) : null;
  return { title: `${s ? `${s.title}, ${s.customer} · ` : ""}Saved search · BC Platforms Demo Hub` };
}

const day = (d: Date) => d.toISOString().slice(0, 10);

export default async function SavedSearchPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ v?: string; plan?: string }> }) {
  const me = await requirePresenter();
  const { isAdmin } = await requireSignedIn();
  const [{ id }, { v: asked, plan }] = await Promise.all([params, searchParams]);
  const s = await searchFor(me, id);
  if (!s || !s.versions.length)
    return (
      <SiShell mode="saved" name="Saved search">
        <p className="card" data-testid="ss-none">
          This saved search was deleted, or it is not shared with you. <Link href="/sites/saved">Your saved searches</Link>
        </p>
      </SiShell>
    );
  const v = s.versions.find((x) => x.number === Number(asked)) ?? s.versions[s.versions.length - 1];
  const family = await familyOf(me, s);
  // Compared with the version before it, or with the search it was run again from.
  const earlier = s.versions.filter((x) => x.number < v.number).pop();
  const before = earlier ? { id: earlier.id, words: `version ${earlier.number}` } : family.parent && v.number === s.versions[0].number ? { id: family.parent.versionId, words: `the search of ${longDate(day(family.parent.on))}` } : null;
  const [full, prev, hubUsers, studies] = await Promise.all([
    db.savedSearchVersion.findUniqueOrThrow({ where: { id: v.id }, select: { snapshot: true, summary: true, overview: true, background: true } }),
    before ? db.savedSearchVersion.findUnique({ where: { id: before.id }, select: { snapshot: true } }) : null,
    db.presenter.findMany({ where: { disabledAt: null, username: { not: me } }, orderBy: { username: "asc" }, select: { username: true } }),
    db.feasibilityStudy.findMany({ where: { savedSearchId: s.id, sample: false }, orderBy: { createdAt: "desc" }, select: { id: true, title: true, account: { select: { name: true } } } }),
    addMember(s.id, me, true),
  ]);
  const { snapshot, summary, overview, background } = versionContent(full);
  const status = versionStatus(v);
  const running = status === "results" || status === "summary";
  const old = prev?.snapshot as unknown as SearchSnapshot | null;
  const changes = snapshot && old ? changesBetween(old, snapshot) : null;
  const retry = (label: string) => (
    <form action={tryAgain}>
      <input type="hidden" name="searchId" value={s.id} />
      <input type="hidden" name="versionId" value={v.id} />
      <button type="submit" className="secondary" data-testid="ss-again">
        {label}
      </button>
    </form>
  );
  const note = !snapshot && running ? (
    <p role="status" className="sv-wait" data-testid="ss-working">
      <span className="dx-dot" aria-hidden="true" />
      The results are being put together. The page updates by itself.
    </p>
  ) : running ? null : (
    <>
      <p className="issue-warning" data-testid="ss-failed">
        {v.error || "The work on this version was interrupted."}
      </p>
      {retry(snapshot ? "Write the project background" : "Try again")}
    </>
  );
  // Added while the page updates by itself; to searches saved before overviews were kept, or when it failed, by hand.
  const overviewNote =
    !snapshot || !diseaseOf(v.query) ? null : running ? (
      <p className="sv-wait" role="status" data-testid="ss-overview-working">
        <span className="dx-dot" aria-hidden="true" />
        The disease overview is being added. For a disease nobody has searched yet this takes about five minutes.
      </p>
    ) : summary || background ? (
      <div className="ss-add" data-testid="ss-overview-add">
        <span className="muted">This version has no disease overview.</span>
        {retry("Add the disease overview")}
      </div>
    ) : null;
  const due = backgroundDue(full, s.comments.filter((c) => c.version <= v.number));
  const backgroundNote =
    !snapshot || !due || (!running && !background && !summary) ? null : running ? (
      <span className={background ? "small muted" : "sv-wait"} role="status" data-testid="ss-background-working">
        {!background && <span className="dx-dot" aria-hidden="true" />}
        {background ? "Being written again with the new comments." : "The project background is being written, once the disease overview is there. The page updates by itself."}
      </span>
    ) : (
      <>
        <span className="muted" data-testid="ss-background-due">{background ? "Comments were added since." : "This version has no project background."}</span>
        {retry(background ? "Update it with the new comments" : "Write the project background")}
      </>
    );
  const on = longDate(day(v.createdAt));
  const days = daysSince(v.createdAt);
  const from = { id: s.id, title: s.title, customer: s.customer, on };
  const names = [...new Set([s.createdBy, ...s.members.map((m) => m.username)])];
  const active = s.links.filter((l) => !l.revokedAt && l.expiresAt > new Date());

  return (
    <SiShell mode="saved">
      {running && <AutoRefresh seconds={4} />}
      <SavedSearchView
        crumb={<Link href="/sites/saved">Saved searches</Link>}
        title={s.title}
        saved={`Saved by ${v.createdBy === me ? "you" : v.createdBy} on ${longDate(day(v.createdAt))}`}
        actions={
          <>
            <RunAgain from={from} query={v.query} version={v.number} />
            {plannedFrom(v.query) && <PlanStudy from={from} query={v.query} version={v.number} days={days} title={s.title} lead={me} studies={studies.map((x) => ({ id: x.id, title: x.title, customer: x.account.name }))} open={plan === "1"} />}
            {snapshot && <ShareSearch searchId={s.id} version={v.number} colleagues={hubUsers.map((u) => u.username)} table={snapshot.tables.find((t) => t.geo)} head={{ title: snapshot.title, under: `For ${s.customer}  |  Searched on ${longDate(snapshot.at.slice(0, 10))}` }} />}
          </>
        }
        under={
          (s.versions.length > 1 || changes || family.parent || family.children.length > 0 || days > OLD_DAYS) && (
            <div className="sv-under">
              {days > OLD_DAYS && family.children.length === 0 && (
                <p className="sv-old" data-testid="ss-old">
                  Run {agoWords(days)}. Registries change every day: run it again before a study rests on it.
                </p>
              )}
              {(family.parent || family.children.length > 0) && (
                <p className="sv-family" data-testid="ss-family">
                  {family.parent && (
                    <span>
                      Run again from <Link href={`/sites/saved/${family.parent.id}`}>{family.parent.title}</Link> of {longDate(day(family.parent.on))}.
                    </span>
                  )}
                  {family.children.map((c) => (
                    <span key={c.id}>
                      Run again on {longDate(day(c.on))}: <Link href={`/sites/saved/${c.id}`}>{c.title}</Link>.
                    </span>
                  ))}
                </p>
              )}
              {s.versions.length > 1 && (
          <nav className="ss-tabs" aria-label="Versions" data-testid="ss-versions">
            {s.versions.map((x) => (
              <Link key={x.id} href={`/sites/saved/${s.id}?v=${x.number}`} aria-current={x.id === v.id ? "page" : undefined} title={`Saved by ${x.createdBy} on ${day(x.createdAt)}`}>
                Version {x.number}{" "}
                <span>
                  {x.createdBy === me ? "you" : x.createdBy}, {day(x.createdAt)}
                </span>
              </Link>
            ))}
          </nav>
              )}
      {changes && before && (
        <section className="card ss-changes" aria-label={`Changed since ${before.words}`} data-testid="ss-changes">
          <strong>Changed since {before.words}</strong>
          {changes.settings.length + changes.figures.length === 0 ? (
            <span>Nothing: the same settings and the same numbers.</span>
          ) : (
            [...changes.settings, ...changes.figures].map((c) => (
              <span key={c.label}>
                {c.label}: <del>{c.from}</del> <ins>{c.to}</ins>
              </span>
            ))
          )}
        </section>
      )}
            </div>
          )
        }
        snapshot={snapshot}
        summary={summary}
        summaryNote={note}
        overview={overview}
        overviewNote={overviewNote}
        customer={s.customer}
        background={background}
        backgroundNote={backgroundNote}
        comments={s.comments}
        versions={s.versions.length}
        version={v.number}
        commentForm={
          <form action={addComment} className="ss-form" key={s.comments.length}>
            <input type="hidden" name="searchId" value={s.id} />
            <input type="hidden" name="version" value={v.number} />
            <textarea name="comment" required rows={2} maxLength={4000} aria-label="Add a comment" placeholder="Add a comment" data-testid="ss-new-comment" />
            <button type="submit" className="secondary">
              Add comment
            </button>
          </form>
        }
        sharing={
      <section id="sharing" className="sv-card" aria-labelledby="ss-sharing-h" data-testid="ss-sharing">
        <h2 id="ss-sharing-h">Sharing</h2>
        <p>
          In the hub: {names.map((n) => (n === me ? "you" : n)).join(", ")}.
        </p>
        {s.links.length > 0 && (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th scope="col">Link for</th>
                  <th scope="col">Version</th>
                  <th scope="col">Shared by</th>
                  <th scope="col">Opened</th>
                  <th scope="col">Works until</th>
                  <th scope="col">
                    <span className="sr-only">Switch off</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {s.links.map((l) => (
                  <tr key={l.id} data-testid="ss-link-row">
                    <th scope="row">{l.forName || "Not named"}</th>
                    <td>{l.version}</td>
                    <td>
                      {l.createdBy === me ? "You" : l.createdBy}, {day(l.createdAt)}
                    </td>
                    <td>{l._count.views === 0 ? "Not yet" : `${l._count.views} time${l._count.views === 1 ? "" : "s"}, last ${day(l.views[0].viewedAt)}`}</td>
                    <td>{l.revokedAt ? "Switched off" : l.expiresAt <= new Date() ? "Expired" : day(l.expiresAt)}</td>
                    <td>
                      {active.includes(l) && (
                        <form action={switchOffLink}>
                          <input type="hidden" name="searchId" value={s.id} />
                          <input type="hidden" name="linkId" value={l.id} />
                          <ConfirmButton className="secondary" confirm="Switch this link off? Whoever has it can no longer open the search." testid="ss-off">
                            Switch off
                          </ConfirmButton>
                        </form>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {(s.createdBy === me || isAdmin) && (
          <div className="ss-manage">
            {s.createdBy === me && (
              <form action={renameCustomer} key={s.customer}>
                <input type="hidden" name="searchId" value={s.id} />
                <label>
                  Customer <input name="customer" required maxLength={160} defaultValue={s.customer} />
                </label>
                <button type="submit" className="secondary">
                  Rename
                </button>
              </form>
            )}
            <form action={deleteSearch}>
              <input type="hidden" name="searchId" value={s.id} />
              <ConfirmButton className="secondary" confirm="Delete this saved search with all its versions and comments? Its links stop working. This cannot be undone." testid="ss-delete">
                Delete this search
              </ConfirmButton>
            </form>
          </div>
        )}
      </section>
        }
      />
    </SiShell>
  );
}
