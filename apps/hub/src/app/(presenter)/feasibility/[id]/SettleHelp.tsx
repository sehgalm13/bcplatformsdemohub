import type { StoredSuggestion } from "@/lib/feasibility";
import { DOMAIN_LABEL, KIND_LABEL, codeLookupUrl, type StudyItem } from "@/lib/feasibility-model";
import type { CodeSuggestion, Fix, Gap, Guidance, PlaybookEntry } from "@/lib/feasibility-guidance-model";
import { addSuggestedCodes, askClaudeForItem, saveItem, setItemDomain, settleDecision, applySuggestion } from "../actions";

/**
 * Help for settling blockers on the Criteria step: highlighted placeholders for what an item lacks,
 * suggested codes, the researched playbook for open decisions, Claude's checked suggestions, and
 * prefilled items for what a study type still needs. Suggestions are starting points; the consultant
 * and the customer decide.
 */

const Ext = ({ href, children, testId }: { href: string; children: React.ReactNode; testId?: string }) => (
  <a href={href} target="_blank" rel="noreferrer noopener" data-testid={testId}>
    {children} <span aria-hidden="true">↗</span>
  </a>
);

/** "Still to fill" placeholders under an item: each opens the edit form on that field. */
export function GapChips({ studyId, item, gaps, readonly }: { studyId: string; item: StudyItem; gaps: Gap[]; readonly: boolean }) {
  const shown = gaps.filter((g) => g.field !== "decision");
  if (!shown.length) return null;
  return (
    <div className="fz-gaps" data-testid="fz-gaps">
      <span className="fz-gaps-label small">Still to fill:</span>
      {shown.map((g) => (
        <span key={g.field} className="fz-gap" data-testid="fz-gap">
          {readonly ? (
            <span className="fz-gap-ph">{g.label}</span>
          ) : (
            <a className="fz-gap-ph" href={`/feasibility/${studyId}?tab=criteria&edit=${item.id}&focus=${g.field}#item-${item.id}`} title="Fill it in the item's form">
              {g.label}
            </a>
          )}{" "}
          <span className="fz-gap-hint">
            ({g.hint}
            {g.example ? `, e.g. "${g.example}"` : ""})
          </span>
          {g.find && (
            <>
              {" "}
              <Ext href={g.find.url} testId="fz-gap-find">
                {g.find.title}
              </Ext>
            </>
          )}
        </span>
      ))}
    </div>
  );
}

/** Codes the team list or the researched playbook already has for words the item names. */
export function CodeSuggestions({ studyId, item, suggestions, readonly }: { studyId: string; item: StudyItem; suggestions: CodeSuggestion[]; readonly: boolean }) {
  if (!suggestions.length) return null;
  return (
    <div className="fz-suggest-codes" data-testid="fz-suggest-codes">
      {suggestions.map((c) => (
        <form key={c.label} action={addSuggestedCodes} className="fz-inline small">
          <input type="hidden" name="id" value={studyId} />
          <input type="hidden" name="itemId" value={item.id} />
          <input type="hidden" name="codes" value={c.codes} />
          <input type="hidden" name="source" value="team" />
          <span>
            Suggested for <strong>{c.label}</strong>: <code>{c.codes.replace(/\n/g, "; ")}</code> <span className="muted">({c.source})</span>
          </span>
          {!readonly && (
            <button type="submit" className="secondary" data-testid="fz-use-codes">
              Use these codes
            </button>
          )}
        </form>
      ))}
    </div>
  );
}

function References({ ids, guidance }: { ids: string[]; guidance: Guidance }) {
  const refs = ids.map((id) => guidance.references.find((r) => r.id === id)).filter((r): r is NonNullable<typeof r> => !!r);
  if (!refs.length) return null;
  return (
    <details className="fz-refs small">
      <summary>Sources ({refs.length})</summary>
      <ul>
        {refs.map((r) => (
          <li key={r.id}>
            <Ext href={r.url} testId="fz-ref">
              {r.title}
            </Ext>
          </li>
        ))}
      </ul>
    </details>
  );
}

