"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useShowAll } from "@/components/ShowAll";
import type { AllCode, RawStory, StoryCode } from "@/lib/raw-story-model";
import type { Fate } from "@/lib/raw-trace-model";
import { Choice, FATE_HINT, FATE_LABEL, FateTag, labelOf, n, plural } from "./parts";

const LANES: Fate[] = ["same", "changed", "aside"];
const laneOf = (f: Fate): Fate => (f === "visit" ? "same" : f);

/** Step 4: the records cross to OMOP, code by code, in the order of the patient's life. */
export function MapStep({ story, embed }: { story: RawStory; embed: boolean }) {
  const [who, setWho] = useState<"one" | "all">("one");
  return (
    <div data-testid="us-map">
      {!embed && (
        <p className="us-top">
          <Choice value={who} onPick={setWho} label="Whose records" testId="us-map-who" options={[{ id: "one", name: "This patient" }, { id: "all", name: `All ${n(story.patients)} patients` }]} />
        </p>
      )}
      {who === "one" ? <Play story={story} embed={embed} /> : <Lanes story={story} counts={story.all.total.fates} seen={null} />}
      {!embed && <CodeTable key={who} story={story} all={who === "all"} />}
    </div>
  );
}

/** Slower where something happens: a new code, or none. */
const QUICK = 90;
const SLOW = 650;
const SLOW_ONES = 7;

function Play({ story, embed }: { story: RawStory; embed: boolean }) {
  const order = useMemo(() => {
    const byDay = [...story.codes].sort((a, b) => a.latest.day.localeCompare(b.latest.day) || a.key.localeCompare(b.key));
    // The first ones of the rarer kinds are shown slowly, whatever they are; the others pass by.
    const slow = new Set(LANES.slice(1).flatMap((f) => byDay.filter((c) => c.fate === f).sort((a, b) => Number(!!b.decision) - Number(!!a.decision)).slice(0, SLOW_ONES)));
    return byDay.map((c) => ({ c, slow: slow.has(c) }));
  }, [story]);
  const total = story.codes.reduce((k, c) => k + c.n, 0);
  /** How many codes have crossed; all of them at first, so that a page or slide that is not played shows the result. */
  const [at, setAt] = useState(order.length);
  const [playing, setPlaying] = useState(false);
  const still = useRef(false);
  useEffect(() => {
    still.current = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  }, []);
  useEffect(() => {
    if (!playing) return;
    if (at >= order.length) {
      const t = setTimeout(() => setPlaying(false), 0);
      return () => clearTimeout(t);
    }
    const t = setTimeout(() => setAt((x) => x + 1), order[at].slow ? SLOW : QUICK);
    return () => clearTimeout(t);
  }, [playing, at, order]);
  const done = at >= order.length;
  const start = () => {
    if (playing) return setPlaying(false);
    if (still.current) return setAt(order.length);
    if (done) setAt(0);
    setPlaying(true);
  };
  const counts: Record<Fate, number> = { same: 0, changed: 0, visit: 0, aside: 0 };
  const seen: Record<Fate, StoryCode[]> = { same: [], changed: [], visit: [], aside: [] };
  for (let i = 0; i < at; i++) {
    counts[order[i].c.fate] += order[i].c.n;
    seen[laneOf(order[i].c.fate)].push(order[i].c);
  }
  const crossed = counts.same + counts.changed + counts.visit + counts.aside;
  // At rest one telling example stands there: a code that changed, else one kept aside.
  const now = !done || playing ? (order[Math.max(0, at - 1)]?.c ?? null) : (order.find((x) => x.slow && x.c.fate === "changed" && x.c.decision) ?? order.find((x) => x.slow) ?? order[0]).c;
  return (
    <>
      <div className="us-play">
        <button type="button" onClick={start} aria-label={playing ? "Pause" : "Play"} data-testid="us-play">
          {playing ? "❚❚" : "▶"}
        </button>
        <span className="us-progress" aria-hidden="true">
          <i style={{ width: `${(100 * crossed) / total}%` }} />
        </span>
        <span data-testid="us-crossed">
          <strong>{n(crossed)}</strong> of {plural(total, "record")}
          {done && !playing && <span className="muted"> · press play to watch them cross</span>}
        </span>
      </div>
      {!embed && (
        <div className={`us-cross ${now ? `us-now-${now.fate}` : ""}`} aria-hidden={!now}>
          {now ? (
            <>
              <div className="us-from" key={`a${now.key}`}>
                <small>
                  {labelOf(story, now.file)} · {now.latest.day}
                </small>
                <span>
                  <code>{now.code}</code> {now.raw}
                </span>
              </div>
              <span className="us-arrow" key={`b${now.key}`} />
              <div className="us-to" key={`c${now.key}`}>
                {now.to ? (
                  <>
                    <small>
                      <code>{now.to.table}</code>
                    </small>
                    <span>
                      <code>{now.to.code}</code> {now.to.name}
                    </span>
                  </>
                ) : (
                  <>
                    <small>no match</small>
                    <span>Kept aside for a person</span>
                  </>
                )}
              </div>
            </>
          ) : (
            <p>Press play.</p>
          )}
        </div>
      )}
      <Lanes story={story} counts={counts} seen={seen} embed={embed} playing={playing} />
    </>
  );
}

