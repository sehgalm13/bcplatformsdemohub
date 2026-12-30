"use client";

import { useState, type ReactNode } from "react";
import type { RawStory } from "@/lib/raw-story-model";
import { Choice, FATE_HINT, FATE_LABEL, FateBar, n, plural } from "./parts";

/** Step 5: every record counted again, and what the comparison found. */
export function AccountStep({ story, embed, checks }: { story: RawStory; embed: boolean; checks?: ReactNode }) {
  const [who, setWho] = useState<"all" | "one">("all");
  const s = who === "all" ? story.all : story.mine;
  const t = s.total;
  const loaded = t.fates.same + t.fates.changed + t.fates.visit;
  const open = who === "all" ? story.unexplained.all : story.unexplained.mine;
  return (
    <div data-testid="us-account">
      {!embed && (
        <p className="us-top">
          <Choice value={who} onPick={setWho} label="Whose records" testId="us-account-who" options={[{ id: "all", name: `All ${n(story.patients)} patients` }, { id: "one", name: "This patient" }]} />
        </p>
      )}
      <div className="us-tiles">
        <Tile n={loaded} text="are in OMOP" of={`of ${n(t.rows)} raw records`} tone="same" />
        <Tile n={t.fates.aside} text="kept aside" of="no match in this conversion" tone="aside" />
        <Tile n={t.left} text="left out on purpose" of="social questions, not needed" tone="left" />
        <Tile n={open} text="unexplained" of="OMOP records without a raw record" tone="zero" testId="us-unexplained" />
      </div>
      <FateBar fates={t.fates} left={t.left} rows={t.rows} />
      <p className="us-legend">
        {(["same", "changed", "visit", "aside", "left"] as const).map((f) => (
          <span key={f} title={FATE_HINT[f]}>
            <i className={`us-dot us-${f}`} /> {FATE_LABEL[f]} {n(f === "left" ? t.left : t.fates[f])}
          </span>
        ))}
      </p>
      <div className="us-two">
        <div>
          <h3 className="uf-h3">File by file</h3>
          <table className="ev-table us-byfile" data-testid="us-byfile">
            <thead>
              <tr>
                <th scope="col">File</th>
                <th scope="col">Raw records</th>
                <th scope="col">In OMOP</th>
                <th scope="col">Kept aside</th>
                <th scope="col">Left out</th>
                {!embed && <th scope="col" aria-label="Share" />}
              </tr>
            </thead>
            <tbody>
              {s.files.map((f) => (
                <tr key={f.file}>
                  <th scope="row">{f.label}</th>
                  <td>{n(f.rows)}</td>
                  <td>{n(f.fates.same + f.fates.changed + f.fates.visit)}</td>
                  <td className={f.fates.aside ? "us-hot" : ""}>{n(f.fates.aside)}</td>
                  <td>{n(f.left)}</td>
                  {!embed && <td>{f.rows > 0 && <FateBar fates={f.fates} left={f.left} rows={f.rows} />}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div>
          <h3 className="uf-h3">What the comparison found</h3>
          <ul className="us-findings" data-testid="us-findings">
            {story.findings.slice(0, embed ? 3 : 9).map((f) => (
              <li key={f.id}>
                <strong>{f.title}</strong>
                <span>{f.text}</span>
                {f.parts && (
                  <span className="us-parts">
                    {f.parts.map(([u, k]) => (
                      <span key={u}>
                        <code>{u}</code> {n(k)}
                      </span>
                    ))}
                  </span>
                )}
              </li>
            ))}
          </ul>
        </div>
      </div>
      {!embed && <Aside story={story} all={who === "all"} />}
      {!embed && checks}
    </div>
  );
}

const Tile = ({ n: k, text, of, tone, testId }: { n: number; text: string; of: string; tone: string; testId?: string }) => (
  <div className={`us-tile us-tile-${tone}`} data-testid={testId}>
    <strong>{n(k)}</strong>
    <span>{text}</span>
    <small>{of}</small>
  </div>
);

/** What found no match, file by file, each code with its number. */
function Aside({ story, all }: { story: RawStory; all: boolean }) {
  const files = (all ? story.all : story.mine).files.filter((f) => f.fates.aside).sort((a, b) => b.fates.aside - a.fates.aside);
  const codes = all ? story.allCodes : story.codes;
  if (!files.length) return null;
  return (
    <section>
      <h3 className="uf-h3">What found no match</h3>
      <div className="us-aside" data-testid="us-aside">
        {files.map((f) => {
          const own = codes.filter((c) => c.file === f.file && c.fate === "aside").sort((a, b) => b.n - a.n);
          return (
            <details key={f.file}>
              <summary>
                <strong>{f.label}</strong> <b>{n(f.fates.aside)}</b>
                <span className="muted">
                  {own.slice(0, 2).map((c) => c.name).join(" · ")}
                  {own.length > 2 ? " …" : ""}
                </span>
              </summary>
              <ul>
                {own.map((c) => (
                  <li key={c.code}>
                    <code>{c.code}</code> {c.name} <b>{n(c.n)}</b>
                    {"people" in c && <span className="muted"> · {plural(c.people, "person", "people")}</span>}
                  </li>
                ))}
              </ul>
            </details>
          );
        })}
      </div>
    </section>
  );
}
