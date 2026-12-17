import Link from "next/link";
import type { LoadedStudy } from "@/lib/feasibility";
import { KeepDraft } from "@/components/feasibility/KeepDraft";
import { T } from "@/components/feasibility/Term";
import { DOMAIN_LABEL, FACET_LABEL, KIND_HELP, KIND_LABEL, KIND_ORDER, codeLines, codeLookupUrl, itemFacet, valuesText, type StudyItem } from "@/lib/feasibility-model";
import { ITEM_DOMAINS, ITEM_KINDS } from "@/lib/protocol-check";
import { confirmCodes, deleteItem, moveItem, saveItem, settleDecision } from "../actions";

function ItemForm({ studyId, item, readonly, prefill, formId }: { studyId: string; item?: StudyItem; readonly: boolean; prefill?: string; formId?: string }) {
  const v = item?.values ?? {};
  return (
    <form action={saveItem} className="fz-form fz-item-form" id={formId}>
      {formId && <KeepDraft formId={formId} />}
      <input type="hidden" name="id" value={studyId} />
      {item && <input type="hidden" name="itemId" value={item.id} />}
      {!item && prefill && <input type="hidden" name="quote" value={prefill} />}
      <div className="fz-row">
        <label>
          Kind
          <select name="kind" defaultValue={item?.kind ?? "inclusion"} disabled={readonly}>
            {ITEM_KINDS.map((k) => (
              <option key={k} value={k}>
                {KIND_LABEL[k]}
              </option>
            ))}
          </select>
        </label>
        <label>
          Domain
          <select name="domain" defaultValue={item?.domain ?? "condition"} disabled={readonly}>
            {ITEM_DOMAINS.map((d) => (
              <option key={d} value={d}>
                {DOMAIN_LABEL[d]}
              </option>
            ))}
          </select>
        </label>
        <label>
          Arm <span className="muted small">(comparative studies)</span>
          <input name="arm" defaultValue={item?.arm ?? ""} maxLength={120} disabled={readonly} />
        </label>
      </div>
      <label>
        Wording
        <input name="wording" required minLength={3} maxLength={500} defaultValue={item?.wording ?? prefill ?? ""} disabled={readonly} />
      </label>
      <div className="fz-row fz-row-values">
        {(
          [
            ["minAge", "Age from"],
            ["maxAge", "Age to"],
            ["days", "Days"],
            ["months", "Months"],
            ["years", "Years"],
          ] as const
        ).map(([k, t]) => (
          <label key={k}>
            {t}
            <input name={k} type="number" step="any" defaultValue={v[k] ?? ""} disabled={readonly} />
          </label>
        ))}
        <label>
          From
          <input name="from" defaultValue={v.from ?? ""} placeholder="2015 or 2015-01-01" disabled={readonly} />
        </label>
        <label>
          To
          <input name="to" defaultValue={v.to ?? ""} disabled={readonly} />
        </label>
      </div>
      <div className="fz-row">
        <label>
          Codes <span className="muted small">one system per line, e.g. &quot;ICD-10: C34&quot; or &quot;ATC: L01EB02, L01EB04&quot;</span>
          <textarea name="codes" rows={2} defaultValue={codeLines(item?.codes ?? [])} disabled={readonly} />
        </label>
        <label>
          Window <span className="muted small">time around the index date, e.g. within 90 days before</span>
          <input name="window" defaultValue={item?.window ?? ""} maxLength={300} placeholder="e.g. within 90 days before index" disabled={readonly} />
        </label>
      </div>
      <div className="fz-row">
        <label>
          Open decision <span className="muted small">(a point the protocol leaves unclear; clear it once settled)</span>
          <input name="decision" defaultValue={item?.decision ?? ""} maxLength={500} disabled={readonly} />
        </label>
        <label>
          Notes <span className="muted small">(internal)</span>
          <input name="notes" defaultValue={item?.notes ?? ""} maxLength={2000} disabled={readonly} />
        </label>
      </div>
      {!readonly && (
        <div>
          <button type="submit" data-testid={item ? "fz-item-save" : "fz-item-add"}>
            {item ? "Save item" : "Add item"}
          </button>
        </div>
      )}
    </form>
  );
}

