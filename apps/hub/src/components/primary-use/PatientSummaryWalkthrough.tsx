"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, useTransition } from "react";
import { SyntheticLabel } from "@/components/charts/common";
import { PuNav } from "./PuNav";
import { RegRef } from "@/components/ehds/RegRef";
import type { Excerpt } from "@/lib/ehds";
import { DemoPicker } from "@/components/DemoPicker";
import { useShowAll } from "@/components/ShowAll";
import type { DetailedChoices } from "@/lib/unify";
import type { PatientSummaryView } from "@/lib/patient-summary";
import { structuredView, type PsItem, type PsSection, type PsSource } from "@/lib/patient-summary-model";

type StageId = PatientSummaryView["content"]["stages"][number]["id"];
const NO_CHOICES: DetailedChoices = { areas: [] };
const STATUS_LABEL: Record<PsSection["status"], string> = { filled: "Filled", empty: "Nothing recorded", "not-held": "Not held", "not-applicable": "Not applicable" };
const released = (n: number) => (n > 0 && n < 10 ? "<10" : n.toLocaleString("en-GB"));

/**
 * The patient summary walkthrough (EHDS Primary use, roadmap). One synthetic patient's records in
 * a hospital's systems, linked, assembled into the 18 Annex I sections,
 * coded, checked, reviewed, made available and shown to the patient. Illustrative only.
 */
