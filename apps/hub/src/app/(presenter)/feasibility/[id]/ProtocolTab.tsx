import type { ReactNode } from "react";
import { BusyButton } from "@/components/feasibility/BusyButton";
import type { LoadedStudy } from "@/lib/feasibility";
import { DOMAIN_LABEL, KIND_LABEL, valuesText, type StudyTypeDef } from "@/lib/feasibility-model";
import { findQuote, foldWithMap } from "@/lib/protocol-check";
import { decideProposal, readWithAi, saveProtocol, uploadProtocolPdf } from "../actions";

/** The protocol text with each quote marked: proposals waiting (numbered) and confirmed items. */
function highlighted(text: string, marks: { span: [number, number]; id: string; label: string; cls: string }[]): ReactNode[] {
  const sorted = [...marks].sort((a, b) => a.span[0] - b.span[0]);
  const out: ReactNode[] = [];
  let at = 0;
  for (const m of sorted) {
    if (m.span[0] < at) continue; // overlapping quote: the first one marks the text
    out.push(text.slice(at, m.span[0]));
    out.push(
      <mark key={m.id} id={m.id} className={m.cls} title={m.label}>
        {text.slice(m.span[0], m.span[1])}
      </mark>,
    );
    at = m.span[1];
  }
  out.push(text.slice(at));
  return out;
}


