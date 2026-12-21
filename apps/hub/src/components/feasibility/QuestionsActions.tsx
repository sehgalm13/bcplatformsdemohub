"use client";

import { useState } from "react";

/** A mailto link carries plain text only and mail apps cut long ones: the body goes in only when short. */
const MAX_MAILTO_BODY = 1800;

/**
 * Copy the customer questions, open them in the presenter's own mail app (no email service), or
 * print them. Nothing is sent by the hub.
 */
export function QuestionsActions({ subject, text }: { subject: string; text: string }) {
  const [said, setSaid] = useState("");
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      return false;
    }
  };
  return (
    <div className="fz-inline fz-q-actions" data-testid="fz-q-actions">
      <button
        type="button"
        className="secondary"
        data-testid="fz-q-copy"
        onClick={async () => setSaid((await copy()) ? "Copied. Paste them into an email or a document." : "This browser did not allow copying: select the text below instead.")}
      >
        Copy the questions
      </button>
      <button
        type="button"
        className="secondary"
        data-testid="fz-q-email"
        onClick={async () => {
          const short = text.length <= MAX_MAILTO_BODY;
          if (!short) setSaid((await copy()) ? "The questions are long for an email link: they are copied, paste them into the email." : "The questions are long for an email link: copy them from the text below.");
          window.location.href = `mailto:?subject=${encodeURIComponent(subject)}${short ? `&body=${encodeURIComponent(text)}` : ""}`;
        }}
      >
        Open an email
      </button>
      <button type="button" className="secondary" onClick={() => window.print()}>
        Print
      </button>
      {said && (
        <span className="small muted" role="status">
          {said}
        </span>
      )}
    </div>
  );
}
