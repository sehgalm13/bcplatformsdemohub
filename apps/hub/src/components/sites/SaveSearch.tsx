"use client";

import { useRouter } from "next/navigation";
import { useActionState, useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { runAgain, saveSearch, type SaveState } from "@/app/(presenter)/sites/saved/actions";

/** The saved search being run again, remembered in this tab from "Change the settings" until what comes of it is saved. */
const KEY = "bc-saved-search";
export interface Again {
  id: string;
  title: string;
  customer: string;
  /** When it was run ("1 January 2027"). */
  on: string;
  /** The feasibility study that then rests on the new search. */
  study?: { id: string; title: string };
}
const read = (): Again | null => {
  try {
    return JSON.parse(sessionStorage.getItem(KEY) ?? "null") as Again | null;
  } catch {
    return null;
  }
};

/** Opens a saved search as a live one, with its settings, to be changed and run again. */
export function ChangeSearch({ from, query, className = "secondary", testid = "ss-change", children }: { from: Again; query: string; className?: string; testid?: string; children: ReactNode }) {
  const router = useRouter();
  return (
    <button
      type="button"
      className={className}
      data-testid={testid}
      onClick={() => {
        sessionStorage.setItem(KEY, JSON.stringify(from));
        router.push(`/sites?${query}`);
      }}
    >
      {children}
    </button>
  );
}

/** "Run again" on a saved search: with the same settings at once, or after changing them. Either way it is a new search. */
export function RunAgain({ from, query, version, label = "Run again", className = "secondary", testid = "ss-rerun" }: { from: Again; query: string; version: number; label?: string; className?: string; testid?: string }) {
  const box = useRef<HTMLDialogElement>(null);
  const [made, setMade] = useState(false);
  const [, start, pending] = useActionState<null, FormData>(async (_, f) => (await runAgain(f), null), null);
  useEffect(() => {
    if (made) box.current?.showModal();
  }, [made]);
  return (
    <>
      <button type="button" className={className} aria-haspopup="dialog" data-testid={testid} onClick={() => (box.current ? box.current.showModal() : setMade(true))}>
        {label}
      </button>
      {made &&
        createPortal(
          <dialog ref={box} className="si-dialog ss-dialog" aria-labelledby="ss-again-h" data-testid="ss-rerun-box" onClick={(e) => e.target === e.currentTarget && !pending && e.currentTarget.close()}>
            <div className="si-dialog-head">
              <strong id="ss-again-h" role="heading" aria-level={2}>
                Run this search again
              </strong>
              <button type="button" className="si-dialog-close" aria-label="Close" onClick={() => box.current?.close()}>
                ×
              </button>
            </div>
            <form className="si-dialog-body ss-form" action={start}>
              <input type="hidden" name="searchId" value={from.id} />
              <input type="hidden" name="version" value={version} />
              {from.study && <input type="hidden" name="study" value={from.study.id} />}
              <p>It becomes a new saved search with its own date and results, linked to this one of {from.on}. The comments come along; this one stays as it is.{from.study ? " The study then rests on the new one; its protocol, criteria and chosen hospitals stay." : ""}</p>
              <div className="ss-buttons">
                <button type="submit" aria-busy={pending} disabled={pending} data-testid="ss-rerun-same">
                  {pending ? "Starting…" : "Same settings"}
                </button>
                <ChangeSearch from={from} query={query}>
                  Change the settings first
                </ChangeSearch>
              </div>
            </form>
          </dialog>,
          document.body,
        )}
    </>
  );
}
/** A saved search's own page is open: nothing is being changed any more. */
export function ForgetChange() {
  useEffect(() => sessionStorage.removeItem(KEY), []);
  return null;
}

/**
 * "Save search" beside the search on every results page: the customer's name and comments, then the search is saved as it is in
 * the address, its results are kept and Claude writes the summary. When a saved search was opened to be changed, the new one
 * becomes its child (or a search of its own, if asked).
 */
export function SaveSearch() {
  const box = useRef<HTMLDialogElement>(null);
  const [made, setMade] = useState(false);
  const [into, setInto] = useState<Again | null>(null);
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
        Save search
      </button>
      {made &&
        createPortal(
          <dialog ref={box} className="si-dialog ss-dialog" aria-labelledby="ss-save-h" data-testid="ss-save-box" onClick={(e) => { e.stopPropagation(); if (e.target === e.currentTarget && !pending) e.currentTarget.close(); }}>
            <div className="si-dialog-head">
              <strong id="ss-save-h" role="heading" aria-level={2}>
                Save this search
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
                  <input type="hidden" name="parentId" value={next.id} />
                  {next.study && <input type="hidden" name="study" value={next.study.id} />}
                  <p>
                    A new search for <strong>{next.customer}</strong>, linked to <strong>{next.title}</strong> of {next.on}, which stays as it is. Its comments come along.
                    {next.study && (
                      <>
                        {" "}
                        The study <strong>{next.study.title}</strong> then rests on the new one.
                      </>
                    )}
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
                    {asNew ? `Link it to ${into.title} for ${into.customer}` : "Save as a separate search"}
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
