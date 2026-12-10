"use client";

import { useActionState, useState } from "react";
import { createPreLink, type PreLinkState } from "../actions";

/**
 * Creates a pre-assessment link and shows it once (only its hash is stored), with two ways to
 * send it: copy it, or open the presenter's own mail app with a short message (mailto, no service).
 */
export function PreLinkCreator({ engagementId, organisation, disabled }: { engagementId: string; organisation: string; disabled?: boolean }) {
  const [state, action, pending] = useActionState<PreLinkState, FormData>(createPreLink, {});
  const [copied, setCopied] = useState(false);
  const mail = state.url
    ? `mailto:?subject=${encodeURIComponent(`EHDS readiness pre-assessment for ${organisation}`)}&body=${encodeURIComponent(
        `Hello,\n\nBefore our EHDS readiness workshops, please answer a short pre-assessment:\n${state.url}\n\nChoose your role; no names are collected. The link expires on ${state.expiresAt}.\n\nThank you.`,
      )}`
    : "";
  const copy = async () => {
    if (!state.url) return;
    await navigator.clipboard.writeText(state.url);
    setCopied(true);
  };
  return (
    <form action={action} className="eh-prelink">
      <input type="hidden" name="id" value={engagementId} />
      <label>
        Valid for
        <select name="days" defaultValue="30" disabled={disabled}>
          {[7, 14, 30, 45, 60].map((d) => (
            <option key={d} value={d}>
              {d} days
            </option>
          ))}
        </select>
      </label>
      <button
        type="submit"
        disabled={pending || disabled}
        data-testid="create-prelink"
        title={disabled ? "Off for this demo engagement: links are for active client engagements." : undefined}
      >
        Create pre-assessment link
      </button>
      {disabled && (
        <span className="small muted" data-testid="prelink-off">
          Off for this demo engagement: links are for active client engagements.
        </span>
      )}
      {state.url && (
        <div className="eh-newlink" data-testid="new-prelink">
          <p className="small">Send this link to the client team now: it is shown once and expires on {state.expiresAt}. Answers appear on this tab as staff submit them.</p>
          <div className="link-box">{state.url}</div>
          <p className="eh-send">
            <button type="button" onClick={copy} data-testid="copy-prelink">
              {copied ? "Copied" : "Copy link"}
            </button>
            <a className="btn secondary" href={mail} data-testid="email-prelink">
              Send by email
            </a>
          </p>
        </div>
      )}
      {state.error && <p className="issue-error">{state.error}</p>}
    </form>
  );
}
