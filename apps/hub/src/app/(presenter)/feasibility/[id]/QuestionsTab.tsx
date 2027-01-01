import Link from "next/link";
import { BusyButton } from "@/components/feasibility/BusyButton";
import { ConfirmButton } from "@/components/feasibility/ConfirmButton";
import { HospitalTextEditor } from "@/components/feasibility/HospitalTextEditor";
import { QuestionsActions } from "@/components/feasibility/QuestionsActions";
import { Info, InfoTip } from "@/components/sites/Info";
import { KIND_LABEL, valuesText } from "@/lib/feasibility-model";
import { unitOf } from "@/lib/feasibility-partner-model";
import { hospitalEmail } from "@/lib/hospital-email";
import { KIND_WORDS, type HospitalText } from "@/lib/hospital-questions-model";
import type { HospitalsView } from "@/lib/hospitals";
import { emlDraft } from "@/lib/leave-behind-email";
import { approveQuestions, markSent, withQueries, writeQuestions } from "../hospital-actions";

const s = (n: number, one: string, more = `${one}s`) => `${n} ${n === 1 ? one : more}`;
type Props = { v: HospitalsView; aiOn: boolean; readonly: boolean };

/** What everybody chosen gets, data partner or not: the questions, the queries with them, and the emails once both are approved. */
export function QuestionsTab({ v, aiOn, readonly, edit }: Props & { edit: boolean }) {
  const who = v.rows;
  const at = `/feasibility/${v.study.id}?tab=ranking`;
  return (
    <>
      <p className="hq-who" data-testid="hq-who">
        {who.length ? (
          <>
            <span>
              For <strong>{s(who.length, "hospital")}</strong>: {who.slice(0, 6).map((h) => h.name).join(", ")}
              {who.length > 6 && <span title={who.slice(6).map((h) => h.name).join("\n")}> and {who.length - 6} more</span>}.
            </span>{" "}
            {!readonly && <Link href={at}>Change whom you ask</Link>}
          </>
        ) : (
          <>
            <span>Nobody is chosen yet. You can prepare the questions and queries now.</span> <Link href={at}>Choose hospitals in the ranking</Link>
          </>
        )}
      </p>
      <Questions v={v} aiOn={aiOn} readonly={readonly} edit={edit} />
      <Queries v={v} readonly={readonly} />
      {!edit && v.set && <Send v={v} readonly={readonly} />}
    </>
  );
}