/** The open decision with a highlighted field for the answer, the playbook's options and Claude's. */
export function SettleBox({
  studyId,
  item,
  entries,
  guidance,
  suggestion,
  readonly,
  ai,
}: {
  studyId: string;
  item: StudyItem;
  entries: PlaybookEntry[];
  guidance: Guidance;
  suggestion?: StoredSuggestion;
  readonly: boolean;
  ai: { allowed: boolean | null; on: boolean };
}) {
  return (
    <div className="fz-decision fz-settle" data-testid="fz-decision">
      <p className="fz-settle-q">
        <span className="fz-settle-tag">To decide</span> {item.decision}
      </p>
      {!readonly && (
        <form action={settleDecision} className="fz-inline">
          <input type="hidden" name="id" value={studyId} />
          <input type="hidden" name="itemId" value={item.id} />
          <input name="how" maxLength={500} required className="fz-need" placeholder="Decision: — (please write what was decided)" aria-label="How it was settled" />
          <button type="submit" className="secondary" data-testid="fz-settle">
            Mark as settled
          </button>
        </form>
      )}

      {entries.map((e) => (
        <div key={e.id} className="fz-playbook" data-testid="fz-playbook">
          <p className="fz-playbook-title">
            Suggestions: {e.title} <span className="fz-chip-team">researched by the team</span>
          </p>
          <p className="small">{e.advice}</p>
          <ol className="fz-options">
            {e.options.map((o) => (
              <li key={o.id} data-testid="fz-option">
                <form action={applySuggestion} className="fz-option-form">
                  <input type="hidden" name="id" value={studyId} />
                  <input type="hidden" name="itemId" value={item.id} />
                  <input type="hidden" name="source" value="playbook" />
                  <input type="hidden" name="entry" value={e.id} />
                  <input type="hidden" name="option" value={o.id} />
                  <p>
                    <strong>{o.label}</strong>
                    {o.add_items?.length ? <span className="muted small"> · adds {o.add_items.length} item{o.add_items.length === 1 ? "" : "s"}{o.add_items.some((a) => a.codes) ? " with codes" : ""}</span> : null}
                  </p>
                  {o.why && <p className="small muted">{o.why}</p>}
                  {o.placeholder && !readonly && <p className="small fz-fill-hint">To fill before using it: {o.placeholder}</p>}
                  {o.add_items && o.add_items.length > 0 && (
                    <details className="small">
                      <summary>What it adds</summary>
                      <ul className="fz-adds">
                        {o.add_items.map((a) => (
                          <li key={a.wording}>
                            {KIND_LABEL[a.kind]} · {DOMAIN_LABEL[a.domain]}: {a.wording}
                            {a.codes && <code className="fz-adds-codes"> {a.codes}</code>}
                          </li>
                        ))}
                      </ul>
                    </details>
                  )}
                  {!readonly && (
                    <div className="fz-inline">
                      {o.placeholder && <input name="how" maxLength={300} required className="fz-need" placeholder="— please fill (see above)" aria-label={o.placeholder} />}
                      <button type="submit" className="secondary" data-testid="fz-use-option">
                        Use this
                      </button>
                    </div>
                  )}
                </form>
              </li>
            ))}
          </ol>
          <References ids={e.references} guidance={guidance} />
        </div>
      ))}
      {!entries.length && (
        <p className="small muted" data-testid="fz-no-playbook">
          The team has no researched suggestion for this point yet. The customer wrote the protocol: ask them, then write the decision above
          {ai.allowed === true && ai.on ? ", or ask Claude for options below." : "."}
        </p>
      )}
      <AiBlock studyId={studyId} item={item} suggestion={suggestion} guidance={guidance} readonly={readonly} ai={ai} />
    </div>
  );
}

