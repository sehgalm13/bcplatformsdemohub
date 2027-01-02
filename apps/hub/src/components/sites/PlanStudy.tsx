"use client";

import { openDialog } from "./open-dialog";
import Link from "next/link";
import { useActionState, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { planStudy, type PlanState } from "@/app/(presenter)/feasibility/search-actions";
import { agoWords, OLD_DAYS } from "@/lib/saved-search-model";
import { RunAgain, type Again } from "./SaveSearch";

export interface PlannedStudy {
  id: string;
  title: string;
  customer: string;
}

/**
 * "Plan feasibility study" on a saved search: the study it becomes once the customer sends the protocol, or the one there is.
 * The study rests on this search from then on, so its date is said first, and one that is old is better run again before.
 */
export function PlanStudy({ from, query, version, days, title, lead, studies, open = false }: { from: Again; query: string; version: number; /** How old the search is. */ days: number; title: string; lead: string; studies: PlannedStudy[]; /** Opens by itself. */ open?: boolean }) {
  const customer = from.customer.slice(0, 120);
  const old = days > OLD_DAYS;
  const box = useRef<HTMLDialogElement>(null);
  // Not while the server draws the page: it has no window to open a box in.
  const [made, setMade] = useState(false);
  useEffect(() => {
    if (open) setMade(true);
  }, [open]);
  // Kept by the page, not the form: an answer that was refused would empty them.
  const [now, setNow] = useState({ customer, title, lead });
  const [state, action, pending] = useActionState<PlanState, FormData>(planStudy, {});
  useEffect(() => {
    if (made) openDialog(box.current);
  }, [made]);
  const field = (name: keyof typeof now, label: string, max: number, min?: number) => (
    <label>
      {label}
      <input name={name} value={now[name]} onChange={(e) => setNow({ ...now, [name]: e.target.value })} required minLength={min} maxLength={max} data-testid={`ps-${name}`} />
    </label>
  );
  const form = (
    <form action={action} className="ss-form" data-testid="ps-form">
        <input type="hidden" name="saved" value={from.id} />
        <input type="hidden" name="version" value={version} />
        <p data-testid="ps-date" className={old ? "issue-warning" : undefined}>
          This search was run on <strong>{from.on}</strong> ({agoWords(days)}). {old ? `It is more than ${OLD_DAYS} days old: better run it again first, then plan the study from the new one.` : "The study rests on it, and its settings stay as they are."}
        </p>
        {old && (
          <div className="ss-buttons">
            <RunAgain from={from} query={query} version={version} label="Run it again first" className="" testid="ps-rerun" />
          </div>
        )}
        {field("customer", "Customer", 120)}
        {field("title", "Study title", 200, 3)}
        {field("lead", "Lead", 120)}
        <p className="small muted">Everyone in the hub can open the study, and then this saved search too. The private link and the email never show the study.</p>
        {state.error && (
          <p className="issue-error" role="alert" data-testid="ps-error">
            {state.error}
          </p>
        )}
        <div className="ss-buttons">
          <button type="submit" className={old ? "secondary" : undefined} aria-busy={pending} disabled={pending} data-testid="ps-submit">
            {pending ? "Planning…" : old ? "Plan with this search anyway" : "Continue to the protocol"}
          </button>
        </div>
      </form>
  );
  return (
    <>
      <button type="button" className="secondary" aria-haspopup="dialog" data-testid="ps-open" onClick={() => (box.current ? openDialog(box.current) : setMade(true))}>
        {studies.length ? "Feasibility study" : "Plan feasibility study"}
      </button>
      {made &&
        createPortal(
          <dialog ref={box} className="si-dialog ss-dialog" aria-labelledby="ps-h" data-testid="ps-box" onClick={(e) => e.target === e.currentTarget && !pending && e.currentTarget.close()}>
            <div className="si-dialog-head">
              <strong id="ps-h" role="heading" aria-level={2}>
                {studies.length ? "Feasibility study" : "Plan a feasibility study"}
              </strong>
              <button type="button" className="si-dialog-close" aria-label="Close" onClick={() => box.current?.close()}>
                ×
              </button>
            </div>
            <div className="si-dialog-body">
              {studies.length > 0 && (
                <ul className="ps-list" data-testid="ps-list">
                  {studies.map((s) => (
                    <li key={s.id}>
                      <Link href={`/feasibility/${s.id}`}>{s.title}</Link> <span className="muted">{s.customer}</span>
                    </li>
                  ))}
                </ul>
              )}
              {studies.length ? (
                <details className="ps-more">
                  <summary data-testid="ps-another">Plan another one</summary>
                  {form}
                </details>
              ) : (
                form
              )}
            </div>
          </dialog>,
          document.body,
        )}
    </>
  );
}
