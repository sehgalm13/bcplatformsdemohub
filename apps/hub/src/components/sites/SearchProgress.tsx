"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { progressShare, stepsDone, type ProgressAnswer, type Stage } from "@/lib/progress-model";

const ASK_MS = 500;
const MARK: Record<Stage["state"], string> = { waiting: "", running: "", done: "✓", skipped: "–", failed: "!" };
const SAID: Record<Stage["state"], string> = { waiting: "waiting", running: "running", done: "done", skipped: "skipped", failed: "did not work" };

/**
 * The steps of a running search, live: looks for a waiting screen (`ProgressSlot`), asks the server twice a second how far the
 * search behind it is, and shows it there. Everything shown is reported by the search itself; the bar is the share of steps done.
 */
export function SearchProgress() {
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  useEffect(() => {
    const look = () => setSlot((old) => (old?.isConnected ? old : document.querySelector<HTMLElement>("[data-progress]")));
    look();
    const t = window.setInterval(look, 250);
    return () => window.clearInterval(t);
  }, []);
  return slot ? createPortal(<Steps key={slot.dataset.progress} slot={slot} />, slot) : null;
}

function Steps({ slot }: { slot: HTMLElement }) {
  const [p, setP] = useState<ProgressAnswer | null>(null);
  const share = useRef({ run: 0, most: 0 });
  const { progress: part, query, title } = slot.dataset;
  const address = `/sites/progress?${new URLSearchParams([...new URLSearchParams(query ?? location.search), ["part", part ?? ""]])}`;
  useEffect(() => {
    let on = true;
    let t = 0;
    const ask = async () => {
      try {
        const r = await fetch(address, { cache: "no-store" });
        const a = r.ok ? ((await r.json()) as ProgressAnswer) : null;
        if (on && a?.stages.length) setP(a);
      } catch {
        // The next question may be answered; the last answer stays.
      }
      if (on) t = window.setTimeout(ask, ASK_MS);
    };
    void ask();
    return () => {
      on = false;
      window.clearTimeout(t);
    };
  }, [address]);
  if (!p) return null;
  // The bar never goes back: a step can turn out to hold more than it first said.
  if (share.current.run !== p.run) share.current = { run: p.run, most: 0 };
  share.current.most = Math.max(share.current.most, p.finished ? 1 : Math.min(0.99, progressShare(p.stages)));
  const percent = Math.round(share.current.most * 100);
  const condition = new URLSearchParams(query ?? location.search).get("condition")?.trim();
  const done = stepsDone(p.stages);
  return (
    <div data-testid="search-progress">
      <div className="sx-progress-head">
        <strong>
          {title}
          {condition ? ` for ${condition}` : ""}
        </strong>
        <span className="small muted" data-testid="search-progress-count">
          {done} of {p.stages.length} steps · {p.seconds} s
        </span>
      </div>
      <div className="sx-progress-bar" role="progressbar" aria-label={title} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
        <span style={{ width: `${percent}%` }} />
      </div>
      <ol className="sx-steps">
        {p.stages.map((s) => (
          <li key={s.id} data-state={s.state} data-step={s.id}>
            <span className="sx-step-mark" aria-hidden="true">
              {MARK[s.state]}
            </span>
            <span className="sx-step-label">
              {s.label}
              <span className="sr-only"> ({SAID[s.state]})</span>
            </span>
            <span className="sx-step-note">{s.note}</span>
          </li>
        ))}
      </ol>
      {p.finished && <p className="small muted">Everything is read. Drawing the page…</p>}
    </div>
  );
}
