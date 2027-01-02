"use client";

import { useEffect, useId, useState, type ReactNode } from "react";
import type { DiseaseOverviewAnswer, PartState } from "@/lib/disease-overview";
import type { AgencyEntry, Medicine, MedicineList, OverviewSource, OverviewText, Part, Statement } from "@/lib/disease-overview-model";
import { forIt } from "@/lib/disease-overview-model";
import { aside, MEASURE_LABEL, MEASURES, type CommonFigures } from "@/lib/disease-figures-model";
import { careLabel, careUrl, pipelineNames, practiceNames, type Care, type CareSource, type PipelineRow, type PracticeRow } from "@/lib/treatments-model";
import { Info } from "./Info";

const date = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const pubmed = (id: string) => `https://pubmed.ncbi.nlm.nih.gov/${id}/`;
/** The panel stays as it was left when the page changes its view. */
let leftOpen = false;
const ASK_AGAIN_MS = 3000;
/** Medicines shown before "Show all". */
const FIRST = 10;

/** `condition` empty: an overview kept with a saved search, shown as it was that day; nothing is asked for. */
export function DiseasePanel({ condition, countries = [], first }: { condition: string; countries?: string[]; first: DiseaseOverviewAnswer }) {
  const [a, setA] = useState(first);
  const [open, setOpen] = useState(leftOpen);
  const body = useId();
  const where = countries.join("|");
  useEffect(() => {
    if (!condition) return;
    // Asked once even when all is there: the server then renews what has become old.
    let stop = false;
    let timer: ReturnType<typeof setTimeout>;
    let failures = 0;
    const ask = async () => {
      try {
        const res = await fetch(`/sites/overview?${new URLSearchParams([["condition", condition], ...where.split("|").filter(Boolean).map((c) => ["countries", c])])}`);
        if (!res.ok) throw new Error(String(res.status));
        const next = (await res.json()) as DiseaseOverviewAnswer;
        if (stop) return;
        failures = 0;
        setA(next);
        if ([next.text, next.medicines, next.care, next.figures].some((p) => p?.state === "working")) timer = setTimeout(ask, ASK_AGAIN_MS);
      } catch {
        if (!stop && ++failures < 10) timer = setTimeout(ask, ASK_AGAIN_MS * 2);
      }
    };
    void ask();
    return () => {
      stop = true;
      clearTimeout(timer);
    };
  }, [condition, where]);

  const text = a.text.state === "ready" ? a.text.data : null;
  const meds = a.medicines.state === "ready" ? a.medicines.data : null;
  const some = !!text || !!meds?.treats.length || !!meds?.related.length || a.care?.state === "ready";
  const toggle = (to: boolean) => {
    leftOpen = to;
    setOpen(to);
  };
  return (
    <section className="sx-panel dx" data-testid="dx" data-open={open} data-ready={[a.text, a.medicines, a.care].every((p) => p?.state !== "working")} aria-label="Disease overview">
      <div className="dx-head">
        <span className="dx-icon" aria-hidden="true">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
            <path d="M5 3v5a5 5 0 0 0 10 0V3M3.5 3H6.5M13.5 3h3M10 13v2.5a5.5 5.5 0 0 0 11 0V14" />
            <circle cx="20" cy="11.5" r="2" />
          </svg>
        </span>
        <h2>Disease overview</h2>
        <About a={a} />
        {some && (
          <button type="button" className="dx-more" aria-expanded={open} aria-controls={body} onClick={() => toggle(!open)} data-testid="dx-toggle">
            {open ? "Show less" : "Show the whole overview"}
          </button>
        )}
      </div>
      <div id={body} className="dx-body">
        {text ? (
          <Text t={text} common={a.figures} />
        ) : (
          <>
            <Waiting part={a.text} what="The overview" testid="dx-text-state" />
            {a.figures?.state === "ready" && (a.figures.data.figures.length > 0 || a.figures.data.none.length > 0) && (
              <dl className="dx-alone">
                <dt>{COMMON}</dt>
                <dd>
                  <Common part={a.figures} />
                </dd>
              </dl>
            )}
          </>
        )}
        <Treatments text={text} a={a} open={open} />
      </div>
    </section>
  );
}

