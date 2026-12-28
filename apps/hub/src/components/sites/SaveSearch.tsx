"use client";

import { useRouter } from "next/navigation";
import { useActionState, useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { saveSearch, type SaveState } from "@/app/(presenter)/sites/saved/actions";

/** The saved search being changed, remembered in this tab from "Change the search" until its next version is saved. */
const KEY = "bc-saved-search";
interface Into {
  id: string;
  title: string;
  customer: string;
}
const read = (): Into | null => {
  try {
    return JSON.parse(sessionStorage.getItem(KEY) ?? "null") as Into | null;
  } catch {
    return null;
  }
};

/** Opens a saved search as a live one, with its settings, to be changed and run again. */
export function ChangeSearch({ into, query, children }: { into: Into; query: string; children: ReactNode }) {
  const router = useRouter();
  return (
    <button
      type="button"
      className="secondary"
      data-testid="ss-change"
      onClick={() => {
        sessionStorage.setItem(KEY, JSON.stringify(into));
        router.push(`/sites?${query}`);
      }}
    >
      {children}
    </button>
  );
}
/** A saved search's own page is open: nothing is being changed any more. */
export function ForgetChange() {
  useEffect(() => sessionStorage.removeItem(KEY), []);
  return null;
}

/**
 * "Save search" beside the search on every results page: the customer's name and comments, then the search is saved as it is in
 * the address, its results are kept and Claude writes the summary. When a saved search was opened to be changed, it becomes its
 * next version (or a new search, if asked).
 */
export function SaveSearch() {
  const box = useRef<HTMLDialogElement>(null);
  const [made, setMade] = useState(false);
  const [into, setInto] = useState<Into | null>(null);
  const [asNew, setAsNew] = useState(false);
  // Kept by the page, not the form: an answer that was refused would empty them.
  const [customer, setCustomer] = useState("");
  const [comment, setComment] = useState("");
  const [state, action, pending] = useActionState<SaveState, FormData>(saveSearch, {});
  useEffect(() => setInto(read()), []);
  useEffect(() => {
    if (made) box.current?.showModal();
  }, [made]);
  const next = into && !asNew ? into : null;
  return (
    <>
      <button
        type="button"
        className="linklike ss-save no-print"
        aria-haspopup="dialog"
        data-testid="ss-save"
        onClick={(e) => {
          // It stands in the search's own line, whose click opens the form.
          e.preventDefault();
          e.stopPropagation();
          setInto(read());
          if (box.current) box.current.showModal();
          else setMade(true);
        }}
      >
        {into ? "Save as new version" : "Save search"}
      </button>
      {made &&
        createPortal(
          <dialog ref={box} className="si-dialog ss-dialog" aria-labelledby="ss-save-h" data-testid="ss-save-box" onClick={(e) => { e.stopPropagation(); if (e.target === e.currentTarget && !pending) e.currentTarget.close(); }}>
            <div className="si-dialog-head">
              <strong id="ss-save-h" role="heading" aria-level={2}>
                {next ? "Save as a new version" : "Save this search"}
              </strong>
              <button type="button" className="si-dialog-close" aria-label="Close" onClick={() => box.current?.close()}>
                ×
              </button>
            </div>
            <form
              className="si-dialog-body ss-form"
              action={(f) => {
                f.set("query", window.location.search);
                action(f);
              }}
            >
              {next ? (
                <>
                  <input type="hidden" name="searchId" value={next.id} />
                  <p>
                    Added to <strong>{next.title}</strong> for <strong>{next.customer}</strong>. The earlier versions stay, and everyone it is shared with sees what changed.
                  </p>
                </>
              ) : (
                <label>
                  Customer
                  <input name="customer" value={customer} onChange={(e) => setCustomer(e.target.value)} required maxLength={160} autoFocus placeholder="Who is this search for?" data-testid="ss-customer" />
                </label>
              )}
              <label>
                Comments
                <textarea name="comment" value={comment} onChange={(e) => setComment(e.target.value)} rows={4} maxLength={4000} autoFocus={!!next} placeholder={next ? "What did you change, and why?" : "What the customer wants to know, or what a teammate should look at"} data-testid="ss-comment" />
              </label>
              {state.error && (
                <p className="issue-error" role="alert">
                  {state.error}
                </p>
              )}
              <div className="ss-buttons">
                <button type="submit" aria-busy={pending} disabled={pending} data-testid="ss-submit">
                  {pending ? "Saving…" : "Save"}
                </button>
                {into && (
                  <button type="button" className="linklike" onClick={() => setAsNew(!asNew)} data-testid="ss-as-new">
                    {asNew ? `Add it to ${into.title} for ${into.customer}` : "Save as a separate search"}
                  </button>
                )}
              </div>
            </form>
          </dialog>,
          document.body,
        )}
    </>
  );
}
