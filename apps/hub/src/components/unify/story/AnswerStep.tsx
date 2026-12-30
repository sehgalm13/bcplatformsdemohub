"use client";

import type { ReactNode } from "react";
import type { RawStory } from "@/lib/raw-story-model";
import type { Decided } from "./ReviewStep";
import { n, plural, type Part } from "./parts";

/** Step 7: the same questions before and after the decisions. In a slide the decisions are taken as approved. */
export function AnswerStep({ story, decided, goReview, embed, use }: { story: RawStory; decided: Decided; goReview: (part: Part) => void; embed: boolean; use?: ReactNode }) {
  const quality = story.quality?.counted?.questions ?? [];
  const toDecide = story.questions.filter((q) => q.decision && !decided[q.decision]).length;
  const toCheck = quality.filter((q) => !decided[q.check]).length;
  const waiting = toDecide + toCheck;
  return (
    <div data-testid="us-answers">
      <table className="us-answers">
        <thead>
          <tr>
            <th scope="col">Asked of all {plural(story.patients, "patient")}</th>
            <th scope="col">After the first conversion</th>
            <th scope="col">After your decisions</th>
          </tr>
        </thead>
        <tbody>
          {story.questions.slice(0, embed ? 5 : 20).map((q) => {
            const v = embed || !q.decision ? "yes" : decided[q.decision];
            const moved = q.after !== q.before;
            return (
              <tr key={q.id} data-testid={`us-q-${q.id}`}>
                <th scope="row">
                  {q.question}
                  <small>{q.why}</small>
                </th>
                <td className={moved ? "us-wrong" : "us-right"}>{n(q.before)}</td>
                <td className={v === "yes" ? "us-right" : "us-open"}>
                  {v === "yes" ? (
                    <span key="yes" className={moved ? "us-pop" : ""}>
                      {n(q.after)}
                    </span>
                  ) : v === "no" ? (
                    <>
                      {n(q.before)}
                      <small>kept aside</small>
                    </>
                  ) : (
                    <small>waiting for your decision</small>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
        {!embed && quality.length > 0 && (
          <tbody data-testid="us-answers-quality">
            <tr className="us-answers-head">
              <th scope="rowgroup" colSpan={3}>
                And where the raw data itself was in doubt
              </th>
            </tr>
            {quality.map((q) => {
              const v = decided[q.check];
              return (
                <tr key={q.id} data-testid={`us-q-${q.id}`}>
                  <th scope="row">
                    {q.question}
                    <small>{q.why}</small>
                  </th>
                  <td className="us-wrong">
                    {q.before}
                    <small>{plural(q.peopleBefore, "person", "people")}</small>
                  </td>
                  <td className={v === "aside" ? "us-right" : "us-open"}>
                    {v === "aside" ? (
                      <span key="aside" className="us-pop">
                        {q.after}
                        <small>{plural(q.peopleAfter, "person", "people")}</small>
                      </span>
                    ) : v ? (
                      <>
                        {q.before}
                        <small>{v === "ask" ? "the hospital is asked" : "kept as it is"}</small>
                      </>
                    ) : (
                      <small>waiting for your decision</small>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        )}
      </table>
      {!embed && waiting > 0 && (
        <p className="uf-wait" data-testid="us-waiting">
          {plural(waiting, "answer")} {waiting === 1 ? "waits" : "wait"} for a decision.
          <button type="button" className="secondary" onClick={() => goReview(toDecide ? "records" : "quality")}>
            Go to your decisions
          </button>
        </p>
      )}
      {!embed && use}
    </div>
  );
}
