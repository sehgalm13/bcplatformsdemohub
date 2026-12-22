import type { ReactNode } from "react";
import { AutoRefresh } from "@/components/feasibility/AutoRefresh";
import { BusyButton } from "@/components/feasibility/BusyButton";
import type { LoadedStudy } from "@/lib/feasibility";
import { DOMAIN_LABEL, KIND_LABEL, codeLabel, valuesText, type StudyTypeDef } from "@/lib/feasibility-model";
import { codeInText, codeOrigin, findQuote, foldWithMap, type CheckedCode } from "@/lib/protocol-check";
import { JOB_STALE_MS } from "@/lib/protocol-extract";
import { picksOf, selectedText, whereIs, whereLabel, type Layout } from "@/lib/protocol-layout";
import { READING_GROUPS, groupLabel } from "@/lib/protocol-reading";
import { T } from "@/components/feasibility/Term";
import { decideProposal, readWithAi, saveAiPermission, saveProtocol, saveSectionPicks, saveStudyTypes, uploadProtocolPdf, type ExtractJob } from "../actions";

type Anchor = { at: number; id: string; page?: number };

/**
 * The protocol text with each quote marked: proposals waiting (numbered) and confirmed items. Anchors mark
 * where sections start (links from the sections list) and where pages start (a "p. N" drawn by CSS, so
 * copied text stays clean); an anchor inside a quote goes just before it.
 */
function highlighted(text: string, marks: { span: [number, number]; id: string; label: string; cls: string }[], anchors: Anchor[] = []): ReactNode[] {
  const sorted = [...marks].sort((a, b) => a.span[0] - b.span[0]);
  const pins = [...anchors].sort((a, b) => a.at - b.at);
  const out: ReactNode[] = [];
  let at = 0;
  let pin = 0;
  const plain = (to: number) => {
    while (pin < pins.length && pins[pin].at < to) {
      const a = pins[pin++];
      if (a.at > at) out.push(text.slice(at, a.at));
      at = Math.max(at, a.at);
      out.push(<span key={`a-${a.id}`} id={a.id} className={a.page ? "fz-page-mark" : "fz-anchor"} data-page={a.page ? `p. ${a.page}` : undefined} aria-hidden={a.page ? true : undefined} />);
    }
    if (to > at) out.push(text.slice(at, to));
    at = Math.max(at, to);
  };
  for (const m of sorted) {
    if (m.span[0] < at) continue; // overlapping quote: the first one marks the text
    plain(m.span[0]);
    // anchors inside the quote are placed before it
    while (pin < pins.length && pins[pin].at < m.span[1]) {
      const a = pins[pin++];
      out.push(<span key={`a-${a.id}`} id={a.id} className={a.page ? "fz-page-mark" : "fz-anchor"} data-page={a.page ? `p. ${a.page}` : undefined} aria-hidden={a.page ? true : undefined} />);
    }
    out.push(
      <mark key={m.id} id={m.id} className={m.cls} title={m.label}>
        {text.slice(m.span[0], m.span[1])}
      </mark>,
    );
    at = m.span[1];
  }
  plain(text.length);
  return out;
}

/**
 * A code chip: the code, where it came from (AI-suggested, AI-suggested, manually confirmed, or Manually
 * entered) and what it stands for; or a format problem. A code printed in the protocol says so in its
 * title, as a help for checking it.
 */
export function codeChip(c: Pick<CheckedCode, "system" | "code"> & { origin: unknown; problem?: string; meaning?: string }, text: string, layout: Layout | null): { cls: string; label: string; title: string } {
  if (c.problem) return { cls: "fz-code fz-code-bad", label: `${c.system} ${c.code} · ${c.problem.length < 40 ? c.problem : "format problem"}`, title: c.problem };
  const origin = codeOrigin(c.origin);
  const label = codeLabel({ ...c, origin });
  const said = c.meaning ? ` What it stands for, in Claude's words: ${c.meaning}.` : origin === "user" ? "" : " Claude has not said what it stands for yet.";
  const at = text ? codeInText(text, c.code) : -1;
  const page = at >= 0 ? whereIs(at, layout).page : undefined;
  const printed = at >= 0 ? ` The protocol prints this code${page ? ` on p. ${page}` : ""}: compare with it.` : "";
  if (origin === "ai") return { cls: "fz-code fz-code-ai", label, title: `AI-suggested: look it up in the code system's own browser, then confirm it.${said}${printed}` };
  if (origin === "checked") return { cls: "fz-code fz-code-ai fz-code-checked", label, title: `AI-suggested, and confirmed by a person after looking it up.${said}${printed}` };
  return { cls: "fz-code fz-code-user", label, title: `Manually entered: typed by a person, counts as confirmed.${said}${printed}` };
}

