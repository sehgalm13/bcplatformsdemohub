import Link from "next/link";
import type { ReactNode } from "react";
import { ConfirmButton } from "@/components/feasibility/ConfirmButton";
import { InfoTip } from "@/components/sites/Info";
import type { LoadedStudy } from "@/lib/feasibility";
import type { StudyTypeDef } from "@/lib/feasibility-model";
import { STAGES, stageLine, stageOpen, stagesFor } from "@/lib/feasibility-settle-model";
import { deleteStudy } from "../actions";
import { linkSavedSearch } from "../search-actions";

/** A log detail kept to one line, cut at a word with "…". */
const short = (t: string, n = 140) => (t.length <= n ? t : `${t.slice(0, n).replace(/\s+\S*$/, "")}…`);
const STAGE_NAME = { decisions: "Decisions", codes: "Codes", details: "Details" } as const;
const day = (d: Date) => d.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

export interface SavedChoice {
  id: string;
  title: string;
  customer: string;
  createdAt: Date;
}

/** Where a study stands: the one thing to do next, what is still open, and what it is. */
export function OverviewTab({
  l,
  stages,
  blockers,
  types,
  logs,
  linked,
  saved,
  readonly,
  children,
}: {
  l: LoadedStudy;
  stages: ReturnType<typeof stagesFor>;
  blockers: number;
  types: StudyTypeDef[];
  logs: { id: string; at: Date; by: string; action: string; detail: string }[];
  /** The saved search from before the protocol that the study links to. */
  linked: SavedChoice | null;
  /** The presenter's own saved searches, to link one. */
  saved: SavedChoice[];
  readonly: boolean;
  /** The study at a glance. */
  children: ReactNode;
}) {
  const s = l.study;
  const at = (q: string) => `/feasibility/${s.id}?tab=${q}`;
  const open = STAGES.filter((st) => stageOpen(stages, st) > 0);
  const others = l.issues.filter((i) => !i.itemId && !i.questionId && !i.need);
  return (
    <>
      <div className="fs-over">
        <section className="sx-panel fs-next" data-testid="fz-next">
          <h2>Next</h2>
          <p className="fs-next-text">{l.next.text}</p>
          <Link className="btn" href={l.next.tab === "public" && !s._count.runs ? `/sites?study=${s.id}` : at(`${l.next.tab}${l.next.view ? `&view=${l.next.view}` : ""}`)} data-testid="fz-next-button">
            {l.next.button}
          </Link>
          {(open.length > 0 || others.length > 0) && l.items.length + l.pending.length > 0 && (
            <div className="fs-open" data-testid="fz-open">
              <h3>Still open</h3>
              <ul>
                {open.map((st) => {
                  const blocks = st === "decisions" ? stages.decisions.team + stages.decisions.missing > 0 : st === "codes" ? stages.codes.correct > 0 : false;
                  const waits = st === "decisions" && !blocks && stages.decisions.customer > 0;
                  return (
                    <li key={st} data-testid={`fz-open-${st}`} data-blocks={blocks ? "" : undefined}>
                      <span className="fs-tag">{blocks ? "To settle" : waits ? "Waiting" : "To check"}</span>
                      <Link href={at(`criteria&view=${st}`)}>{STAGE_NAME[st]}</Link>: {stageLine(stages, st)}
                    </li>
                  );
                })}
                {others.map((i) => (
                  <li key={i.text} data-blocks={i.level === "blocker" ? "" : undefined}>
                    <span className="fs-tag">{i.level === "blocker" ? "To settle" : "To check"}</span>
                    <Link href={at(/Protocol step/.test(i.text) ? "protocol" : "criteria&view=all")}>{i.text.replace(/ \((on the )?Protocol step\)/, "")}</Link>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
        <section className="sx-panel fs-study" aria-labelledby="fs-study-h">
          <h2 id="fs-study-h">The study</h2>
          <dl>
            <dt>Customer</dt>
            <dd>
              <Link href={`/accounts/${s.account.id}`}>{s.account.name}</Link>
            </dd>
            {s.protocolRef && (
              <>
                <dt>Protocol</dt>
                <dd>{s.protocolRef}</dd>
              </>
            )}
            {s.lead && (
              <>
                <dt>Lead</dt>
                <dd>{s.lead}</dd>
              </>
            )}
            <dt>Study type</dt>
            <dd>{s.studyTypes.length ? s.studyTypes.map((t) => types.find((d) => d.id === t)?.label ?? t).join("; ") : "Not chosen yet"}</dd>
            <dt>Criteria</dt>
            <dd>
              {l.items.length ? `${l.items.length} item${l.items.length === 1 ? "" : "s"}` : l.pending.length ? `${l.pending.length} read from the protocol, to accept or drop` : "No items yet"}
              {l.items.length ? (blockers ? `, ${blockers} thing${blockers === 1 ? "" : "s"} to settle` : ", ready") : ""}
            </dd>
            <dt>Disease and countries</dt>
            <dd>{s.condition || s.countries.length ? `${s.condition || "No disease"}, ${s.countries.join(", ") || "all countries"}` : "Not set yet"}</dd>
            {(linked || !readonly) && (
              <>
                <dt>
                  Earlier search{" "}
                  <InfoTip
                    title="A search from before the protocol"
                    text="A link to a saved Site Intelligence search, for whoever wants to see what it suggested then. Nothing is taken from it: the study starts from its protocol. Everyone using the hub can open a search that is linked here. The saved search itself, and the private link a customer may have, never show that this study exists."
                  />
                </dt>
                <dd data-testid="fs-saved">
                  {linked ? (
                    <>
                      <Link href={`/sites/saved/${linked.id}`} data-testid="fs-saved-link">
                        {linked.title}, {linked.customer}
                      </Link>{" "}
                      <span className="muted">({day(linked.createdAt)})</span>
                      {!readonly && (
                        <form action={linkSavedSearch}>
                          <input type="hidden" name="study" value={s.id} />
                          <button type="submit" className="linklike">
                            Take the link off
                          </button>
                        </form>
                      )}
                    </>
                  ) : saved.length ? (
                    <details>
                      <summary data-testid="fs-saved-open">Link a saved search</summary>
                      <form action={linkSavedSearch} className="fs-link">
                        <input type="hidden" name="study" value={s.id} />
                        <select name="saved" required defaultValue="" aria-label="Saved search">
                          <option value="" disabled>
                            Choose…
                          </option>
                          {saved.map((x) => (
                            <option key={x.id} value={x.id}>
                              {x.title}, {x.customer} ({day(x.createdAt)})
                            </option>
                          ))}
                        </select>
                        <button type="submit" className="secondary">
                          Link it
                        </button>
                      </form>
                    </details>
                  ) : (
                    <span className="muted">None linked</span>
                  )}
                </dd>
              </>
            )}
          </dl>
        </section>
      </div>
      {children}
      <Activity logs={logs} />
      {!readonly && (
        <details className="card fs-fold fs-delete" data-testid="fz-delete-study">
          <summary>
            <h2>Delete this study</h2>
          </summary>
          <p className="small">
            Removes the study with its protocol text, items, searches, partners, counts, reports and activity, for everyone. It cannot be undone. A report on an account page is taken off it.
          </p>
          <form action={deleteStudy}>
            <input type="hidden" name="id" value={s.id} />
            <ConfirmButton className="secondary" testid="fz-delete-study-button" confirm={`Delete "${s.title}" for everyone? Its protocol, items, searches, counts and reports are removed. This cannot be undone.`}>
              Delete this study
            </ConfirmButton>
          </form>
        </details>
      )}
    </>
  );
}

function Activity({ logs }: { logs: { id: string; at: Date; by: string; action: string; detail: string }[] }) {
  if (!logs.length) return null;
  return (
    <details className="card fs-fold" data-testid="fz-log">
      <summary>
        <h2>Recent activity</h2>
      </summary>
      <ul className="fs-log">
        {logs.map((g) => (
          <li key={g.id}>
            <span className="muted">{g.at.toISOString().slice(0, 16).replace("T", " ")}</span> {g.by}: {g.action}
            {g.detail && (
              <span className="muted" title={g.detail.length > 140 ? g.detail : undefined}>
                {" "}
                ({short(g.detail)})
              </span>
            )}
          </li>
        ))}
      </ul>
    </details>
  );
}
