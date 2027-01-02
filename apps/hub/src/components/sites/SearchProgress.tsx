"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { createPortal } from "react-dom";
import { inOrder, overInOrder, progressShare, stepsDone, type ProgressAnswer, type Stage } from "@/lib/progress-model";

/** After a broken line, or a search that has not begun. */
const AGAIN_MS = 500;
/** Steps that were over before their turn are ticked one after the other, this far apart. */
const TICK_MS = 220;
const MARK: Record<Stage["state"], string> = { waiting: "", running: "", done: "✓", skipped: "–", failed: "!" };
const SAID: Record<Stage["state"], string> = { waiting: "waiting", running: "running", done: "done", skipped: "skipped", failed: "did not work" };

/**
 * The steps of a running search, live, from the click on its button: a search form (`data-follow`) is sent in the page that is
 * open, whose place this panel takes at once and keeps until the results are there (a page load of its own had left nothing to
 * see for about five seconds on the live server). A page opened by its address shows the same steps on its waiting screen
 * (`ProgressSlot`). Everything shown is told by the search itself as it happens; the bar is the share of steps done.
 */
export function SearchProgress() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [sent, setSent] = useState<{ query: string; steps?: string; n: number } | null>(null);
  useEffect(() => {
    // On the document, so the form's own checks and its button come first.
    const onSubmit = (e: SubmitEvent) => {
      const form = e.target as HTMLFormElement;
      if (e.defaultPrevented || !form.matches?.("form[data-follow]")) return;
      e.preventDefault();
      const p = new URLSearchParams();
      for (const [k, v] of new FormData(form, e.submitter)) if (typeof v === "string" && v.trim()) p.append(k, v.trim());
      // "data-quiet": the next page has no steps to tell; its button says that it searches.
      setSent((old) => form.dataset.quiet !== undefined ? null : ({ query: p.toString(), steps: form.dataset.steps, n: (old?.n ?? 0) + 1 }));
      start(() => router.push(`${new URL(form.action, location.href).pathname}?${p}`));
    };
    document.addEventListener("submit", onSubmit);
    return () => document.removeEventListener("submit", onSubmit);
  }, [router]);
  // "Edit search" opens its form over the results: a click elsewhere or Escape puts it away.
  useEffect(() => {
    const open = () => document.querySelector<HTMLDetailsElement>("details.si-searchbox[data-shut][open]");
    const outside = (e: Event) => {
      const box = open();
      const at = e.target as Element;
      if (box && !box.contains(at) && !at.closest?.("dialog")) box.open = false;
    };
    const escape = (e: KeyboardEvent) => {
      const box = e.key === "Escape" && !document.querySelector("dialog[open]") && open();
      if (box) box.open = false;
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, []);
  // The results are there (or it was the same search again): the button and the bar at the top of the window stop waiting.
  const waited = useRef(false);
  const [said, setSaid] = useState("");
  useEffect(() => {
    if (pending && sent) setSaid("Searching. This can take a minute.");
    if (waited.current && !pending) {
      setSaid(sent ? "The search is done. Its results are on the page." : "");
      window.dispatchEvent(new Event("pageshow"));
      // After the same search again nothing on the page is new: its form folds as after any other.
      for (const d of document.querySelectorAll<HTMLDetailsElement>("details.si-searchbox[data-shut]")) d.open = false;
    }
    waited.current = pending;
  }, [pending, sent]);

  const [slot, setSlot] = useState<HTMLElement | null>(null);
  useEffect(() => {
    const look = () => setSlot((old) => (old?.isConnected ? old : document.querySelector<HTMLElement>("[data-progress]")));
    look();
    const t = window.setInterval(look, 250);
    return () => window.clearInterval(t);
  }, []);
  return (
    <>
      <p className="sr-only" role="status" data-testid="search-said">
        {said}
      </p>
      {pending && sent && (
        <div className="sx-searching" data-testid="searching">
          <section className="card" role="status" aria-live="off">
            <Steps key={sent.n} part="search" query={sent.query} title="Searching" ahead={sent.steps ?? "[]"} />
          </section>
        </div>
      )}
      {slot && createPortal(<Steps key={slot.dataset.progress} part={slot.dataset.progress ?? ""} query={slot.dataset.query ?? location.search} title={slot.dataset.title ?? ""} />, slot)}
    </>
  );
}

/** The steps still ahead, the first one under way: what the panel shows until the search tells its own. */
function starting(ahead: string): ProgressAnswer {
  const stages = JSON.parse(ahead) as Stage[];
  return { run: 0, seconds: 0, finished: false, stages: stages.map((s, i) => (i ? s : { ...s, state: "running", note: "starting the search" })) };
}

/** `ahead`: the steps to show from the start (the click), before the search has reported its first; its seconds then count from there. */
function Steps({ part, query, title, ahead }: { part: string; query: string; title: string; ahead?: string }) {
  const [p, setP] = useState<ProgressAnswer | null>(() => (ahead === undefined ? null : starting(ahead)));
  const [since, setSince] = useState(0);
  useEffect(() => {
    const began = Date.now();
    const t = window.setInterval(() => setSince(Math.floor((Date.now() - began) / 1000)), 250);
    return () => window.clearInterval(t);
  }, []);
  // A page opened while its search is under way starts where the search is; from then on step by step.
  const over = p ? overInOrder(p.stages) : 0;
  const [ticked, setTicked] = useState<number | null>(ahead === undefined ? null : 0);
  const known = !!p;
  useEffect(() => {
    if (!known) return;
    if (ticked === null) return setTicked(over);
    if (ticked === over) return;
    // Another search, or a step that turned out to hold more: back to where it is.
    if (ticked > over) return setTicked(over);
    const t = window.setTimeout(() => setTicked(ticked + 1), TICK_MS);
    return () => window.clearTimeout(t);
  }, [known, over, ticked]);
  const share = useRef({ run: 0, most: 0 });
  const address = `/sites/progress?${new URLSearchParams([...new URLSearchParams(query), ["part", part]])}`;
  useEffect(() => {
    const end = new AbortController();
    let t = 0;
    const listen = async () => {
      let finished = false;
      try {
        const r = await fetch(address, { cache: "no-store", signal: end.signal });
        const lines = r.ok ? r.body?.pipeThrough(new TextDecoderStream()).getReader() : undefined;
        let rest = "";
        while (lines) {
          const { value, done } = await lines.read();
          if (done) break;
          const parts = (rest + value).split("\n");
          rest = parts.pop() ?? "";
          const latest = parts.at(-1);
          if (!latest) continue;
          const a = JSON.parse(latest) as ProgressAnswer;
          finished = a.finished;
          setP(a);
        }
      } catch {
        // The line broke: asked again below; the last answer stays.
      }
      if (!finished && !end.signal.aborted) t = window.setTimeout(listen, AGAIN_MS);
    };
    void listen();
    return () => {
      end.abort();
      window.clearTimeout(t);
    };
  }, [address]);
  if (!p) return null;
  const stages = inOrder(p.stages, ticked ?? over);
  const all = stepsDone(stages) === stages.length;
  // The bar never goes back: a step can turn out to hold more than it first said.
  if (share.current.run !== p.run) share.current = { run: p.run, most: 0 };
  share.current.most = Math.max(share.current.most, p.finished && all ? 1 : Math.min(0.99, progressShare(stages)));
  const percent = Math.round(share.current.most * 100);
  const condition = new URLSearchParams(query).get("condition")?.trim();
  const done = stepsDone(stages);
  return (
    <div data-testid="search-progress">
      <div className="sx-progress-head">
        <strong>
          {title}
          {condition ? ` for ${condition}` : ""}
        </strong>
        <span className="small muted" data-testid="search-progress-count">
          {done} of {stages.length} steps · {ahead === undefined ? p.seconds : since} s
        </span>
      </div>
      <div className="sx-progress-bar" role="progressbar" aria-label={title} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
        <span style={{ width: `${percent}%` }} />
      </div>
      <ol className="sx-steps">
        {stages.map((s) => (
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
      {p.finished && all && <p className="small muted">Everything is read. Drawing the page…</p>}
    </div>
  );
}