/** The extraction job's state, when there is one. */
function ExtractStatus({ job }: { job: ExtractJob | null }) {
  if (!job) return null;
  const stale = job.status === "running" && Date.now() - Date.parse(job.startedAt) > JOB_STALE_MS;
  const time = (iso?: string) => (iso ? iso.slice(0, 16).replace("T", " ") : "");
  if (job.status === "running" && !stale)
    return (
      <div className="fz-extract fz-extract-running" id="fz-extract" data-testid="fz-extract" data-status="running" role="status">
        <AutoRefresh />
        <span className="fz-spinner" aria-hidden />
        <p>
          <strong>Extracting the text from {job.file}…</strong> Started {time(job.startedAt)}. On the current hosting plan this takes about 10 seconds a page (a 70-page protocol about 12 minutes). This page updates by itself: keep it open until the text appears (on the free hosting plan the hub pauses when nobody uses it, which would stop the extraction).
        </p>
      </div>
    );
  if (stale || job.status === "failed")
    return (
      <p className="issue-warning" id="fz-extract" data-testid="fz-extract" data-status="failed">
        {stale ? `Extracting the text from ${job.file} was interrupted (the server restarted). Upload the PDF again.` : `${job.file}: ${job.error ?? "extracting the text failed."}`}
      </p>
    );
  return (
    <p className="small muted" id="fz-extract" data-testid="fz-extract" data-status="done">
      Extracted from {job.file} on {time(job.finishedAt)} by software on BC Platforms&apos; server (no AI): {job.pages} page{job.pages === 1 ? "" : "s"}, {job.sections} section{job.sections === 1 ? "" : "s"},{" "}
      {job.tables} table{job.tables === 1 ? "" : "s"}.
    </p>
  );
}

/** The sections of an extracted PDF, ticked when Claude reads them. */
function SectionPicks({ id, text, layout, readonly }: { id: string; text: string; layout: Layout; readonly: boolean }) {
  const picked = new Set(picksOf(layout));
  const chars = selectedText(text, layout).length;
  // indent by nesting: how many sections enclose this one
  const depth = layout.sections.map((sec, i) => layout.sections.slice(0, i).filter((o) => o.level < sec.level && o.start <= sec.start && sec.end <= o.end).length);
  return (
    <details className="fz-sections" id="fz-sections" data-testid="fz-sections" open={!readonly}>
      <summary>
        <strong>Sections Claude reads:</strong> {picked.size} of {layout.sections.length} ({chars.toLocaleString("en-GB")} of {text.length.toLocaleString("en-GB")} characters)
        {layout.picks === null ? ", as suggested" : ""}
      </summary>
      <p className="small muted">
        Ticked by default: design, population, criteria, exposure, outcomes, variables, follow-up and code lists. Background, references, statistics and administrative sections are left out. Only the
        ticked sections are sent; the list of sentences not covered by any item counts them only. A subsection is read with its section.
      </p>
      <form action={saveSectionPicks} className="fz-form">
        <input type="hidden" name="id" value={id} />
        <ul className="fz-section-list">
          {layout.sections.map((sec, i) => (
            <li key={i} style={{ paddingLeft: `${Math.min(depth[i], 3) * 1.25}rem` }}>
              <label>
                <input type="checkbox" name="pick" value={i} defaultChecked={picked.has(i)} disabled={readonly} data-testid="fz-section-pick" data-title={sec.title} />
                <a href={`#sec-${i}`}>{sec.title}</a>
                <span className="small muted">
                  {" "}
                  p. {sec.page} · {(sec.end - sec.start).toLocaleString("en-GB")} characters
                </span>
              </label>
            </li>
          ))}
        </ul>
        {!readonly && (
          <div className="fz-inline">
            <button type="submit" data-testid="fz-save-sections">
              Save the sections
            </button>
            {layout.picks !== null && (
              <button type="submit" name="reset" value="1" className="secondary">
                Back to the suggested sections
              </button>
            )}
          </div>
        )}
      </form>
    </details>
  );
}

