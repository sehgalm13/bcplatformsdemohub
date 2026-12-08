"use client";

import { useActionState } from "react";
import { submitPre, type SubmitState } from "./actions";

export interface PreFormProps {
  token: string;
  roles: { id: string; label: string }[];
  scale: { id: string; label: string }[];
  domains: { id: string; name: string; questions: { id: string; plain: string }[] }[];
  commentMax: number;
}

export function PreForm({ token, roles, scale, domains, commentMax }: PreFormProps) {
  const [state, action, pending] = useActionState<SubmitState, FormData>(submitPre, {});
  return (
    <form action={action} className="pq-form" data-testid="pre-form">
      <input type="hidden" name="token" value={token} />
      <label className="pq-role">
        Your role
        <select name="role" required defaultValue="" data-testid="pre-role">
          <option value="" disabled>
            Choose your role
          </option>
          {roles.map((r) => (
            <option key={r.id} value={r.id}>
              {r.label}
            </option>
          ))}
        </select>
      </label>
      {domains.map((d) => (
        <fieldset key={d.id} className="pq-domain">
          <legend>{d.name}</legend>
          {d.questions.map((q) => (
            <div key={q.id} className="pq-q" role="radiogroup" aria-label={q.plain} data-testid={`pre-q-${q.id}`}>
              <p>{q.plain}</p>
              <div className="pq-options">
                {scale.map((s) => (
                  <label key={s.id}>
                    <input type="radio" name={`q_${q.id}`} value={s.id} /> {s.label}
                  </label>
                ))}
              </div>
            </div>
          ))}
        </fieldset>
      ))}
      <label className="pq-comment">
        Anything you would like us to know? <span className="muted small">(optional, up to {commentMax} characters)</span>
        <textarea name="comment" maxLength={commentMax} rows={3} />
      </label>
      <p className="small muted">Please do not include patient data, names or other personal information.</p>
      {state.error && (
        <p className="issue-error" role="alert" data-testid="pre-error">
          {state.error}
        </p>
      )}
      <button type="submit" disabled={pending} data-testid="pre-submit">
        Send my answers
      </button>
    </form>
  );
}
