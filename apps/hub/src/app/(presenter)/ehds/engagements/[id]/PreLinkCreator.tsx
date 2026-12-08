"use client";

import { useActionState } from "react";
import { createPreLink, type PreLinkState } from "../actions";

/** Creates a pre-assessment link and shows it once (only its hash is stored). */
export function PreLinkCreator({ engagementId }: { engagementId: string }) {
  const [state, action, pending] = useActionState<PreLinkState, FormData>(createPreLink, {});
  return (
    <form action={action} className="eh-prelink">
      <input type="hidden" name="id" value={engagementId} />
      <label>
        Valid for
        <select name="days" defaultValue="30">
          {[7, 14, 30, 45, 60].map((d) => (
            <option key={d} value={d}>
              {d} days
            </option>
          ))}
        </select>
      </label>
      <button type="submit" disabled={pending} data-testid="create-prelink">
        Create pre-assessment link
      </button>
      {state.url && (
        <div className="eh-newlink" data-testid="new-prelink">
          <p className="small">Copy this link now and send it to the client team. It is shown once and expires on {state.expiresAt}.</p>
          <div className="link-box">{state.url}</div>
        </div>
      )}
      {state.error && <p className="issue-error">{state.error}</p>}
    </form>
  );
}
