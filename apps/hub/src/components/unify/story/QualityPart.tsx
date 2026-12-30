"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { AutoRefresh } from "@/components/feasibility/AutoRefresh";
import { useShowAll } from "@/components/ShowAll";
import type { Answer, FlagExample, QualityIssue, QualityView } from "@/lib/raw-quality-model";
import { dayText } from "@/lib/raw-story-model";
import type { Decided } from "./ReviewStep";
import { n, plural } from "./parts";

const KIND: Record<QualityIssue["kind"], string> = { range: "Value out of range", sex: "Facts that disagree", without: "Facts that disagree", age: "Unlikely for the age", twice: "Written twice", unit: "Mixed units", time: "Dates that cannot be" };
const Kind = ({ kind }: { kind: QualityIssue["kind"] }) => <span className={`us-tag us-kind us-kind-${kind}`}>{KIND[kind]}</span>;
const count = (i: QualityIssue) => (i.unit === "people" ? plural(i.n, "person", "people") : `${plural(i.n, i.unit === "diagnoses" ? "diagnosis" : i.unit.replace(/s$/, ""), i.unit)} of ${plural(i.people.length, "person", "people")}`);
const explained = ({ explained: e, people }: QualityIssue) =>
  `${people.length === 1 ? "This person also has" : e!.n === people.length ? `All ${n(people.length)} also have` : `${n(e!.n)} of the ${n(people.length)} also ${e!.n === 1 ? "has" : "have"}`} ${e!.by}, which can explain it.`;
const hrefOf = (key: string) => `/unify?patient=${key}&stage=validate&part=quality`;

export const QualityPending = () => (
  <div className="us-none" data-testid="us-quality-pending">
    <AutoRefresh />
    The checks are going through every record of every patient. This takes about a minute and is done once.
  </div>
);

/** Step 5, second part: what the checks flagged, each with the raw lines behind it. */
export function QualityPart({ view, embed, checks }: { view: QualityView; embed: boolean; checks?: ReactNode }) {
  const c = view.counted;
  if (!c) return embed ? <p className="us-none">The checks are still going through the records.</p> : <QualityPending />;
  if (embed)
    return (
      <ul className="us-q-slide" data-testid="us-quality">
        {c.issues.slice(0, 8).map((i) => (
          <li key={i.id}>
            <Kind kind={i.kind} />
            <strong>{i.title}</strong>
            <b>{count(i)}</b>
          </li>
        ))}
        {c.issues.length > 8 && <li className="us-q-more">and {plural(c.issues.length - 8, "more issue")} in the hub</li>}
      </ul>
    );
  return (
    <div data-testid="us-quality">
      <div className="us-tiles">
        <div className="us-tile us-tile-left">
          <strong>{n(c.records)}</strong>
          <span>records checked</span>
          <small>of {plural(c.patients, "patient")}</small>
        </div>
        <div className="us-tile us-tile-aside">
          <strong>{n(c.issues.length)}</strong>
          <span>issues to look at</span>
          <small>{plural(c.flagged, "record")} flagged</small>
        </div>
        <div className="us-tile us-tile-aside">
          <strong>{n(c.people)}</strong>
          <span>people concerned</span>
          <small>by at least one issue</small>
        </div>
        <div className="us-tile us-tile-zero">
          <strong>0</strong>
          <span>changed or deleted</span>
          <small>a person decides in the next step</small>
        </div>
      </div>
      <div className="us-issues">
        {c.issues.map((i) => (
          <Issue key={i.id} i={i} />
        ))}
      </div>
      {c.clean.length > 0 && (
        <p className="us-clean" data-testid="us-clean">
          <strong>Also checked, nothing found:</strong> {c.clean.map((x) => x.charAt(0).toLowerCase() + x.slice(1)).join(" · ")}
        </p>
      )}
      <p className="small muted" data-testid="us-quality-about">
        {view.about}
      </p>
      {checks}
    </div>
  );
}

