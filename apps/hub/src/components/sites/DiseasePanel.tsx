"use client";

import { useEffect, useId, useState, type ReactNode } from "react";
import type { DiseaseOverviewAnswer, PartState } from "@/lib/disease-overview";
import type { AgencyEntry, Medicine, MedicineList, OverviewSource, OverviewText, Part, Statement } from "@/lib/disease-overview-model";
import { forIt } from "@/lib/disease-overview-model";
import { Info } from "./Info";

const date = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const pubmed = (id: string) => `https://pubmed.ncbi.nlm.nih.gov/${id}/`;
/** The panel stays as it was left when the page changes its view. */
let leftOpen = false;
const ASK_AGAIN_MS = 3000;
/** Medicines shown before "Show all". */
const FIRST = 10;

/** `condition` empty: an overview kept with a saved search, shown as it was that day; nothing is asked for. */
export function DiseasePanel({ condition, first }: { condition: string; first: DiseaseOverviewAnswer }) {
  const [a, setA] = useState(first);
  const [open, setOpen] = useState(leftOpen);
  const body = useId();
  useEffect(() => {
    if (!condition) return;
    // Asked once even when all is there: the server then renews what has become old.
    let stop = false;
    let timer: ReturnType<typeof setTimeout>;
    let failures = 0;
    const ask = async () => {
      try {
        const res = await fetch(`/sites/overview?condition=${encodeURIComponent(condition)}`);
        if (!res.ok) throw new Error(String(res.status));
        const next = (await res.json()) as DiseaseOverviewAnswer;
        if (stop) return;
        failures = 0;
        setA(next);
        if (next.text.state === "working" || next.medicines.state === "working") timer = setTimeout(ask, ASK_AGAIN_MS);
      } catch {
        if (!stop && ++failures < 10) timer = setTimeout(ask, ASK_AGAIN_MS * 2);
      }
    };
    void ask();
    return () => {
      stop = true;
      clearTimeout(timer);
    };
  }, [condition]);

  const text = a.text.state === "ready" ? a.text.data : null;
  const meds = a.medicines.state === "ready" ? a.medicines.data : null;
  const some = !!text || !!meds?.treats.length || !!meds?.related.length;
  const toggle = (to: boolean) => {
    leftOpen = to;
    setOpen(to);
  };
  return (
    <section className="sx-panel dx" data-testid="dx" data-open={open} data-ready={a.text.state !== "working" && a.medicines.state !== "working"} aria-label="Disease overview">
      <div className="dx-head">
        <h2>Disease overview</h2>
        <About a={a} />
        {some && (
          <button type="button" className="dx-more" aria-expanded={open} aria-controls={body} onClick={() => toggle(!open)} data-testid="dx-toggle">
            {open ? "Show less" : "Show the whole overview"}
          </button>
        )}
      </div>
      <div id={body}>
        {text ? <Text t={text} /> : <Waiting part={a.text} what="The overview" testid="dx-text-state" />}
        {meds ? <Medicines m={meds} open={open} onOpen={() => toggle(true)} /> : <Waiting part={a.medicines} what="Approved medicines" testid="dx-meds-state" />}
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

function Text({ t }: { t: OverviewText }) {
  const n = new Map(t.sources.map((s, i) => [s.id, i + 1]));
  const by = new Map(t.sources.map((s) => [s.id, s]));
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
        <Parts parts={t.clinical} n={n} by={by} />
      </section>
      {t.treatment.length > 0 && (
        <section data-testid="dx-treatment">
          <h3>Treatment</h3>
          <Parts parts={t.treatment} n={n} by={by} />
        </section>
      )}
    </div>
  );
}
type Sources = { n: Map<string, number>; by: Map<string, OverviewSource> };
const Parts = ({ parts, ...src }: { parts: Part[] } & Sources) => (
  <dl>
    {parts.map((p) => (
      <div key={p.heading}>
        <dt>{p.heading}</dt>
        <dd>
          {p.points.map((s) => (
            <Said key={s.text} s={s} {...src} />
          ))}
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

function Medicines({ m, open, onOpen }: { m: MedicineList; open: boolean; onOpen: () => void }) {
  const [all, setAll] = useState(false);
  const eu = m.treats.filter((x) => forIt(x.eu)).length;
  const us = m.treats.filter((x) => forIt(x.us)).length;
  const failed = ([["EMA", m.eu], ["FDA", m.us]] as const).filter(([, a]) => a.failed).map(([n]) => n);
  return (
    <section className="dx-meds" data-testid="dx-medicines">
      <h3>
        {m.sorted ? "Approved medicines" : "Medicines whose official indication names the disease"}{" "}
        {m.treats.length > 0 && (
          <small data-testid="dx-med-count">
            {m.treats.length} {m.treats.length === 1 ? "substance" : "substances"}: {failed.includes("EMA") ? "" : `${eu} in the EU (EMA)`}
            {failed.length ? "" : ", "}
            {failed.includes("FDA") ? "" : `${us} in the US (FDA)`}
          </small>
        )}
      </h3>
      {failed.length > 0 && <p className="small issue-warning">{failed.join(" and ")}&apos;s list could not be read just now, so its medicines are missing here.</p>}
      {m.treats.length === 0 ? (
        <p className="small" data-testid="dx-no-medicine">
          No medicine on EMA&apos;s or FDA&apos;s list names this disease as what it treats.
        </p>
      ) : open ? (
        <>
          <Table rows={all ? m.treats : m.treats.slice(0, FIRST)} testid="dx-table" />
          {m.treats.length > FIRST && (
            <button type="button" className="dx-more" onClick={() => setAll(!all)} data-testid="dx-all">
              {all ? `Show the first ${FIRST}` : `Show all ${m.treats.length}`}
            </button>
          )}
        </>
      ) : (
        <p className="dx-names">
          {m.treats.slice(0, 12).map((x) => x.name).join(", ")}
          {m.treats.length > 12 && (
            <>
              {" "}
              and{" "}
              <button type="button" className="dx-more" onClick={onOpen}>
                {m.treats.length - 12} more
              </button>
            </>
          )}
        </p>
      )}
      {open && m.related.length > 0 && (
        <details className="dx-related" data-testid="dx-related">
          <summary>
            Approved for something that comes with it, such as a complication or a test ({m.related.length})
          </summary>
          <Table rows={m.related} />
        </details>
      )}
    </section>
  );
}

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

const KINDS = { guideline: "guideline", review: "review", chapter: "book chapter" };
function About({ a }: { a: DiseaseOverviewAnswer }) {
  const text = a.text.state === "ready" ? a.text : null;
  const meds = a.medicines.state === "ready" ? a.medicines : null;
  return (
    <Info title="About this overview" testid="dx-about">
      <p>
        For orientation, not medical advice. <strong>The summaries</strong> are written by Claude from reviews and guidelines in PubMed
        {text ? ` (${text.data.read} read, ${text.data.sources.length} used, ${date(text.at)})` : ""}. Every statement rests on words copied from a paper: point at its number to see them, click to open the paper. The hub checks that the words and
        every number stand in the paper, and a second reading by Claude leaves out what the words do not say{text && text.data.dropped > 0 ? ` (${text.data.dropped} left out here)` : ""}. Mostly abstracts are read; full articles only
        where their licence allows it.
      </p>
      <p>
        <strong>Approved medicines</strong> come from the agencies&apos; own files, in their own words: EMA&apos;s list of authorised medicines{meds && !meds.data.eu.failed ? ` (read ${date(meds.data.eu.read)})` : ""} and the FDA&apos;s current labels
        through openFDA{meds && !meds.data.us.failed ? ` (read ${date(meds.data.us.read)})` : ""}. Claude only sorts them: for the disease itself, or for something that comes with it.
      </p>
      <h3>Read before using it</h3>
      <ul>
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
      <h3>Sources</h3>
      <p className="small muted">
        PubMed and PubMed Central, U.S. National Library of Medicine. Medicine data: European Medicines Agency (ema.europa.eu), © EMA; openFDA (open.fda.gov), U.S. Food and Drug Administration, CC0. The agencies do not endorse this tool.
      </p>
    </Info>
  );
}
