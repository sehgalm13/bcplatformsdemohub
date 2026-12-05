"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { SyntheticLabel } from "@/components/charts/common";
import { evidenceSections, nodeSites, type Phase } from "./EvidencePanel";
import type { FederatedCounts, PatternView, PatternsProps } from "@/lib/patterns";

/** Token kinds: shape and colour (from the validated chart palette), so colour is never the only cue. */
const TOKEN: Record<string, { label: string; color: string; shape: "diamond" | "code" | "triangle" | "circle" | "records" }> = {
  query: { label: "Query", color: "var(--bc-chart-series-1)", shape: "diamond" },
  code: { label: "Analysis code", color: "var(--bc-chart-series-7)", shape: "code" },
  model: { label: "Model", color: "var(--bc-chart-series-3)", shape: "triangle" },
  counts: { label: "Counts", color: "var(--bc-chart-series-4)", shape: "circle" },
  aggregates: { label: "Aggregate results", color: "var(--bc-chart-series-4)", shape: "circle" },
  updates: { label: "Model updates", color: "var(--bc-chart-series-4)", shape: "circle" },
  results: { label: "Results", color: "var(--bc-chart-series-4)", shape: "circle" },
  data: { label: "Patient-level records", color: "var(--bc-chart-series-2)", shape: "records" },
};

const W = 760;
const STEP_MS = 1500;
const STAGGER_MS = 160;

type Mode = "pooled" | "code";

function useReducedMotion() {
  const [reduce, setReduce] = useState(false);
  useEffect(() => {
    const m = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReduce(m.matches);
    const on = () => setReduce(m.matches);
    m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, []);
  return reduce;
}

const ease = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);
const clamp01 = (t: number) => Math.max(0, Math.min(1, t));

