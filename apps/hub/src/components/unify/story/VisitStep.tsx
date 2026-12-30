"use client";

import { useState } from "react";
import { dayText, type RawStory } from "@/lib/raw-story-model";
import { n, plural } from "./parts";

/** Step 3: one visit put together again from the files. */
export function VisitStep({ story, embed }: { story: RawStory; embed: boolean }) {
  const [id, setId] = useState(story.visit);
  const v = story.visits.find((x) => x.id === id) ?? story.visits[0];
  if (!v) return <p className="us-none">None of this patient&apos;s records belongs to a visit.</p>;
  const files = embed ? [...v.files].sort((a, b) => rank(a.file) - rank(b.file)).slice(0, 4) : v.files;
  return (
    <div data-testid="us-visit">
      {!embed && (
        <label className="us-pick">
          Visit:{" "}
          <select value={v.id} onChange={(e) => setId(Number(e.target.value))} data-testid="us-visit-pick">
            {story.visits.map((x) => (
              <option key={x.id} value={x.id}>
                {dayText(x.day)} · {x.kind} · {plural(x.files.length + 1, "file")}
              </option>
            ))}
          </select>
        </label>
      )}
      <div className="us-hub">
        <span className="us-hub-date">{dayText(v.day)}</span>
        <strong>{v.kind}</strong>
        <span>{v.name}</span>
        {v.reason && <span>for {v.reason.charAt(0).toLowerCase() + v.reason.slice(1)}</span>}
        <span className="us-hub-n">put together from {plural(v.files.length + 1, "file")}</span>
      </div>
      <div className="us-spokes" key={v.id}>
        {files.map((f) => (
          <article key={f.file} className={`us-spoke us-spoke-${f.file}`}>
            <header>
              <strong>{f.label}</strong> <code>{f.file}.csv</code>
            </header>
            <ul>
              {f.rows.slice(0, embed ? 4 : 7).map((r, i) => (
                <li key={i}>
                  <span>
                    {r.name}
                    {r.reason && <em>for {r.reason.charAt(0).toLowerCase() + r.reason.slice(1)}</em>}
                  </span>
                  {r.value && <b>{r.value}</b>}
                </li>
              ))}
            </ul>
            {f.total > Math.min(f.rows.length, embed ? 4 : 7) && <p className="small muted">{n(f.total)} records in all</p>}
          </article>
        ))}
      </div>
      {v.otherDay && (
        <p className="us-odd small">
          In the raw files this visit began on {dayText(v.day)}, but its {v.otherDay.label} are dated {dayText(v.otherDay.day)}. Only the visit&apos;s number shows that they belong together.
        </p>
      )}
    </div>
  );
}
const ORDER = ["conditions", "medications", "observations", "immunizations", "procedures"];
const rank = (f: string) => (ORDER.includes(f) ? ORDER.indexOf(f) : 9);
