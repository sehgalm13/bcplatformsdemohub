"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useState } from "react";
import { saveQuestions, type EditState } from "@/app/(presenter)/feasibility/hospital-actions";
import { ANSWER_KINDS, KIND_WORDS, LIMITS, type AnswerKind, type HospitalQuestion, type HospitalText } from "@/lib/hospital-questions-model";

type Row = Pick<HospitalQuestion, "id" | "short" | "text" | "answer">;
const moved = <T,>(l: T[], i: number, by: number) => {
  const out = [...l];
  const [x] = out.splice(i, 1);
  out.splice(i + by, 0, x);
  return out;
};

/** The text hospitals get, to edit: what the study is about, the main criteria, and each question with how it is answered. */
export function HospitalTextEditor({ studyId, text, done }: { studyId: string; text: HospitalText; /** Where "Cancel" and a save lead. */ done: string }) {
  const [state, action, saving] = useActionState<EditState, FormData>(saveQuestions, {});
  const router = useRouter();
  const [about, setAbout] = useState(text.about);
  const [criteria, setCriteria] = useState(text.criteria.join("\n"));
  const [due, setDue] = useState(text.due);
  const [rows, setRows] = useState<Row[]>(text.questions.map(({ id, short, text, answer }) => ({ id, short, text, answer })));
  const set = (i: number, x: Partial<Row>) => setRows(rows.map((r, k) => (k === i ? { ...r, ...x } : r)));
  useEffect(() => {
    if (state.saved) router.push(done);
  }, [state, router, done]);
  return (
    <form action={action} className="hq-edit" data-testid="hq-editor">
      <input type="hidden" name="id" value={studyId} />
      <input type="hidden" name="text" value={JSON.stringify({ about, criteria: criteria.split("\n"), questions: rows, due })} />
      <div className="hq-told">
        <label>
          About the study
          <textarea value={about} onChange={(e) => setAbout(e.target.value)} rows={5} maxLength={LIMITS.about} data-testid="hq-about" />
        </label>
        <label>
          Main criteria, one per line
          <textarea value={criteria} onChange={(e) => setCriteria(e.target.value)} rows={8} data-testid="hq-criteria" />
        </label>
        <label>
          <span>
            Answers wanted by <span className="muted">(optional)</span>
          </span>
          <input type="date" value={due} onChange={(e) => setDue(e.target.value)} data-testid="hq-due" />
        </label>
      </div>
      <div>
        <ol className="hq-rows">
          {rows.map((r, i) => (
            <li key={r.id} data-testid="hq-edit-row">
              <textarea value={r.text} onChange={(e) => set(i, { text: e.target.value })} rows={2} maxLength={LIMITS.question} aria-label={`Question ${i + 1}`} placeholder="One question, in one sentence" />
              <div className="hq-row-foot">
                <input value={r.short} onChange={(e) => set(i, { short: e.target.value })} maxLength={LIMITS.short} aria-label={`Heading for question ${i + 1}`} placeholder="Heading" title="The heading when the answers are compared" />
                <select value={r.answer} onChange={(e) => set(i, { answer: e.target.value as AnswerKind })} aria-label={`Answer to question ${i + 1}`}>
                  {ANSWER_KINDS.map((k) => (
                    <option key={k} value={k}>
                      {KIND_WORDS[k]}
                    </option>
                  ))}
                </select>
                <button type="button" className="hq-icon" disabled={i === 0} onClick={() => setRows(moved(rows, i, -1))} aria-label={`Move question ${i + 1} up`}>
                  ↑
                </button>
                <button type="button" className="hq-icon" disabled={i === rows.length - 1} onClick={() => setRows(moved(rows, i, 1))} aria-label={`Move question ${i + 1} down`}>
                  ↓
                </button>
                <button type="button" className="hq-icon" onClick={() => setRows(rows.filter((_, k) => k !== i))} aria-label={`Remove question ${i + 1}`}>
                  ×
                </button>
              </div>
            </li>
          ))}
        </ol>
        {rows.length < LIMITS.questions && (
          <button type="button" className="secondary" data-testid="hq-add-question" onClick={() => setRows([...rows, { id: `new-${Date.now()}`, short: "", text: "", answer: "yesno" }])}>
            Add a question
          </button>
        )}
      </div>
      <div className="fz-inline hq-actions">
        <button type="submit" disabled={saving} data-testid="hq-save">
          {saving ? "Saving…" : "Save"}
        </button>
        <Link href={done} className="linklike">
          Cancel
        </Link>
        {state.error && (
          <span className="issue-error small" role="alert">
            {state.error}
          </span>
        )}
      </div>
    </form>
  );
}
