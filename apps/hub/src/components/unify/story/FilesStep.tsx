"use client";

import { Fragment, useState } from "react";
import { useShowAll } from "@/components/ShowAll";
import type { RawStory, StoryFile } from "@/lib/raw-story-model";
import { n, plural } from "./parts";

/** What a column holds, for its colour. */
const kindOf = (c: string) => (/^(START|STOP|DATE)$/.test(c) ? "date" : /CODE$|^REACTION/.test(c) ? "code" : c === "UNITS" ? "unit" : c === "SYSTEM" ? "system" : /^(VALUE|SEVERITY)/.test(c) ? "value" : "");

/** Step 1: this patient's lines of each file, as written. */
export function FilesStep({ story, embed }: { story: RawStory; embed: boolean }) {
  const [file, setFile] = useState(story.files.find((f) => f.file === "observations" && f.rows)?.file ?? story.files.find((f) => f.rows)!.file);
  const f = story.files.find((x) => x.file === file)!;
  return (
    <div className="us-files" data-testid="us-files">
      <ul className="us-filelist" aria-label="Raw files">
        {story.files.map((x) => (
          <li key={x.file}>
            <button type="button" aria-pressed={x.file === file} onClick={() => setFile(x.file)} data-testid={`us-file-${x.file}`}>
              <span>
                <code>{x.file}.csv</code>
                <small>{x.label}</small>
              </span>
              <b>{n(x.rows)}</b>
            </button>
          </li>
        ))}
      </ul>
      <OneFile key={f.file} f={f} embed={embed} />
    </div>
  );
}

function OneFile({ f, embed }: { f: StoryFile; embed: boolean }) {
  const { rows, more } = useShowAll(f.lines, embed ? 5 : 9, "lines listed");
  const shown = embed ? rows.slice(0, 5) : rows;
  return (
    <div className="us-file">
      <p className="us-file-n">
        <strong>{plural(f.rows, "line")} of this patient</strong>, {n(f.all)} of all patients
        {f.left > 0 && <span className="muted"> · {plural(f.left, "more line")} with social answers left out</span>}
      </p>
      {f.lines.length ? (
        <pre className="us-raw" data-testid="us-raw" tabIndex={0} aria-label={`Lines of ${f.file}.csv`}>
          <span className="us-raw-head">{f.columns.join(",")}</span>
          {shown.map((l, i) => (
            <span key={i}>
              {l.map((c, k) => (
                <Fragment key={k}>
                  {k > 0 && ","}
                  {c && (kindOf(f.columns[k]) ? <i className={`us-c-${/^unknown$/i.test(c) ? "odd" : kindOf(f.columns[k])}`}>{c}</i> : c)}
                </Fragment>
              ))}
            </span>
          ))}
        </pre>
      ) : (
        <p className="us-none">This patient has no line in this file.</p>
      )}
      {!embed && more}
      {!embed && f.rows > f.lines.length && <p className="small muted us-note">The latest {f.lines.length} of {n(f.rows)} lines. “…” stands for identifiers, which are not shown.</p>}
      {f.notices.length > 0 && (
        <div className="us-notice">
          <strong>What to notice</strong>
          <ul>
            {f.notices.map((x) => (
              <li key={x}>{x}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