export function ProtocolTab({ l, types, aiOn, readonly }: { l: LoadedStudy; types: StudyTypeDef[]; aiOn: boolean; readonly: boolean }) {
  const s = l.study;
  const folded = foldWithMap(s.protocolText);
  const pendingNo = new Map(l.pending.map((p, i) => [p.key, i + 1]));
  const marks = [
    ...l.pending.map((p) => ({ span: p.span, id: `q-${p.key}`, label: `Proposed item ${pendingNo.get(p.key)}: ${p.wording}`, cls: "fz-mark-pending" })),
    ...l.items
      .filter((i) => i.quote)
      .map((i) => ({ span: findQuote(s.protocolText, i.quote, folded), id: `qi-${i.id}`, label: `Confirmed: ${i.wording}`, cls: "fz-mark-item" }))
      .filter((m): m is { span: [number, number]; id: string; label: string; cls: string } => !!m.span),
  ];
  const suggestedTypes = !s.studyTypes.length && l.reading?.studyTypes.length ? l.reading.studyTypes : [];
  const ticked = new Set(s.studyTypes.length ? s.studyTypes : suggestedTypes);
  const pdf = s.protocolSource.startsWith("pdf:") ? s.protocolSource.slice(4) : "";
  return (
    <>
      <section className="card" data-testid="fz-protocol-form">
        <h2>The protocol</h2>
        <form action={saveProtocol} className="fz-form">
          <input type="hidden" name="id" value={s.id} />
          <div className="fz-row">
            <label>
              Protocol reference and version <span className="muted small">(optional)</span>
              <input name="protocolRef" defaultValue={s.protocolRef} maxLength={200} disabled={readonly} placeholder="e.g. EXP-123, synopsis v0.3" />
            </label>
            <fieldset>
              <legend>
                May this protocol be sent to an AI service (Anthropic) to be read?{" "}
                <span className="muted small">Check the customer&apos;s confidentiality terms.</span>
              </legend>
              <div className="fz-radios">
                {[
                  ["yes", "Yes, the customer allows it"],
                  ["no", "No"],
                  ["", "Not checked yet"],
                ].map(([v, t]) => (
                  <label key={v} className="chip">
                    <input type="radio" name="aiAllowed" value={v} disabled={readonly} defaultChecked={(s.aiAllowed === true ? "yes" : s.aiAllowed === false ? "no" : "") === v} /> {t}
                  </label>
                ))}
              </div>
            </fieldset>
          </div>
          <fieldset>
            <legend>
              Study type{" "}
              {suggestedTypes.length > 0 && (
                <span className="small muted" data-testid="fz-types-suggested">
                  (ticked as the reading suggests: save to confirm)
                </span>
              )}
            </legend>
            <div className="fz-types">
              {types.map((t) => (
                <label key={t.id} className="fz-type">
                  <input type="checkbox" name="studyTypes" value={t.id} defaultChecked={ticked.has(t.id)} disabled={readonly} data-testid={`fz-type-${t.id}`} />
                  <span>
                    <strong>{t.label}</strong>
                    <span className="small muted">{t.what}</span>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
          <label>
            Protocol text{" "}
            <span className="muted small">
              {pdf ? `cited from ${pdf}: check it, edit if needed` : "paste the synopsis, or the design, eligibility, exposure, outcome and follow-up sections"}
            </span>
            <textarea name="protocolText" rows={12} defaultValue={s.protocolText} disabled={readonly} data-testid="fz-protocol-text" />
          </label>
          {!readonly && (
            <div>
              <button type="submit" data-testid="fz-save-protocol">
                Save
              </button>
            </div>
          )}
        </form>
      </section>

      {!readonly && (
        <section className="card fz-ai" data-testid="fz-ai">
          <h2>Read the protocol with Claude</h2>
          {!aiOn ? (
            <p className="issue-warning">Reading by AI is off: the hub has no Anthropic API key. Add the items by hand on the Criteria tab.</p>
          ) : s.aiAllowed !== true ? (
            <p className="issue-warning" data-testid="fz-ai-not-allowed">
              {s.aiAllowed === false
                ? "The customer does not allow sending the protocol to an AI service: add the items by hand on the Criteria tab."
                : "First record above that the customer allows sending the protocol to an AI service (and save)."}
            </p>
          ) : (
            <div className="fz-ai-actions">
              <form action={uploadProtocolPdf} className="fz-inline">
                <input type="hidden" name="id" value={s.id} />
                <label>
                  Upload the PDF <span className="muted small">(up to 20 MB; the study sections are cited word for word and become the text above)</span>
                  <input type="file" name="pdf" accept="application/pdf,.pdf" required />
                </label>
                <BusyButton label="Cite the sections" busyLabel="Reading the PDF…" hint="This can take a minute or two." testid="fz-upload" className="secondary" />
              </form>
              <form action={readWithAi} className="fz-inline">
                <input type="hidden" name="id" value={s.id} />
                <BusyButton label="Read protocol" busyLabel="Claude is reading…" hint="This can take a minute or two." testid="fz-read" disabled={s.protocolText.trim().length < 40} />
                <span className="small muted">Claude proposes the items, each quoting the protocol; the hub checks every quote; you confirm each item.</span>
              </form>
            </div>
          )}
          {l.reading && (
            <p className="small muted" data-testid="fz-reading-meta">
              Last read by Claude (AI) on {l.reading.at.slice(0, 16).replace("T", " ")} by {l.reading.by} · model {l.reading.model} · instructions v{l.reading.promptVersion} ·{" "}
              {l.reading.proposals.length} proposed, {l.reading.dropped.length} dropped by the hub&apos;s checks.
            </p>
          )}
          {l.reading?.note && <p className="issue-warning">Note from the reading: {l.reading.note}</p>}
          {l.reading && l.reading.dropped.length > 0 && (
            <details data-testid="fz-dropped">
              <summary className="small">
                {l.reading.dropped.length} suggestion{l.reading.dropped.length === 1 ? "" : "s"} dropped because the quote is not in the protocol
              </summary>
              <ul className="small">
                {l.reading.dropped.map((d, i) => (
                  <li key={i}>
                    {d.wording} <span className="muted">({d.why}{d.quote ? `: “${d.quote.slice(0, 160)}”` : ""})</span>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </section>
      )}

      {s.protocolText && (
        <section className="card" id="proposals" data-testid="fz-proposals">
          <div className="fz-head">
            <h2>{l.pending.length ? `${l.pending.length} item${l.pending.length === 1 ? "" : "s"} to confirm` : "Protocol and items"}</h2>
            {l.pending.length > 1 && !readonly && (
              <form action={decideProposal}>
                <input type="hidden" name="id" value={s.id} />
                <input type="hidden" name="decision" value="accept-all" />
                <button type="submit" data-testid="fz-accept-all">
                  Accept all {l.pending.length}
                </button>
              </form>
            )}
          </div>
          {l.pending.length > 0 && <p className="small fz-ai-label">Read by Claude (AI): check every item against the highlighted words before accepting.</p>}
          <div className="fz-two">
            <div className="fz-text" data-testid="fz-text">
              {highlighted(s.protocolText, marks)}
            </div>
            <div className="fz-props">
              {l.pending.length === 0 && <p className="muted small">No items waiting. Confirmed items are marked in green on the left; edit them on the Criteria tab.</p>}
              {l.pending.map((p) => (
                <article key={p.key} className="fz-prop" data-testid="fz-proposal">
                  <p className="fz-prop-head">
                    <a href={`#q-${p.key}`} className="fz-num">
                      {pendingNo.get(p.key)}
                    </a>
                    <span className="fz-kind">{KIND_LABEL[p.kind]}</span>
                    <span className="fz-domain">{DOMAIN_LABEL[p.domain]}</span>
                    {p.arm && <span className="fz-domain">Arm: {p.arm}</span>}
                  </p>
                  <p className="fz-prop-wording">{p.wording}</p>
                  <blockquote className="fz-quote">“{p.quote}”</blockquote>
                  {Object.keys(p.values).length > 0 && <p className="small">Values: {valuesText(p.values)}</p>}
                  {p.removed.length > 0 && <p className="small issue-warning">Removed: {p.removed.join("; ")}</p>}
                  {p.codes.length > 0 && (
                    <p className="small fz-codes">
                      {p.codes.map((c) => (
                        <span key={c.system + c.code} className={`fz-code fz-code-${c.problem ? "bad" : c.origin}`} title={c.problem || (c.origin === "team" ? "Matches the team's code list" : "AI-suggested: check")}>
                          {c.system} {c.code} {c.problem ? "· format problem" : c.origin === "team" ? "· team list" : "· AI-suggested, check"}
                        </span>
                      ))}
                    </p>
                  )}
                  {p.decision && <p className="small issue-warning">To decide: {p.decision}</p>}
                  {!readonly && (
                    <form action={decideProposal} className="fz-prop-actions">
                      <input type="hidden" name="id" value={s.id} />
                      <input type="hidden" name="key" value={p.key} />
                      <button type="submit" name="decision" value="accept" data-testid="fz-accept">
                        Accept
                      </button>
                      <button type="submit" name="decision" value="drop" className="secondary" data-testid="fz-drop">
                        Drop
                      </button>
                    </form>
                  )}
                </article>
              ))}
            </div>
          </div>
          {l.uncovered.length > 0 && (
            <details className="fz-uncovered" data-testid="fz-uncovered" open={!l.pending.length}>
              <summary>
                {l.uncovered.length} sentence{l.uncovered.length === 1 ? "" : "s"} of the protocol {l.uncovered.length === 1 ? "is" : "are"} not covered by any item
              </summary>
              <ul>
                {l.uncovered.map((u, i) => (
                  <li key={i}>
                    {u}{" "}
                    {!readonly && (
                      <a className="small" href={`/feasibility/${s.id}?tab=criteria&new=${encodeURIComponent(u.slice(0, 480))}#add`}>
                        Add as an item
                      </a>
                    )}
                  </li>
                ))}
              </ul>
            </details>
          )}
        </section>
      )}
    </>
  );
}
