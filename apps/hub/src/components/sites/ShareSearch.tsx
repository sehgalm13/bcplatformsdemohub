"use client";

import { useRef, useState, type FormEvent } from "react";
import { shareSearch, type Shared } from "@/app/(presenter)/sites/saved/actions";

type Copied = "" | "formatted" | "plain" | "failed";

/**
 * "Share and email": one click makes a private link that anyone can open, copies the whole search as a formatted email and
 * opens the sender's own mail app, addressed (mail apps take only plain text from a page, so the formatted text is pasted in).
 * The recipient's email address never leaves the browser.
 */
export function ShareSearch({ searchId, version, colleagues }: { searchId: string; version: number; colleagues: string[] }) {
  const box = useRef<HTMLDialogElement>(null);
  const [made, setMade] = useState<Shared | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState<Copied>("");
  const [linkCopied, setLinkCopied] = useState(false);
  const [to, setTo] = useState("");

  const openMail = (subject: string) => {
    window.location.href = `mailto:${encodeURIComponent(to.trim()).replace(/%40/g, "@").replace(/%2C|%3B/gi, ",")}?subject=${encodeURIComponent(subject)}`;
  };
  /** Browsers let a page copy only right after a click, so the copy starts at once and waits for the email itself. */
  const copy = async (answer: Promise<Shared>): Promise<Copied> => {
    const part = (k: "html" | "text", type: string) =>
      answer.then((a) => {
        if (!a.email) throw new Error("no email");
        return new Blob([a.email[k]], { type });
      });
    try {
      if (typeof ClipboardItem !== "undefined" && navigator.clipboard?.write) {
        await navigator.clipboard.write([new ClipboardItem({ "text/html": part("html", "text/html"), "text/plain": part("text", "text/plain") })]);
        return "formatted";
      }
      const a = await answer;
      if (!a.email) return "";
      await navigator.clipboard.writeText(a.email.text);
      return "plain";
    } catch {
      return "failed";
    }
  };

  const share = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (busy) return;
    const byMail = ((e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null)?.value !== "link";
    const form = new FormData(e.currentTarget);
    form.delete("email");
    setBusy(true);
    const answer = shareSearch(form).catch((): Shared => ({ error: "The hub did not answer. Try again." }));
    const copying = byMail ? copy(answer) : Promise.resolve<Copied>("");
    const a = await answer;
    setMade(a);
    if (a.email && byMail) {
      setCopied(await copying);
      openMail(a.email.subject);
    }
    setBusy(false);
  };
  const again = async () => setCopied(await copy(Promise.resolve(made!)));
  const download = () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([made!.email!.eml], { type: "message/rfc822" }));
    a.download = "shared-search.eml";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };

  return (
    <>
      <button
        type="button"
        data-testid="ss-share"
        onClick={() => {
          setMade(null);
          setCopied("");
          setLinkCopied(false);
          box.current?.showModal();
        }}
      >
        Share and email
      </button>
      <dialog ref={box} className="si-dialog ss-dialog" aria-labelledby="ss-share-h" data-testid="ss-share-box" onClick={(e) => e.target === e.currentTarget && e.currentTarget.close()}>
        <div className="si-dialog-head">
          <strong id="ss-share-h" role="heading" aria-level={2}>
            Share this search
          </strong>
          <button type="button" className="si-dialog-close" aria-label="Close" onClick={() => box.current?.close()}>
            ×
          </button>
        </div>
        {made?.url ? (
          <div className="si-dialog-body ss-form" data-testid="ss-shared">
            {copied === "formatted" ? (
              <p className="ok-text" role="status" data-testid="ss-copied">
                <strong>The email is copied and your mail app is opening.</strong> Click into the message, paste (Ctrl+V, or ⌘V on a Mac) and send.
              </p>
            ) : copied === "plain" ? (
              <p role="status">This browser copied the text without its formatting. Paste it into the message, or use the Outlook draft for the formatted one.</p>
            ) : copied === "failed" ? (
              <p className="issue-error" role="alert">
                The email could not be copied. Use &quot;Copy the email&quot; or the Outlook draft below.
              </p>
            ) : (
              <p>The link is ready. Anyone who has it can see this version; it works until {made.expiresAt}.</p>
            )}
            <div className="link-box" data-testid="ss-link">
              {made.url}
            </div>
            <div className="ss-buttons">
              <button
                type="button"
                className="secondary"
                onClick={async () => {
                  await navigator.clipboard.writeText(made.url!).then(() => setLinkCopied(true), () => {});
                }}
              >
                {linkCopied ? "Link copied" : "Copy the link"}
              </button>
              <button type="button" className="secondary" onClick={again} data-testid="ss-copy-email">
                Copy the email
              </button>
              <button type="button" className="secondary" onClick={() => openMail(made.email!.subject)}>
                Open the mail app
              </button>
              <button type="button" className="secondary" onClick={download} data-testid="ss-eml">
                Outlook draft
              </button>
            </div>
            <p className="muted">The link is shown only now. The Outlook draft opens with the formatted email already in it.</p>
          </div>
        ) : (
          <form className="si-dialog-body ss-form" method="post" onSubmit={share}>
            <input type="hidden" name="searchId" value={searchId} />
            <input type="hidden" name="version" value={version} />
            <div className="ss-two">
              <label>
                Name
                <input name="name" maxLength={120} placeholder="Dear …" data-testid="ss-name" />
              </label>
              <label>
                Email address
                <input name="email" type="email" multiple value={to} onChange={(e) => setTo(e.target.value)} placeholder="name@company.com" autoComplete="off" data-testid="ss-email" />
              </label>
            </div>
            {colleagues.length > 0 && (
              <label>
                <span>
                  Demo Hub user <span className="muted small">(optional: it then appears in their saved searches)</span>
                </span>
                <select name="username" defaultValue="" data-testid="ss-user">
                  <option value="">No hub account, or not known</option>
                  {colleagues.map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </select>
              </label>
            )}
            <p className="issue-warning" data-testid="ss-warning">
              Anyone with the link sees everything here without signing in: the customer&apos;s name, the comments and our partner marks.
            </p>
            {made?.error && (
              <p className="issue-error" role="alert">
                {made.error}
              </p>
            )}
            <div className="ss-buttons">
              <button type="submit" value="email" aria-busy={busy} disabled={busy} data-testid="ss-share-send">
                {busy ? "Sharing…" : "Share and email"}
              </button>
              <button type="submit" value="link" className="secondary" disabled={busy} data-testid="ss-share-link">
                Link only
              </button>
            </div>
          </form>
        )}
      </dialog>
    </>
  );
}