function Issue({ i }: { i: QualityIssue }) {
  const { rows, more } = useShowAll(i.people, 12, "people");
  return (
    <details className="us-issue" data-testid={`us-issue-${i.id}`}>
      <summary>
        <Kind kind={i.kind} />
        <strong>{i.title}</strong>
        {i.mine > 0 && <span className="us-tag us-mine">This patient too</span>}
        <b>{count(i)}</b>
      </summary>
      <p>{i.why}</p>
      {i.explained && i.explained.n > 0 && (
        <p className="us-explained" data-testid={`us-explained-${i.id}`}>
          {explained(i)}
        </p>
      )}
      {i.parts.length > 0 && (
        <p className="us-parts">
          {i.parts.map(([u, k]) => (
            <span key={u}>
              <code>{u}</code> {n(k)} results
            </span>
          ))}
        </p>
      )}
      {i.examples.length > 0 && (
        <div className="us-flags">
          <h4>{i.examples.length < i.people.length ? `The raw lines behind it, of ${i.examples.length} people${i.kind === "range" ? " with the most extreme values" : ""}` : "The raw lines behind it"}</h4>
          <ul>
            {i.examples.map((x) => (
              <li key={x.no}>
                <span>
                  {x.key ? <Link href={hrefOf(x.key)}>{x.who}</Link> : x.who}
                  <span className="muted">
                    {" "}
                    · {x.name}
                    {x.value && <b> {x.value}</b>}
                    {x.age !== undefined && <b> {x.age ? `at the age of ${x.age}` : "in the year of birth"}</b>} · {dayText(x.day)}
                  </span>
                </span>
                <Raw x={x} />
              </li>
            ))}
          </ul>
        </div>
      )}
      <h4>{i.people.length === 1 ? "The person" : `All ${n(i.people.length)} people`}</h4>
      <p className="us-people">
        {rows.map((p) => (
          <span key={p.no}>
            {p.key ? <Link href={hrefOf(p.key)}>{p.who}</Link> : p.who}
            {p.n > 1 && <small> {n(p.n)}</small>}
          </span>
        ))}
      </p>
      {more}
    </details>
  );
}
const Raw = ({ x }: { x: FlagExample }) => (
  <code className="us-line">
    <span className="us-line-file">{x.file}.csv</span> {x.line}
  </code>
);

const ANSWERS: { id: Answer; name: string; done: (i: QualityIssue) => string }[] = [
  { id: "aside", name: "Set aside", done: (i) => `Set aside. ${i.aside}` },
  { id: "ask", name: "Ask the hospital", done: () => "On the list of questions for the hospital. Until the answer is there, the records stay marked and nothing changes." },
  { id: "keep", name: "Keep", done: () => "Kept as they are. The mark stays, so that others see it was looked at." },
];
const suggested = (i: QualityIssue) => ANSWERS.find((a) => a.id === i.suggest)!;

/** Step 6, second part: a person's answer to every issue. */
export function QualityReview({ view, decided, decide, embed }: { view: QualityView; decided: Decided; decide: (d: Decided) => void; embed: boolean }) {
  if (!view.counted) return embed ? null : <QualityPending />;
  const list = view.counted.issues.filter((i) => i.suggest);
  const open = list.filter((i) => !decided[i.id]);
  const elsewhere = view.counted.issues.filter((i) => i.decision);
  return (
    <div data-testid="us-quality-review">
      <div className="us-codes-head">
        <h3 className="uf-h3">What should happen with the flagged records?</h3>
        {!embed && open.length > 0 && (
          <button type="button" className="secondary" onClick={() => decide({ ...decided, ...Object.fromEntries(open.map((i) => [i.id, i.suggest!])) })} data-testid="us-suggested">
            Take the suggested {open.length === 1 ? "answer" : "answers"}
          </button>
        )}
        {!embed && open.length < list.length && (
          <button type="button" className="secondary" onClick={() => decide({ ...decided, ...Object.fromEntries(list.map((i) => [i.id, undefined])) })}>
            Start again
          </button>
        )}
      </div>
      <ul className="us-decisions us-q-cards">
        {list.map((i) => {
          const v = ANSWERS.find((a) => a.id === decided[i.id]);
          return (
            <li key={i.id} className={v ? (v.id === "aside" ? "us-yes" : v.id === "keep" ? "us-no" : "us-ask") : ""} data-testid={`us-quality-${i.id}`}>
              <strong>{i.title}</strong>
              <span className="us-dec-n">
                {count(i)}
                {i.mine > 0 && <span className="muted"> · {n(i.mine)} of this patient</span>}
              </span>
              <span>
                {i.why}
                {i.explained && i.explained.n > 0 && ` ${explained(i)}`}
              </span>
              {v ? (
                <p className="us-done">
                  <span>
                    {v.id === "aside" ? "✓ " : ""}
                    {v.done(i)}
                  </span>
                  <button type="button" className="secondary" onClick={() => decide({ ...decided, [i.id]: undefined })}>
                    Undo
                  </button>
                </p>
              ) : (
                !embed && (
                  <p className="us-dec-buttons">
                    {[suggested(i), ...ANSWERS.filter((a) => a.id !== i.suggest)].map((a, k) => (
                      <button key={a.id} type="button" className={k ? "secondary" : ""} title={k ? undefined : "The suggested answer"} onClick={() => decide({ ...decided, [i.id]: a.id })} data-testid={`us-${a.id}-${i.id}`}>
                        {a.name}
                      </button>
                    ))}
                  </p>
                )
              )}
            </li>
          );
        })}
      </ul>
      {!embed && (
        <p className="small muted">
          The first button of each is only a suggestion. Decisions are made in this demo only and are not saved.
          {elsewhere.length > 0 && ` “${elsewhere.map((i) => i.title).join("”, “")}” is decided among the conversion's decisions.`}
        </p>
      )}
    </div>
  );
}