function Waiting({ part, what, testid }: { part: PartState<unknown>; what: string; testid: string }) {
  if (part.state === "ready") return null;
  if (part.state !== "working") return part.message ? <p className="small muted dx-state" data-testid={testid}>{part.message}</p> : null;
  return (
    <p className="small muted dx-state" role="status" data-testid={testid}>
      <span className="dx-dot" aria-hidden="true" />
      {what}: {part.doing ? `${part.doing.charAt(0).toLowerCase()}${part.doing.slice(1)}`.replace(/^(claude|eMA)/, (x) => (x === "claude" ? "Claude" : "EMA")) : "starting"}…
    </p>
  );
}

const numbered = (t: OverviewText): Sources => ({ n: new Map(t.sources.map((s, i) => [s.id, i + 1])), by: new Map(t.sources.map((s) => [s.id, s])) });
const COMMON = "How common it is";
/** How common the disease is in the searched countries, a line for each way of counting; pointing at a figure shows the words it stands on. */
function Common({ part }: { part?: PartState<CommonFigures> }) {
  if (part?.state === "working") return <Waiting part={part} what="In the searched countries" testid="dx-common-state" />;
  if (part?.state !== "ready") return null;
  const { figures, none, left } = part.data;
  const nowhere = none.filter((c) => !figures.some((f) => f.area === c));
  if (!figures.length && !nowhere.length) return null;
  return (
    <div className="dx-common" data-testid="dx-common">
      {MEASURES.map((m) => {
        const l = figures.filter((f) => f.measure === m);
        return (
          l.length > 0 && (
            <p key={m}>
              <b>{MEASURE_LABEL[m]}:</b>{" "}
              {l.map((f, i) => (
                <span key={f.area}>
                  {f.area}{" "}
                  <a href={f.source.url} target="_blank" rel="noreferrer" title={`${f.source.id ? `“${f.source.said}”` : f.source.said} (${[f.source.name, f.source.year].filter(Boolean).join(", ")})`}>
                    {f.value}
                  </a>
                  {aside(f) && <small> ({aside(f)})</small>}
                  {i < l.length - 1 && " · "}
                </span>
              ))}
            </p>
          )
        );
      })}
      {(nowhere.length > 0 || (left > 0 && figures.length > 0)) && (
        <p className="muted">
          {nowhere.length > 0 && `No reliable figure found for ${nowhere.length > 1 ? `${nowhere.slice(0, -1).join(", ")} and ${nowhere.at(-1)}` : nowhere[0]}. `}
          {left > 0 && `Looked up for the ${figures.length + nowhere.length > 1 ? "largest" : "first"} of the chosen countries only.`}
        </p>
      )}
    </div>
  );
}
function Text({ t, common }: { t: OverviewText; common?: PartState<CommonFigures> }) {
  const { n, by } = numbered(t);
  return (
    <div className="dx-cols">
      <section data-testid="dx-plain">
        <h3>In plain language</h3>
        <p className="dx-plain">
          {t.plain.map((s) => (
            <Said key={s.text} s={s} n={n} by={by} />
          ))}
        </p>
      </section>
      <section data-testid="dx-clinical">
        <h3>Clinical summary</h3>
        <Parts parts={withCommon(t.clinical, common)} n={n} by={by} extra={{ [COMMON]: <Common part={common} /> }} />
      </section>
    </div>
  );
}
type Sources = { n: Map<string, number>; by: Map<string, OverviewSource> };
/** The heading stands where it belongs also when the papers said nothing under it. */
function withCommon(parts: Part[], common?: PartState<CommonFigures>): Part[] {
  const has = common && common.state !== "failed" && common.state !== "none" && !(common.state === "ready" && !common.data.figures.length && !common.data.none.length);
  if (!has || parts.some((p) => p.heading === COMMON)) return parts;
  const at = parts.findIndex((p) => p.heading === "Course and outlook");
  return at < 0 ? [...parts, { heading: COMMON, points: [] }] : [...parts.slice(0, at), { heading: COMMON, points: [] }, ...parts.slice(at)];
}
const Parts = ({ parts, extra, ...src }: { parts: Part[]; /** What else stands under a heading. */ extra?: Record<string, ReactNode> } & Sources) => (
  <dl>
    {parts.map((p) => (
      <div key={p.heading}>
        <dt>{p.heading}</dt>
        <dd>
          {p.points.map((s) => (
            <Said key={s.text} s={s} {...src} />
          ))}
          {extra?.[p.heading]}
        </dd>
      </div>
    ))}
  </dl>
);
/** A statement with the numbers of its papers; pointing at one shows the words it stands on. */
const Said = ({ s, n, by }: { s: Statement } & Sources) => (
  <span className="dx-said">
    {s.text}
    <sup>
      {s.refs.filter((r, i) => s.refs.findIndex((x) => x.id === r.id) === i).map((r) => (
        <a key={r.id} href={pubmed(r.id)} target="_blank" rel="noreferrer" title={`“${s.refs.filter((x) => x.id === r.id).map((x) => x.quote).join("” … “")}” (${by.get(r.id)?.journal}, ${by.get(r.id)?.year})`}>
          {n.get(r.id)}
        </a>
      ))}
    </sup>{" "}
  </span>
);

