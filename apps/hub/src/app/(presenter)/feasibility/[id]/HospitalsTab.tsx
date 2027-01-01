import Link from "next/link";
import { BusyButton } from "@/components/feasibility/BusyButton";
import { ConfirmButton } from "@/components/feasibility/ConfirmButton";
import { FoldRow } from "@/components/feasibility/FoldRow";
import { HospitalAnswers } from "@/components/feasibility/HospitalAnswers";
import { HospitalTextEditor } from "@/components/feasibility/HospitalTextEditor";
import { QuestionsActions } from "@/components/feasibility/QuestionsActions";
import { Info, InfoTip } from "@/components/sites/Info";
import { hospitalEmail } from "@/lib/hospital-email";
import { amountWords, answerFigures, answerWords, askedOf, HOSPITAL_STATUS, KIND_WORDS, reworded, YES_NO, type AskedHospital, type HospitalText } from "@/lib/hospital-questions-model";
import type { HospitalsView } from "@/lib/hospitals";
import { emlDraft } from "@/lib/leave-behind-email";
import { approveQuestions, dropHospital, markSent, takeFirst, takeKept, writeQuestions } from "../hospital-actions";

const s = (n: number, one: string, more = `${one}s`) => `${n} ${n === 1 ? one : more}`;

/** The questions to the study's hospitals: the text, its approval, and every hospital with what it answered. */
export function HospitalsTab({ v, aiOn, readonly, edit }: { v: HospitalsView; aiOn: boolean; readonly: boolean; edit: boolean }) {
  return (
    <>
      <Questions v={v} aiOn={aiOn} readonly={readonly} edit={edit} />
      <Hospitals v={v} readonly={readonly} />
    </>
  );
}