function Questions({ v, aiOn, readonly, edit }: Props & { edit: boolean }) {
  const { study, set } = v;
  const id = <input type="hidden" name="id" value={study.id} />;
  const write = (label: string, className?: string) => (
    <form action={writeQuestions}>
      {id}
      <BusyButton label={label} busyLabel="Claude is writing…" hint="This can take a minute." testid="hq-write" className={className} />
    </form>
  );
  if (!set)
    return (
      <section className="card hq-start" data-testid="hq-start">
        <h2>
          <span className="fz-stepno">1</span> Questions
        </h2>
        <p>About ten short questions a hospital can answer from experience: six that are always asked, the others from this study&apos;s criteria.</p>
        {!study.items.length ? (
          <p className="issue-warning">
            The criteria come first: <Link href={`/feasibility/${study.id}?tab=protocol`}>read the protocol</Link> and accept its items.
          </p>
        ) : (
          !readonly && (
            <div className="fz-inline">
              {aiOn && write("Write the questions with Claude")}
              <form action={writeQuestions}>
                {id}
                <input type="hidden" name="how" value="standard" />
                <button type="submit" className={aiOn ? "linklike" : undefined} data-testid="hq-standard">
                  Start with the standard questions
                </button>
              </form>
            </div>
          )
        )}
      </section>
    );
  const t = set.draft;
  const here = `/feasibility/${study.id}?tab=questions`;
  if (edit && !readonly)
    return (
      <section className="card" data-testid="hq-card">
        <h2>Edit what hospitals are told and asked</h2>
        <HospitalTextEditor studyId={study.id} text={t} done={here} />
      </section>
    );
  return (
    <details className="card fs-fold" data-testid="hq-card" open={v.changed}>
      <summary>
        <h2>
          <span className="fz-stepno">1</span> {s(t.questions.length, "question")}{" "}
          {set.ai && set.ai.dropped.length > 0 && (
            <Info title="Left out by the checks" testid="hq-dropped">
              <p>These lines of Claude&apos;s did not pass the checks and are not in the text:</p>
              <ul>
                {set.ai.dropped.map((d) => (
                  <li key={d}>{d}</li>
                ))}
              </ul>
            </Info>
          )}
        </h2>
      </summary>
      <div className="hq-text">
        <Told t={t} />
        <ol className="hq-list" data-testid="hq-list">
          {t.questions.map((q) => (
            <li key={q.id} data-testid="hq-question" data-origin={q.origin} title={q.items.length > 1 ? `From: ${q.items.join("; ")}` : undefined}>
              {q.text}
              <small>{[KIND_WORDS[q.answer], q.items.length ? `from: ${q.items[0]}${q.items.length > 1 ? ` and ${q.items.length - 1} more` : ""}` : ""].filter(Boolean).join(" · ")}</small>
            </li>
          ))}
        </ol>
      </div>
      {v.problems.length > 0 && (
        <ul className="issue-error hq-problems" data-testid="hq-problems">
          {v.problems.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      )}
      {v.changed && set.ai?.noDesign && !readonly && (
        <p className="issue-warning hq-card-note" data-testid="hq-no-design">
          Claude did not know the study&apos;s design. Check that the text says whether patients are followed from now on or existing records are used.
        </p>
      )}
      {v.medicines.length > 0 && (
        <p className="issue-warning hq-card-note" data-testid="hq-medicines">
          The text names {v.medicines.join(", ")}: check that the customer agrees.
        </p>
      )}
      {!readonly && (
        <div className="fz-inline hq-actions">
          <Link className="btn secondary" href={`${here}&edit=text`} data-testid="hq-edit">
            Edit
          </Link>
          {aiOn && write(set.ai ? "Write again with Claude" : "Write the study's questions with Claude", "linklike")}
        </div>
      )}
    </details>
  );
}

function Told({ t }: { t: HospitalText }) {
  return (
    <div className="hq-told" data-testid="hq-told">
      <h3>About the study</h3>
      <p>{t.about || "Nothing yet."}</p>
      {t.criteria.length > 0 && (
        <>
          <h3>Main criteria</h3>
          <ul>
            {t.criteria.map((c, i) => (
              <li key={i}>{c}</li>
            ))}
          </ul>
        </>
      )}
      {t.due && <p className="muted">Answers wanted by {t.due}</p>}
    </div>
  );
}

/** The exact counts a hospital can run on its own records: the criteria with their codes, and what to return. */
function Queries({ v, readonly }: { v: HospitalsView; readonly: boolean }) {
  const { study, set, queries: q } = v;
  const off = !!set?.noQueries;
  const ready = !q.problems.length;
  return (
    <section className="card" id="queries" data-testid="hq-queries">
        <h2>
          <span className="fz-stepno">2</span> {off ? "Queries: not sent" : `Queries: ${s(q.metrics.length, "count")}`}{" "}
          <InfoTip title="Queries" text="The same study as exact counts: each criterion with its codes, in the order to apply them, and what to count. Whoever can search its records fills in the Excel file attached to the email. Nothing but counts comes back." />
        </h2>
      {!off && !ready && (
        <ul className="issue-warning hq-problems" data-testid="hq-query-problems">
          {q.problems.map((p) => (
            <li key={p.text}>
              {p.text}{" "}
              <Link href={p.item ? `/feasibility/${study.id}?tab=criteria&view=all&edit=${p.item}#item-${p.item}` : `/feasibility/${study.id}?tab=criteria&view=${p.view}`}>{p.view === "codes" ? "Check the codes" : p.item ? "Open it" : "Open Criteria"}</Link>
            </li>
          ))}
        </ul>
      )}
      {!off && (
      <details className="hq-more-q">
        <summary data-testid="hq-query-open">See the criteria with their codes, and every count</summary>
      <div className="hq-query">
        <div>
          <h3>Criteria, in the order to apply them</h3>
          <ol className="hq-list" data-testid="hq-query-criteria">
            {q.items.map((i) => (
              <li key={i.id}>
                {i.wording}
                <small>
                  {[KIND_LABEL[i.kind], valuesText(i.values), i.window && `window: ${i.window}`, i.codes.map((c) => `${c.system} ${c.code}`).join(", ")].filter(Boolean).join(" · ")}
                </small>
              </li>
            ))}
          </ol>
        </div>
        <div>
          <h3>What to count</h3>
          <ul className="hq-counts" data-testid="hq-query-counts">
            {q.metrics.map((m) => (
              <li key={m.key}>
                {m.label}
                <span className="muted">{unitOf(m)}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
      </details>
      )}
      <div className="fz-inline hq-actions">
        {q.pack !== null && (
          <>
            <a className="btn secondary" href={`/feasibility/${study.id}/query-file`} download data-testid="hq-query-file">
              Excel file
            </a>
            <Link href={`/feasibility/${study.id}/pack`} target="_blank">
              Printable
            </Link>
          </>
        )}
        {!readonly && set && (
          <form action={withQueries}>
            <input type="hidden" name="id" value={study.id} />
            <input type="hidden" name="queries" value={off ? "yes" : "no"} />
            <button type="submit" className="linklike" data-testid="hq-queries-toggle">
              {off ? "Send the queries too" : "Send only the questions"}
            </button>
          </form>
        )}
      </div>
    </section>
  );
}

/** The approval, then one email per hospital. */
function Send({ v, readonly }: { v: HospitalsView; readonly: boolean }) {
  const { study, rows } = v;
  const set = v.set!;
  const last = set.versions.at(-1);
  const approved = !v.changed && !!last;
  const id = <input type="hidden" name="id" value={study.id} />;
  const unsent = rows.filter((r) => r.status === "not_sent").length;
  const blocked = v.problems.length > 0 || (!set.noQueries && v.queries.problems.length > 0);
  const text = approved ? last : set.draft;
  const mail = hospitalEmail({ hospital: "", condition: study.condition, text, counts: set.noQueries ? 0 : v.queries.metrics.length });
  const what = set.noQueries ? "questions" : "questions and queries";
  return (
    <section className="card" data-testid="hq-send">
      <h2>
        <span className="fz-stepno">3</span> {approved ? "Send" : "Approve and send"}{" "}
        <span className="hq-state" data-ok={approved ? "" : undefined} data-testid="hq-state">
          {approved ? `Version ${last.n}, approved ${last.at.slice(0, 10)} by ${last.by}` : last ? `Changed since version ${last.n}: not approved` : "Draft: not approved"}
        </span>
      </h2>
      {!approved && !readonly && (
        <>
          <p>Hospitals read this before a confidentiality agreement. Agree the {what} with the customer first.</p>
          <form action={approveQuestions} className="fz-inline">
            {id}
            {blocked ? (
              <>
                <button type="submit" disabled data-testid="hq-approve">
                  Approve for sending
                </button>
                <span className="muted small">{v.problems.length ? "Put the text right first." : "The queries are not ready yet. Settle what is listed there, or send only the questions."}</span>
              </>
            ) : (
              <ConfirmButton testid="hq-approve" confirm={`Has the customer agreed that hospitals may be told this${set.noQueries ? "" : ", with the criteria and their codes"}? It is then kept as it is, and you can send it.`}>
                Approve for sending
              </ConfirmButton>
            )}
          </form>
        </>
      )}
      {approved && !readonly && (
        <div className="fz-inline hq-send">
          {unsent > 0 ? (
            <>
              <a className="btn" href={`/feasibility/${study.id}/hospital-drafts`} download data-testid="hq-drafts">
                {unsent === 1 ? "Download the email" : `Download ${unsent} emails`}
              </a>
              <form action={markSent}>
                {id}
                <ConfirmButton className="secondary" testid="hq-sent-all" confirm={`Mark the ${s(unsent, "email")} as sent today?`}>
                  Mark as sent
                </ConfirmButton>
              </form>
              <InfoTip title="Sending the emails" text="One Outlook draft per hospital, in a zip: open each one, add the recipient and send it from your own mail app. Hospitals never see each other. The hub sends nothing and keeps no addresses." />
            </>
          ) : rows.length ? (
            <>
              <span>Sent to everybody you chose.</span>
              <Link className="btn" href={`/feasibility/${study.id}?tab=answers`} data-testid="hq-to-answers">
                Go to the answers
              </Link>
            </>
          ) : (
            <Link className="btn" href={`/feasibility/${study.id}?tab=ranking`}>
              Choose hospitals in the ranking
            </Link>
          )}
        </div>
      )}
      <details className="hq-mail">
        <summary>See the email</summary>
        {approved && !readonly && <QuestionsActions {...mail} eml={emlDraft(mail)} file="questions-to-hospitals.eml" />}
        <iframe className="email-preview" title="The email to a hospital" sandbox="" srcDoc={mail.html} data-testid="hq-preview" />
      </details>
    </section>
  );
}