type Tab = "approved" | "practice" | "pipeline";
/**
 * Everything on how the disease is treated (the user's request, 29 December 2026): what is approved for it, what else is used in
 * practice and what is being developed, a tile each that opens its table; how it is done, with the whole overview.
 */
function Treatments({ text, a, open }: { text: OverviewText | null; a: DiseaseOverviewAnswer; open: boolean }) {
  const [picked, setPicked] = useState<Tab | null>(null);
  const meds = a.medicines.state === "ready" ? a.medicines.data : null;
  const care = a.care?.state === "ready" ? a.care.data : null;
  // The table of what is being developed says it with its trials and sources.
  const how = text?.treatment.filter((p) => !(p.heading === "In development" && care?.pipeline.length)) ?? [];
  if (!meds && !how.length && !care && a.medicines.state !== "working" && !(a.medicines.state === "failed" && a.medicines.message)) return null;
  const developing = care?.pipeline.filter((p) => !p.stopped) ?? [];
  const failed = meds ? ([["EMA", meds.eu], ["FDA", meds.us]] as const).filter(([, x]) => x.failed).map(([n]) => n) : [];
  const eu = meds?.treats.filter((x) => forIt(x.eu)).length ?? 0;
  const us = meds?.treats.filter((x) => forIt(x.us)).length ?? 0;
  const practice = !care ? "" : meds?.treats.length ? "Also used in practice" : care.practice.some((p) => p.standing === "approved") ? "Used in practice" : "Used in practice, not approved for it";
  const tab = picked ?? (open ? "approved" : null);
  const tile = (id: Tab, n: number, label: string, names: string[], extra?: ReactNode) => (
    <button type="button" className="dx-tile" aria-expanded={tab === id} aria-controls="dx-detail" onClick={() => setPicked(tab === id && !open ? null : id)} data-testid={`dx-tile-${id}`}>
      <span className="dx-tile-head">
        <strong>{n}</strong> {label}
      </span>
      {extra}
      <span className="dx-tile-names">{names.join(" · ")}</span>
    </button>
  );
  return (
    <section className="dx-care" data-testid="dx-treatments">
      <h3>Treatments</h3>
      {open && text && how.length > 0 && (
        <div className="dx-how" data-testid="dx-treatment">
          <Parts parts={how} {...numbered(text)} />
        </div>
      )}
      <div className="dx-tiles">
        {meds ? (
          tile(
            "approved",
            meds.treats.length,
            meds.sorted ? "approved for it" : "medicines whose official indication names the disease",
            meds.treats.length ? meds.treats.map((x) => x.name) : ["None on EMA's or the FDA's list"],
            meds.treats.length > 0 && (
              <small data-testid="dx-med-count">
                {failed.includes("EMA") ? "" : `${eu} in the EU (EMA)`}
                {failed.length ? "" : ", "}
                {failed.includes("FDA") ? "" : `${us} in the US (FDA)`}
              </small>
            ),
          )
        ) : (
          <Waiting part={a.medicines} what="Approved medicines" testid="dx-meds-state" />
        )}
        {care ? (
          <>
            {tile("practice", care.practice.length, practice.toLowerCase(), practiceNames(care))}
            {tile("pipeline", developing.length, "in development", pipelineNames(care))}
          </>
        ) : (
          a.care && meds && <Waiting part={a.care} what="Other treatments" testid="dx-care-state" />
        )}
      </div>
      {failed.length > 0 && <p className="small issue-warning">{failed.join(" and ")}&apos;s list could not be read just now, so its medicines are missing here.</p>}
      <div id="dx-detail" className="dx-detail" data-on={tab ?? undefined}>
        {tab === "approved" && meds && <Medicines m={meds} care={care} />}
        {tab === "practice" && care && <Practice c={care} />}
        {tab === "pipeline" && care && (
          <div data-testid="dx-pipeline">{care.pipeline.length ? <Pipeline rows={[...developing, ...care.pipeline.filter((p) => p.stopped)]} c={care} /> : <p className="small muted">No candidate passed the checks.</p>}</div>
        )}
      </div>
    </section>
  );
}

