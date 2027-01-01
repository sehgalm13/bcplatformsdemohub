"use client";

import { useActionState, useState } from "react";
import { saveAnswers, type EditState } from "@/app/(presenter)/feasibility/hospital-actions";
import { LIMITS, readReply, YES_NO, type Answers, type HospitalQuestion } from "@/lib/hospital-questions-model";

/** What a hospital answered: typed, or taken from its reply, which is read here in the browser and not kept. */
export function HospitalAnswers({ studyId, hospital, questions, answers, notes, declined, readonly }: { studyId: string; hospital: string; questions: HospitalQuestion[]; answers: Answers; notes: string; declined: boolean; readonly: boolean }) {
  const [state, action, saving] = useActionState<EditState, FormData>(saveAnswers, {});
  const [now, setNow] = useState<Answers>(answers);
  const [no, setNo] = useState(declined);
  const [note, setNote] = useState(notes);
  const [reply, setReply] = useState("");
  const [said, setSaid] = useState("");
  const set = (id: string, x: Partial<Answers[string]>) => setNow({ ...now, [id]: { ...(now[id] ?? { value: "", text: "" }), ...x } });
  const fill = () => {
    const got = readReply(reply, questions);
    const n = Object.keys(got).length;
    if (n) {
      setNow({ ...now, ...got });
      setReply("");
    }
    setSaid(n ? `${n} of ${questions.length} answers filled in. Check them against the reply, then save.` : "No numbered answers were found in this text. Type them below.");
  };
  return (
    <form action={action} className="hq-answers" data-testid="hq-answers">
      <input type="hidden" name="id" value={studyId} />
      <input type="hidden" name="h" value={hospital} />
      {!readonly && (
        <details className="hq-paste">
          <summary>Paste the reply</summary>
          <textarea value={reply} onChange={(e) => setReply(e.target.value)} rows={6} aria-label="The hospital's reply" placeholder="The whole email. Only the answers under the numbered questions are taken; the rest is not kept." data-testid="hq-reply" />
          <button type="button" className="secondary" onClick={fill} disabled={!reply.trim()} data-testid="hq-fill">
            Fill in the answers
          </button>
        </details>
      )}
      {said && (
        <p className="small" role="status" data-testid="hq-filled">
          {said}
        </p>
      )}
      <ol className="hq-fields">
        {questions.map((q) => {
          const a = now[q.id] ?? { value: "", text: "" };
          return (
            <li key={q.id}>
              <span className="hq-q">{q.text}</span>
              <div>
                {q.answer === "number" && <input name={`v_${q.id}`} value={a.value} onChange={(e) => set(q.id, { value: e.target.value })} maxLength={60} placeholder="e.g. 25 to 30" aria-label={`${q.short}: number`} disabled={readonly} />}
                {q.answer === "yesno" && (
                  <select name={`v_${q.id}`} value={a.value} onChange={(e) => set(q.id, { value: e.target.value })} aria-label={`${q.short}: yes, partly or no`} disabled={readonly}>
                    <option value="">–</option>
                    {Object.entries(YES_NO).map(([v, t]) => (
                      <option key={v} value={v}>
                        {t}
                      </option>
                    ))}
                  </select>
                )}
                <input name={`t_${q.id}`} value={a.text} onChange={(e) => set(q.id, { text: e.target.value })} maxLength={LIMITS.answer} placeholder={q.answer === "text" ? "Answer" : "Comment"} aria-label={`${q.short}: ${q.answer === "text" ? "answer" : "comment"}`} disabled={readonly} />
              </div>
            </li>
          );
        })}
      </ol>
      <label className="hq-note">
        <span>
          Notes <span className="muted">(internal; no names or contact details)</span>
        </span>
        <input name="notes" value={note} onChange={(e) => setNote(e.target.value)} maxLength={2000} disabled={readonly} />
      </label>
      {!readonly && (
        <div className="fz-inline">
          <button type="submit" disabled={saving} data-testid="hq-save-answers">
            {saving ? "Saving…" : "Save"}
          </button>
          <label className="hq-declined">
            <input type="checkbox" name="declined" value="1" checked={no} onChange={(e) => setNo(e.target.checked)} /> It declined
          </label>
          {state.error ? (
            <span className="issue-error small" role="alert" data-testid="hq-answers-error">
              {state.error}
            </span>
          ) : (
            state.saved && (
              <span className="ok-text small" role="status" data-testid="hq-saved">
                Saved.
              </span>
            )
          )}
        </div>
      )}
    </form>
  );
}
