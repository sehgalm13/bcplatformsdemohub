"use client";

import Link from "next/link";
import { PageBand } from "@/components/brand/PageBand";
import { useRouter } from "next/navigation";
import { Fragment, useEffect, useMemo, useState, useTransition } from "react";
import { SyntheticLabel } from "@/components/charts/common";
import { DemoPicker } from "@/components/DemoPicker";
import { useShowAll } from "@/components/ShowAll";
import type { DetailedChoices, UnifyView } from "@/lib/unify";
import type { Mapping, SourceSystem } from "@/lib/unify-model";
import { AccountStep } from "./story/AccountStep";
import { AnswerStep } from "./story/AnswerStep";
import { FilesStep } from "./story/FilesStep";
import { MapStep } from "./story/MapStep";
import { Choice, n as nr, PartChoice, plural, type Part } from "./story/parts";
import { QualityPart, QualityReview } from "./story/QualityPart";
import { ReviewStep, type Decided } from "./story/ReviewStep";
import { VisitStep } from "./story/VisitStep";
import { WordsStep } from "./story/WordsStep";

/** A standard concept without its number, for a slide. */
const short = (s: string) => s.replace(/ \((?:synthetic concept|[A-Za-z ]+ [\w-]+, concept) \d+\)/, "");
const NO_CHOICES: DetailedChoices = { areas: [] };

type StageId = UnifyView["content"]["stages"][number]["id"];

/**
 * The BC Unify walkthrough: one synthetic hospital's raw records, taken stage by stage to
 * research-ready OMOP. On the hub page with controls; in a slide, the deck drives the stage.
 */
