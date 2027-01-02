import Link from "next/link";
import { FoldRow } from "@/components/feasibility/FoldRow";
import { HospitalAnswers } from "@/components/feasibility/HospitalAnswers";
import { InfoTip } from "@/components/sites/Info";
import { amountWords, answerFigures, answerWords, askedOf, HOSPITAL_STATUS, reworded, YES_NO, type AskedHospital } from "@/lib/hospital-questions-model";
import type { HospitalsView } from "@/lib/hospitals";
import { markSent, saveRequest } from "../hospital-actions";

const s = (n: number, one: string, more = `${one}s`) => `${n} ${n === 1 ? one : more}`;

/** Everybody asked, hospital or data partner, with where each stands and what it answered, side by side. */
export function AnswersTab({ v, counts, of: given, readonly }: { v: HospitalsView; /** How many counts of the queries each gave, of how many. */ counts: Map<string, number>; of: number; readonly: boolean }) {
  const { study, set } = v;
  const rows = v.rows.filter((r) => r.status !== "not_sent" || counts.get(r.id));
  const waiting = v.rows.length - rows.length;
  if (!rows.length)
    return (
      <section className="sx-panel fs-start" data-testid="an-none">
        <h2>Nobody was asked yet</h2>
        <p>{v.rows.length ? "Send the questions and queries, then mark them as sent. Each reply is written in here." : "Choose hospitals in the ranking, then send them the questions and queries."}</p>
        <Link className="btn" href={`/feasibility/${study.id}?tab=${v.rows.length ? "questions" : "ranking"}`}>
          {v.rows.length ? "Questions and queries" : "Open the ranking"}
        </Link>
      </section>
    );
  const last = set?.versions.at(-1);
  const today = new Date().toISOString().slice(0, 10);
  const due = (h: AskedHospital) => set?.versions.find((x) => x.n === h.version)?.due ?? "";
  const f = answerFigures(rows, due, today);
  // Columns only once there is something to compare; who wants to take part first, as the last ones can need scrolling.
  const all = rows.some((r) => Object.keys(r.answers).length) ? (last ?? set!.draft).questions : [];
  const cols = [...all.filter((q) => q.id === "interest"), ...all.filter((q) => q.id !== "interest")];
  return (
    <section className="card" data-testid="hq-hospitals">
      <div className="hq-head">
        <h2>
          {s(rows.length, "hospital")} asked{" "}
          {f.eligible && (
            <InfoTip title="Eligible patients a year" text="The hospitals' own estimates, added up as they gave them. They are not counts from records, one patient can be known to two hospitals, and estimates made before a study starts are often too high." />
          )}
        </h2>
        <p className="hq-figures" data-testid="hq-figures">
            {[
              `${f.answered} answered`,
              f.declined ? `${f.declined} declined` : "",
              f.overdue ? `${f.overdue} overdue` : "",
              f.interested !== null ? `${f.interested} interested` : "",
              f.eligible ? `${amountWords(f.eligible)} eligible patients a year (estimates of ${s(f.eligible.hospitals, "hospital")})` : "",
            ]
              .filter(Boolean)
              .join(" · ")}
        </p>
        {cols.length > 0 && (
          <a href={`/feasibility/${study.id}/hospitals-csv`} download className="hq-csv" data-testid="hq-csv">
            Download CSV
          </a>
        )}
      </div>
      {waiting > 0 && (
        <p className="small" data-testid="an-waiting">
          {s(waiting, "more is", "more are")} chosen but not sent anything yet. <Link href={`/feasibility/${study.id}?tab=questions`}>Questions and queries</Link>
        </p>
      )}
      <div className="table-scroll">
          <table className="si-table fc-table hq-table" data-few={cols.length ? undefined : ""}>
            <thead>
              <tr>
                <th scope="col">
                    <span className="sr-only">Open</span>
                  </th>
                <th scope="col">Hospital</th>
                <th scope="col">
                  Rank <InfoTip title="Rank" text="Its place in the ranking when it was asked: how close its registered studies are to the protocol." />
                </th>
                <th scope="col">Status</th>
                <th scope="col">
                  Counts <InfoTip title="Counts" text="What it gave of the counts the queries ask for. Open them to write them in, or to read the Excel file it sent back." />
                </th>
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
                    span={4 + cols.length}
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
                          <span className="si-place">{[h.city, h.country, h.partner ? "our data partner" : ""].filter(Boolean).join(", ")}</span>
                        </th>
                        <td title={h.rank ? `Of ${h.rank.of} on ${h.rank.on}${h.rank.tied ? `; ${h.rank.tied} more share it` : ""}` : "Not ranked"}>{h.rank ? `${h.rank.place}${h.rank.tied ? "=" : ""}` : "–"}</td>
                        <td>
                          <span className="hq-status" data-status={late ? "late" : h.status} data-testid="hq-status">
                            {late ? "Overdue" : HOSPITAL_STATUS[h.status]}
                          </span>
                          {h.sentOn && <span className="si-place hq-sent">{h.status === "sent" ? h.sentOn : `sent ${h.sentOn}`}</span>}
                        </td>
                        <td className="si-nowrap">
                          {given && (h.packVersion || counts.get(h.id)) ? (
                            <Link href={`/feasibility/${study.id}?tab=answers&view=counts&p=${h.id}`} data-testid="an-counts">
                              {counts.get(h.id) ? `${counts.get(h.id)} of ${given}` : readonly ? "none" : "Write in"}
                            </Link>
                          ) : (
                            <span className="muted">–</span>
                          )}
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
              Its email
            </a>
            {h.status === "sent" && (
              <form action={markSent}>
                {ids}
                <input type="hidden" name="undo" value="1" />
                <input type="hidden" name="from" value="answers" />
                <button type="submit" className="linklike" data-testid="hq-sent-one">
                  Not sent after all
                </button>
              </form>
            )}
          </>
        )}
        {ror && study.search && !study.sample && (
          <Link href={`/feasibility/${study.id}?tab=ranking&view=kols&eror=${ror}`} data-testid="hq-kols">
            Whom to write to: KOLs at this hospital
          </Link>
        )}
      </div>
      {set?.versions.length ? (
        <HospitalAnswers studyId={study.id} hospital={h.id} questions={askedOf(set, h)} answers={h.answers} notes={h.notes} declined={h.status === "declined"} readonly={readonly} />
      ) : (
        <p className="muted">Its answers are written here once the questions are approved.</p>
      )}
      <details className="hq-request" open={h.status === "excluded" || undefined}>
        <summary>Approval steps, and leaving it out</summary>
        {h.partner && (
          <p className="small muted">
            {[h.partner.setting, h.partner.dataModel && `Data model: ${h.partner.dataModel}`, h.partner.dataPeriod && `Data: ${h.partner.dataPeriod}`, h.partner.accessRoute && `Access: ${h.partner.accessRoute}`].filter(Boolean).join(" · ")}
          </p>
        )}
        <form action={saveRequest} className="fz-form">
          {ids}
          <label>
            Approval steps it names{" "}
            <InfoTip title="Approval steps" text="The approvals it says the study needs, one per line: the step, a | sign, then the time it gives for it. The hub never estimates it. They stand in the customer's report when it gave counts." />
            <textarea name="governance" rows={2} placeholder={"e.g. Ethics committee approval | 8 weeks\nData access committee | 4 weeks"} defaultValue={h.governance.map((g) => `${g.step}${g.duration ? ` | ${g.duration}` : ""}`).join("\n")} disabled={readonly} />
          </label>
          <label>
            Why it declined or is left out
            <input name="reason" defaultValue={h.reason} maxLength={500} disabled={readonly} />
          </label>
          <label className="hq-declined">
            <input type="checkbox" name="out" value="1" defaultChecked={h.status === "excluded"} disabled={readonly} /> Leave it out of the results and the report
          </label>
          {!readonly && (
            <div>
              <button type="submit" className="secondary" data-testid="an-request-save">
                Save
              </button>
            </div>
          )}
        </form>
      </details>
    </div>
  );
}