function Lanes({ story, counts, seen, embed = false, playing = false }: { story: RawStory; counts: Record<Fate, number>; seen: Record<Fate, StoryCode[]> | null; embed?: boolean; playing?: boolean }) {
  // While it plays, the newest arrival stands on top; at rest, the ones worth talking about.
  const list = (f: Fate) => {
    if (!seen) return story.allCodes.filter((c) => laneOf(c.fate) === f).slice(0, 5).map((c) => ({ key: `${c.file}|${c.code}|${c.fate}|${c.to?.id ?? ""}`, name: c.name, to: c.to, n: c.n, fate: c.fate }));
    const xs = playing ? [...seen[f]].reverse() : [...seen[f]].sort((a, b) => Number(!!b.decision) - Number(!!a.decision) || Number(["conditions", "medications"].includes(b.file)) - Number(["conditions", "medications"].includes(a.file)) || b.n - a.n);
    return xs.slice(0, embed ? 6 : 5).map((c) => ({ key: c.key, name: c.name, to: c.to, n: c.n, fate: c.fate }));
  };
  return (
    <div className="us-lanes">
      {LANES.map((f) => (
        <section key={f} className={`us-lane us-lane-${f}`} data-testid={`us-lane-${f}`}>
          <header title={FATE_HINT[f]}>
            <strong>{n(counts[f] + (f === "same" ? counts.visit : 0))}</strong> {f === "aside" ? "kept aside for a person" : f === "changed" ? "got a new standard code" : "kept their code or kind of visit"}
          </header>
          <ul>
            {list(f).map((c) => (
              <li key={c.key}>
                <span>{c.name}</span>
                {f === "changed" && c.to && (
                  <em>
                    → {c.to.name} ({c.to.vocabulary} {c.to.code})
                  </em>
                )}
                <b>{n(c.n)}×</b>
              </li>
            ))}
            {counts[f] === 0 && <li className="muted">None yet</li>}
          </ul>
        </section>
      ))}
    </div>
  );
}

type Row = { key: string; file: StoryCode["file"]; code: string; name: string; fate: Fate; n: number; people?: number; to?: AllCode["to"] };
function CodeTable({ story, all }: { story: RawStory; all: boolean }) {
  const [find, setFind] = useState("");
  const [fate, setFate] = useState<Fate | "any">("any");
  const source: Row[] = useMemo(() => {
    const rows: Row[] = all ? story.allCodes.map((c) => ({ ...c, key: `${c.file}|${c.code}|${c.fate}|${c.to?.id ?? ""}` })) : story.codes;
    const order: Fate[] = ["changed", "aside", "visit", "same"];
    return [...rows].sort((a, b) => order.indexOf(a.fate) - order.indexOf(b.fate) || b.n - a.n);
  }, [story, all]);
  const w = find.trim().toLowerCase();
  const hit = source.filter((c) => (fate === "any" || c.fate === fate) && (!w || `${c.code} ${c.name} ${c.to?.code ?? ""} ${c.to?.name ?? ""} ${labelOf(story, c.file)}`.toLowerCase().includes(w)));
  const { rows, more } = useShowAll(hit, 10, "codes");
  const fates = (["any", "changed", "aside", "same", ...(source.some((c) => c.fate === "visit") ? ["visit" as const] : [])] as const).map((id) => ({ id, name: id === "any" ? "All" : FATE_LABEL[id] }));
  return (
    <section className="us-codes">
      <div className="us-codes-head">
        <h3 className="uf-h3">Every code{all ? " that changed or found no match, and the 60 most frequent others" : ""}</h3>
        <Choice value={fate} options={fates} onPick={setFate} label="Which codes" />
        <input type="search" value={find} onChange={(e) => setFind(e.target.value)} placeholder="Find a code or name" aria-label="Find a code or name" data-testid="us-find" />
      </div>
      <table className="ev-table us-code-table" data-testid="us-codes">
        <thead>
          <tr>
            <th scope="col">File</th>
            <th scope="col">Raw code</th>
            <th scope="col">Standard code in OMOP</th>
            <th scope="col">Records</th>
            <th scope="col">Result</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((c) => (
            <tr key={c.key}>
              <td>{labelOf(story, c.file)}</td>
              <td>
                <code>{c.code}</code> {c.name}
              </td>
              <td>
                {c.to ? (
                  <>
                    {c.to.vocabulary} <code>{c.to.code}</code> {c.to.name}
                  </>
                ) : (
                  <span className="muted">No match found</span>
                )}
              </td>
              <td>
                {n(c.n)}
                {c.people !== undefined && <span className="muted"> · {plural(c.people, "person", "people")}</span>}
              </td>
              <td>
                <FateTag fate={c.fate} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {!hit.length && <p className="small muted">No code fits.</p>}
      {more}
    </section>
  );
}