/** Claude's stored suggestions (checked) and the button to ask. */
export function AiBlock({ studyId, item, suggestion, guidance, readonly, ai, compact }: { studyId: string; item: StudyItem; suggestion?: StoredSuggestion; guidance: Guidance; readonly: boolean; ai: { allowed: boolean | null; on: boolean }; compact?: boolean }) {
  const canAsk = !readonly && ai.allowed === true && ai.on;
  if (!suggestion && !canAsk) {
    if (compact || readonly) return null;
    return (
      <p className="small muted fz-ai-off">
        {ai.allowed !== true ? "Asking Claude for suggestions needs the customer's permission for AI reading (Protocol step 1)." : "Asking Claude is off: the hub has no Anthropic API key."}
      </p>
    );
  }
  return (
    <div className={`fz-ai-suggest ${compact ? "fz-ai-compact" : ""}`} data-testid="fz-ai-suggest">
      {suggestion && (
        <>
          <p className="fz-playbook-title">
            Suggested by Claude (AI) <span className="fz-chip-ai">AI-suggested, check</span>
          </p>
          <p className="small">{suggestion.summary}</p>
          {suggestion.options.length > 0 && (
            <ol className="fz-options">
              {suggestion.options.map((o, n) => (
                <li key={n} data-testid="fz-ai-option">
                  <form action={applySuggestion} className="fz-option-form">
                    <input type="hidden" name="id" value={studyId} />
                    <input type="hidden" name="itemId" value={item.id} />
                    <input type="hidden" name="source" value="ai" />
                    <input type="hidden" name="option" value={n} />
                    <p>
                      <strong>{o.label}</strong>
                      {o.items.length ? <span className="muted small"> · adds {o.items.length} item{o.items.length === 1 ? "" : "s"}</span> : null}
                    </p>
                    <p className="small muted">{o.why}</p>
                    {o.items.length > 0 && (
                      <details className="small">
                        <summary>What it adds</summary>
                        <ul className="fz-adds">
                          {o.items.map((a, k) => (
                            <li key={k}>
                              {KIND_LABEL[a.kind]} · {DOMAIN_LABEL[a.domain]}: {a.wording}
                              {a.codes && <code className="fz-adds-codes"> {a.codes}</code>}
                            </li>
                          ))}
                        </ul>
                      </details>
                    )}
                    {!readonly && item.decision && (
                      <button type="submit" className="secondary" data-testid="fz-use-ai-option">
                        Use this
                      </button>
                    )}
                  </form>
                </li>
              ))}
            </ol>
          )}
          {suggestion.codes.length > 0 && (
            <form action={addSuggestedCodes} className="fz-inline small" data-testid="fz-ai-codes">
              <input type="hidden" name="id" value={studyId} />
              <input type="hidden" name="itemId" value={item.id} />
              <input type="hidden" name="source" value="ai" />
              <input type="hidden" name="codes" value={[...new Set(suggestion.codes.map((c) => c.system))].map((s) => `${s}: ${suggestion.codes.filter((c) => c.system === s).map((c) => c.code).join(", ")}`).join("\n")} />
              <span>Codes:</span>
              {suggestion.codes.map((c) => {
                const url = codeLookupUrl(c.system, c.code);
                return (
                  <span key={c.system + c.code} className="fz-code fz-code-ai" title={c.why}>
                    {c.system} {c.code}
                    {url && (
                      <>
                        {" "}
                        <a href={url} target="_blank" rel="noreferrer noopener" className="fz-code-look">
                          look up ↗
                        </a>
                      </>
                    )}
                  </span>
                );
              })}
              {!readonly && (
                <button type="submit" className="secondary">
                  Add these codes
                </button>
              )}
            </form>
          )}
          {suggestion.askCustomer && (
            <p className="small">
              <strong>Question for the customer:</strong> {suggestion.askCustomer}
            </p>
          )}
          <References ids={suggestion.references} guidance={guidance} />
          <p className="small muted">
            {suggestion.model} · {suggestion.at.slice(0, 10)} · asked by {suggestion.by}
            {suggestion.dropped.length > 0 && ` · removed by the checks: ${suggestion.dropped.join("; ")}`}
          </p>
        </>
      )}
      {canAsk && (
        <form action={askClaudeForItem} className="fz-inline">
          <input type="hidden" name="id" value={studyId} />
          <input type="hidden" name="itemId" value={item.id} />
          <button type="submit" className="secondary" data-testid="fz-ask-claude">
            {suggestion ? "Ask Claude again" : item.decision ? "Ask Claude for options" : "Ask Claude for codes"}
          </button>
          <span className="small muted">sends this item&apos;s words (not the whole protocol) to Claude; about 20 seconds</span>
        </form>
      )}
    </div>
  );
}