function Medicines({ m, care, paper }: { m: MedicineList; care: Care | null; /** Nothing to open on paper. */ paper?: true }) {
  const [more, setAll] = useState(false);
  const all = more || paper;
  const said = care && care.specific.length > 0 && <Facts facts={care.specific} c={care} testid="dx-specific" />;
  return (
    <div className="dx-meds" data-testid="dx-medicines">
      {m.treats.length === 0 ? (
        <p className="dx-none" data-testid="dx-no-medicine">
          <strong>No medicine on EMA&apos;s or FDA&apos;s list is approved specifically for this disease.</strong> {said}
        </p>
      ) : (
        <>
          {said && <p>{said}</p>}
          <Table rows={all ? m.treats : m.treats.slice(0, FIRST)} testid="dx-table" />
          {!paper && m.treats.length > FIRST && (
            <button type="button" className="dx-more" onClick={() => setAll(!all)} data-testid="dx-all">
              {all ? `Show the first ${FIRST}` : `Show all ${m.treats.length}`}
            </button>
          )}
        </>
      )}
      {m.related.length > 0 && (
        <details className="dx-related" data-testid="dx-related" open={paper}>
          <summary>
            Approved for something that comes with it, such as a complication or a test ({m.related.length})
          </summary>
          <Table rows={m.related} />
        </details>
      )}
    </div>
  );
}