export function CriteriaTab({ l, biomarkerWords, readonly, prefill }: { l: LoadedStudy; biomarkerWords: string[]; readonly: boolean; prefill?: string }) {
  const s = l.study;
  const blockers = l.issues.filter((i) => i.level === "blocker");
  const checks = l.issues.filter((i) => i.level === "check");
  return (
    <>
      <section className={`card fz-ready ${blockers.length ? "" : "fz-ready-ok"}`} data-testid="fz-ready">
        <h2>{blockers.length ? `Not ready yet: ${blockers.length} thing${blockers.length === 1 ? "" : "s"} to settle` : "The criteria are ready"}</h2>
        {blockers.length > 0 && (
          <ul className="fz-issues" data-testid="fz-blockers">
            {blockers.map((i, n) => (
              <li key={n}>{i.itemId ? <a href={`#item-${i.itemId}`}>{i.text}</a> : i.text}</li>
            ))}
          </ul>
        )}
        {checks.length > 0 && (
          <details data-testid="fz-checks">
            <summary className="small">
              {checks.length} thing{checks.length === 1 ? "" : "s"} worth a look (not blocking)
            </summary>
            <ul className="fz-issues fz-issues-check">
              {checks.map((i, n) => (
                <li key={n}>{i.itemId ? <a href={`#item-${i.itemId}`}>{i.text}</a> : i.text}</li>
              ))}
            </ul>
          </details>
        )}
        <p className="small muted">
          <T>{"The order of inclusion and exclusion items is the attrition order partners count in (Version 2). Each item says whether public catalogue metadata can check it (Version 1)."}</T>
        </p>
      </section>

      {KIND_ORDER.map((kind) => {
        const items = l.items.filter((i) => i.kind === kind);
        if (!items.length) return null;
        return (
          <section key={kind} className="card fz-group" data-testid={`fz-group-${kind}`}>
            <h2>
              {KIND_LABEL[kind]} <span className="muted small">{items.length}</span>
            </h2>
            <p className="small muted fz-kind-help" data-testid="fz-kind-help">
              <T>{KIND_HELP[kind]}</T>
              {!readonly && items.length > 1 && (kind === "inclusion" || kind === "exclusion") && " Use ↑ and ↓ to change the order."}
            </p>
            <ol className="fz-items">
              {items.map((it, n) => {
                const facet = itemFacet(it, biomarkerWords);
                return (
                  <li key={it.id} id={`item-${it.id}`} className="fz-item" data-testid="fz-item">
                    <div className="fz-item-main">
                      <p className="fz-item-wording">
                        <strong>{it.wording}</strong>
                      </p>
                      <p className="fz-item-tags small">
                        <span className="fz-domain" title="Domain: the kind of data this item needs">
                          {DOMAIN_LABEL[it.domain]}
                        </span>
                        {it.arm && <span className="fz-domain">Arm: {it.arm}</span>}
                        <span className={`fz-origin fz-origin-${it.origin}`}>{it.origin === "ai" ? "From the AI reading, confirmed" : "Added by hand"}</span>
                        <span className={`fz-facet ${facet ? "" : "fz-facet-none"}`} title="What public catalogue metadata can check (Version 1)">
                          {facet ? `Public data can check: ${FACET_LABEL[facet].toLowerCase()}` : "Public data cannot check this"}
                        </span>
                      </p>
                      {(Object.keys(it.values).length > 0 || it.window) && (
                        <p className="small">
                          {valuesText(it.values)}
                          {it.window && `${Object.keys(it.values).length ? " · " : ""}window: ${it.window}`}
                        </p>
                      )}
                      {it.codes.length > 0 && (
                        <p className="small fz-codes">
                          {it.codes.map((c) => (
                            <span key={c.system + c.code} className={`fz-code fz-code-${c.problem ? "bad" : c.origin}`}>
                              {c.system} {c.code} {c.problem ? `· ${c.problem}` : c.origin === "team" ? "· team list" : c.origin === "ai" ? "· AI-suggested, check" : ""}
                              {codeLookupUrl(c.system, c.code) && (
                                <>
                                  {" "}
                                  <a href={codeLookupUrl(c.system, c.code)!} target="_blank" rel="noreferrer noopener" className="fz-code-look" data-testid="fz-code-look" aria-label={`Look up ${c.system} ${c.code} (opens a new tab)`}>
                                    look up ↗
                                  </a>
                                </>
                              )}
                            </span>
                          ))}
                        </p>
                      )}
                      {!readonly && it.codes.some((c) => c.origin === "ai") && (
                        <form action={confirmCodes} className="fz-inline">
                          <input type="hidden" name="id" value={s.id} />
                          <input type="hidden" name="itemId" value={it.id} />
                          <button type="submit" className="secondary" data-testid="fz-codes-checked">
                            Codes checked
                          </button>
                          <span className="small muted">once you have looked each AI-suggested code up (&ldquo;look up&rdquo; opens the code system&apos;s own page)</span>
                        </form>
                      )}
                      {it.quote && <blockquote className="fz-quote small">“{it.quote}”</blockquote>}
                      {it.decision && (
                        <div className="fz-decision" data-testid="fz-decision">
                          <p className="small issue-warning">To decide: {it.decision}</p>
                          {!readonly && (
                            <form action={settleDecision} className="fz-inline">
                              <input type="hidden" name="id" value={s.id} />
                              <input type="hidden" name="itemId" value={it.id} />
                              <input name="how" maxLength={500} placeholder="How it was settled (optional, kept in the notes)" aria-label="How it was settled" />
                              <button type="submit" className="secondary" data-testid="fz-settle">
                                Mark as settled
                              </button>
                            </form>
                          )}
                        </div>
                      )}
                      {it.notes && <p className="small muted">Note: {it.notes}</p>}
                      {!readonly && (
                        <details className="fz-edit">
                          <summary className="small">Edit</summary>
                          <ItemForm studyId={s.id} item={it} readonly={readonly} />
                          <form action={deleteItem} className="fz-delete">
                            <input type="hidden" name="id" value={s.id} />
                            <input type="hidden" name="itemId" value={it.id} />
                            <button type="submit" className="secondary">
                              Remove this item
                            </button>
                          </form>
                        </details>
                      )}
                    </div>
                    {!readonly && items.length > 1 && (
                      <form action={moveItem} className="fz-move">
                        <input type="hidden" name="id" value={s.id} />
                        <input type="hidden" name="itemId" value={it.id} />
                        <button type="submit" name="dir" value="up" className="secondary" disabled={n === 0} aria-label={`Move "${it.wording}" up`}>
                          ↑
                        </button>
                        <button type="submit" name="dir" value="down" className="secondary" disabled={n === items.length - 1} aria-label={`Move "${it.wording}" down`}>
                          ↓
                        </button>
                      </form>
                    )}
                  </li>
                );
              })}
            </ol>
          </section>
        );
      })}

      {!l.items.length && (
        <p className="card muted">
          No items yet. <Link href={`/feasibility/${s.id}?tab=protocol`}>Read the protocol</Link>, or add the first item below.
        </p>
      )}

      {!readonly && (
        <section className="card" id="add" data-testid="fz-add">
          <h2>Add an item</h2>
          {prefill && <p className="small muted">From the protocol: “{prefill}”. Shorten the wording; the protocol&apos;s words are kept as its quote.</p>}
          <ItemForm studyId={s.id} readonly={readonly} prefill={prefill} formId="fz-add-form" />
        </section>
      )}
    </>
  );
}