export function UnifyWalkthrough({
  view,
  choices = NO_CHOICES,
  initial,
  initialPart,
  embed = false,
}: {
  view: UnifyView;
  choices?: DetailedChoices;
  initial?: StageId;
  /** "quality" opens the data quality part of steps 5 and 6. */
  initialPart?: Part;
  embed?: boolean;
}) {
  const router = useRouter();
  const [loading, startTransition] = useTransition();
  const stages = view.content.stages;
  const [i, setI] = useState(Math.max(0, stages.findIndex((s) => s.id === initial)));
  const pending = useMemo(() => view.model.mappings.filter((m) => m.review), [view]);
  // In slides the reviewer's decisions are taken as made from the review stage on.
  const [approved, setApproved] = useState<Set<string>>(() => new Set());
  const stage = stages[i];
  // With the raw files uploaded, an uploaded patient is shown on them; the version with hospital systems written for the demo stays a click away.
  const [version, setVersion] = useState<"files" | "hospital">("files");
  const story = version === "files" ? view.story : undefined;
  // Steps 5 and 6 have a second part, on the quality of the data itself, with its own words.
  const [part, setPart] = useState<Part>(initialPart ?? "records");
  const quality = story?.quality;
  const qualityWords = quality && part === "quality" && (stage.id === "validate" || stage.id === "review") ? quality.stages[stage.id] : undefined;
  const words = qualityWords ?? story?.stages.find((s) => s.id === stage.id);
  const [decided, setDecided] = useState<Decided>({});
  const [notesOn, setNotesOn] = useState(false);
  useEffect(() => setNotesOn(localStorage.getItem("unify-notes") === "on"), []);
  const toggleNotes = () => {
    localStorage.setItem("unify-notes", notesOn ? "off" : "on");
    setNotesOn(!notesOn);
  };

  // The arrow keys move between the steps, unless somebody is typing or choosing.
  useEffect(() => {
    if (embed) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || (e.target as HTMLElement).closest?.("input, select, textarea, pre, dialog, [role=dialog]")) return;
      if (e.key === "ArrowRight") setI((x) => Math.min(x + 1, stages.length - 1));
      else if (e.key === "ArrowLeft") setI((x) => Math.max(x - 1, 0));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [embed, stages.length]);

  // In a slide, the deck drives the stage (each click is one stage).
  useEffect(() => {
    if (!embed) return;
    const onMsg = (e: MessageEvent) => {
      if (e.origin !== window.location.origin) return;
      const d = e.data as { type?: string; step?: number };
      if (d?.type !== "bc-pattern-step" || typeof d.step !== "number") return;
      const base = Math.max(0, stages.findIndex((s) => s.id === initial));
      setI(Math.min(base + d.step, stages.length - 1));
    };
    window.addEventListener("message", onMsg);
    window.parent?.postMessage({ type: "bc-pattern-ready" }, window.location.origin);
    return () => window.removeEventListener("message", onMsg);
  }, [embed, initial, stages]);

  const effApproved = embed && stages.findIndex((s) => s.id === "review") <= i ? new Set(pending.map((m) => m.key)) : approved;
  const approve = (keys: string[]) => setApproved((a) => new Set([...a, ...keys]));

  const goReview = (to: Part = "records") => {
    setPart(to);
    setI(stages.findIndex((s) => s.id === "review"));
  };
  const issues = quality?.counted?.issues.length;
  const gaps = (
    <details className="us-more">
      <summary>Gaps and codes: the checks on everybody with {view.detailed?.diseaseName}</summary>
      <Checks view={view} embed={false} />
    </details>
  );
  const panel = story ? (
    <>
      {stage.id === "ingest" && <FilesStep story={story} embed={embed} />}
      {stage.id === "extract" && (
        <WordsStep
          story={story}
          embed={embed}
          note={
            <details className="us-more">
              <summary>Free text: a clinical note, written for this demo (these files hold none)</summary>
              <Extract view={view} />
            </details>
          }
        />
      )}
      {stage.id === "link" && <VisitStep story={story} embed={embed} />}
      {stage.id === "map" && <MapStep story={story} embed={embed} />}
      {quality && !embed && (stage.id === "validate" || stage.id === "review") && (
        <PartChoice
          part={part}
          pick={setPart}
          label="Which part"
          names={stage.id === "validate" ? ["Every record counted", `Data quality${issues ? `: ${plural(issues, "issue")}` : ""}`] : ["From the conversion", `Data quality${issues ? `: ${plural(quality.counted!.issues.filter((x) => x.suggest).length, "issue")}` : ""}`]}
        />
      )}
      {stage.id === "validate" &&
        (qualityWords ? (
          <QualityPart view={quality!} embed={embed} checks={gaps} />
        ) : (
          <AccountStep story={story} embed={embed} checks={quality ? undefined : gaps} />
        ))}
      {stage.id === "review" &&
        (qualityWords ? (
          <QualityReview view={quality!} decided={decided} decide={setDecided} embed={embed} />
        ) : (
          <ReviewStep story={story} decided={decided} decide={setDecided} embed={embed} csv={`/unify/export?patient=${view.detailed?.key}`} />
        ))}
      {stage.id === "ready" && <AnswerStep story={story} decided={decided} goReview={goReview} embed={embed} use={<div className="us-use"><Use view={view} embed={false} /></div>} />}
    </>
  ) : (
    <StagePanel id={stage.id} view={view} approved={effApproved} onApprove={approve} embed={embed} goReview={goReview} />
  );

  if (embed)
    return (
      <div className="uf uf-embed" data-testid="unify-walkthrough" data-stage={stage.id}>
        <Pipeline stages={stages} i={i} onPick={setI} compact />
        <div className="uf-embed-head">
          <p className="uf-q">
            <span className="uf-n">{i + 1}</span> {stage.title}: <span className="muted">{words?.headline ?? stage.question}</span>
          </p>
          <SyntheticLabel />
        </div>
        {panel}
      </div>
    );

  return (
    <div className={`uf ${loading ? "refetching" : ""}`} data-testid="unify-walkthrough" data-stage={stage.id}>
      <PageBand
        eyebrow="Demos · BC Unify"
        icon="harmonize"
        title="From raw source data to research-ready OMOP"
        actions={
          <>
          <DemoPicker
            value={view.indication.id}
            options={view.indications}
            choices={choices}
            detailed={view.detailed}
            raw={!!view.story}
            testId="unify-indication"
            onPick={(q) => startTransition(() => router.push(`/unify?${new URLSearchParams({ ...q, stage: stage.id })}`, { scroll: false }))}
          />
          {view.story && (
            <Choice value={version} onPick={setVersion} label="Which raw data" testId="unify-version" options={[{ id: "files", name: "Real raw files" }, { id: "hospital", name: "Hospital systems (scripted)" }]} />
          )}
          </>
        }
      >
        <p className="uf-framing" data-testid="unify-framing">
          {story?.framing ?? view.content.framing}{" "}
          <a href={view.content.product.source} target="_blank" rel="noopener noreferrer">
            Source: bcplatforms.com/bc-unify
          </a>
        </p>
      </PageBand>

      <div className="uf-glance card" data-testid="unify-glance">
        <div className="uf-glance-side">
          <span className="uf-glance-label">{story ? "In: the raw files" : `In: one synthetic hospital (${view.site.name})`}</span>
          {story ? (
            <span>
              <strong>{story.files.length}</strong> files · <strong>{nr(story.all.total.rows)}</strong> records of <strong>{nr(story.patients)}</strong> patients · <strong>{nr(story.mine.total.rows)}</strong> of this patient
            </span>
          ) : (
          <span>
            <strong>{view.summary.systems}</strong> source systems · <strong>{view.summary.idSchemes}</strong> patient ID schemes ·{" "}
            <strong>{view.summary.dateFormats}</strong> date formats · <strong>{num(view.summary.rawRecords)}</strong> raw records
          </span>
          )}
        </div>
        <span className="uf-glance-arrow" aria-hidden="true">
          →
        </span>
        <div className="uf-glance-side">
          <span className="uf-glance-label">Out: research-ready OMOP</span>
          {story ? (
            <span>
              <strong>{nr(story.all.omop)}</strong> OMOP records · every one traced back to its raw line
            </span>
          ) : (
          <span>
            <strong>1</strong> person · <strong>{num(view.summary.omopRows)}</strong> OMOP rows · standard concepts and ISO dates
          </span>
          )}
        </div>
        <SyntheticLabel />
      </div>

      <Pipeline stages={stages} i={i} onPick={setI} />

      <div className="uf-grid">
        <aside className="card uf-stage" aria-live="polite">
          <p className="uf-stage-n">
            Stage {i + 1} of {stages.length}
          </p>
          <h2>{stage.title}</h2>
          <p className="uf-q">{words?.headline ?? stage.question}</p>
          <p>{words?.explain ?? stage.explain}</p>
          {words && (
            <button type="button" className="secondary ps-notes-toggle us-notes-toggle" aria-pressed={notesOn} onClick={toggleNotes} data-testid="unify-notes-toggle">
              Presenter notes {notesOn ? "on" : "off"}
            </button>
          )}
          {words && notesOn && (
            <div className="ps-notes" data-testid="unify-notes">
              <p className="ps-notes-h">Say</p>
              <p>&ldquo;{words.say}&rdquo;</p>
              <p className="ps-notes-h">Show</p>
              <p>{words.show}</p>
            </div>
          )}
          <blockquote className="uf-quote" data-testid="unify-quote">
            <p>“{stage.product.trim()}”</p>
            <footer>
              {view.content.product.name}, as described on{" "}
              <a href={view.content.product.source} target="_blank" rel="noopener noreferrer">
                bcplatforms.com
              </a>
            </footer>
          </blockquote>
          <div className="pattern-controls">
            <button type="button" className="secondary" onClick={() => setI(i - 1)} disabled={i === 0}>
              ‹ Back
            </button>
            <button type="button" onClick={() => setI(i + 1)} disabled={i === stages.length - 1} data-testid="unify-next">
              Next ›
            </button>
          </div>
        </aside>
        <section className="card uf-panel" aria-label={stage.title}>
          {panel}
        </section>
      </div>
    </div>
  );
}

