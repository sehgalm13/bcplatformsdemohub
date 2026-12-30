"use client";

import { useState } from "react";
import { useShowAll } from "@/components/ShowAll";
import type { Answer } from "@/lib/raw-quality-model";
import type { RawStory, StoryCode } from "@/lib/raw-story-model";
import { dayText } from "@/lib/raw-story-model";
import { FateTag, labelOf, n, plural } from "./parts";

/** Answers by decision (yes, no) and by quality check (aside, ask, keep). */
export type Decided = Record<string, "yes" | "no" | Answer | undefined>;

/** Step 6: what a person decides, and any record followed from its raw line to OMOP. */
export function ReviewStep({ story, decided, decide, embed, csv }: { story: RawStory; decided: Decided; decide: (d: Decided) => void; embed: boolean; csv: string }) {
  const open = story.decisions.filter((d) => !decided[d.id]);
  if (embed)
    return (
      <ul className="us-decisions us-decisions-slide" data-testid="us-decisions">
        {story.decisions.slice(0, 6).map((d) => (
          <li key={d.id} className="us-yes">
            <strong>{d.title}</strong>
            <span className="us-dec-n">
              {plural(d.n, d.unit.replace(/s$/, ""), d.unit)} of {plural(d.people, "person", "people")}
            </span>
            <span>{d.why}</span>
          </li>
        ))}
      </ul>
    );
  return (
    <div className="us-review">
      <div>
        <div className="us-codes-head">
          <h3 className="uf-h3">Your decisions</h3>
          {open.length > 1 && (
            <button type="button" className="secondary" onClick={() => decide({ ...decided, ...Object.fromEntries(open.map((d) => [d.id, "yes" as const])) })} data-testid="us-approve-all">
              Approve {open.length < story.decisions.length ? `the other ${open.length}` : `all ${open.length}`}
            </button>
          )}
          {open.length < story.decisions.length && (
            <button type="button" className="secondary" onClick={() => decide({ ...decided, ...Object.fromEntries(story.decisions.map((d) => [d.id, undefined])) })} data-testid="us-reset">
              Start again
            </button>
          )}
        </div>
        <ul className="us-decisions" data-testid="us-decisions">
          {story.decisions.map((d) => {
            const v = decided[d.id];
            return (
              <li key={d.id} className={v ? `us-${v}` : ""} data-testid={`us-decision-${d.id}`}>
                <strong>{d.title}</strong>
                <span className="us-dec-n">
                  {plural(d.n, d.unit.replace(/s$/, ""), d.unit)} of {plural(d.people, "person", "people")}
                  {d.mine > 0 && <span className="muted"> · {n(d.mine)} of this patient</span>}
                </span>
                <span>{d.why}</span>
                <ul className="us-examples">
                  {d.examples.slice(0, 2).map((e) => (
                    <li key={e.raw}>
                      <span>{e.raw}</span> <span className="muted">→ {e.to}</span>
                    </li>
                  ))}
                </ul>
                {v ? (
                  <p className="us-done">
                    <span>{v === "yes" ? `✓ Approved. ${d.approve}` : "Kept aside. Nothing changes, and it stays on the list."}</span>
                    <button type="button" className="secondary" onClick={() => decide({ ...decided, [d.id]: undefined })}>
                      Undo
                    </button>
                  </p>
                ) : (
                  <p className="us-dec-buttons">
                    <button type="button" onClick={() => decide({ ...decided, [d.id]: "yes" })} data-testid={`us-approve-${d.id}`}>
                      Approve
                    </button>
                    <button type="button" className="secondary" onClick={() => decide({ ...decided, [d.id]: "no" })}>
                      Keep aside
                    </button>
                  </p>
                )}
              </li>
            );
          })}
        </ul>
        <p className="small muted">Decisions are made in this demo only and are not saved. A record loaded this way keeps its original code; its standard code would still have to be confirmed.</p>
      </div>
      <Trails story={story} decided={decided} csv={csv} />
    </div>
  );
}

