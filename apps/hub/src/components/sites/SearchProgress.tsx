"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { createPortal } from "react-dom";
import { progressShare, stepsDone, type ProgressAnswer, type Stage } from "@/lib/progress-model";

const ASK_MS = 500;
const MARK: Record<Stage["state"], string> = { waiting: "", running: "", done: "✓", skipped: "–", failed: "!" };
const SAID: Record<Stage["state"], string> = { waiting: "waiting", running: "running", done: "done", skipped: "skipped", failed: "did not work" };

/**
 * The steps of a running search, live, from the click on its button: a search form (`data-follow`) is sent in the page that is
 * open, whose place this panel takes at once and keeps until the results are there (a page load of its own had left nothing to
 * see for about five seconds on the live server). A page opened by its address shows the same steps on its waiting screen
 * (`ProgressSlot`). Everything shown is reported by the search itself, asked for twice a second; the bar is the share of steps done.
 */
export function SearchProgress() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [sent, setSent] = useState<{ query: string; n: number } | null>(null);
  useEffect(() => {
    // On the document, so the form's own checks and its button come first.
    const onSubmit = (e: SubmitEvent) => {
      const form = e.target as HTMLFormElement;
      if (e.defaultPrevented || !form.matches?.("form[data-follow]")) return;
      e.preventDefault();
      const p = new URLSearchParams();
      for (const [k, v] of new FormData(form, e.submitter)) if (typeof v === "string" && v.trim()) p.append(k, v.trim());
      setSent((old) => ({ query: p.toString(), n: (old?.n ?? 0) + 1 }));
      start(() => router.push(`${new URL(form.action, location.href).pathname}?${p}`));
    };
    document.addEventListener("submit", onSubmit);
    return () => document.removeEventListener("submit", onSubmit);
  }, [router]);
  // The results are there (or it was the same search again): the button and the bar at the top of the window stop waiting.
  const waited = useRef(false);
  useEffect(() => {
    if (waited.current && !pending) {
      window.dispatchEvent(new Event("pageshow"));
      // After the same search again nothing on the page is new: its form folds as after any other.
      for (const d of document.querySelectorAll<HTMLDetailsElement>("details.si-searchbox[data-shut]")) d.open = false;
    }
    waited.current = pending;
  }, [pending]);

  const [slot, setSlot] = useState<HTMLElement | null>(null);
  useEffect(() => {
    const look = () => setSlot((old) => (old?.isConnected ? old : document.querySelector<HTMLElement>("[data-progress]")));
    look();
    const t = window.setInterval(look, 250);
    return () => window.clearInterval(t);
  }, []);
  return (
    <>
      {pending && sent && (
        <div className="sx-searching" data-testid="searching">
          <section className="card" role="status" aria-live="off">
            <Steps key={sent.n} part="search" query={sent.query} title="Searching" now />
          </section>
        </div>
      )}
      {slot && createPortal(<Steps key={slot.dataset.progress} part={slot.dataset.progress ?? ""} query={slot.dataset.query ?? location.search} title={slot.dataset.title ?? ""} />, slot)}
    </>
  );
}

const STARTING: ProgressAnswer = { run: 0, seconds: 0, finished: false, stages: [{ id: "start", label: "Starting the search", state: "running", note: "", weight: 1 }] };

/** `now`: shown from the start, before the search has reported its first step. */
function Steps({ part, query, title, now = false }: { part: string; query: string; title: string; now?: boolean }) {
  const [p, setP] = useState<ProgressAnswer | null>(now ? STARTING : null);
  const share = useRef({ run: 0, most: 0 });
  const address = `/sites/progress?${new URLSearchParams([...new URLSearchParams(query), ["part", part]])}`;
  useEffect(() => {
    let on = true;
    let t = 0;
    const began = Date.now();
    let live = false;
    const ask = async () => {
      try {
        const r = await fetch(address, { cache: "no-store" });
        const a = r.ok ? ((await r.json()) as ProgressAnswer) : null;
        // The same search of a moment ago can still be answered, all done, until the new one has begun.
        const old = now && !live && !!a?.finished && Date.now() - began < 2000;
        if (on && a?.stages.length && !old) {
          live = true;
          setP(a);
        }
      } catch {
        // The next question may be answered; the last answer stays.
      }
      if (on) t = window.setTimeout(ask, live ? ASK_MS : ASK_MS / 2);
    };
    void ask();
    return () => {
      on = false;
      window.clearTimeout(t);
    };
  }, [address, now]);
  if (!p) return null;
  // The bar never goes back: a step can turn out to hold more than it first said.
  if (share.current.run !== p.run) share.current = { run: p.run, most: 0 };
  share.current.most = Math.max(share.current.most, p.finished ? 1 : Math.min(0.99, progressShare(p.stages)));
  const percent = Math.round(share.current.most * 100);
  const condition = new URLSearchParams(query).get("condition")?.trim();
  const done = stepsDone(p.stages);
  return (
    <div data-testid="search-progress">
      <div className="sx-progress-head">
        <strong>
          {title}
          {condition ? ` for ${condition}` : ""}
        </strong>
        <span className="small muted" data-testid="search-progress-count">
          {p.run ? `${done} of ${p.stages.length} steps · ${p.seconds} s` : ""}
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