export function PatientSummaryWalkthrough({
  view,
  choices = NO_CHOICES,
  refs,
  initial,
  embed = false,
}: {
  view: PatientSummaryView;
  choices?: DetailedChoices;
  refs: Record<string, Excerpt>;
  initial?: StageId;
  embed?: boolean;
}) {
  const router = useRouter();
  const [loading, startTransition] = useTransition();
  const stages = view.content.stages;
  const [i, setI] = useState(Math.max(0, stages.findIndex((s) => s.id === initial)));
  const pending = useMemo(() => view.model.items.filter((x) => x.review), [view]);
  const [approved, setApproved] = useState<Set<string>>(() => new Set());
  // Presenter notes: what to say and point at in each stage; the choice is remembered on this browser.
  const [notesOn, setNotesOn] = useState(false);
  useEffect(() => setNotesOn(localStorage.getItem("ps-notes") === "on"), []);
  const toggleNotes = () =>
    setNotesOn((on) => {
      localStorage.setItem("ps-notes", on ? "off" : "on");
      return !on;
    });
  const stage = stages[i];
  // In slides the clinician's confirmations are taken as made from the check stage on.
  const effApproved = embed && stages.findIndex((s) => s.id === "check") <= i ? new Set(pending.map((x) => x.key)) : approved;
  const approve = (keys: string[]) => setApproved((a) => new Set([...a, ...keys]));
  const go = (q: Record<string, string>) => {
    const p = new URLSearchParams({ ...q, stage: stage.id });
    startTransition(() => router.push(`/ehds/primary-use/patient-summary?${p}`, { scroll: false }));
  };

  const panel = <StagePanel id={stage.id} view={view} refs={refs} approved={effApproved} onApprove={approve} embed={embed} />;

  if (embed)
    return (
      <div className="uf uf-embed ps" data-testid="patient-summary" data-stage={stage.id}>
        <div className="uf-embed-head">
          <p className="uf-q">
            <span className="uf-n">{i + 1}</span> {stage.title}: <span className="muted">{stage.question}</span>
          </p>
          <SyntheticLabel />
        </div>
        {panel}
      </div>
    );

  return (
    <div className={`uf ps ${loading ? "refetching" : ""}`} data-testid="patient-summary" data-stage={stage.id}>
      <div className="uf-top">
        <div>
          <PuNav />
          <h1>Patient summary service</h1>
        </div>
        <div className="ps-controls">
          <button type="button" className="secondary ps-notes-toggle" aria-pressed={notesOn} onClick={toggleNotes} data-testid="ps-notes-toggle">
            Presenter notes {notesOn ? "on" : "off"}
          </button>
          <DemoPicker value={view.indication.id} options={view.indications} choices={choices} detailed={view.detailed} testId="ps-indication" onPick={(q) => go(q as Record<string, string>)} />
        </div>
      </div>
      <p className="uf-framing small muted" data-testid="ps-framing">
        {view.content.framing}
      </p>

      <div className="uf-glance card" data-testid="ps-glance">
        <div className="uf-glance-side">
          <span className="uf-glance-label">
            In: one hospital ({view.site.name})
          </span>
          <span>
            <strong>{view.model.counts.systems}</strong> source systems · <strong>{view.model.counts.rawRecords.toLocaleString("en-GB")}</strong> records ·{" "}
            <strong>{view.diagnoses}</strong> diagnoses
          </span>
        </div>
        <span className="uf-glance-arrow" aria-hidden="true">
          →
        </span>
        <div className="uf-glance-side">
          <span className="uf-glance-label">Out: one patient summary</span>
          <span>
            <strong>{view.model.counts.filled}</strong> of 18 sections filled · <strong>{view.model.counts.duplicates}</strong>{" "}
            {view.model.counts.duplicates === 1 ? "duplicate" : "duplicates"} kept once · <strong>{view.model.counts.review}</strong>{" "}
            {view.model.counts.review === 1 ? "item" : "items"} for review
          </span>
        </div>
        <SyntheticLabel />
      </div>

      <ol className="uf-pipe" aria-label="Stages">
        {stages.map((s, k) => (
          <li key={s.id} className={k === i ? "active" : k < i ? "done" : ""}>
            <button type="button" onClick={() => setI(k)} aria-current={k === i ? "step" : undefined} data-testid={`ps-stage-${s.id}`}>
              <span className="uf-n">{k < i ? "✓" : k + 1}</span> {s.title}
            </button>
          </li>
        ))}
      </ol>

      <div className="uf-grid">
        <aside className="card uf-stage" aria-live="polite">
          <p className="uf-stage-n">
            Stage {i + 1} of {stages.length}
          </p>
          <h2>{stage.title}</h2>
          <p className="uf-q">{stage.question}</p>
          <p>{stage.explain}</p>
          {notesOn && (
            <div className="ps-notes" data-testid="ps-notes">
              <p className="ps-notes-h">Say</p>
              <p>&ldquo;{stage.notes.say}&rdquo;</p>
              <p className="ps-notes-h">Point at</p>
              <ul>
                {stage.notes.point.map((x) => (
                  <li key={x}>{x}</li>
                ))}
              </ul>
            </div>
          )}
          <div className="pattern-controls">
            <button type="button" className="secondary" onClick={() => setI(i - 1)} disabled={i === 0}>
              ‹ Back
            </button>
            <button type="button" onClick={() => setI(i + 1)} disabled={i === stages.length - 1} data-testid="ps-next">
              Next ›
            </button>
          </div>
          {i === stages.length - 1 && (
            <div className="pu-next" data-testid="ps-what-next">
              <p className="uf-q">What next?</p>
              <a href={`/ehds/primary-use/categories/e-prescriptions?${view.detailed ? `patient=${view.detailed.key}` : `indication=${view.indication.id}`}`}>See this patient in the other five categories →</a>
              <a href="/ehds/primary-use/sample">Plan it for a hospital: the integration roadmap →</a>
            </div>
          )}
        </aside>
        <section className="card uf-panel" aria-label={stage.title}>
          {panel}
        </section>
      </div>
    </div>
  );
}

function StagePanel({
  id,
  view,
  refs,
  approved,
  onApprove,
  embed,
}: {
  id: StageId;
  view: PatientSummaryView;
  refs: Record<string, Excerpt>;
  approved: Set<string>;
  onApprove: (keys: string[]) => void;
  embed: boolean;
}) {
  const m = view.model;
  if (embed && id === "sources") return <SourcesCompact view={view} />;
  if (embed && id === "assemble") return <AssembleCompact view={view} approved={approved} />;
  if (embed && id === "deliver") return <DeliverCompact view={view} approved={approved} />;
  switch (id) {
    case "sources":
      return (
        <div className={`uf-sources ${view.detailed ? "uf-sources-long" : ""}`} data-testid="ps-sources">
          {m.sources.map((s) => (
            <SourceCard key={s.id} s={s} />
          ))}
        </div>
      );
    case "link":
      return <LinkPanel view={view} />;
    case "assemble":
      return <SectionsPanel view={view} approved={approved} mode="assemble" />;
    case "code":
      return <CodePanel items={m.items} names={new Map(m.sources.map((v) => [v.id, v.name]))} embed={embed} detailed={!!view.detailed} />;
    case "check":
      return <CheckPanel view={view} approved={approved} onApprove={onApprove} embed={embed} />;
    case "deliver":
      return <DeliverPanel view={view} approved={approved} embed={embed} />;
    case "patient":
      return <PatientPanel view={view} refs={refs} approved={approved} />;
  }
}