function Trails({ story, decided, csv }: { story: RawStory; decided: Decided; csv: string }) {
  const [find, setFind] = useState("");
  const w = find.trim().toLowerCase();
  const list = [...story.codes].filter((c) => !w || `${c.name} ${c.code} ${c.to?.name ?? ""} ${c.to?.code ?? ""} ${labelOf(story, c.file)}`.toLowerCase().includes(w)).sort((a, b) => weight(b) - weight(a) || b.latest.day.localeCompare(a.latest.day));
  const { rows, more } = useShowAll(list, 12, "kinds of record");
  return (
    <div>
      <div className="us-codes-head">
        <h3 className="uf-h3">Follow a record from its raw line to OMOP</h3>
        <a className="us-csv" href={csv} download data-testid="us-csv">
          Every record of this patient (CSV)
        </a>
      </div>
      <input type="search" className="us-find" value={find} onChange={(e) => setFind(e.target.value)} placeholder="Find a medicine, test, diagnosis or code" aria-label="Find a record" data-testid="us-find-record" />
      <div className="us-trails" data-testid="us-trails">
        {rows.map((c) => (
          <Trail key={c.key} c={c} story={story} decided={decided} />
        ))}
        {!list.length && <p className="small muted">No record fits.</p>}
      </div>
      {more}
    </div>
  );
}
const weight = (c: StoryCode) => (c.fate === "changed" ? 4 : 0) + (c.decision ? 3 : 0) + (c.fate === "aside" ? 1 : 0) + (["conditions", "medications"].includes(c.file) ? 1.5 : 0);

function Trail({ c, story, decided }: { c: StoryCode; story: RawStory; decided: Decided }) {
  const d = story.decisions.find((x) => x.id === c.decision);
  const v = d && decided[d.id];
  const l = c.latest;
  return (
    <details className="us-trail">
      <summary>
        <span>
          {c.name}
          {l.value && <b> {l.value}</b>}
        </span>
        <small className="muted">
          {dayText(l.day)}
          {c.n > 1 && ` · latest of ${n(c.n)}`}
        </small>
        {v === "yes" && c.fate === "aside" ? <span className="us-tag us-same">Approved</span> : <FateTag fate={c.fate} />}
      </summary>
      <ol>
        <li>
          <strong>Raw line</strong> in <code>{c.file}.csv</code>
          <code className="us-line">{l.cells.join(",").replace(/,+$/, "")}</code>
        </li>
        {(l.visit || l.reason) && (
          <li>
            <strong>Linked</strong> {l.visit && <>to the visit: {l.visit}</>}
            {l.reason && (
              <>
                {l.visit && "; "}given or done for {l.reason.charAt(0).toLowerCase() + l.reason.slice(1)}
              </>
            )}
          </li>
        )}
        <li>
          <strong>Code looked up</strong>{" "}
          {c.to ? (
            c.fate === "visit" ? (
              <>a visit has no code in OMOP, only its kind: {c.to.name}</>
            ) : c.fate === "changed" ? (
              <>
                <code>{c.code}</code> has another standard code: {c.to.vocabulary} <code>{c.to.code}</code> {c.to.name}
              </>
            ) : (
              <>
                {c.to.vocabulary} <code>{c.to.code}</code> is a standard code and is kept: {c.to.name}
              </>
            )
          ) : (
            c.file === "encounters" ? <>this kind of visit found no match in this conversion</> : (
            <>
              <code>{c.code}</code> found no match in this conversion
            </>
            )
          )}
        </li>
        {l.same !== undefined && (
          <li>
            <strong>Value compared</strong> {l.same ? "the same in OMOP as in the raw line" : "differs from the raw line"}
          </li>
        )}
        {d && (
          <li>
            <strong>Person asked</strong> {d.title}: {v === "yes" ? `approved. ${d.approve}` : v === "no" ? "kept aside" : "waiting for your decision"}
          </li>
        )}
        <li>
          <strong>In OMOP</strong>{" "}
          {c.to ? (
            <>
              table <code>{c.to.table}</code>, concept {c.to.id}, {dayText(l.day)}
              {l.shared && ", as one with another visit of that day or stay"}
            </>
          ) : v === "yes" ? (
            <>would be loaded with its original code {c.code}; its standard code is still to be confirmed</>
          ) : (
            "no record"
          )}
        </li>
      </ol>
    </details>
  );
}