export function PatternExplorer({
  patterns,
  counts,
  atDataHolder,
  footer,
  evidence,
  indications,
  indication,
  initial,
  embed = false,
  compare,
  you = false,
}: PatternsProps & {
  initial?: string;
  embed?: boolean;
  compare?: React.ReactNode;
  /** Partner meetings: the first data holder is the hospital in the room (a synthetic stand-in). */
  you?: boolean;
}) {
  const [comparing, setComparing] = useState(false);
  const router = useRouter();
  const [loading, startTransition] = useTransition();
  const [id, setId] = useState(initial && patterns.some((p) => p.id === initial) ? initial : patterns[0].id);
  const pattern = patterns.find((p) => p.id === id)!;
  const [modes, setModes] = useState<Mode[]>(() => pattern.nodes.map((n) => n.mode ?? "code"));
  const [step, setStep] = useState(-1);
  const [t, setT] = useState(1);
  // Evidence carousel (hub page): follows the step; the presenter can pin a panel with its tabs.
  const [questionsShown, setQuestionsShown] = useState(false);
  const [pinned, setPinned] = useState<number | null>(null);
  const reduce = useReducedMotion();
  // Taller screens get open records and code and taller charts in the evidence panel.
  const [tall, setTall] = useState(true);
  const [short, setShort] = useState(false);
  useEffect(() => {
    const on = () => {
      setTall(window.innerHeight >= 860);
      setShort(window.innerHeight < 760 || window.innerWidth < 1200);
    };
    on();
    window.addEventListener("resize", on);
    return () => window.removeEventListener("resize", on);
  }, []);
  const raf = useRef(0);

  const choose = (next: string) => {
    const p = patterns.find((x) => x.id === next)!;
    setId(next);
    setModes(p.nodes.map((n) => n.mode ?? "code"));
    setStep(-1);
    setT(1);
    setQuestionsShown(false);
    setPinned(null);
  };

  // Animate the current step's movement from t=0 to 1 (instant with reduced motion).
  const go = useCallback(
    (next: number, animate: boolean) => {
      cancelAnimationFrame(raf.current);
      setStep(next);
      setQuestionsShown(false);
      setPinned(null);
      if (!animate || reduce || next < 0) {
        setT(1);
        return;
      }
      const start = performance.now();
      setT(0);
      const tick = (now: number) => {
        const v = clamp01((now - start) / STEP_MS);
        setT(v);
        if (v < 1) raf.current = requestAnimationFrame(tick);
      };
      raf.current = requestAnimationFrame(tick);
    },
    [reduce],
  );
  useEffect(() => () => cancelAnimationFrame(raf.current), []);

  // In a slide, the deck drives the steps: each click (arrow key) is one step.
  const stepRef = useRef(step);
  useEffect(() => {
    stepRef.current = step;
  }, [step]);
  useEffect(() => {
    if (!embed) return;
    const onMsg = (e: MessageEvent) => {
      if (e.origin !== window.location.origin) return;
      const d = e.data as { type?: string; step?: number };
      if (d?.type !== "bc-pattern-step" || typeof d.step !== "number") return;
      const next = Math.min(d.step - 1, pattern.steps.length - 1);
      if (next !== stepRef.current) go(next, next > stepRef.current);
    };
    window.addEventListener("message", onMsg);
    window.parent?.postMessage({ type: "bc-pattern-ready" }, window.location.origin);
    return () => window.removeEventListener("message", onMsg);
  }, [embed, go, pattern.steps.length]);

  const last = pattern.steps.length - 1;
  const fq = pattern.id === "federated-query" ? counts : null;
  const caption =
    step < 0
      ? `${pattern.harmonize} Press Next to start.`
      : questionsShown
        ? "The evidence questions this pattern is typically used for."
        : pattern.steps[step].caption;
  const siteNames = evidence ? nodeSites(pattern, evidence).map((s) => s?.name ?? null) : pattern.nodes.map(() => null);
  // Which evidence section the current step is about.
  const cur = step >= 0 ? pattern.steps[step] : null;
  const phase: Phase = !cur
    ? null
    : cur.local
      ? "inside"
      : cur.send && (cur.dir === "out" || cur.send === "data")
        ? "out"
        : "back";

  const tabs = (
    <div className="pattern-tabs" role="tablist" aria-label="Data access patterns">
      {patterns.map((p, i) => (
        <button
          key={p.id}
          role="tab"
          type="button"
          aria-selected={!comparing && p.id === id}
          className={!comparing && p.id === id ? "active" : ""}
          onClick={() => {
            setComparing(false);
            choose(p.id);
          }}
        >
          <span className="pattern-n">{i + 1}</span> {p.title}
        </button>
      ))}
    </div>
  );
  const diagram = (
    <Diagram pattern={pattern} modes={modes} step={step} t={t} counts={fq} siteNames={siteNames} you={you} onToggle={(i) => {
      setModes((m) => m.map((x, k) => (k === i ? (x === "pooled" ? "code" : "pooled") : x)));
      setStep(-1);
      setT(1);
      setQuestionsShown(false);
      setPinned(null);
    }} />
  );
  const controls = (
    <div className="pattern-bar">
      <div className="pattern-controls">
        <button
          type="button"
          className="secondary"
          onClick={() => (questionsShown ? (setQuestionsShown(false), setPinned(null)) : go(step - 1, false))}
          disabled={step < 0}
        >
          ‹ Back
        </button>
        <button
          type="button"
          onClick={() => (step < last ? go(step + 1, true) : (setQuestionsShown(true), setPinned(null)))}
          disabled={step >= last && (embed || questionsShown)}
          data-testid="pattern-next"
        >
          Next ›
        </button>
        <button type="button" className="secondary" onClick={() => go(-1, false)} disabled={step < 0}>
          Restart
        </button>
        <span className="muted small" aria-live="polite">
          {step < 0 ? `Start: data in OMOP · ${pattern.steps.length} steps` : questionsShown ? "Evidence questions" : `Step ${step + 1} of ${pattern.steps.length}`}
        </span>
      </div>
      <Moved pattern={pattern} modes={modes} step={step} t={t} />
    </div>
  );
  const captionEl = (
    <p className="pattern-caption" aria-live="polite" data-testid="pattern-caption">
      {caption}
    </p>
  );
  const products = (
    <div className="pattern-products" data-testid="pattern-products">
      <p className="pattern-products-head">How BC Platforms supports this</p>
      <ul>
        {pattern.products.map((p) => (
          <li key={p.name}>
            <strong>{p.product}</strong> · {p.name}
          </li>
        ))}
        {atDataHolder.text && (
          <li title={atDataHolder.text}>
            {atDataHolder.product && <strong>{atDataHolder.product}</strong>}
            {atDataHolder.product && " · "}
            {atDataHolder.product ? "at each data holder" : atDataHolder.text}
          </li>
        )}
      </ul>
    </div>
  );

  // In a slide: the diagram only, driven by the deck.
  if (embed) {
    return (
      <div className={`pattern pattern-embed ${you ? "pattern-you" : ""}`} data-testid="pattern-explorer">
        {!you && tabs}
        <div className="pattern-head">
          <div>
            <h2 className="pattern-title">{pattern.title}</h2>
          </div>
          {(fq || siteNames.some(Boolean)) && <SyntheticLabel />}
        </div>
        {diagram}
        {controls}
        {captionEl}
        {products}
      </div>
    );
  }

  // On the hub page: one screen. Top row: the walkthrough and what comes back.
  // Bottom row: the data inside each data holder, what travels out, the evidence questions.
  const ev = evidence ? evidenceSections({ pattern, ev: evidence, modes, phase, step, roomy: tall, short }) : null;
  return (
    <div className={`wb ${loading ? "refetching" : ""}`} data-testid="pattern-explorer">
      <div className="wb-top">
        <h1>Data access patterns</h1>
        {tabs}
        <label className="ev-picker">
          Question:{" "}
          <select
            value={indication}
            data-testid="pattern-indication"
            onChange={(e) =>
              startTransition(() => router.push(`/patterns?indication=${e.target.value}&pattern=${id}`, { scroll: false }))
            }
          >
            {indications.map((i) => (
              <option key={i.id} value={i.id}>
                {i.name}
              </option>
            ))}
          </select>
        </label>
        {comparing && (
          <button type="button" className="secondary wb-compare" onClick={() => setComparing(false)}>
            Back to the walkthrough
          </button>
        )}
      </div>
      {comparing ? (
        <div className="wb-compare-view card">{compare}</div>
      ) : (
        <div className="wb-grid2">
          <section className="card wb-panel wb-walk" aria-label={`${pattern.title} walkthrough`}>
            <div className="wb-walk-head">
              <h2 className="pattern-title">{pattern.title}</h2>
              <span className="muted small">
                {pattern.tagline}. Typical use: {pattern.typicalUse.toLowerCase()}.
              </span>
              <span className="wb-walk-actions">
                {compare && (
                  <button type="button" className="secondary wb-compare" onClick={() => setComparing(true)}>
                    Compare all patterns
                  </button>
                )}
                <SyntheticLabel />
              </span>
            </div>
            <div className="wb-walk-body">
              <div className="wb-diagram" style={{ aspectRatio: `760 / ${pattern.rulesEditable ? 370 : 324}` }}>
                {diagram}
              </div>
              <div className="wb-walk-group">
                {controls}
                {captionEl}
              </div>
              <div className="wb-walk-group">
                <Legend pattern={pattern} />
                {products}
              </div>
            </div>
          </section>
          {ev ? (
            <EvidenceCarousel
              panels={[
                { key: "inside", title: "Inside each data holder", node: ev.inside },
                { key: "out", title: "What travels out", node: ev.out },
                { key: "back", title: "What comes back", node: ev.back },
                { key: "questions", title: "Evidence questions", node: ev.questions },
              ]}
              index={pinned ?? (questionsShown ? 3 : phase === "out" ? 1 : phase === "back" ? 2 : 0)}
              onPick={setPinned}
            />
          ) : (
            <p className="issue-error">The synthetic extract is missing. Run: pnpm data:generate</p>
          )}
        </div>
      )}
      <p className="muted small wb-foot">
        {footer} Question: {evidence?.question.join(" · ")}. Sites and counts are synthetic, not the partner network.
      </p>
    </div>
  );
}

