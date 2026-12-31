import Link from "next/link";
import { AutoRefresh } from "@/components/feasibility/AutoRefresh";
import { BusyButton } from "@/components/feasibility/BusyButton";
import { SchematicTable, StudyFlow, StudyTimeline } from "@/components/feasibility/StudySchematic";
import { Info } from "@/components/sites/Info";
import type { LoadedStudy } from "@/lib/feasibility";
import { whereLabel } from "@/lib/protocol-layout";
import { summaryItems, summaryOf } from "@/lib/study-summary";
import { ROLE_LABEL, TOPIC_LABEL, buildSchematic, itemsKey } from "@/lib/study-summary-model";
import { addGapAsPoint, summariseWithAi } from "../actions";

/**
 * "Study at a glance": Claude's summary, the medicines with their mechanism of action (AI-suggested), the
 * major gaps (each can become a point to settle) and the schematic the hub draws from the checked design and
 * the criteria. On the Overview; the Protocol step says when it is there (`GlanceLine`).
 */
export function StudyGlance({ l, aiOn, readonly }: { l: LoadedStudy; aiOn: boolean; readonly: boolean }) {
  const s = l.study;
  const sum = summaryOf(s.summary);
  const set = summaryItems(l.items, l.reading);
  if (!sum && (readonly || !l.reading)) return null;
  const canWrite = !readonly && aiOn && s.protocolText.trim().length >= 40;
  const running = sum?.status === "running";
  const changed = sum?.status === "done" && sum.itemsKey !== undefined && sum.itemsKey !== itemsKey(set.items);
  const where = (span?: [number, number]) => (span ? whereLabel(span[0], l.layout) : "");
  const schematic = sum?.design ? buildSchematic(sum.design, set.items, set.from) : null;
  const write = (label: string) =>
    canWrite && !running ? (
      <form action={summariseWithAi} className="fz-inline">
        <input type="hidden" name="id" value={s.id} />
        <input type="hidden" name="tab" value="overview" />
        <BusyButton className="secondary small" label={label} busyLabel="Starting…" testid="fz-glance-write" />
      </form>
    ) : null;
  return (
    <section className="card fz-glance" id="glance" data-testid="fz-glance">
      <div className="fz-glance-head">
        <h2>Study at a glance</h2>
        {sum?.status === "done" && (
          <>
            <Info title="How it was written" testid="fz-glance-about">
              <p>Written by Claude from the protocol&apos;s words, on {sum.at?.slice(0, 10)}. The hub kept only parts whose quote is in the protocol, medicines the protocol names and window numbers its words state.</p>
              <p>The class and how each medicine works come from Claude&apos;s own knowledge, not from the protocol: check them before using them.</p>
              <p>
                The schematic is drawn by the hub from the parts Claude read (each checked against the protocol) and the criteria
                {set.from === "proposals" ? `, including ${set.pending} proposal${set.pending === 1 ? "" : "s"} not yet accepted` : ""}. Click a box to open its item; hover for the protocol&apos;s words.
              </p>
            </Info>
            <span className="fz-ai-tag">Written by Claude · AI-suggested, check</span>
          </>
        )}
      </div>
      {running && (
        <p className="fz-glance-status" data-testid="fz-glance-running">
          <AutoRefresh />
          Claude is writing the summary and the design for the schematic (started {sum.startedAt.slice(11, 16)} UTC, usually under a minute). This page updates by itself.
        </p>
      )}
      {sum?.status === "failed" && (
        <div className="fz-glance-status fz-glance-failed" data-testid="fz-glance-failed">
          <p>{sum.error}</p>
          {write("Write it again")}
        </div>
      )}
      {!sum && (
        <div className="fz-glance-status">
          <p className="small muted">A plain summary of the study, the medicines it names, the major gaps in the protocol and a schematic of the design.</p>
          {write("Write the study at a glance")}
        </div>
      )}
      {sum?.status === "done" && (
        <div className="small muted fz-glance-meta">
          {changed && (
            <strong className="fz-glance-changed" data-testid="fz-glance-changed">
              The criteria changed since: the schematic&apos;s criteria are current, but the summary and the design may not be.{" "}
            </strong>
          )}
          {write("Write it again")}
        </div>
      )}
      {sum?.overview && sum.overview.length > 0 && (
        <div className="fz-glance-grid">
          <div>
            <h3>The study in plain words</h3>
            <dl className="fz-glance-points" data-testid="fz-glance-points">
              {sum.overview.map((p, i) => (
                <div key={i}>
                  <dt>{TOPIC_LABEL[p.topic]}</dt>
                  <dd title={`Protocol: "${p.quote}"`}>
                    {p.text} {where(p.span) && <span className="fz-where">{where(p.span)}</span>}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
          <div>
            <h3>
              Medicines named <span className="fz-ai-tag">Class and how it works: AI-suggested, check</span>
            </h3>
            {sum.drugs && sum.drugs.length > 0 ? (
              <div className="table-scroll">
                <table className="fz-glance-drugs" data-testid="fz-glance-drugs">
                  <thead>
                    <tr>
                      <th>Medicine</th>
                      <th>Role</th>
                      <th>Class</th>
                      <th>How it works</th>
                    </tr>
                  </thead>
                  <tbody>
                    {sum.drugs.map((d, i) => (
                      <tr key={i}>
                        <td title={d.quote ? `Protocol: "${d.quote}"` : undefined}>
                          <strong>{d.name}</strong> {where(d.span) && <span className="fz-where">{where(d.span)}</span>}
                        </td>
                        <td>{ROLE_LABEL[d.role]}</td>
                        <td>{d.drugClass || <span className="muted">Not given</span>}</td>
                        <td>{d.mechanism || <span className="muted">Not given (Claude was not sure)</span>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="small muted">The protocol names no medicine.</p>
            )}
          </div>
        </div>
      )}
      {schematic && (
        <div className="fz-schematic" data-testid="fz-schematic">
          <h3>
            Schematic <span className="muted small">{schematic.shapeLabel}</span>
          </h3>
          <div className="fz-schematic-grid">
            <div>
              <h4>Who is in the study</h4>
              <StudyFlow studyId={s.id} s={schematic} />
            </div>
            <div>
              <h4>Time around the index date</h4>
              <StudyTimeline s={schematic} />
              {schematic.missing.length > 0 && (
                <div className="fz-schematic-missing" data-testid="fz-schematic-missing">
                  <p className="small">
                    <strong>Not stated in the protocol</strong> (shown as dashed amber):
                  </p>
                  <ul className="small">
                    {schematic.missing.map((m, i) => (
                      <li key={i}>{m}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </div>
          <SchematicTable s={schematic} />
        </div>
      )}
      {sum?.gaps && sum.status !== "running" && (
        <div className="fz-glance-gaps" data-testid="fz-glance-gaps">
          <h3>Major gaps in the protocol</h3>
          {sum.gaps.length ? (
            <ul>
              {sum.gaps.map((g, i) => (
                <li key={i} data-testid="fz-glance-gap">
                  <strong>{g.topic}:</strong> {g.gap} {g.why && <span className="muted">{g.why}</span>}
                  {g.question && <span className="fz-glance-question">Question: {g.question}</span>}
                  {g.quote && (
                    <span className="small muted" title={`Protocol: "${g.quote}"`}>
                      {" "}
                      ({where(g.span) || "in the protocol"})
                    </span>
                  )}
                  {g.added ? (
                    <span className="fz-ok-tag small"> ✓ A point to settle</span>
                  ) : (
                    !readonly && (
                      <form action={addGapAsPoint} className="fz-inline">
                        <input type="hidden" name="id" value={s.id} />
                        <input type="hidden" name="tab" value="overview" />
                        <input type="hidden" name="gap" value={i} />
                        <BusyButton className="secondary small" label="Add as a point to settle" busyLabel="Adding…" testid="fz-gap-add" />
                      </form>
                    )
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p className="small muted">Claude found no major gap beyond the decisions the readers raised.</p>
          )}
        </div>
      )}
      {sum?.note && <p className="small muted">Note: {sum.note}</p>}
      {sum?.dropped && sum.dropped.length > 0 && (
        <details className="small" data-testid="fz-glance-dropped">
          <summary>
            {sum.dropped.length} part{sum.dropped.length === 1 ? "" : "s"} left out by the hub&apos;s checks
          </summary>
          <ul>
            {sum.dropped.map((d, i) => (
              <li key={i}>
                {d.part}: {d.text} <span className="muted">({d.why})</span>
              </li>
            ))}
          </ul>
        </details>
      )}
      {sum?.design?.windows?.some((w) => w.removed.length) && (
        <p className="small muted">
          Window numbers removed (not in their quote): {sum.design.windows.flatMap((w) => w.removed.map((r) => `${w.label}: ${r}`)).join("; ")}.
        </p>
      )}
    </section>
  );
}

/** On the Protocol step: that the study at a glance is written, or being written, and where it is. */
export function GlanceLine({ l }: { l: LoadedStudy }) {
  const sum = summaryOf(l.study.summary);
  if (!sum) return null;
  return (
    <p className="small fs-glance-line" data-testid="fz-glance-line">
      <Link href={`/feasibility/${l.study.id}?tab=overview#glance`}>Study at a glance</Link>{" "}
      {sum.status === "running" ? "is being written by Claude from this protocol." : sum.status === "failed" ? "could not be written: see why." : "is on the overview: the study in plain words, its medicines, the major gaps and a schematic."}
    </p>
  );
}
