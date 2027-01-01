"use client";

import { useState } from "react";

/** A mailto link carries plain text only and mail apps cut long ones: the plain body goes in only when short. */
const MAX_MAILTO_BODY = 1800;

/** Copies the formatted email (HTML with the plain-text version alongside); false when only plain text could be copied. */
async function copyEmail(html: string, text: string): Promise<boolean> {
  if (typeof ClipboardItem !== "undefined" && navigator.clipboard?.write) {
    await navigator.clipboard.write([new ClipboardItem({ "text/html": new Blob([html], { type: "text/html" }), "text/plain": new Blob([text], { type: "text/plain" }) })]);
    return true;
  }
  await navigator.clipboard.writeText(text);
  return false;
}

/**
 * Questions (to the customer, or to a hospital) as an email, sent like the leave-behind: "Send by email" copies the formatted
 * email and opens the presenter's own mail app with the subject (mailto carries plain text only, so the
 * formatting travels through the clipboard); "Download as Outlook draft" gives an .eml that Outlook opens
 * with the formatting in place. Nothing is sent by the hub.
 */
export function QuestionsActions({ subject, html, text, eml, file = "questions-on-the-protocol.eml" }: { subject: string; html: string; text: string; eml: string; file?: string }) {
  const [said, setSaid] = useState<"" | "formatted" | "plain" | "copied" | "failed">("");
  const send = async () => {
    let got: typeof said = "failed";
    try {
      got = (await copyEmail(html, text)) ? "formatted" : "plain";
    } catch {
      got = "failed";
    }
    setSaid(got);
    // Where nothing could be copied, a short email still goes in as plain text.
    const body = got === "failed" && text.length <= MAX_MAILTO_BODY ? `&body=${encodeURIComponent(text)}` : "";
    window.location.href = `mailto:?subject=${encodeURIComponent(subject)}${body}`;
  };
  const copy = async () => {
    try {
      setSaid((await copyEmail(html, text)) ? "copied" : "plain");
    } catch {
      setSaid("failed");
    }
  };
  // Prints the email itself (what the customer receives), not the hub page around it.
  const print = () => {
    const w = window.open("", "_blank");
    if (!w) return window.print();
    w.document.write(html);
    w.document.close();
    w.focus();
    w.print();
  };
  const download = () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([eml], { type: "message/rfc822" }));
    a.download = file;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  return (
    <div className="stack no-print" data-testid="fz-q-actions">
      <p className="fz-inline fz-q-actions">
        <button type="button" data-testid="fz-q-email" onClick={send}>
          Send by email
        </button>
        <button type="button" className="secondary" data-testid="fz-q-eml" onClick={download}>
          Download as Outlook draft
        </button>
        <button type="button" className="secondary" data-testid="fz-q-copy" onClick={copy}>
          Copy the email
        </button>
        <button type="button" className="secondary" onClick={print}>
          Print
        </button>
      </p>
      <p className="small muted" role="status" data-testid="fz-q-said">
        {said === "formatted" ? (
          <strong className="ok-text">The formatted email is copied. In the new message, paste it (Ctrl+V, or ⌘V on a Mac), add the recipients and send.</strong>
        ) : said === "copied" ? (
          <strong className="ok-text">The formatted email is copied. Paste it into a new message.</strong>
        ) : said === "plain" ? (
          <strong>This browser copied the plain-text version only. Paste it into the message, or use the Outlook draft for the formatted one.</strong>
        ) : said === "failed" ? (
          <strong className="issue-error">The email could not be copied. Use the Outlook draft instead.</strong>
        ) : (
          <>Send by email copies the email below and opens your mail app with the subject; paste it into the message. The Outlook draft opens in Outlook with the formatting in place.</>
        )}
      </p>
    </div>
  );
}