const num = (n: number) => (n > 999 ? n.toLocaleString("en-GB") : n);

function Pipeline({ stages, i, onPick, compact = false }: { stages: UnifyView["content"]["stages"]; i: number; onPick: (i: number) => void; compact?: boolean }) {
  return (
    <ol className={`uf-pipe ${compact ? "uf-pipe-compact" : ""}`} aria-label="Stages">
      {!compact && <li className="uf-pipe-end">Source systems</li>}
      {stages.map((s, k) => (
        <li key={s.id} className={k === i ? "active" : k < i ? "done" : ""}>
          <button type="button" onClick={() => onPick(k)} aria-current={k === i ? "step" : undefined}>
            <span className="uf-n">{k < i ? "✓" : k + 1}</span> {s.title}
          </button>
        </li>
      ))}
      {!compact && <li className="uf-pipe-end uf-pipe-omop">OMOP</li>}
    </ol>
  );
}

function StagePanel({
  id,
  view,
  approved,
  onApprove,
  embed,
  goReview,
}: {
  id: StageId;
  view: UnifyView;
  approved: Set<string>;
  onApprove: (keys: string[]) => void;
  embed: boolean;
  goReview: () => void;
}) {
  const { model } = view;
  switch (id) {
    case "ingest":
      return (
        <div className={`uf-sources ${view.detailed ? "uf-sources-long" : ""}`} data-testid="unify-sources">
          {model.sources.map((s) => (
            <SourceCard key={s.id} s={s} embed={embed} />
          ))}
        </div>
      );
    case "extract":
      return <Extract view={view} />;
    case "link":
      return <LinkPanel view={view} />;
    case "map":
      return <MapPanel mappings={model.mappings} approved={approved} embed={embed} detailed={!!view.detailed} />;
    case "validate":
      return <Validate view={view} embed={embed} />;
    case "review":
      return <Review view={view} approved={approved} onApprove={onApprove} embed={embed} />;
    case "ready":
      return <Ready view={view} approved={approved} goReview={goReview} embed={embed} />;
  }
}

