import type { ReactNode } from "react";
import { BusyButton } from "@/components/feasibility/BusyButton";
import type { LoadedStudy } from "@/lib/feasibility";
import { DOMAIN_LABEL, KIND_LABEL, valuesText, type StudyTypeDef } from "@/lib/feasibility-model";
import { findQuote, foldWithMap } from "@/lib/protocol-check";
import { T } from "@/components/feasibility/Term";
import { decideProposal, readWithAi, saveAiPermission, saveProtocol, saveStudyTypes, uploadProtocolPdf } from "../actions";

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
  const aiAnswer = s.aiAllowed === true ? "yes" : s.aiAllowed === false ? "no" : "";
  const canRead = aiOn && s.aiAllowed === true;
  return (
    <>
      <p className="fz-intro small muted" data-testid="fz-protocol-intro">
        <T>{"Bring the protocol in, let Claude propose the criteria (each quoting the protocol), accept or drop each one, then confirm the study type. Without AI, add the items by hand on the Criteria step."}</T>
      </p>
      {!readonly && (
        <section className="card fz-perm" data-testid="fz-ai-permission">
          <h2>
            <span className="fz-stepno">1</span> May the protocol be read by AI?
          </h2>
          <p className="small muted">
            Reading sends the protocol to Anthropic&apos;s AI service. Check that the customer&apos;s confidentiality terms allow it; the answer is recorded with the study.
          </p>
          <form action={saveAiPermission} className="fz-radios">
            <input type="hidden" name="id" value={s.id} />
            {[
              ["yes", "Yes, the customer allows it"],
              ["no", "No"],
              ["", "Not checked yet"],
            ].map(([v, t]) => (
              <button key={v} type="submit" name="aiAllowed" value={v} className={aiAnswer === v ? "fz-choice fz-choice-on" : "fz-choice secondary"} aria-pressed={aiAnswer === v} data-testid={`fz-ai-${v || "unknown"}`}>
                {t}
              </button>
            ))}
          </form>
        </section>
      )}

      <section className="card" data-testid="fz-protocol-form">
        <h2>
          {!readonly && <span className="fz-stepno">2</span>} The protocol
        </h2>
        {!readonly && canRead && (
          <form action={uploadProtocolPdf} className="fz-inline fz-upload">
            <input type="hidden" name="id" value={s.id} />
            <label>
              Upload the PDF <span className="muted small">(up to 20 MB; Claude cites the study sections word for word, with pages, and they become the text below)</span>
              <input type="file" name="pdf" accept="application/pdf,.pdf" required />
            </label>
            <BusyButton label="Cite the sections" busyLabel="Reading the PDF…" hint="This can take a minute or two." testid="fz-upload" className="secondary" />
          </form>
        )}
        {!readonly && !canRead && aiOn && s.aiAllowed !== false && <p className="small muted">To upload a PDF instead of pasting, answer &ldquo;Yes&rdquo; above first (reading a PDF also uses the AI service).</p>}
        <form action={saveProtocol} className="fz-form">
          <input type="hidden" name="id" value={s.id} />
          <label>
            Protocol text{" "}
            <span className="muted small">
              {pdf ? `cited from ${pdf}: check it, edit if needed` : "paste the synopsis, or the design, eligibility, exposure, outcome and follow-up sections"}
            </span>
            <textarea name="protocolText" rows={12} defaultValue={s.protocolText} disabled={readonly} data-testid="fz-protocol-text" />
          </label>
          <label className="fz-ref">
            Protocol reference and version <span className="muted small">(optional)</span>
            <input name="protocolRef" defaultValue={s.protocolRef} maxLength={200} disabled={readonly} placeholder="e.g. EXP-123, synopsis v0.3" />
          </label>
          {!readonly && (
            <div>
              <button type="submit" data-testid="fz-save-protocol">
                Save the text
              </button>
            </div>
          )}
        </form>
      </section>

      {!readonly && (
        <section className="card fz-ai" data-testid="fz-ai">
          <h2>
            <span className="fz-stepno">3</span> Read the protocol with Claude
          </h2>
          {!aiOn ? (
            <p className="issue-warning">Reading by AI is off: the hub has no Anthropic API key. Add the items by hand on the Criteria step.</p>
          ) : s.aiAllowed !== true ? (
            <p className="issue-warning" data-testid="fz-ai-not-allowed">
              {s.aiAllowed === false
                ? "The customer does not allow sending the protocol to an AI service: add the items by hand on the Criteria step."
                : "Answer question 1 first: may the protocol be sent to the AI service?"}
            </p>
          ) : (
            <form action={readWithAi} className="fz-inline">
              <input type="hidden" name="id" value={s.id} />
              <BusyButton label={l.reading ? "Read again" : "Read protocol"} busyLabel="Claude is reading…" hint="This takes 30 to 60 seconds." testid="fz-read" disabled={s.protocolText.trim().length < 40} />
              <span className="small muted">
                {s.protocolText.trim().length < 40 ? "Paste and save the protocol text first (step 2)." : "Claude proposes the items, each quoting the protocol; the hub checks every quote and number; you confirm each item."}
              </span>
            </form>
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
            <h2>
              {!readonly && <span className="fz-stepno">4</span>} {l.pending.length ? `${l.pending.length} item${l.pending.length === 1 ? "" : "s"} to confirm` : "Protocol and items"}
            </h2>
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
                    <span className="fz-kind"><T>{KIND_LABEL[p.kind]}</T></span>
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
      <section className="card" id="fz-types" data-testid="fz-types-card">
        <h2>
          {!readonly && <span className="fz-stepno">{s.protocolText ? 5 : 4}</span>} Study type
        </h2>
        <p className="small muted">The study type decides what the criteria must include (for example two arms and an outcome for a comparison) and which precision the partner counts give. Tick every type that applies.</p>
        {suggestedTypes.length > 0 && (
          <p className="small fz-ai-label" data-testid="fz-types-suggested">
            Ticked as the reading suggests: save to confirm. (Accepting all items also confirms them.)
          </p>
        )}
        <form action={saveStudyTypes} className="fz-form">
          <input type="hidden" name="id" value={s.id} />
          <div className="fz-types">
            {types.map((t) => (
              <label key={t.id} className="fz-type">
                <input type="checkbox" name="studyTypes" value={t.id} defaultChecked={ticked.has(t.id)} disabled={readonly} data-testid={`fz-type-${t.id}`} />
                <span>
                  <strong>
                    <T>{t.label}</T>
                  </strong>
                  <span className="small muted">{t.what}</span>
                </span>
              </label>
            ))}
          </div>
          {!readonly && (
            <div>
              <button type="submit" data-testid="fz-save-types">
                {suggestedTypes.length ? "Confirm the study type" : "Save the study type"}
              </button>
            </div>
          )}
        </form>
      </section>
    </>
  );
}
