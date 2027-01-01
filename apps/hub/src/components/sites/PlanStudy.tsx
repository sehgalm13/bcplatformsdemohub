"use client";

import Link from "next/link";
import { useActionState, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { planStudy, type PlanState } from "@/app/(presenter)/feasibility/search-actions";

export interface PlannedStudy {
  id: string;
  title: string;
  customer: string;
}

/** "Plan feasibility study" on a saved search: the study it becomes once the customer sends the protocol, or the one there is. */
export function PlanStudy({ searchId, version, title, customer, lead, studies }: { searchId: string; version: number; title: string; customer: string; lead: string; studies: PlannedStudy[] }) {
  const box = useRef<HTMLDialogElement>(null);
  const [made, setMade] = useState(false);
  // Kept by the page, not the form: an answer that was refused would empty them.
  const [now, setNow] = useState({ customer, title, lead });
  const [state, action, pending] = useActionState<PlanState, FormData>(planStudy, {});
  useEffect(() => {
    if (made) box.current?.showModal();
  }, [made]);
  const field = (name: keyof typeof now, label: string, max: number, min?: number) => (
    <label>
      {label}
      <input name={name} value={now[name]} onChange={(e) => setNow({ ...now, [name]: e.target.value })} required minLength={min} maxLength={max} data-testid={`ps-${name}`} />
    </label>
  );
  const form = (
    <form action={action} className="ss-form" data-testid="ps-form">
        <input type="hidden" name="saved" value={searchId} />
        <input type="hidden" name="version" value={version} />
        <p>You add the customer&apos;s protocol next. Once it is read, this search opens with the same settings and its hospitals are ranked by the protocol.</p>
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
          <button type="submit" aria-busy={pending} disabled={pending} data-testid="ps-submit">
            {pending ? "Planning…" : "Continue to the protocol"}
          </button>
        </div>
      </form>
  );
  return (
    <>
      <button type="button" className="secondary" aria-haspopup="dialog" data-testid="ps-open" onClick={() => (box.current ? box.current.showModal() : setMade(true))}>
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