function SourceCard({ s }: { s: PsSource }) {
  const { rows, more } = useShowAll(s.rows, s.total === undefined ? Infinity : 8, "listed");
  return (
    <article className={`uf-source uf-source-${s.kind}`} data-testid="ps-source">
      <header>
        <strong>{s.name}</strong>
        <span className="tag">{s.kind === "unstructured" ? "free text" : "structured"}</span>
      </header>
      <p className="uf-meta">
        {s.idLabel}: <code>{s.idValue}</code> · dates <code>{s.dateFormat}</code>
      </p>
      {s.text ? (
        <p className="uf-note">{s.text}</p>
      ) : s.rows.length ? (
        <div className="uf-scroll">
          <table className="uf-raw">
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
        <p className="small muted">No records for this patient.</p>
      )}
      {more}
      {!!s.total && s.total > s.rows.length && (
        <p className="small muted dp-src-note">
          {s.rows.length} of {s.total} records in the summary
        </p>
      )}
    </article>
  );
}

function LinkPanel({ view }: { view: PatientSummaryView }) {
  return (
    <div data-testid="ps-link">
      <table className="ev-table">
        <thead>
          <tr>
            <th scope="col">System</th>
            <th scope="col">Identifier in that system</th>
            <th scope="col" />
          </tr>
        </thead>
        <tbody>
          {view.model.links.map((l) => (
            <tr key={l.system}>
              <td>{l.systemName}</td>
              <td>
                {l.idLabel}: <code>{l.idValue}</code>
              </td>
              <td>
                → <code>{view.model.patientId}</code>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="small muted">
        {view.model.links.length} systems, {new Set(view.model.links.map((l) => l.idValue)).size} identifiers, one synthetic patient. Identifiers are synthetic.
      </p>
    </div>
  );
}

function ItemLine({ x, approved, names, showSource = true }: { x: PsItem; approved: Set<string>; names: Map<string, string>; showSource?: boolean }) {
  const waiting = x.review && !approved.has(x.key);
  return (
    <li className={`ps-item ${waiting ? "ps-waiting" : ""}`} data-testid={`ps-item-${x.key}`}>
      <span className="ps-item-label">{x.label}</span>
      {x.status && <span className={`ps-chip ps-chip-${x.status}`}>{x.status}</span>}
      {x.detail && <span className="ps-item-detail">{x.detail}</span>}
      {showSource && (
        <span className="ps-item-src">
          {names.get(x.system)}
          {x.origin === "free-text" ? " (free text)" : ""}
          {x.duplicates.length > 0 && <> · also in {x.duplicates.map((v) => names.get(v.system)).join(", ")}, kept once</>}
          {x.data === "supplement" && <> · synthetic supplement</>}
          {x.ask && <> · {x.ask}</>}
        </span>
      )}
      {waiting && <span className="ps-chip ps-chip-review">awaiting review</span>}
    </li>
  );
}

function SectionsPanel({ view, approved, mode }: { view: PatientSummaryView; approved: Set<string>; mode: "assemble" | "document" }) {
  const byKey = new Map(view.model.items.map((x) => [x.key, x]));
  const names = new Map(view.model.sources.map((v) => [v.id, v.name]));
  return (
    <ol className="ps-sections" data-testid={mode === "assemble" ? "ps-assemble" : "ps-document"}>
      {view.model.sections.map((s) => {
        const items = s.items.map((k) => byKey.get(k)!).filter((x) => mode === "assemble" || !x.review || approved.has(x.key));
        // In the document, a section whose items all wait for review is not shared yet.
        const waiting = mode === "document" && s.status === "filled" && !items.length;
        return (
          <li key={s.n} className={`ps-section ps-${s.status}`} data-testid={`ps-section-${s.id}`}>
            <header>
              <span className="ps-n">{s.n}</span>
              <strong title={`Annex I: ${s.annexText}`}>{s.name}</strong>
              <span className={`ps-status ps-status-${waiting ? "not-held" : s.status}`}>{waiting ? "Awaiting review" : STATUS_LABEL[s.status]}</span>
            </header>
            {items.length ? (
              <SectionItems items={items} approved={approved} names={names} showSource={mode === "assemble"} />
            ) : (
              <p className="small muted">{waiting ? "Not shared until a clinician confirms it." : s.note}</p>
            )}
            {items.length > 0 && s.note && mode === "assemble" && <p className="small muted dp-src-note">{s.note}</p>}
          </li>
        );
      })}
    </ol>
  );
}

function SectionItems({ items, approved, names, showSource }: { items: PsItem[]; approved: Set<string>; names: Map<string, string>; showSource: boolean }) {
  const { rows, more } = useShowAll(items, 6);
  return (
    <>
      <ul>
        {rows.map((x) => (
          <ItemLine key={x.key} x={x} approved={approved} names={names} showSource={showSource} />
        ))}
      </ul>
      {more}
    </>
  );
}

function CodePanel({ items, names, embed, detailed }: { items: PsItem[]; names: Map<string, string>; embed: boolean; detailed: boolean }) {
  const coded = items.filter((x) => x.local);
  const { rows, more } = useShowAll(coded, 25, "coded items");
  return (
    <div data-testid="ps-code">
      <div className={embed ? "" : "uf-scroll"}>
        <table className="ev-table ps-code">
          <thead>
            <tr>
              <th scope="col">Item</th>
              <th scope="col">Local code (system)</th>
              <th scope="col">{detailed ? "Standard code" : "Standard code (synthetic vocabulary)"}</th>
              <th scope="col">ICD-10</th>
            </tr>
          </thead>
          <tbody>
            {(embed ? coded.slice(0, 9) : rows).map((x) => (
              <tr key={x.key}>
                <td>{x.label}</td>
                <td>
                  <code>{x.local}</code> <span className="small muted">{names.get(x.system)}</span>
                </td>
                <td>{x.standard ? <code title={x.standard.code && x.standard.name}>{x.standard.code ?? x.standard.conceptId}</code> : "·"}</td>
                <td>{x.icd10 ? <code title={x.icd10.text}>{x.icd10.code}</code> : ""}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!embed && more}
      </div>
      <p className="small muted">
        {detailed
          ? "SNOMED CT, LOINC, RxNorm and CVX codes from the patient's history. Which coding systems the exchange format will use is set by implementing acts. Problems also carry an ICD-10 code."
          : "Concept ids are from the demo's synthetic vocabulary, standing in for the coding systems the exchange format will set. Problems also carry an ICD-10 code."}
      </p>
    </div>
  );
}

function CheckPanel({ view, approved, onApprove, embed }: { view: PatientSummaryView; approved: Set<string>; onApprove: (k: string[]) => void; embed: boolean }) {
  const m = view.model;
  const waiting = m.items.filter((x) => x.review && !approved.has(x.key));
  return (
    <div className="ps-check" data-testid="ps-check">
      <div className="ps-grid18" aria-label="Sections">
        {m.sections.map((s) => (
          <span key={s.n} className={`ps-cell ps-cell-${s.status}`} title={`${s.n}. ${s.name}: ${STATUS_LABEL[s.status]}`}>
            {s.n}
          </span>
        ))}
      </div>
      <p className="ps-legend small">
        {(["filled", "empty", "not-held", "not-applicable"] as const).map((k) => (
          <span key={k}>
            <span className={`ps-cell ps-cell-${k}`} /> {STATUS_LABEL[k]}
          </span>
        ))}
      </p>
      <ul className="ps-checks">
        {m.checks.map((c) => (
          <li key={c.check} className={`ps-check-${c.group === "Review" ? (waiting.length ? "flag" : "pass") : c.status}`}>
            <strong>{c.group === "Review" ? `${c.group}: ` : ""}</strong>
            {c.check} <span className="muted small">{c.group === "Review" ? `${waiting.length} item(s) waiting for review` : c.note}</span>
          </li>
        ))}
      </ul>
      <div className="ps-review" data-testid="ps-review">
        <div className="eh-fig-head">
          <h3 className="eh-h3">For a clinician to confirm</h3>
          {!embed && waiting.length > 0 && (
            <button type="button" onClick={() => onApprove(waiting.map((x) => x.key))} data-testid="ps-approve-all">
              Confirm all ({waiting.length})
            </button>
          )}
        </div>
        {m.items.filter((x) => x.review).length ? (
          <ul className="ps-review-list">
            {m.items
              .filter((x) => x.review)
              .slice(0, embed && view.detailed ? 5 : undefined)
              .map((x) => (
                <li key={x.key}>
                  <span>
                    <strong>{x.label}</strong> <span className="small muted">({x.ask ?? `free text in ${m.sources.find((v) => v.id === x.system)?.name}`})</span>
                  </span>
                  {approved.has(x.key) ? (
                    <span className="ok small">Confirmed</span>
                  ) : embed ? (
                    <span className="ps-chip ps-chip-review">awaiting review</span>
                  ) : (
                    <button type="button" className="secondary" onClick={() => onApprove([x.key])}>
                      Confirm
                    </button>
                  )}
                </li>
              ))}
          </ul>
        ) : (
          <p className="small muted">Nothing to confirm: every item came from a structured source.</p>
        )}
      </div>
      {!embed && (
        <details className="ps-site" data-testid="ps-site-checks">
          <summary>
            {view.detailed
              ? `Across the detailed patients: section completeness for ${view.site.patients === 1 ? "the one patient" : `all ${view.site.patients} patients`} with ${view.detailed.diseaseName}`
              : `Across the synthetic site: section completeness for all ${released(view.site.patients)} patients with ${view.indication.name.toLowerCase()}`}
          </summary>
          <table className="ev-table">
            <thead>
              <tr>
                <th scope="col">Section</th>
                <th scope="col">Patients with it filled</th>
                <th scope="col" />
              </tr>
            </thead>
            <tbody>
              {view.siteChecks.map((s) => (
                <tr key={s.n}>
                  <td>
                    {s.n}. {s.name}
                  </td>
                  <td>
                    {s.status === "not-held" ? "·" : `${view.detailed ? s.filled : released(s.filled)} of ${view.detailed ? s.applicable : released(s.applicable)} (${s.applicable ? Math.round((100 * s.filled) / s.applicable) : 0}%)`}
                  </td>
                  <td className={s.status === "pass" ? "ok" : "pu-flag"}>{s.status === "not-held" ? "Not held at this hospital" : s.status === "flag" ? "Gap: under 50%" : ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="small muted">{view.detailed ? "Computed on the uploaded synthetic patients." : "Computed live on synthetic data, including the synthetic supplements."} Illustrative (synthetic data).</p>
        </details>
      )}
    </div>
  );
}

function trail(x: PsItem, view: PatientSummaryView, approved: Set<string>): string[] {
  const name = (id: string) => view.model.sources.find((v) => v.id === id)?.name ?? id;
  const link = view.model.links.find((l) => l.system === x.system);
  const sec = view.model.sections.find((s) => s.id === x.section)!;
  return [
    `Recorded in ${name(x.system)}: ${x.raw}`,
    link ? `Linked by ${link.idLabel} ${link.idValue} to ${view.model.patientId}` : "",
    ...x.duplicates.map((d) => `Same fact in ${name(d.system)} (${d.raw}): kept once`),
    `Placed in section ${sec.n}, ${sec.name}`,
    x.local && x.standard ? `Coded ${x.local} → ${x.standard.code ?? x.standard.conceptId}${x.icd10 ? `, ICD-10 ${x.icd10.code}` : ""}` : "",
    x.review ? (approved.has(x.key) ? "Confirmed by the responsible clinician" : "Awaiting clinician review: not shared yet") : "",
  ].filter(Boolean);
}

function DeliverPanel({ view, approved, embed }: { view: PatientSummaryView; approved: Set<string>; embed: boolean }) {
  const [sel, setSel] = useState(view.model.items.find((x) => x.section === "medicines")?.key ?? view.model.items[0]?.key);
  const waiting = view.model.items.filter((x) => x.review && !approved.has(x.key)).length;
  const json = useMemo(() => JSON.stringify(structuredView(view.model, approved), null, 2), [view, approved]);
  const x = view.model.items.find((v) => v.key === sel);
  return (
    <div className="ps-deliver" data-testid="ps-deliver">
      <div className="ps-deliver-grid">
        <div>
          <h3 className="eh-h3">The summary, in Annex I order</h3>
          {waiting > 0 && <p className="ps-chip ps-chip-review">{waiting} item(s) awaiting review are not shared yet</p>}
          <SectionsPanel view={view} approved={approved} mode="document" />
        </div>
        <div>
          <h3 className="eh-h3">Made available (simulated)</h3>
          <ol className="ps-log" data-testid="ps-handover">
            <li>Summary issued in a structured form (illustrative)</li>
            <li>Made available to the national services (simulated)</li>
            <li>Available to the patient through an access service (simulated)</li>
          </ol>
          {!embed && (
            <>
              <h3 className="eh-h3">Where each item came from</h3>
              <label className="ev-picker small">
                Item:{" "}
                <select value={sel} onChange={(e) => setSel(e.target.value)} data-testid="ps-lineage-pick">
                  {view.model.items.map((v) => (
                    <option key={v.key} value={v.key}>
                      {view.model.sections.find((s) => s.id === v.section)!.n}. {v.label}
                    </option>
                  ))}
                </select>
              </label>
              {x && (
                <ol className="ps-trail" data-testid="ps-lineage">
                  {trail(x, view, approved).map((t) => (
                    <li key={t}>{t}</li>
                  ))}
                </ol>
              )}
              <details className="ps-json">
                <summary>Structured view (illustrative, not the European EHR exchange format)</summary>
                <pre>{json}</pre>
              </details>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

const PLAIN: Record<string, string> = {
  personal: "About you",
  contact: "How to reach you",
  insurance: "Your insurance",
  allergies: "Allergies",
  alerts: "Things your care team should know",
  vaccinations: "Your vaccinations",
  problems: "Your health conditions",
  history: "Your medical history",
  devices: "Devices and implants",
  procedures: "Operations and procedures",
  functional: "How you are managing day to day",
  medicines: "Your medicines",
  social: "Lifestyle",
  pregnancy: "Pregnancies",
  "patient-provided": "What you told us",
  results: "Test results",
  plan: "What happens next",
  rare: "Rare disease",
};

function PatientItems({ items, children }: { items: PsItem[]; children: (x: PsItem) => React.ReactNode }) {
  const { rows, more } = useShowAll(items, 6);
  return (
    <>
      <ul>{rows.map(children)}</ul>
      {more}
    </>
  );
}

function PatientPanel({ view, refs, approved }: { view: PatientSummaryView; refs: Record<string, Excerpt>; approved: Set<string> }) {
  const byKey = new Map(view.model.items.map((x) => [x.key, x]));
  const access = refs["ehds-a3-1"];
  return (
    <div className="ps-patient" data-testid="ps-patient">
      <div className="ps-phone">
        <p className="ps-phone-head">Your health summary · illustrative access service</p>
        {view.model.sections
          .filter((s) => s.status === "filled")
          .map((s) => {
            const items = s.items.map((k) => byKey.get(k)!).filter((x) => !x.review || approved.has(x.key));
            if (!items.length) return null;
            return (
              <section key={s.n}>
                <h4>{PLAIN[s.id] ?? s.name}</h4>
                <PatientItems items={items}>
                  {(x) => (
                    <li key={x.key}>
                      {x.label}
                      {x.status === "past" ? " (past)" : ""}
                      {x.detail && s.id !== "history" ? <span className="muted"> · {x.detail}</span> : s.id === "history" ? <span className="muted"> {x.detail}</span> : null}
                    </li>
                  )}
                </PatientItems>
              </section>
            );
          })}
      </div>
      <aside className="ps-patient-side">
        <h3 className="eh-h3">What changes for the patient</h3>
        <ul>
          <li>Plain headings instead of section numbers.</li>
          <li>Only confirmed items: anything awaiting review is not shown.</li>
          <li>No codes, system names or internal identifiers.</li>
          <li>Sections with nothing recorded are left out.</li>
        </ul>
        <div className="small muted">
          Illustrative: not a national service. On patients&apos; access to their data, see <RegRef e={access} />
        </div>
      </aside>
    </div>
  );
}

// ---------- compact versions for slides (~900 x 410 frame) ----------

function SectionGrid({ view }: { view: PatientSummaryView }) {
  return (
    <ol className="ps-grid-named">
      {view.model.sections.map((s) => (
        <li key={s.n} className={`ps-gn ps-gn-${s.status}`}>
          <span className={`ps-cell ps-cell-${s.status}`}>{s.n}</span>
          <span>{s.name}</span>
        </li>
      ))}
    </ol>
  );
}

function DeliverCompact({ view, approved }: { view: PatientSummaryView; approved: Set<string> }) {
  const m = view.model;
  const confirmed = m.items.filter((x) => x.review && approved.has(x.key)).length;
  return (
    <div className="ps-compact ps-compact-deliver" data-testid="ps-deliver">
      <div>
        <p className="ps-compact-title">One patient summary, in the 18 sections of Annex I</p>
        <SectionGrid view={view} />
        <p className="ps-legend small">
          {(["filled", "empty", "not-held", "not-applicable"] as const).map((k) => (
            <span key={k}>
              <span className={`ps-cell ps-cell-${k}`} /> {STATUS_LABEL[k]}
            </span>
          ))}
        </p>
      </div>
      <aside>
        <dl className="ps-kpis">
          <div>
            <dt>{m.counts.systems}</dt>
            <dd>source systems</dd>
          </div>
          <div>
            <dt>{m.counts.filled}/18</dt>
            <dd>sections filled</dd>
          </div>
          <div>
            <dt>{m.counts.duplicates}</dt>
            <dd>duplicate records kept once</dd>
          </div>
          <div>
            <dt>{confirmed}</dt>
            <dd>items confirmed by a clinician</dd>
          </div>
        </dl>
        <ol className="ps-log" data-testid="ps-handover">
          <li>Issued in a structured form (illustrative)</li>
          <li>Made available to the national services (simulated)</li>
          <li>Available to the patient (simulated)</li>
        </ol>
      </aside>
    </div>
  );
}

const TELLING = ["problems", "medicines", "results", "allergies", "devices", "patient-provided"];

function AssembleCompact({ view, approved }: { view: PatientSummaryView; approved: Set<string> }) {
  const most = view.detailed ? 2 : 3;
  const byKey = new Map(view.model.items.map((x) => [x.key, x]));
  const names = new Map(view.model.sources.map((v) => [v.id, v.name]));
  return (
    <ol className="ps-sections ps-compact-sections" data-testid="ps-assemble">
      {view.model.sections
        .filter((s) => TELLING.includes(s.id))
        .map((s) => {
          const items = s.items.map((k) => byKey.get(k)!);
          return (
            <li key={s.n} className={`ps-section ps-${s.status}`} data-testid={`ps-section-${s.id}`}>
              <header>
                <span className="ps-n">{s.n}</span>
                <strong>{s.name}</strong>
                <span className={`ps-status ps-status-${s.status}`}>{STATUS_LABEL[s.status]}</span>
              </header>
              {items.length ? (
                <ul>
                  {items.slice(0, most).map((x) => (
                    <li key={x.key} className="ps-item">
                      <span className="ps-item-label">{x.label}</span>
                      {x.status && <span className={`ps-chip ps-chip-${x.status}`}>{x.status}</span>}
                      <span className="ps-item-src">
                        {names.get(x.system)}
                        {x.duplicates.length > 0 && <> · also in {x.duplicates.map((v) => names.get(v.system)).join(", ")}, kept once</>}
                        {x.review && !approved.has(x.key) && <> · awaiting review</>}
                      </span>
                    </li>
                  ))}
                  {items.length > most && <li className="small muted">and {items.length - most} more</li>}
                </ul>
              ) : (
                <p className="small muted">{s.note}</p>
              )}
            </li>
          );
        })}
    </ol>
  );
}

function SourcesCompact({ view }: { view: PatientSummaryView }) {
  return (
    <div className="ps-compact-sources" data-testid="ps-sources">
      {view.model.sources.map((s) => (
        <article key={s.id} className={`uf-source uf-source-${s.kind}`} data-testid="ps-source">
          <header>
            <strong>{s.name}</strong>
          </header>
          <p className="uf-meta">
            {s.idLabel}: <code>{s.idValue}</code>
          </p>
          {s.text ? (
            <p className="uf-note">{s.text.length > 160 ? `${s.text.slice(0, 157)}…` : s.text}</p>
          ) : (
            <ul className="ps-rows">
              {s.rows.slice(0, 3).map((r, k) => (
                <li key={k}>
                  <code>{r.join(" | ")}</code>
                </li>
              ))}
              {s.rows.length > 3 && <li className="small muted">and {(s.total ?? s.rows.length) - 3} more</li>}
              {!s.rows.length && <li className="small muted">No records for this patient.</li>}
            </ul>
          )}
        </article>
      ))}
    </div>
  );
}
