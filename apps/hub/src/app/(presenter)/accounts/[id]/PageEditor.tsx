"use client";

import { useActionState } from "react";
import { saveAccountPage, type PageState } from "../actions";

interface Props {
  accountId: string;
  page: { id: string; storylineId: string; headline: string; summary: string; nextSteps: string } | null;
  storylines: { id: string; title: string }[];
}

export function PageEditor({ accountId, page, storylines }: Props) {
  const [state, action, pending] = useActionState<PageState, FormData>(saveAccountPage, { issues: [] });

  return (
    <form action={action} className="stack" data-testid="page-editor">
      <input type="hidden" name="accountId" value={accountId} />
      <input type="hidden" name="pageId" value={page?.id ?? ""} />
      <label>
        Storyline
        <select name="storylineId" defaultValue={page?.storylineId ?? storylines[0]?.id}>
          {storylines.map((s) => (
            <option key={s.id} value={s.id}>
              {s.title}
            </option>
          ))}
        </select>
      </label>
      <label>
        Headline
        <input name="headline" defaultValue={page?.headline} required />
      </label>
      <label>
        Summary (what we heard and what we showed)
        <textarea name="summary" defaultValue={page?.summary} required />
      </label>
      <label>
        Next steps, one per line: action | owner | date
        <textarea name="nextSteps" defaultValue={page?.nextSteps} required />
      </label>
      <p className="muted small">
        Shown to the prospect. No pricing, competitor commentary, meeting notes or other prospects. Figures
        need a <code>[[claim:id]]</code> reference.
      </p>
      {state.issues.length > 0 && (
        <ul className="issues" data-testid="page-issues">
          {state.issues.map((i, n) => (
            <li key={n} className="issue-error">
              [{i.rule}] {i.message}
            </li>
          ))}
        </ul>
      )}
      {state.saved && <p className="ok">Saved.</p>}
      <button type="submit" disabled={pending}>
        {page ? "Save page" : "Create page"}
      </button>
    </form>
  );
}