function Questions({ v, aiOn, readonly, edit }: { v: HospitalsView; aiOn: boolean; readonly: boolean; edit: boolean }) {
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
        <h2>Questions</h2>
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
  const last = set.versions.at(-1);
  const here = `/feasibility/${study.id}?tab=hospitals`;
  if (edit && !readonly)
    return (
      <section className="card" data-testid="hq-card">
        <h2>Edit what hospitals are told and asked</h2>
        <HospitalTextEditor studyId={study.id} text={t} done={here} />
      </section>
    );
  const approved = !v.changed && !!last;
  const mail = hospitalEmail({ hospital: "", condition: study.condition, text: approved ? last : t });
  const body = (
    <>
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
      <div className="fz-inline hq-actions">
        {!readonly && v.changed && (
          <form action={approveQuestions}>
            {id}
            {v.problems.length ? (
              <button type="submit" disabled data-testid="hq-approve">
                Approve for sending
              </button>
            ) : (
              <ConfirmButton testid="hq-approve" confirm="Has the customer agreed that hospitals may be told this? The text is then kept as it is, and you can send it.">
                Approve for sending
              </ConfirmButton>
            )}
          </form>
        )}
        {!readonly && (
          <Link className="btn secondary" href={`${here}&edit=text`} data-testid="hq-edit">
            Edit
          </Link>
        )}
        {!readonly && aiOn && write(set.ai ? "Write again with Claude" : "Write the study's questions with Claude", "linklike")}
        <details className="hq-mail">
          <summary>See the email</summary>
          {approved && !readonly && <QuestionsActions {...mail} eml={emlDraft(mail)} file="questions-to-hospitals.eml" />}
          <iframe className="email-preview" title="The email to a hospital" sandbox="" srcDoc={mail.html} data-testid="hq-preview" />
        </details>
      </div>
    </>
  );
  const head = (
    <h2>
      {s(t.questions.length, "question")}{" "}
      <span className="hq-state" data-ok={approved ? "" : undefined} data-testid="hq-state">
        {approved ? `Version ${last.n}, approved ${last.at.slice(0, 10)} by ${last.by}` : last ? `Changed since version ${last.n}: not approved` : "Draft: not approved"}
      </span>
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
  );
  return approved ? (
    <details className="card fs-fold" data-testid="hq-card">
      <summary>{head}</summary>
      {body}
    </details>
  ) : (
    <section className="card" data-testid="hq-card">
      {head}
      {body}
    </section>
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

function Hospitals({ v, readonly }: { v: HospitalsView; readonly: boolean }) {
  const { study, set, rows, others } = v;
  const last = set?.versions.at(-1);
  const id = <input type="hidden" name="id" value={study.id} />;
  const today = new Date().toISOString().slice(0, 10);
  const due = (h: AskedHospital) => set?.versions.find((x) => x.n === h.version)?.due ?? "";
  const f = answerFigures(rows, due, today);
  const unsent = rows.filter((r) => r.status === "not_sent").length;
  // Columns only once there is something to compare; who wants to take part first, as the last ones can need scrolling.
  const all = rows.some((r) => Object.keys(r.answers).length) ? (last ?? set!.draft).questions : [];
  const cols = [...all.filter((q) => q.id === "interest"), ...all.filter((q) => q.id !== "interest")];
  return (
    <section className="card" data-testid="hq-hospitals">
      <div className="hq-head">
        <h2>
          {rows.length ? s(rows.length, "hospital") : "Hospitals"}{" "}
          {f.eligible && (
            <InfoTip title="Eligible patients a year" text="The hospitals' own estimates, added up as they gave them. They are not counts from records, one patient can be known to two hospitals, and estimates made before a study starts are often too high." />
          )}
        </h2>
        {f.asked > 0 && (
          <p className="hq-figures" data-testid="hq-figures">
            {[
              `${f.asked} asked`,
              `${f.answered} answered`,
              f.declined ? `${f.declined} declined` : "",
              f.overdue ? `${f.overdue} overdue` : "",
              f.answered ? `${f.interested} interested` : "",
              f.eligible ? `${amountWords(f.eligible)} eligible patients a year (estimates of ${s(f.eligible.hospitals, "hospital")})` : "",
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
        )}
        {cols.length > 0 && (
          <a href={`/feasibility/${study.id}/hospitals-csv`} download className="hq-csv" data-testid="hq-csv">
            Download CSV
          </a>
        )}
      </div>
      {!readonly && (
        <div className="fz-inline hq-take">
          {!study.search ? (
            <p className="muted">
              <Link href={`/sites?study=${study.id}`}>Search for the study</Link> first: its hospitals are ranked there.
            </p>
          ) : study.items.length > 0 ? (
          <form action={takeFirst}>
            {id}
            {(["10", "15"] as const).map((n) => (
              <BusyButton key={n} name="n" value={n} label={`Add the first ${n} of the ranking`} busyLabel="Ranking…" hint="The first time today this can take a minute." className={rows.length || n === "15" ? "secondary" : undefined} testid={`hq-first-${n}`} />
            ))}
          </form>
          ) : null}
          {others.length > 0 && (
            <details className="hq-pick">
              <summary>Choose from {s(others.length, "kept hospital")}</summary>
              <form action={takeKept}>
                {id}
                <ul>
                  {others.map((o) => (
                    <li key={o.id}>
                      <label>
                        <input type="checkbox" name="cand" value={o.id} /> {o.name}{" "}
                        <span className="muted">
                          {o.place}
                          {o.rank ? ` · rank ${o.rank}` : ""}
                        </span>
                      </label>
                    </li>
                  ))}
                </ul>
                <button type="submit" data-testid="hq-take-kept">
                  Add
                </button>
              </form>
            </details>
          )}
          {unsent > 0 &&
            (last ? (
              <div className="fz-inline hq-send">
                <a className="btn" href={`/feasibility/${study.id}/hospital-drafts`} download data-testid="hq-drafts">
                  {unsent === 1 ? "Email draft" : `${unsent} email drafts`}
                </a>
                <form action={markSent}>
                  {id}
                  <ConfirmButton className="secondary" testid="hq-sent-all" confirm={`Mark the ${s(unsent, "email")} as sent today?`}>
                    Mark as sent
                  </ConfirmButton>
                </form>
                <InfoTip title="Sending the emails" text="One Outlook draft per hospital, in a zip: open each one, add the recipient and send it from your own mail app. Hospitals never see each other. The hub sends nothing and keeps no addresses." />
              </div>
            ) : (
              <span className="muted small">{set ? "Approve the questions to get the emails." : "Write the questions to get the emails."}</span>
            ))}
        </div>
      )}
      {rows.length > 0 && (
        <div className="table-scroll">
          <table className="si-table fc-table hq-table" data-few={cols.length ? undefined : ""}>
            <thead>
              <tr>
                <th aria-label="Open" />
                <th scope="col">Hospital</th>
                <th scope="col">
                  Rank <InfoTip title="Rank" text="Its rank in the study's search on the day it was added: how close its registered studies are to the protocol." />
                </th>
                <th scope="col">Status</th>
                {cols.map((q) => (
                  <th key={q.id} scope="col" title={q.text}>
                    {q.short}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((h) => {
                const late = h.status === "sent" && due(h) && due(h) < today;
                return (
                  <FoldRow
                    key={h.id}
                    id={`hosp-${h.id}`}
                    label={h.name}
                    span={3 + cols.length}
                    testId="hq-row"
                    cells={
                      <>
                        <th scope="row" className="fc-name">
                          {h.ror ? (
                            <a href={h.ror} target="_blank" rel="noreferrer">
                              {h.name}
                            </a>
                          ) : (
                            h.name
                          )}
                          <span className="si-place">{[h.city, h.country].filter(Boolean).join(", ")}</span>
                        </th>
                        <td title={h.rank ? `Of ${h.rank.of} on ${h.rank.on}${h.rank.tied ? `; ${h.rank.tied} more share it` : ""}` : "Not ranked"}>{h.rank ? `${h.rank.place}${h.rank.tied ? "=" : ""}` : "–"}</td>
                        <td>
                          <span className="hq-status" data-status={late ? "late" : h.status} data-testid="hq-status">
                            {late ? "Overdue" : HOSPITAL_STATUS[h.status]}
                          </span>
                          {h.sentOn && h.status !== "not_sent" && <span className="si-place hq-sent">{h.status === "sent" ? h.sentOn : `sent ${h.sentOn}`}</span>}
                        </td>
                        {cols.map((q) => {
                          const a = h.answers[q.id];
                          const words = answerWords(q, a);
                          const was = !!a && !!set && reworded(set, h, q);
                          return (
                            <td key={q.id} className="hq-cell" title={a ? [YES_NO[a.value] ?? a.value, a.text, was ? "(asked in other words)" : ""].filter(Boolean).join(" · ") : undefined}>
                              {!a ? <span className="muted">–</span> : q.answer === "yesno" && a.value ? <span className="fc-rating" data-rating={q.id === "competing" ? undefined : a.value}>{words}</span> : <span className="hq-words">{words}</span>}
                              {a && q.answer !== "text" && a.value && a.text && <span className="hq-more">{a.text}</span>}
                              {was && <span className="hq-more">asked in other words</span>}
                            </td>
                          );
                        })}
                      </>
                    }
                  >
                    <Hospital v={v} h={h} readonly={readonly} />
                  </FoldRow>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {!rows.length && readonly && <p className="muted">No hospitals asked.</p>}
    </section>
  );
}

function Hospital({ v, h, readonly }: { v: HospitalsView; h: AskedHospital; readonly: boolean }) {
  const { study, set } = v;
  const ids = (
    <>
      <input type="hidden" name="id" value={study.id} />
      <input type="hidden" name="h" value={h.id} />
    </>
  );
  const ror = h.ror.split("/").pop();
  return (
    <div className="hq-hospital">
      <div className="fz-inline hq-one">
        {!!set?.versions.length && !readonly && (
          <>
            <a className="btn secondary" href={`/feasibility/${study.id}/hospital-drafts?h=${h.id}`} download data-testid="hq-draft">
              Email draft
            </a>
            {(h.status === "not_sent" || h.status === "sent") && (
              <form action={markSent}>
                {ids}
                {h.status === "sent" && <input type="hidden" name="undo" value="1" />}
                <button type="submit" className="linklike" data-testid="hq-sent-one">
                  {h.status === "sent" ? "Not sent after all" : "Mark as sent"}
                </button>
              </form>
            )}
          </>
        )}
        {ror && study.search && !study.sample && (
          <Link href={`/sites?study=${study.id}&${study.search}&view=experts&eror=${ror}`} data-testid="hq-kols">
            Whom to write to: KOLs at this hospital
          </Link>
        )}
        {!readonly && (
          <form action={dropHospital} className="hq-drop">
            {ids}
            <ConfirmButton className="linklike fc-remove" confirm={`Take ${h.name} off the list?${Object.keys(h.answers).length ? " Its answers are deleted." : ""} It stays a candidate.`}>
              Take off the list
            </ConfirmButton>
          </form>
        )}
      </div>
      {set?.versions.length ? (
        <HospitalAnswers studyId={study.id} hospital={h.id} questions={askedOf(set, h)} answers={h.answers} notes={h.notes} declined={h.status === "declined"} readonly={readonly} />
      ) : (
        <p className="muted">Its answers are written here once the questions are approved.</p>
      )}
    </div>
  );
}