/**
 * One evidence panel at a time, sliding sideways as the walkthrough moves on, so the relevant
 * table is always in view next to the diagram. Tabs jump to any panel.
 */
function EvidenceCarousel({
  panels,
  index,
  onPick,
}: {
  panels: { key: string; title: string; node: React.ReactNode }[];
  index: number;
  onPick: (i: number) => void;
}) {
  return (
    <section className="card wb-carousel" aria-label="Evidence" data-testid="evidence-carousel" data-panel={panels[index].key}>
      <div className="wb-car-tabs" role="tablist" aria-label="Evidence panels">
        {panels.map((p, i) => (
          <button
            key={p.key}
            type="button"
            role="tab"
            aria-selected={i === index}
            className={i === index ? "active" : ""}
            onClick={() => onPick(i)}
          >
            <span className="ev-n">{i + 1}</span> {p.title}
          </button>
        ))}
      </div>
      <div className="wb-car-viewport">
        <div className="wb-car-track" style={{ transform: `translateX(-${index * 100}%)` }}>
          {panels.map((p, i) => (
            <div key={p.key} className="wb-car-slide" inert={i !== index} aria-hidden={i !== index}>
              {p.node}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

/** Which nodes take part in a step: all, or only those with the matching rule. */
const takesPart = (who: string, mode: Mode) => who === "all" || who === mode;

/** Has a node's patient-level data crossed its boundary by this point? */
function crossed(pattern: PatternView, modes: Mode[], step: number, t: number) {
  return pattern.nodes.map((_, i) =>
    pattern.steps.some((s, k) => s.send === "data" && takesPart(s.who, modes[i]) && (k < step || (k === step && t > 0.35))),
  );
}

function Moved({ pattern, modes, step, t }: { pattern: PatternView; modes: Mode[]; step: number; t: number }) {
  const n = crossed(pattern, modes, step, t).filter(Boolean).length;
  return (
    <p className="pattern-moved" data-testid="pattern-moved">
      Patient-level records that left a data holder:{" "}
      <strong className={n ? "moved-yes" : "moved-none"}>
        {n ? `from ${n} of ${pattern.nodes.length}, into the TRE` : "none"}
      </strong>
    </p>
  );
}

function Diagram({
  pattern,
  modes,
  step,
  t,
  counts,
  siteNames,
  onToggle,
  tight = false,
  you = false,
}: {
  pattern: PatternView;
  modes: Mode[];
  step: number;
  t: number;
  counts: FederatedCounts | null;
  siteNames: (string | null)[];
  onToggle: (i: number) => void;
  /** Shorter arrows, for the one-screen page layout. */
  tight?: boolean;
  you?: boolean;
}) {
  const n = pattern.nodes.length;
  const hasExport = pattern.steps.some((s) => s.export);
  const nodeY = tight ? 168 : 236;
  const H = nodeY + (pattern.rulesEditable ? 134 : 88);
  const hub = { x: hasExport ? 300 : W / 2, y: 26, w: 230, h: 56 };
  const exp = { x: 600, y: hub.y, w: 170, h: hub.h };
  const nodeW = n >= 4 ? 128 : 150;
  const nodeH = 56;
  const pad = n >= 4 ? 9 : 14;
  const nodes = pattern.nodes.map((node, i) => ({ ...node, x: (W * (i + 1)) / (n + 1), mode: modes[i] }));
  const cur = step >= 0 ? pattern.steps[step] : null;
  const hit = crossed(pattern, modes, step, t);
  const done = (k: number) => k < step || (k === step && t >= 1);

  // Which directions each node's arrow carries, given its rule.
  const dirs = nodes.map((nd) => {
    const s = pattern.steps.filter((x) => x.send && takesPart(x.who, nd.mode));
    return { out: s.some((x) => x.dir === "out"), in: s.some((x) => x.dir === "in") };
  });

  const hubPt = (x: number) => ({ x: hub.x + Math.max(-hub.w / 2 + 24, Math.min(hub.w / 2 - 24, (x - hub.x) * 0.45)), y: hub.y + hub.h });
  const nodePt = (x: number) => ({ x, y: nodeY - pad - 2 });

  const countsStep = pattern.steps.findIndex((s) => s.local);
  const hubStepIdx = pattern.steps.findIndex((s) => s.hub);

  const nodeName = (nd: (typeof nodes)[number], i: number) =>
    you && i === 0 ? "Your hospital" : counts ? counts.sites[i]?.name ?? "Data holder" : nd.label ?? "Data holder";
  const nodeStatus = (i: number) => {
    const nd = nodes[i];
    if (counts && step >= countsStep && countsStep >= 0) return `${counts.sites[i]?.display ?? ""} patients`;
    if (cur?.local && takesPart(cur.who, nd.mode)) return cur.local;
    if (pattern.rulesEditable) return nd.mode === "pooled" ? "Pooling permitted" : "Keeps data in place";
    if (you && i === 0) return `Synthetic example (${((counts ? counts.sites[0]?.name : siteNames[0]) ?? "").replace("Synthetic site ", "")})`;
    return (!counts && siteNames[i]) || (nd.kind === "holder" ? "Hospital or registry" : "Holds its own data");
  };
  const hubStatus = () => {
    if (cur?.hub || (hubStepIdx >= 0 && step > hubStepIdx)) {
      if (counts && pattern.id === "federated-query") return `Total ${counts.total}`;
      // The latest analysis-side step so far (a pattern can have more than one).
      const lastHub = pattern.steps.map((s, i) => (s.hub && i <= step ? i : -1)).filter((i) => i >= 0).at(-1) ?? hubStepIdx;
      return pattern.steps[lastHub].hub;
    }
    return "Analysis side";
  };

  return (
    <div className="chart pattern-diagram">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${pattern.title}: ${pattern.tagline}`}>
        <defs>
          <marker id="pat-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
            <path d="M0,0 L10,5 L0,10 z" fill="var(--bc-chart-axis)" />
          </marker>
        </defs>

        {/* Arrows between the analysis side and each node */}
        {nodes.map((nd, i) => {
          const a = hubPt(nd.x);
          const b = nodePt(nd.x);
          return (
            <line
              key={`l${i}`}
              x1={a.x}
              y1={a.y}
              x2={b.x}
              y2={b.y}
              stroke="var(--bc-chart-axis)"
              strokeWidth={1.5}
              markerStart={dirs[i].in ? "url(#pat-arrow)" : undefined}
              markerEnd={dirs[i].out ? "url(#pat-arrow)" : undefined}
            />
          );
        })}
        {hasExport && (
          <line
            x1={hub.x + hub.w / 2}
            y1={hub.y + hub.h / 2}
            x2={exp.x - exp.w / 2 - 4}
            y2={exp.y + exp.h / 2}
            stroke="var(--bc-chart-axis)"
            strokeWidth={1.5}
            markerEnd="url(#pat-arrow)"
          />
        )}

        {/* Analysis side */}
        <g className={`pat-box pat-hub ${cur?.hub ? "pat-active" : ""}`}>
          <rect x={hub.x - hub.w / 2} y={hub.y} width={hub.w} height={hub.h} rx={10} />
          <text x={hub.x} y={hub.y + 24} textAnchor="middle" className="pat-name">
            {pattern.hub}
          </text>
          <text x={hub.x} y={hub.y + 43} textAnchor="middle" className="pat-status">
            {hubStatus()}
          </text>
        </g>
        {hasExport && (
          <g className={`pat-box pat-export ${cur?.export || pattern.steps.some((s, k) => s.export && done(k)) ? "pat-active" : ""}`}>
            <rect x={exp.x - exp.w / 2} y={exp.y} width={exp.w} height={exp.h} rx={10} />
            <text x={exp.x} y={exp.y + 24} textAnchor="middle" className="pat-name">
              Leaves the TRE
            </text>
            <text x={exp.x} y={exp.y + 43} textAnchor="middle" className="pat-status">
              {pattern.steps.find((s) => s.export)?.export}
            </text>
          </g>
        )}

        {/* Data holders inside their governance boundaries */}
        {nodes.map((nd, i) => {
          const active = cur?.local && takesPart(cur.who, nd.mode);
          return (
            <g key={`n${i}`}>
              <rect
                className={`pat-boundary ${hit[i] ? "pat-crossed" : ""}`}
                x={nd.x - nodeW / 2 - pad}
                y={nodeY - pad}
                width={nodeW + pad * 2}
                height={nodeH + pad * 2}
                rx={14}
              />
              <g className={`pat-box pat-${nd.kind} ${active ? "pat-active" : ""}`}>
                <rect x={nd.x - nodeW / 2} y={nodeY} width={nodeW} height={nodeH} rx={10} />
                {/* Every data holder's records are harmonized to OMOP inside its boundary, before any request. */}
                <g className={`pat-omop ${step < 0 ? "pat-omop-now" : ""}`} data-testid="pat-omop">
                  <rect x={nd.x - nodeW / 2 + 8} y={nodeY - 8} width={44} height={16} rx={8} />
                  <text x={nd.x - nodeW / 2 + 30} y={nodeY + 4} textAnchor="middle">
                    OMOP
                  </text>
                </g>
                <text x={nd.x} y={nodeY + 24} textAnchor="middle" className="pat-name">
                  {nodeName(nd, i)}
                </text>
                <text x={nd.x} y={nodeY + 43} textAnchor="middle" className="pat-status">
                  {nodeStatus(i)}
                </text>
              </g>
              {pattern.rulesEditable && (
                <g
                  className="pat-toggle"
                  role="button"
                  tabIndex={0}
                  aria-label={`${nodeName(nd, i)}${siteNames[i] ? ` (${siteNames[i]})` : ` ${i + 1}`}: ${nd.mode === "pooled" ? "pooling permitted" : "keeps data in place"}. Switch rule`}
                  onClick={() => onToggle(i)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      onToggle(i);
                    }
                  }}
                >
                  <rect x={nd.x - 62} y={nodeY + nodeH + pad + 12} width={124} height={26} rx={13} />
                  <text x={nd.x} y={nodeY + nodeH + pad + 29} textAnchor="middle">
                    {nd.mode === "pooled" ? "Rule: pool data ⇄" : "Rule: code only ⇄"}
                  </text>
                </g>
              )}
            </g>
          );
        })}

        {/* Tokens from earlier steps stay where they arrived, so the audience sees what is where. */}
        {pattern.steps.map((s, k) =>
          k >= step
            ? null
            : s.send
              ? nodes
                  .map((nd, i) => ({ nd, i }))
                  .filter(({ nd }) => takesPart(s.who, nd.mode))
                  .map(({ nd, i }) => {
                    const a = hubPt(nd.x);
                    const b = nodePt(nd.x);
                    const at = s.dir === "out" ? b : { x: a.x + (b.x - a.x) * 0.12, y: a.y + (b.y - a.y) * 0.12 };
                    const label = counts && s.send === "counts" ? counts.sites[i]?.display : undefined;
                    return <Token key={`r${k}-${i}`} kind={s.send!} x={at.x} y={at.y} label={label} resting />;
                  })
              : s.export
                ? <Token key={`r${k}`} kind="results" x={exp.x - exp.w / 2 - 18} y={exp.y + exp.h / 2} resting />
                : null,
        )}

        {/* Moving tokens for the current step */}
        {cur?.send &&
          nodes
            .map((nd, i) => ({ nd, i }))
            .filter(({ nd }) => takesPart(cur.who, nd.mode))
            .map(({ nd, i }, j) => {
              const local = clamp01((t * STEP_MS - j * STAGGER_MS) / (STEP_MS - 2 * STAGGER_MS));
              const p = ease(local);
              const a = hubPt(nd.x);
              const b = nodePt(nd.x);
              const stop = { x: a.x + (b.x - a.x) * 0.12, y: a.y + (b.y - a.y) * 0.12 };
              const [from, to] = cur.dir === "out" ? [a, b] : [b, stop];
              const x = from.x + (to.x - from.x) * p;
              const y = from.y + (to.y - from.y) * p;
              const label = counts && cur.send === "counts" ? counts.sites[i]?.display : undefined;
              return <Token key={`t${i}`} kind={cur.send!} x={x} y={y} label={label} />;
            })}
        {cur?.export && (
          <Token
            kind="results"
            x={hub.x + hub.w / 2 + 12 + (exp.x - exp.w / 2 - hub.x - hub.w / 2 - 30) * ease(t)}
            y={hub.y + hub.h / 2}
          />
        )}
      </svg>
    </div>
  );
}

function Token({ kind, x, y, label, resting = false }: { kind: string; x: number; y: number; label?: string; resting?: boolean }) {
  const k = TOKEN[kind] ?? TOKEN.results;
  const common = { fill: k.color, stroke: "var(--bc-chart-surface)", strokeWidth: 2 };
  return (
    <g className={`pat-token ${resting ? "pat-token-resting" : ""}`} transform={`translate(${x} ${y})`} aria-hidden="true" data-testid={resting ? "pat-token-resting" : undefined}>
      {k.shape === "diamond" && <path d="M0,-11 L11,0 L0,11 L-11,0 Z" {...common} />}
      {k.shape === "triangle" && <path d="M0,-12 L12,9 L-12,9 Z" {...common} />}
      {k.shape === "circle" && <circle r={10} {...common} />}
      {k.shape === "code" && (
        <>
          <rect x={-17} y={-11} width={34} height={22} rx={5} {...common} />
          <text y={4} textAnchor="middle" className="pat-token-text">
            {"</>"}
          </text>
        </>
      )}
      {k.shape === "records" && (
        <>
          <rect x={-16} y={-8} width={12} height={12} rx={2} {...common} />
          <rect x={-5} y={-3} width={12} height={12} rx={2} {...common} />
          <rect x={6} y={-10} width={12} height={12} rx={2} {...common} />
        </>
      )}
      {label && (
        <text x={16} y={4} className="pat-token-label">
          {label}
        </text>
      )}
    </g>
  );
}

function Legend({ pattern }: { pattern: PatternView }) {
  const kinds = useMemo(() => [...new Set(pattern.steps.flatMap((s) => (s.send ? [s.send] : s.export ? ["results"] : [])))], [pattern]);
  return (
    <ul className="chart-legend pattern-legend">
      {kinds.map((k) => (
        <li key={k}>
          <svg width={30} height={24} viewBox="-15 -12 30 24" aria-hidden="true">
            <Token kind={k} x={0} y={0} />
          </svg>
          {TOKEN[k].label}
        </li>
      ))}
      <li>
        <svg width={46} height={20} viewBox="0 0 46 20" aria-hidden="true">
          <g className="pat-omop">
            <rect x={1} y={2} width={44} height={16} rx={8} />
            <text x={23} y={14} textAnchor="middle">
              OMOP
            </text>
          </g>
        </svg>
        Records harmonized to OMOP, inside the data holder
      </li>
      <li>
        <svg width={30} height={20} aria-hidden="true">
          <rect x={2} y={3} width={26} height={14} rx={5} className="pat-boundary" />
        </svg>
        Data holder&apos;s governance boundary
      </li>
    </ul>
  );
}
