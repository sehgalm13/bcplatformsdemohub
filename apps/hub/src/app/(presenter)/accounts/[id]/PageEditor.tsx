"use client";

import { useActionState, useState } from "react";
import { saveAccountPage, type PageState } from "../actions";

interface Props {
  accountId: string;
  page: { id: string; storylineId: string; headline: string; summary: string; nextSteps: string } | null;
  storylines: { id: string; title: string }[];
  /** Leave-behind drafts by storyline id (headline, summary, next steps as "action | owner | date" lines). */
  templates: Record<string, { headline: string; summary: string; nextSteps: string }>;
}

export function PageEditor({ accountId, page, storylines, templates }: Props) {
  const [state, action, pending] = useActionState<PageState, FormData>(saveAccountPage, { issues: [] });
  const firstId = page?.storylineId ?? storylines[0]?.id ?? "";
  const start = page ?? { storylineId: firstId, ...(templates[firstId] ?? { headline: "", summary: "", nextSteps: "" }) };
  const [storylineId, setStorylineId] = useState(start.storylineId);
  const [headline, setHeadline] = useState(start.headline);
  const [summary, setSummary] = useState(start.summary);
  const [nextSteps, setNextSteps] = useState(start.nextSteps);
  const template = templates[storylineId];
  const fill = () => {
    if (!template) return;
    setHeadline(template.headline);
    setSummary(template.summary);
    setNextSteps(template.nextSteps);
  };

  return (
    <form action={action} className="stack" data-testid="page-editor">
      <input type="hidden" name="accountId" value={accountId} />
      <input type="hidden" name="pageId" value={page?.id ?? ""} />
      <label>
        Storyline
        <select name="storylineId" value={storylineId} onChange={(e) => setStorylineId(e.target.value)}>
          {storylines.map((s) => (
            <option key={s.id} value={s.id}>
              {s.title}
            </option>
          ))}
        </select>
      </label>
      {template && (
        <div>
          <button type="button" className="secondary" onClick={fill}>
            Fill from storyline
          </button>{" "}
          <span className="muted small">Replaces the fields below with this storyline&apos;s leave-behind draft. Edit names and dates before sharing.</span>
        </div>
      )}
      <label>
        Headline
        <input name="headline" value={headline} onChange={(e) => setHeadline(e.target.value)} required />
      </label>
      <label>
        Summary (what we heard and what we showed)
        <textarea name="summary" value={summary} onChange={(e) => setSummary(e.target.value)} required rows={5} />
      </label>
      <label>
        Next steps, one per line: action | owner | date
        <textarea name="nextSteps" value={nextSteps} onChange={(e) => setNextSteps(e.target.value)} required rows={4} />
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