export function ProtocolTab({ l, types, aiOn, extractOn, readonly }: { l: LoadedStudy; types: StudyTypeDef[]; aiOn: boolean; extractOn: boolean; readonly: boolean }) {
  const s = l.study;
  const layout = l.layout;
  const job = (s.protocolExtract ?? null) as unknown as ExtractJob | null;
  const running = job?.status === "running" && Date.now() - Date.parse(job.startedAt) < JOB_STALE_MS;
  const anchors: Anchor[] = layout
    ? [...layout.sections.map((sec, i) => ({ at: sec.start, id: `sec-${i}` })), ...layout.pages.filter((p) => p.page > 1 || layout.pages.length > 1).map((p) => ({ at: p.start, id: `page-${p.page}`, page: p.page }))]
    : [];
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
        {!readonly && (extractOn || canRead) && (
          <p className="small" data-testid="fz-protocol-either">
            Do one of the two: upload the PDF (its text then appears in the box below), or paste the text into the box and save it.
          </p>
        )}
        {!readonly && (extractOn || canRead) && (
          <form action={uploadProtocolPdf} className="fz-inline fz-upload">
            <input type="hidden" name="id" value={s.id} />
            <label>
              Upload the PDF{" "}
              <span className="muted small">
                {extractOn
                  ? "(up to 20 MB; the text is extracted on BC Platforms' own server, without AI, with headings, tables and page numbers; about 10 seconds a page on the current hosting plan)"
                  : "(up to 20 MB; Claude cites the study sections word for word, with pages, and they become the text below)"}
              </span>
              <input type="file" name="pdf" accept="application/pdf,.pdf" required disabled={running} />
            </label>
            {extractOn ? (
              <BusyButton label="Extract the text" busyLabel="Uploading…" testid="fz-upload" className="secondary" disabled={running} />
            ) : (
              <BusyButton label="Cite the sections" busyLabel="Reading the PDF…" hint="This can take a minute or two." testid="fz-upload" className="secondary" />
            )}
          </form>
        )}
        {!readonly && !extractOn && !canRead && aiOn && s.aiAllowed !== false && <p className="small muted">To upload a PDF instead of pasting, answer &ldquo;Yes&rdquo; above first (reading a PDF also uses the AI service).</p>}
        <ExtractStatus job={job} />
        <form action={saveProtocol} className="fz-form">
          <input type="hidden" name="id" value={s.id} />
          <label>
            Protocol text{" "}
            <span className="muted small">
              {pdf
                ? layout
                  ? `extracted from ${pdf} (headings on their own line, tables as "cell | cell" rows): check it, edit if needed`
                  : `cited from ${pdf}: check it, edit if needed`
                : "paste the synopsis, or the design, eligibility, exposure, outcome and follow-up sections"}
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
          {layout && layout.sections.length > 0 && <SectionPicks id={s.id} text={s.protocolText} layout={layout} readonly={readonly} />}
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
              <BusyButton label={l.reading ? "Read again" : "Read protocol"} busyLabel="Claude is reading…" hint="Five readers work at once; this takes about a minute." testid="fz-read" disabled={s.protocolText.trim().length < 40} />
              <span className="small muted">
                {s.protocolText.trim().length < 40
                  ? "Paste and save the protocol text first (step 2)."
                  : `Five readers, each with its own instructions, read ${layout && layout.sections.length ? "the ticked sections" : "the text"}: ${READING_GROUPS.map((g) => g.label.toLowerCase()).join("; ")}. Each item quotes the protocol; the hub checks every quote, number and window; you confirm each item.`}
              </span>
            </form>
          )}
          {l.reading && (
            <p className="small muted" data-testid="fz-reading-meta">
              Last read by Claude (AI) on {l.reading.at.slice(0, 16).replace("T", " ")} by {l.reading.by} · model {l.reading.model} · instructions v{l.reading.promptVersion} ·{" "}
              {l.reading.proposals.length} proposed, {l.reading.dropped.length} dropped by the hub&apos;s checks.
            </p>
          )}
          {l.reading?.groups && l.reading.groups.length > 0 && (
            <ul className="fz-readers" data-testid="fz-readers">
              {l.reading.groups.map((g) => (
                <li key={g.id} className={g.ok ? "" : "fz-reader-failed"} data-testid="fz-reader" data-group={g.id} data-ok={g.ok ? "yes" : "no"}>
                  <span className="fz-reader-name">{groupLabel(g.id)}</span>{" "}
                  {g.ok ? (
                    <span className="small muted">
                      {g.kept} item{g.kept === 1 ? "" : "s"} · instructions v{g.promptVersion}
                      {g.note ? ` · ${g.note}` : ""}
                    </span>
                  ) : (
                    <span className="small issue-warning">Not read: {g.error}</span>
                  )}
                  {!readonly && s.aiAllowed === true && aiOn && (
                    <form action={readWithAi} className="fz-reader-again">
                      <input type="hidden" name="id" value={s.id} />
                      <input type="hidden" name="group" value={g.id} />
                      <BusyButton label={g.ok ? "Read this part again" : "Read this part"} busyLabel="Reading…" className="secondary" testid="fz-read-group" />
                    </form>
                  )}
                </li>
              ))}
            </ul>
          )}
          {l.reading?.note && !l.reading.groups && <p className="issue-warning">Note from the reading: {l.reading.note}</p>}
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
              {highlighted(s.protocolText, marks, anchors)}
            </div>
            <div className="fz-props">
              {l.pending.length === 0 && <p className="muted small">No items waiting. Confirmed items are shaded in the text on the left; edit them on the Criteria tab.</p>}
              {l.pending.map((p) => (
                <article key={p.key} className="fz-prop" data-testid="fz-proposal">
                  <p className="fz-prop-head">
                    <a href={`#q-${p.key}`} className="fz-num">
                      {pendingNo.get(p.key)}
                    </a>
                    <span className="fz-kind"><T>{KIND_LABEL[p.kind]}</T></span>
                    <span className="fz-domain">{DOMAIN_LABEL[p.domain]}</span>
                    {p.arm && <span className="fz-domain">Arm: {p.arm}</span>}
                    {layout && whereLabel(p.span[0], layout) && (
                      <a href={`#q-${p.key}`} className="fz-where small" data-testid="fz-where">
                        {whereLabel(p.span[0], layout)}
                      </a>
                    )}
                  </p>
                  <p className="fz-prop-wording">{p.wording}</p>
                  <blockquote className="fz-quote">“{p.quote}”</blockquote>
                  {Object.keys(p.values).length > 0 && <p className="small">Values: {valuesText(p.values)}</p>}
                  {p.window && (
                    <p className="small" data-testid="fz-prop-window">
                      Window: {p.window}
                      {p.windowQuote && (
                        <>
                          {" "}
                          <span className="muted">
                            (stated {layout && p.windowSpan && whereLabel(p.windowSpan[0], layout) ? `on ${whereLabel(p.windowSpan[0], layout)}` : "elsewhere in the protocol"}: “{p.windowQuote.slice(0, 200)}”)
                          </span>
                        </>
                      )}
                    </p>
                  )}
                  {p.removed.length > 0 && <p className="small issue-warning">Removed: {p.removed.join("; ")}</p>}
                  {p.codes.length > 0 && (
                    <p className="small fz-codes">
                      {p.codes.map((c) => {
                        const chip = codeChip(c, s.protocolText, layout);
                        return (
                          <span key={c.system + c.code} className={chip.cls} title={chip.title}>
                            {chip.label}
                          </span>
                        );
                      })}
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
                      <a className="small" href={`/feasibility/${s.id}?tab=criteria&view=all&new=${encodeURIComponent(u.slice(0, 480))}#add`}>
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