const month = (d: string) => (d.length > 4 ? new Date(`${d}-01T00:00:00Z`).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" }) : d);
const STANDING: Record<PracticeRow["standing"], string> = { "off-label": "Off-label", approved: "Approved, says the source; not found on EMA's or FDA's list", unlisted: "Not on EMA's or FDA's list for it", other: "Not a medicine" };
const Practice = ({ c }: { c: Care }) => (
  <div className="table-wrap" data-testid="dx-practice">
    {c.practice.length === 0 ? (
      <p className="small muted">No other treatment passed the checks.</p>
    ) : (
      <table>
        <thead>
          <tr>
            <th>Treatment</th>
            <th>Who or when</th>
            <th>Approval for it</th>
            <th>Evidence</th>
          </tr>
        </thead>
        <tbody>
          {c.practice.map((p) => (
            <tr key={`${p.treatment}${p.setting}`}>
              <td>
                <strong>{p.treatment}</strong>
              </td>
              <td>{p.setting || "–"}</td>
              <td>{STANDING[p.standing]}</td>
              <td>
                <Facts facts={p.facts} c={c} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    )}
  </div>
);
/** How far a candidate is, as three steps beside the words. */
const Stage = ({ p }: { p: PipelineRow }) => {
  const at = Math.max(0, ...(p.stage.match(/\d/g) ?? []).map(Number));
  return (
    <>
      {p.stopped ? <strong>Stopped{p.stage ? ` (${p.stage.toLowerCase()})` : ""}</strong> : p.stage || "Not given"}
      {at > 0 && (
        <span className="dx-steps" data-stopped={p.stopped || undefined} aria-hidden="true">
          {[1, 2, 3].map((n) => (
            <i key={n} data-on={n <= at || undefined} />
          ))}
        </span>
      )}
    </>
  );
};
const Pipeline = ({ rows, c }: { rows: PipelineRow[]; c: Care }) => (
  <div className="table-wrap">
    <table>
      <thead>
        <tr>
          <th>Medicine</th>
          <th>Stage for this disease</th>
          <th>Trials</th>
          <th>What is known</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((p) => (
          <tr key={p.name}>
            <td>
              <strong>{p.name}</strong>
              {(p.brand || p.company) && <span className="small"> ({[p.brand, p.company].filter(Boolean).join(", ")})</span>}
              {p.what && <div className="small muted">{p.what}</div>}
            </td>
            <td>
              <Stage p={p} />
            </td>
            <td className="small">
              {p.trials.length === 0 && "–"}
              {p.trials.slice(0, 4).map((t) => (
                <div key={t.id}>
                  <a href={`https://clinicaltrials.gov/study/${t.id}`} target="_blank" rel="noreferrer">
                    {t.id}
                  </a>{" "}
                  {[t.phase.toLowerCase(), t.status, t.ends && `end ${month(t.ends)}`].filter(Boolean).join(", ")}
                  {t.stopped && <div className="muted">Why: “{t.stopped}”</div>}
                </div>
              ))}
              {p.trials.length > 4 && <div className="muted">and {p.trials.length - 4} more</div>}
            </td>
            <td>
              {p.facts.length ? <Facts facts={p.facts} c={c} /> : !p.elsewhere && "–"}
              {p.elsewhere?.map((e) => (
                <div key={e.agency} className="dx-elsewhere">
                  Approved for something else in the {e.agency === "eu" ? "EU" : "US"}: <span className="small dx-quote">“{e.quote}”</span>{" "}
                  {e.url ? (
                    <a className="dx-src" href={e.url} target="_blank" rel="noreferrer">
                      {e.agency === "eu" ? "EMA" : "FDA label"}, {e.brand}
                    </a>
                  ) : (
                    <span className="small muted">{e.agency === "eu" ? "EMA" : "FDA label"}, {e.brand}</span>
                  )}
                </div>
              ))}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  </div>
);
/** Facts with their sources by name; pointing at one shows the words it stands on. */
const Facts = ({ facts, c, testid }: { facts: Statement[]; c: Care; testid?: string }) => {
  const by = new Map<string, CareSource>(c.sources.map((s) => [s.id, s]));
  return (
    <span data-testid={testid}>
      {facts.map((f) => (
        <span key={f.text} className="dx-fact">
          {f.text}{" "}
          {f.refs
            .filter((r, i) => by.has(r.id) && f.refs.findIndex((x) => x.id === r.id) === i)
            .map((r) => (
              <a key={r.id} className="dx-src" href={careUrl(by.get(r.id)!)} target="_blank" rel="noreferrer" title={`“${f.refs.filter((x) => x.id === r.id).map((x) => x.quote).join("” … “")}” (${by.get(r.id)!.title})`}>
                {careLabel(by.get(r.id)!)}
              </a>
            ))}{" "}
        </span>
      ))}
    </span>
  );
};

const Table = ({ rows, testid }: { rows: Medicine[]; testid?: string }) => (
  <div className="table-wrap">
    <table data-testid={testid}>
      <thead>
        <tr>
          <th>Medicine</th>
          <th>European Union (EMA)</th>
          <th>United States (FDA)</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.name}>
            <td>
              <strong>{r.name}</strong>
              {r.kind && <div className="small muted">{r.kind}</div>}
            </td>
            <Entry e={r.eu} none="Not on EMA's list" />
            <Entry e={r.us} none="Not in the FDA's labels" />
          </tr>
        ))}
      </tbody>
    </table>
  </div>
);
function Entry({ e, none }: { e?: AgencyEntry; none: string }): ReactNode {
  if (!e)
    return (
      <td className="muted" title={`${none} for this disease`}>
        –
      </td>
    );
  return (
    <td>
      {e.brands.map((b, i) => (
        <span key={b.name}>
          {i > 0 && ", "}
          {b.url ? (
            <a href={b.url} target="_blank" rel="noreferrer">
              {b.name}
            </a>
          ) : (
            b.name
          )}
          {b.marks.length > 0 && <span className="small muted"> ({b.marks.join(", ")})</span>}
        </span>
      ))}
      {e.others > 0 && <span className="small muted"> and {e.others} other {e.others === 1 ? "product" : "products"}</span>}
      <div className="small dx-quote">
        {e.related && <strong>Only for something that comes with it: </strong>}“{e.quote}”
      </div>
    </td>
  );
}

/** The whole overview on paper: both summaries, every table of the treatments and the papers behind the numbers. */
export function PaperDisease({ a }: { a: DiseaseOverviewAnswer }) {
  const text = a.text.state === "ready" ? a.text.data : null;
  const meds = a.medicines.state === "ready" ? a.medicines.data : null;
  const care = a.care?.state === "ready" ? a.care.data : null;
  const src = text ? numbered(text) : null;
  const how = text?.treatment.filter((p) => !(p.heading === "In development" && care?.pipeline.length)) ?? [];
  const pipeline = care ? [...care.pipeline.filter((p) => !p.stopped), ...care.pipeline.filter((p) => p.stopped)] : [];
  return (
    <>
      <h2>Disease overview</h2>
      {text && src && (
        <>
          <p className="pp-lead">
            {text.plain.map((s) => (
              <Said key={s.text} s={s} {...src} />
            ))}
          </p>
          <h3>Clinical summary</h3>
          <Parts parts={withCommon(text.clinical, a.figures)} {...src} extra={{ [COMMON]: <Common part={a.figures} /> }} />
        </>
      )}
      {(meds || care || how.length > 0) && <h3 className="pp-sub">Treatments</h3>}
      {src && how.length > 0 && <Parts parts={how} {...src} />}
      {meds && (
        <>
          <h4>{meds.sorted ? "Approved for it" : "Medicines whose official indication names the disease"}</h4>
          <div className="pp-approved">
            <Medicines m={meds} care={care} paper />
          </div>
        </>
      )}
      {care && care.practice.length > 0 && (
        <>
          <h4>Used in practice</h4>
          <div className="pp-practice">
            <Practice c={care} />
          </div>
        </>
      )}
      {care && pipeline.length > 0 && (
        <>
          <h4>In development</h4>
          <div className="pp-pipeline">
            <Pipeline rows={pipeline} c={care} />
          </div>
        </>
      )}
      {text && text.sources.length > 0 && (
        <>
          <h4>Papers behind the numbers</h4>
          <ol className="pp-refs">
            {text.sources.map((s) => (
              <li key={s.id}>
                <a href={pubmed(s.id)}>{s.title}</a> {s.journal}, {s.year}
              </li>
            ))}
          </ol>
        </>
      )}
    </>
  );
}

const KINDS = { guideline: "guideline", review: "review", chapter: "book chapter" };
function About({ a }: { a: DiseaseOverviewAnswer }) {
  const text = a.text.state === "ready" ? a.text : null;
  const meds = a.medicines.state === "ready" ? a.medicines : null;
  const care = a.care?.state === "ready" ? a.care : null;
  return (
    <Info title="About this overview" testid="dx-about">
      <p>
        For orientation, not medical advice. <strong>The summaries</strong> are written by Claude from reviews and guidelines in PubMed
        {text ? ` (${text.data.read} read, ${text.data.sources.length} used, ${date(text.at)})` : ""}. Every statement rests on words copied from a paper: point at its number to see them, click to open the paper. The hub checks that the words and
        every number stand in the paper, and a second reading by Claude leaves out what the words do not say{text && text.data.dropped > 0 ? ` (${text.data.dropped} left out here)` : ""}. Mostly abstracts are read; full articles only
        where their licence allows it.
      </p>
      <p>
        <strong>Approved for it:</strong> these medicines come from the agencies&apos; own files, in their own words: EMA&apos;s list of authorised medicines{meds && !meds.data.eu.failed ? ` (read ${date(meds.data.eu.read)})` : ""} and the FDA&apos;s current labels
        through openFDA{meds && !meds.data.us.failed ? ` (read ${date(meds.data.us.read)})` : ""}. Claude only sorts them: for the disease itself, or for something that comes with it.
      </p>
      {a.care && (
        <p>
          <strong>Used in practice and in development:</strong> looked for by Claude in PubMed, on ClinicalTrials.gov and on the web
          {care ? ` (${care.data.read.papers} papers, ${care.data.read.trials} trials, ${care.data.read.pages} web pages opened, ${date(care.at)})` : ""}. The same checks apply: every fact rests on words copied from the source named after it
          {care && care.data.dropped > 0 ? ` (${care.data.dropped} left out here)` : ""}. Whether a medicine is on an agency&apos;s list comes from that list; so does what a candidate is approved for elsewhere, and phase, status and end date of a trial come from the registry. Company pages say what the company says.
        </p>
      )}
      {a.figures?.state === "ready" && (
        <p>
          <strong>How common it is:</strong> official statistics first (Orphanet, WHO, Eurostat). For the rest Claude looks in PubMed, in free articles and on the websites of registers and institutes ({date(a.figures.at)}). Point at a figure to see the words it stands on, click to open its source. The
          hub checks that the number, its unit and its year stand there, and a second reading leaves out what the words do not say. Rates are shown per 100,000, so that countries can be read side by side.
        </p>
      )}
      <h3>Read before using it</h3>
      <ul>
        {a.figures?.state === "ready" && <li>Studies count in different years and ways (registers, insurance data, surveys): figures of two countries are not strictly comparable, and none says how many patients a hospital has.</li>}
        <li>What is in development and stopped is what was found, the most advanced first: not a complete list, above all for a common disease.</li>
        <li>&ldquo;Not on EMA&apos;s or FDA&apos;s list for it&rdquo; does not mean that it is approved nowhere: registers of single countries are not checked.</li>
        <li>EMA lists medicines authorised for the whole EU. Older ones authorised country by country (many generics, for example methotrexate tablets) are not on its list.</li>
        <li>A medicine whose official text uses only a wider or another name for the disease (insulin: &ldquo;diabetes mellitus&rdquo;) is not found. An empty list does not mean that nothing is used.</li>
        <li>For a few medicines (Humira, for example) EMA&apos;s list gives no indication: they are named beside the other brands of their substance, to be checked in their product information.</li>
        <li>Medicines can be approved for some patients only: read the official wording, and the full label behind the link.</li>
        <li>&ldquo;Other products&rdquo; are further brands, generics and biosimilars of the same substance.</li>
      </ul>
      {text && (
        <>
          <h3>Papers used</h3>
          <ol className="small" data-testid="dx-sources">
            {text.data.sources.map((s) => (
              <li key={s.id}>
                <a href={pubmed(s.id)} target="_blank" rel="noreferrer">
                  {s.title}
                </a>{" "}
                {s.journal}, {s.year} ({KINDS[s.kind]}
                {s.full ? `, full article read, ${s.full}` : ""})
              </li>
            ))}
          </ol>
        </>
      )}
      {care && care.data.sources.length > 0 && (
        <>
          <h3>Sources of the treatments</h3>
          <ul className="small" data-testid="dx-care-sources">
            {care.data.sources.map((s) => (
              <li key={s.id}>
                <a href={careUrl(s)} target="_blank" rel="noreferrer">
                  {s.title}
                </a>{" "}
                {careLabel(s)}
                {s.from === "page" ? `${s.dated ? `, ${s.dated}` : ""}, read ${date(s.read)}` : ""}
              </li>
            ))}
          </ul>
        </>
      )}
      <h3>Sources</h3>
      <p className="small muted">
        PubMed, PubMed Central and ClinicalTrials.gov, U.S. National Library of Medicine. Medicine data: European Medicines Agency (ema.europa.eu), © EMA; openFDA (open.fda.gov), U.S. Food and Drug Administration, CC0. The agencies do not endorse this tool.
      </p>
    </Info>
  );
}
