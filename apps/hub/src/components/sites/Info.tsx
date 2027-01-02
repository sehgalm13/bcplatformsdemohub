"use client";

import { Children, useEffect, useRef, useState, type KeyboardEvent, type MouseEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";

/** A click on the backdrop closes the box; a click inside it reaches nothing behind it (a label, a row). */
const outside = (e: MouseEvent<HTMLDialogElement>) => {
  e.stopPropagation();
  if (e.target === e.currentTarget) e.currentTarget.close();
};

const LetterI = () => (
  <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
    <circle cx="5" cy="1.4" r="1.15" fill="currentColor" />
    <rect x="4.1" y="3.6" width="1.8" height="6" rx="0.7" fill="currentColor" />
  </svg>
);

function Box({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="si-dialog-box">
      <div className="si-dialog-head">
        <strong role="heading" aria-level={2}>
          {title}
        </strong>
        <button type="button" className="si-dialog-close" aria-label="Close" onClick={(e) => e.currentTarget.closest("dialog")?.close()}>
          ×
        </button>
      </div>
      <div className="si-dialog-body">{children}</div>
    </div>
  );
}

/**
 * A small "i" that opens a dialog box with everything that explains the thing it stands beside: how results were built, limits,
 * sources, the details of one institution. The user's rule (December 2026): Site Intelligence shows results, labels and real
 * warnings; instructions and background are behind an "i". The text is part of the page, only not shown until opened.
 * Never inside a <p> (a dialog is a block); for a short hint inside a label or a table header use InfoTip.
 */
export function Info({ title, testid, buttonTestid, children }: { title: string; testid?: string; buttonTestid?: string; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  if (Children.toArray(children).length === 0) return null;
  return (
    <>
      <button
        type="button"
        className="si-i no-print"
        aria-haspopup="dialog"
        aria-label={`More information: ${title}`}
        title="More information"
        data-testid={buttonTestid ?? (testid && `${testid}-i`)}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          ref.current?.showModal();
        }}
      >
        <LetterI />
      </button>
      <dialog ref={ref} className="si-dialog" aria-label={title} data-testid={testid} onClick={outside}>
        <Box title={title}>{children}</Box>
      </dialog>
    </>
  );
}

/** The same small "i" for a short hint inside a label, a legend, a heading or a table header. */
export function InfoTip({ text, title = "Good to know", testid }: { text: string; title?: string; testid?: string }) {
  // Drawn the first time it is asked for, then kept.
  const [made, setMade] = useState(false);
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (made) ref.current?.showModal();
  }, [made]);
  // Not a <button>: inside a label a button would become the field the label stands for.
  const show = (e: MouseEvent | KeyboardEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (ref.current) ref.current.showModal();
    else setMade(true);
  };
  return (
    <>
      <span
        role="button"
        tabIndex={0}
        className="si-i no-print"
        aria-haspopup="dialog"
        aria-label={title === "Good to know" ? "More information" : `More information: ${title}`}
        title="More information"
        data-testid={testid}
        onClick={show}
        onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && show(e)}
      >
        <LetterI />
      </span>
      {made &&
        createPortal(
          <dialog ref={ref} className="si-dialog" aria-label={title} data-testid="si-tip" onClick={outside}>
            <Box title={title}>
              <p>{text}</p>
            </Box>
          </dialog>,
          document.body,
        )}
    </>
  );
}
