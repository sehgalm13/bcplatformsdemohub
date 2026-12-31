"use client";

import Link from "next/link";
import { useActionState, useEffect, useState, type ReactNode } from "react";
import { keepForStudy, type KeepState } from "@/app/(presenter)/feasibility/search-actions";
import { KeptTicks } from "./KeptTicks";

/** What was just kept, for a few seconds at the bottom of the window, with the way to the candidates. */
function Said({ state, study }: { state: KeepState; study: string }) {
  const [shown, setShown] = useState<number>();
  useEffect(() => {
    if (!state.done || !state.at) return;
    setShown(state.at);
    const t = window.setTimeout(() => setShown(undefined), 9000);
    return () => window.clearTimeout(t);
  }, [state]);
  if (!state.done || shown !== state.at) return null;
  return (
    <p className="fk-said" role="status" data-testid="fk-said">
      <span aria-hidden="true">✓</span> {state.done} <Link href={`/feasibility/${study}?tab=candidates`}>Open the candidates</Link>
    </p>
  );
}

/**
 * A search's table while it works for a feasibility study: the ticked rows are kept as the study's candidates, in place (the map,
 * the page and the filter stay). In a plain search the same table adds to shortlists.
 */
export function KeepForm({ study, search, name, scope, rows, testId, children }: { study: string; /** The page's address: the rows are read from this search again. */ search: string; name: string; scope: string; rows: string; testId: string; children: ReactNode }) {
  const [state, action, pending] = useActionState<KeepState, FormData>(keepForStudy, {});
  return (
    <form action={action} data-testid={testId}>
      <input type="hidden" name="study" value={study} />
      <input type="hidden" name="search" value={search} />
      <div className="si-add-bar">
        <KeptTicks name={name} scope={scope} rows={`${rows}|${state.at ?? ""}`} refused={!!state.error} />
        <button type="submit" disabled={pending} data-testid="fk-keep">
          {pending ? "Keeping…" : "Keep for this study"}
        </button>
        {state.error && <span className="issue-error small">{state.error}</span>}
      </div>
      <Said state={state} study={study} />
      {children}
    </form>
  );
}

/** The same for one institution, beside the map. */
export function KeepOne({ study, search, name, value, kept }: { study: string; search: string; name: string; value: string; kept: boolean }) {
  const [state, action, pending] = useActionState<KeepState, FormData>(keepForStudy, {});
  if (kept)
    return (
      <p className="sx-add fk-one" data-testid="fk-kept">
        <KeptMark /> Kept for this study. <Link href={`/feasibility/${study}?tab=candidates`}>Open the candidates</Link>
      </p>
    );
  return (
    <form action={action} className="sx-add" data-testid="sx-add">
      <input type="hidden" name="study" value={study} />
      <input type="hidden" name="search" value={search} />
      <input type="hidden" name={name} value={value} />
      <button type="submit" disabled={pending}>
        {pending ? "Keeping…" : "Keep for this study"}
      </button>
      {state.error && <span className="issue-error small">{state.error}</span>}
    </form>
  );
}

/** In place of the tick box of a row that is kept already. */
export function KeptMark() {
  return (
    <span className="fk-mark" role="img" aria-label="Kept for this study" title="Kept for this study. It is taken out again on the study's Candidates page.">
      ✓
    </span>
  );
}
