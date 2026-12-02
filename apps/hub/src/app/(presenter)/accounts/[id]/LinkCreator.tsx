"use client";

import { useActionState } from "react";
import { createAccessLink, type LinkState } from "../actions";

export function LinkCreator({ pageId }: { pageId: string }) {
  const [state, action, pending] = useActionState<LinkState, FormData>(createAccessLink, {});
  return (
    <form action={action} className="stack">
      <input type="hidden" name="pageId" value={pageId} />
      {state.url && (
        <div data-testid="new-link">
          <p className="small">
            Copy this link now. It is shown once and expires on {state.expiresAt}.
          </p>
          <div className="link-box">{state.url}</div>
        </div>
      )}
      {state.error && <p className="issue-error">{state.error}</p>}
      <div>
        <button type="submit" disabled={pending}>
          Create private link
        </button>
      </div>
    </form>
  );
}
