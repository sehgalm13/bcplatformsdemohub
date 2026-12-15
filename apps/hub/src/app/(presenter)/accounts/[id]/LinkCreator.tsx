"use client";

import { useActionState, useState } from "react";
import { createAccessLink, type LinkState } from "../actions";

/**
 * Copies the formatted email (HTML, with the plain-text version alongside) so it can be pasted into a
 * new message; mail apps take only plain text through a mailto link, so the formatting travels through
 * the clipboard. Returns false when the browser can copy plain text only.
 */
async function copyEmail(html: string, text: string): Promise<boolean> {
  if (typeof ClipboardItem !== "undefined" && navigator.clipboard?.write) {
    await navigator.clipboard.write([
      new ClipboardItem({ "text/html": new Blob([html], { type: "text/html" }), "text/plain": new Blob([text], { type: "text/plain" }) }),
    ]);
    return true;
  }
  await navigator.clipboard.writeText(text);
  return false;
}

/**
 * Creates a private link and shows it once (only its hash is stored), with three ways to send it, as for
 * the EHDS pre-assessment links: copy the link; "Send by email", which copies the leave-behind as a
 * formatted email and opens the presenter's own mail app with the subject (mailto, no email service);
 * or an Outlook draft (.eml) that opens with the formatting in place.
 */
export function LinkCreator({ pageId }: { pageId: string }) {
  const [state, action, pending] = useActionState<LinkState, FormData>(createAccessLink, {});
  const [copied, setCopied] = useState(false);
  const [sent, setSent] = useState<"" | "formatted" | "plain" | "failed">("");
  const email = state.email;

  const copyLink = async () => {
    if (!state.url) return;
    await navigator.clipboard.writeText(state.url);
    setCopied(true);
  };
  const send = async () => {
    if (!email) return;
    try {
      setSent((await copyEmail(email.html, email.text)) ? "formatted" : "plain");
    } catch {
      setSent("failed");
    }
    window.location.href = `mailto:?subject=${encodeURIComponent(email.subject)}`;
  };
  const download = () => {
    if (!email) return;
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([email.eml], { type: "message/rfc822" }));
    a.download = "follow-up-email.eml";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };

  return (
    <form action={action} className="stack">
      <input type="hidden" name="pageId" value={pageId} />
      {state.url && (
        <div data-testid="new-link">
          <p className="small">
            Copy this link or send it now. It is shown once and expires on {state.expiresAt}.
          </p>
          <div className="link-box">{state.url}</div>
          <p className="eh-send">
            <button type="button" className="secondary" onClick={copyLink} data-testid="copy-link">
              {copied ? "Copied" : "Copy link"}
            </button>
            {email && (
              <>
                <button type="button" onClick={send} data-testid="email-link">
                  Send by email
                </button>
                <button type="button" className="secondary" onClick={download} data-testid="eml-link">
                  Download as Outlook draft
                </button>
              </>
            )}
          </p>
          {email && (
            <p className="small muted" data-testid="email-help">
              {sent === "formatted" ? (
                <strong className="ok-text" data-testid="email-copied">
                  The formatted email is copied. In the new message, paste it (Ctrl+V, or ⌘V on a Mac), add the recipients and send.
                </strong>
              ) : sent === "plain" ? (
                <strong>This browser copied the plain-text version only. Paste it into the new message, or use the Outlook draft for the formatted one.</strong>
              ) : sent === "failed" ? (
                <strong className="issue-error">The email could not be copied. Use the Outlook draft instead.</strong>
              ) : (
                <>
                  Send by email copies the leave-behind as a formatted email (see the preview above) and opens your mail app with the subject; paste it into
                  the message. The Outlook draft opens in Outlook with the formatting already in place.
                </>
              )}
            </p>
          )}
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