function SourceCard({ s, embed }: { s: SourceSystem; embed: boolean }) {
  const { rows: seen, more } = useShowAll(s.rows, s.total === undefined ? Infinity : 8, "listed");
  const rows = embed && s.total !== undefined ? s.rows.slice(0, 3) : seen;
  return (
    <article className={`uf-source uf-source-${s.kind}`} data-testid="unify-source">
      <header>
        <strong>{s.name}</strong>
        <span className="tag">{s.kind}</span>
      </header>
      <p className="uf-meta">
        {s.idLabel}: <code>{s.idValue}</code>
        {s.dateFormat && (
          <>
            {" "}
            · dates <code>{s.dateFormat}</code>
          </>
        )}
      </p>
      {s.text ? (
        <p className="uf-note">{s.text}</p>
      ) : s.rows.length ? (
        <div className="uf-scroll">
          <table className="uf-raw">
            <thead>
              <tr>
                {s.columns.map((c) => (
                  <th key={c} scope="col">
                    {c}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r, k) => (
                <tr key={k}>
                  {r.map((v, j) => (
                    <td key={j}>{v}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="small muted">{s.id === "registry" ? "No death record for this person (alive at last linkage)." : "No records for this person."}</p>
      )}
      {!embed && more}
      {!!s.total && (s.shown || s.also) && (
        <p className="small muted dp-src-note">{(embed ? [`${rows.length} of ${num(s.total)} records`] : [s.shown, s.also]).filter(Boolean).join(" · ")}</p>
      )}
    </article>
  );
}

function Extract({ view }: { view: UnifyView }) {
  const { text, extracted } = view.model.note;
  const parts: React.ReactNode[] = [];
  let at = 0;
  extracted.forEach((e, k) => {
    parts.push(text.slice(at, e.start));
    parts.push(
      <mark key={k} className={`uf-mark uf-mark-${e.status}`} title={e.target}>
        {text.slice(e.start, e.end)}
      </mark>,
    );
    at = e.end;
  });
  parts.push(text.slice(at));
  return (
    <div data-testid="unify-extract">
      <p className="uf-panel-intro">Clinical note (synthetic). Highlighted: what extraction finds.</p>
      <p className="uf-note uf-note-big">{parts}</p>
      <table className="ev-table">
        <thead>
          <tr>
            <th scope="col">Field</th>
            <th scope="col">Words in the note</th>
            <th scope="col">Becomes</th>
            <th scope="col">Status</th>
          </tr>
        </thead>
        <tbody>
          {extracted.map((e) => (
            <tr key={e.field}>
              <td>{e.field}</td>
              <td>
                <mark className={`uf-mark uf-mark-${e.status}`}>{e.span}</mark>
              </td>
              <td>{e.target}</td>
              <td>
                {e.status === "new" ? (
                  <span className="uf-badge uf-badge-review">Only in the note: waits for review</span>
                ) : e.status === "aside" ? (
                  <span className="uf-badge">Only in the note: kept aside</span>
                ) : (
                  <span className="uf-badge">Also in the lab system: loaded once</span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {!extracted.length && <p className="small muted">Nothing to extract for this person.</p>}
    </div>
  );
}

function LinkPanel({ view }: { view: UnifyView }) {
  return (
    <div className="uf-links" data-testid="unify-links">
      <p className="uf-panel-intro">Each source system knows the person by a different identifier. Linking resolves them to one synthetic person.</p>
      <div className="uf-link-grid">
        <ul>
          {view.model.links.map((l) => (
            <li key={l.system}>
              <span className="uf-link-sys">{l.systemName}</span>
              <code>{l.idValue}</code>
              <span className="small muted">{l.via}</span>
            </li>
          ))}
        </ul>
        <div className="uf-link-arrow" aria-hidden="true">
          →
        </div>
        <div className="uf-person">
          <span className="small muted">OMOP person</span>
          <strong>{view.model.personId}</strong>
          <span className="small muted">{view.model.links.length} source identifiers</span>
        </div>
      </div>
      <p className="small muted">Identifiers are synthetic. The registry link key stands for a pseudonymised key; no real identifier is used.</p>
    </div>
  );
}

const KIND_LABEL: Record<Mapping["kind"], string> = {
  code: "Codes to standard concepts",
  value: "Results and extracted values to standard concepts",
  format: "Formats to one standard",
};

function MapPanel({ mappings, approved, embed, detailed }: { mappings: Mapping[]; approved: Set<string>; embed: boolean; detailed: boolean }) {
  if (embed) {
    // Hundreds of codes for an uploaded patient: a few of each system.
    const seen = new Map<string, number>();
    const few = (m: Mapping) => !detailed || (seen.set(m.system, (seen.get(m.system) ?? 0) + 1), seen.get(m.system)! <= 2);
    // In a slide: codes and values in one table; formats in one line.
    const formats = mappings.filter((m) => m.kind === "format");
    const dates = formats.filter((m) => m.field.includes("date"));
    const sexes = formats.filter((m) => m.field === "sex");
    return (
      <div data-testid="unify-map">
        <table className={`ev-table uf-map ${detailed ? "uf-map-tight" : ""}`}>
          <thead>
            <tr>
              <th scope="col">Source</th>
              <th scope="col">Raw</th>
              <th scope="col" aria-label="becomes" />
              <th scope="col">{detailed ? "Standard concept" : "Standard concept (synthetic id)"}</th>
              <th scope="col">OMOP table</th>
              <th scope="col">Status</th>
            </tr>
          </thead>
          <tbody>
            {mappings
              .filter((m) => m.kind !== "format" && few(m))
              .map((m) => (
                <tr key={m.key}>
                  <td>{m.systemName}</td>
                  <td>
                    <code>{m.raw}</code>
                  </td>
                  <td aria-hidden="true">→</td>
                  <td>{detailed ? short(m.standard) : m.standard.replace(" (synthetic concept ", " (").replace(/\)$/, ")")}</td>
                  <td>
                    <code>{m.table}</code>
                  </td>
                  <td>
                    <Status m={m} approved={approved} />
                  </td>
                </tr>
              ))}
          </tbody>
        </table>
        <p className="uf-formats">
          <strong>Formats:</strong> {new Set(dates.map((d) => d.raw.replace(/\d/g, "9"))).size} date formats (
          {[...new Set(dates.map((d) => d.raw))].slice(0, 3).join(", ")}) to ISO 8601 · sex codes {[...new Set(sexes.map((s) => `"${s.raw}"`))].join(" and ")} to one OMOP concept
        </p>
      </div>
    );
  }
  return (
    <div data-testid="unify-map">
      <p className="uf-panel-intro">
        {detailed ? "Each code once, with its place in the standard vocabularies of OMOP. Local codes are scripted for the demo." : "Concept ids are from the synthetic vocabulary of this demo, not the standard OMOP vocabularies."}
      </p>
      {(["code", "value", "format"] as const).map((k) => {
        const rows = mappings.filter((m) => m.kind === k);
        if (!rows.length) return null;
        return (
          <Fragment key={k}>
            <h3 className="uf-h3">{KIND_LABEL[k]}</h3>
            <MapTable rows={rows} approved={approved} />
          </Fragment>
        );
      })}
    </div>
  );
}

function MapTable({ rows: list, approved }: { rows: Mapping[]; approved: Set<string> }) {
  const { rows, more } = useShowAll(list, 14, "codes");
  return (
          <>
            <table className="ev-table uf-map">
              <thead>
                <tr>
                  <th scope="col">Source</th>
                  <th scope="col">Raw</th>
                  <th scope="col" aria-label="becomes" />
                  <th scope="col">Standard</th>
                  <th scope="col">OMOP table</th>
                  <th scope="col">Status</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((m) => (
                  <tr key={m.key}>
                    <td>
                      {m.systemName}
                      <span className="muted"> · {m.field}</span>
                    </td>
                    <td>
                      <code>{m.raw}</code>
                    </td>
                    <td aria-hidden="true">→</td>
                    <td>{m.standard}</td>
                    <td>
                      <code>{m.table}</code>
                    </td>
                    <td>
                      <Status m={m} approved={approved} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {more}
          </>
  );
}

function Status({ m, approved }: { m: Mapping; approved: Set<string> }) {
  if (m.aside) return <span className="uf-badge">Kept aside</span>;
  if (!m.review) return <span className="uf-badge">Standard rule</span>;
  return approved.has(m.key) ? <span className="uf-badge uf-badge-ok">Approved</span> : <span className="uf-badge uf-badge-review">Suggested: needs review</span>;
}

function Validate({ view, embed }: { view: UnifyView; embed: boolean }) {
  return (
    <div className="uf-validate" data-testid="unify-validate">
      <div>
        <h3 className="uf-h3">This person&apos;s records</h3>
        <table className="ev-table">
          <thead>
            <tr>
              <th scope="col">Found</th>
              <th scope="col">Done</th>
            </tr>
          </thead>
          <tbody>
            {(embed && view.detailed ? view.model.issues.slice(0, 6) : view.model.issues).map((x) => (
              <tr key={x.issue}>
                <td>{x.issue}</td>
                <td>{x.resolution}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Checks view={view} embed={embed} />
    </div>
  );
}

/** The checks over everybody with the disease. */
export function Checks({ view, embed }: { view: UnifyView; embed: boolean }) {
  const groups = [...new Set(view.checks.map((c) => c.group))];
  return (
      <div>
        <div className="chart-head">
          <h3 className="uf-h3">
            {view.detailed
              ? `${view.site.patients === 1 ? "The one detailed patient" : `All ${view.site.patients} detailed patients`} with ${view.detailed.diseaseName}`
              : `All ${view.site.patients.toLocaleString("en-GB")} patients with ${view.indication.name.toLowerCase()} at ${view.site.name}`}
          </h3>
          {!embed && <SyntheticLabel />}
        </div>
        <table className="ev-table uf-checks" data-testid="unify-checks">
          <thead>
            <tr>
              <th scope="col">Check</th>
              <th scope="col">Result</th>
              <th scope="col">Status</th>
            </tr>
          </thead>
          <tbody>
            {groups.map((g) =>
              embed && g !== "Completeness" ? (
                <tr key={g}>
                  <td>{g}</td>
                  <td>
                    {view.checks.filter((c) => c.group === g).length} check{view.checks.filter((c) => c.group === g).length === 1 ? "" : "s"} ·{" "}
                    {((n) => `${n.toLocaleString("en-GB")} ${n === 1 ? "record fails" : "records fail"}`)(view.checks.filter((c) => c.group === g).reduce((n, c) => n + c.failing, 0))}
                  </td>
                  <td>
                    {view.checks.some((c) => c.group === g && c.status === "flag") ? (
                      <span className="uf-badge uf-badge-review">Flagged</span>
                    ) : (
                      <span className="uf-badge uf-badge-ok">Pass</span>
                    )}
                  </td>
                </tr>
              ) : (
              <Fragment key={g}>
                <tr className="uf-group">
                  <th scope="rowgroup" colSpan={3}>
                    {g}
                  </th>
                </tr>
                {view.checks
                  .filter((c) => c.group === g)
                  .map((c) => (
                    <tr key={c.check}>
                      <td>{c.check}</td>
                      <td>
                        {c.rate !== undefined ? (
                          <span className="uf-rate">
                            <span className="uf-rate-bar" aria-hidden="true">
                              <span style={{ width: `${Math.round(c.rate * 100)}%` }} />
                            </span>
                            {Math.round(c.rate * 100)}% of patients
                          </span>
                        ) : (
                          <>
                            {c.failing.toLocaleString("en-GB")} of {c.checked.toLocaleString("en-GB")} records fail
                          </>
                        )}
                      </td>
                      <td>
                        <span className={`uf-badge ${c.status === "pass" ? "uf-badge-ok" : "uf-badge-review"}`} title={c.note}>
                          {c.status === "pass" ? "Pass" : "Flagged"}
                        </span>
                      </td>
                    </tr>
                  ))}
              </Fragment>
              ),
            )}
          </tbody>
        </table>
        {!embed && (
          <p className="small muted">
            Gaps are flagged when under half of patients have the data. Flags go to review; they are not hidden or filled in.
          </p>
        )}
      </div>
  );
}

function Review({ view, approved, onApprove, embed }: { view: UnifyView; approved: Set<string>; onApprove: (k: string[]) => void; embed: boolean }) {
  const queue = view.model.mappings.filter((m) => m.review);
  const open = queue.filter((m) => !approved.has(m.key));
  const { rows: trail, more } = useShowAll(view.model.lineage.filter((l) => !embed || l.table !== "person"), embed ? 6 : 12, "traced rows");
  return (
    <div className="uf-review" data-testid="unify-review">
      <div>
        {embed ? (
          <p className="uf-queue-line">
            <strong>Review queue:</strong>{" "}
            {queue.map((m, k) => (
              <span key={m.key}>
                {k > 0 && " · "}
                <code>{m.raw}</code> → {short(m.standard)}
              </span>
            ))}{" "}
            <span className="uf-badge uf-badge-ok">Approved by data steward</span>
          </p>
        ) : (
          <h3 className="uf-h3">Review queue</h3>
        )}
        <ul className={`uf-queue ${embed ? "uf-queue-hidden" : ""}`}>
          {queue.map((m) => (
            <li key={m.key} className={approved.has(m.key) ? "done" : ""}>
              <div>
                <span className="small muted">{m.systemName}</span>
                <div>
                  <code>{m.raw}</code> → {m.standard}
                </div>
              </div>
              {approved.has(m.key) ? (
                <span className="uf-badge uf-badge-ok">Approved by data steward</span>
              ) : (
                !embed && (
                  <button type="button" className="secondary" onClick={() => onApprove([m.key])} data-testid="unify-approve">
                    Approve
                  </button>
                )
              )}
            </li>
          ))}
        </ul>
        {!embed && open.length > 1 && (
          <button type="button" onClick={() => onApprove(open.map((m) => m.key))}>
            Approve all ({open.length})
          </button>
        )}
        {!embed && <p className="small muted">The data steward is a role in this demo, not a named person.</p>}
      </div>
      <div>
        <h3 className="uf-h3">Trace: where each OMOP row came from{embed ? " (person row in the hub)" : ""}</h3>
        <table className="ev-table uf-lineage" data-testid="unify-lineage">
          <thead>
            <tr>
              <th scope="col">OMOP row</th>
              {!embed && <th scope="col">Source</th>}
              <th scope="col">{embed ? "Trail" : "Steps"}</th>
              <th scope="col">Status</th>
            </tr>
          </thead>
          <tbody>
            {trail.map((l) => {
              const waiting = l.needs.filter((k) => !approved.has(k));
              return (
                <tr key={l.key}>
                  <td>
                    <code>{l.table}</code>
                    {embed ? " " : <div />}
                    {l.row}
                    {!embed && l.date && <div className="small muted">{l.date}</div>}
                  </td>
                  {!embed && (
                    <td>
                      {l.systemName}
                      <div>
                        <code className="uf-rawval">{l.raw}</code>
                      </div>
                    </td>
                  )}
                  <td>
                    {embed ? (
                      <span className="uf-steps-inline">
                        {[`From ${l.systemName}`, ...l.steps.map(short), ...(l.needs.length ? [waiting.length ? "Waiting for review" : "Approved by data steward"] : [])].join(" → ")}
                      </span>
                    ) : (
                      <ol className="uf-steps">
                        {l.steps.map((s) => (
                          <li key={s}>{s}</li>
                        ))}
                        {l.needs.length > 0 && <li>{waiting.length ? "Waiting for review" : "Approved by data steward"}</li>}
                      </ol>
                    )}
                  </td>
                  <td>{waiting.length ? <span className="uf-badge uf-badge-review">Waiting</span> : <span className="uf-badge uf-badge-ok">Loaded</span>}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {!embed && more}
        {!embed && <Whole view={view} />}
      </div>
    </div>
  );
}

/** For an uploaded patient only one row of each kind is traced here; the whole history has its own page. */
function Whole({ view }: { view: UnifyView }) {
  return view.detailed ? (
    <p className="small muted">
      The latest row of each kind, out of {num(view.summary.omopRows)}. <Link href={`/data/patients?patient=${view.detailed.key}`}>The whole history →</Link>
    </p>
  ) : null;
}

function Ready({ view, approved, goReview, embed }: { view: UnifyView; approved: Set<string>; goReview: () => void; embed: boolean }) {
  const waiting = view.model.lineage.filter((l) => l.needs.some((k) => !approved.has(k)));
  const { rows, more } = useShowAll(view.model.lineage, embed ? 9 : 16, "rows");
  return (
    <div className="uf-ready" data-testid="unify-ready">
      <div>
        <div className="chart-head">
          <h3 className="uf-h3">
            {view.model.personId} in OMOP
          </h3>
          {!embed && <SyntheticLabel />}
        </div>
        {waiting.length > 0 && (
          <p className="uf-wait" data-testid="unify-waiting">
            {waiting.length} row{waiting.length > 1 ? "s" : ""} wait for review and are not loaded yet.{" "}
            {!embed && (
              <button type="button" className="secondary" onClick={goReview}>
                Go to review
              </button>
            )}
          </p>
        )}
        <table className="ev-table uf-omop" data-testid="unify-omop">
          <thead>
            <tr>
              <th scope="col">OMOP table</th>
              <th scope="col">Date</th>
              <th scope="col">Row</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((l) => {
              const w = l.needs.some((k) => !approved.has(k));
              const ev = view.omop.find((e) => e.table === l.table && e.date === l.date && l.row.startsWith(e.concept));
              return (
                <tr key={l.key} className={w ? "uf-row-wait" : ""}>
                  <td>
                    <code>{l.table}</code>
                  </td>
                  <td className="uf-nowrap">{l.date || "·"}</td>
                  <td>
                    {w ? (
                      "Waiting for review"
                    ) : ev ? (
                      <>
                        {ev.concept}
                        {ev.value && <> = {ev.value}</>}
                        {ev.conceptId && (
                          <div className="small muted uf-ids">
                            concept {ev.conceptId}
                            {ev.valueId && <> · value {ev.valueId}</>}
                          </div>
                        )}
                      </>
                    ) : (
                      l.row
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {!embed && more}
        {!embed && <Whole view={view} />}
      </div>
      <Use view={view} embed={embed} />
    </div>
  );
}

/** What is in OMOP now, and where the demos go on from here. */
export function Use({ view, embed }: { view: UnifyView; embed: boolean }) {
  const q = `indication=${view.indication.id}`;
  const d = view.detailed;
  return (
      <div>
        <h3 className="uf-h3">{d ? "This patient in OMOP" : `All of ${view.site.name} in OMOP (every indication)`}</h3>
        <table className="ev-table">
          <tbody>
            {view.inventory.map((t) => (
              <tr key={t.table}>
                <td>
                  <code>{t.table}</code> <span className="muted">{t.label.toLowerCase()}</span>
                </td>
                <td>{t.rows}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="small">
          Standards named on bcplatforms.com: <strong>{view.content.product.standards.join(", ")}</strong>. This walkthrough shows OMOP.
        </p>
        {!embed && (
          <>
            <h3 className="uf-h3">Use the harmonized data</h3>
            {d && (
              <ul className="uf-use">
                <li>
                  <Link href={`/data/patients?patient=${d.key}`} data-testid="unify-to-history">
                    <strong>This patient&apos;s whole history →</strong>
                  </Link>
                </li>
                <li>
                  <Link href={`/ehds/primary-use/patient-summary?patient=${d.key}`}>The same patient&apos;s summary for the EHDS (roadmap) →</Link>
                </li>
                <li>
                  <Link href="/catalyst">BC Catalyst walkthrough, on the large synthetic dataset →</Link>
                </li>
              </ul>
            )}
            {!d && (
            <ul className="uf-use">
              <li>
                <Link href={`/catalyst?tool=composer&${q}`} data-testid="unify-to-catalyst">
                  <strong>Next: explore it in the BC Catalyst walkthrough →</strong>
                </Link>
              </li>
              <li>
                <Link href={`/simulator?${q}`}>Feasibility question on the synthetic extract →</Link>
              </li>
              <li>
                <Link href={`/patterns?${q}`}>Data access patterns: the same OMOP data at every site →</Link>
              </li>
              <li>
                <Link href="/data">Data catalog →</Link>
              </li>
            </ul>
            )}
            <details className="uf-notshown">
              <summary>Also described on bcplatforms.com, not shown in this walkthrough</summary>
              <ul>
                {view.content.product.not_shown.map((n) => (
                  <li key={n.title}>
                    <strong>{n.title}.</strong> “{n.text}”
                  </li>
                ))}
              </ul>
            </details>
          </>
        )}
      </div>
  );
}