/** Ways to add what the study type still needs: a domain to correct, or a prefilled item to complete. */
export function FixForms({ studyId, fixes, readonly }: { studyId: string; fixes: Fix[]; readonly: boolean }) {
  if (readonly || !fixes.length) return null;
  return (
    <div className="fz-fixes" data-testid="fz-fixes">
      {fixes.map((f, n) =>
        f.type === "set-domain" ? (
          <form key={n} action={setItemDomain} className="fz-fix">
            <input type="hidden" name="id" value={studyId} />
            <input type="hidden" name="itemId" value={f.itemId} />
            <input type="hidden" name="domain" value={f.domain} />
            <p className="small">
              <strong>&ldquo;{f.wording}&rdquo;</strong>: {f.why}
            </p>
            <button type="submit" className="secondary" data-testid="fz-fix-domain">
              Set its domain to {DOMAIN_LABEL[f.domain]}
            </button>
          </form>
        ) : (
          <form key={n} action={saveItem} className="fz-fix" data-testid="fz-fix-add">
            <input type="hidden" name="id" value={studyId} />
            <input type="hidden" name="kind" value={f.kind} />
            <input type="hidden" name="domain" value={f.domain} />
            <p className="small">
              <strong>{f.label}</strong> <span className="muted">· {f.why}</span>
            </p>
            <div className="fz-fix-fields">
              {f.fill.includes("arm") && <input name="arm" required maxLength={120} className="fz-need" placeholder="Arm name: — (please fill, e.g. Treatment A)" aria-label="Arm name" />}
              <input
                name="wording"
                required
                minLength={3}
                maxLength={500}
                defaultValue={f.wording}
                className={f.fill.includes("wording") ? "fz-need" : ""}
                placeholder={f.fill.includes("wording") ? "Wording: — (as the protocol states it)" : ""}
                aria-label="Wording"
              />
              <input
                name="codes"
                defaultValue={f.codes}
                className={f.fill.includes("codes") ? "fz-need" : ""}
                placeholder={f.codesHint ?? ""}
                aria-label="Codes"
                style={f.domain === "death" || f.domain === "other" ? { display: "none" } : undefined}
              />
              {f.fill.includes("months") && <input name="months" type="number" step="any" className="fz-need" placeholder="Follow-up: — months" aria-label="Follow-up in months" />}
              {f.fill.includes("from") && <input name="from" required className="fz-need" placeholder="From: — (e.g. 2015)" aria-label="From" />}
              {f.fill.includes("to") && <input name="to" required className="fz-need" placeholder="To: — (e.g. 2023)" aria-label="To" />}
            </div>
            <p className="small">
              <button type="submit" className="secondary" data-testid="fz-fix-submit">
                Add this item
              </button>
              {f.find && (
                <>
                  {" "}
                  Find codes: <Ext href={f.find.url}>{f.find.title}</Ext>
                </>
              )}
            </p>
          </form>
        ),
      )}
    </div>
  );
}
