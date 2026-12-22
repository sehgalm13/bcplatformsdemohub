import type { StoredSuggestion } from "@/lib/feasibility";
import { DOMAIN_LABEL, KIND_LABEL, codeLookupUrl, type StudyItem } from "@/lib/feasibility-model";
import type { Fix, Guidance, PlaybookEntry } from "@/lib/feasibility-guidance-model";
import { addSuggestedCodes, askClaudeForItem, saveItem, setItemDomain, applySuggestion } from "../actions";

/**
 * Help for settling blockers on the Criteria step:
 * the researched playbook for open decisions (no codes: codes are typed or suggested by Claude), Claude's checked suggestions, and
 * prefilled items for what a study type still needs. Suggestions are starting points; the consultant
 * and the customer decide.
 */

const Ext = ({ href, children, testId }: { href: string; children: React.ReactNode; testId?: string }) => (
  <a href={href} target="_blank" rel="noreferrer noopener" data-testid={testId}>
    {children} <span aria-hidden="true">↗</span>
  </a>
);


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

/**
 * Ideas for settling an open decision: the team's researched playbook and Claude's checked options.
 * Options are tick boxes of one form (inputs tied to it by the `form` attribute, so Claude's
 * other forms can sit beside them): tick one or more, from any set, then settle the point once.
 */
export function SettleSuggestions({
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
  const formId = `pick-${item.id}`;
  const aiOptions = suggestion?.options.length ?? 0;
  const total = entries.reduce((n, e) => n + e.options.length, 0) + aiOptions;
  const sets = entries.length + (aiOptions ? 1 : 0);
  return (
    <div className="fz-decision fz-settle-help" data-testid="fz-decision">
      {total > 0 && (
        <p className="fz-pick-intro small" data-testid="fz-pick-intro">
          {sets > 1 ? `${sets} sets of ideas match this point. They are ideas for this one decision, not further decisions. ` : "These are ideas for this decision. "}
          <strong>Tick every option that answers it{sets > 1 ? ", from one set or several" : ""}, then &ldquo;Settle this point with the ticked options&rdquo;</strong> at the end. Nothing changes until you do.
        </p>
      )}
      {entries.map((e) => (
        <div key={e.id} className="fz-playbook" data-testid="fz-playbook">
          <p className="fz-playbook-title">
            Ideas: {e.title} <span className="fz-chip-team">researched by the team</span>
          </p>
          <p className="small">{e.advice}</p>
          <ul className="fz-options">
            {e.options.map((o) => (
              <li key={o.id} data-testid="fz-option">
                <PickOption
                  form={formId}
                  value={`pb:${e.id}:${o.id}`}
                  label={o.label}
                  why={o.why}
                  adds={(o.add_items ?? []).map((a) => `${KIND_LABEL[a.kind]} · ${DOMAIN_LABEL[a.domain]}: ${a.wording}`)}
                  placeholder={o.placeholder}
                  readonly={readonly}
                />
              </li>
            ))}
          </ul>
          <References ids={e.references} guidance={guidance} />
        </div>
      ))}
      {!entries.length && (
        <p className="small muted" data-testid="fz-no-playbook">
          The team has no researched ideas for this point yet. The customer wrote the protocol: ask them, or write the decision above
          {ai.allowed === true && ai.on ? ", or ask Claude for options below." : "."}
        </p>
      )}
      <AiBlock studyId={studyId} item={item} suggestion={suggestion} guidance={guidance} readonly={readonly} ai={ai} pickForm={formId} />
      {total > 0 && !readonly && (
        <form id={formId} action={applySuggestion} className="fz-pick-bar" data-testid="fz-pick-bar">
          <input type="hidden" name="id" value={studyId} />
          <input type="hidden" name="itemId" value={item.id} />
          <button type="submit" data-testid="fz-pick-settle">
            Settle this point with the ticked options
          </button>
          <span className="small muted">The ticked options become the decision (kept in the item&apos;s notes); the items they add appear under All items, codes still to fill.</span>
        </form>
      )}
    </div>
  );
}

/** One option to tick: its label, why, what it adds and the field it needs filled. */
function PickOption({ form, value, label, why, adds, placeholder, readonly, aiCodes }: { form: string; value: string; label: string; why?: string; adds: string[]; placeholder?: string; readonly: boolean; aiCodes?: boolean }) {
  return (
    <div className="fz-pick">
      <label className="fz-pick-label">
        {!readonly && <input type="checkbox" name="pick" value={value} form={form} data-testid="fz-pick" />}
        <span>
          <strong>{label}</strong>
          {adds.length ? <span className="muted small"> · adds {adds.length} item{adds.length === 1 ? "" : "s"}</span> : null}
        </span>
      </label>
      {why && <p className="small muted">{why}</p>}
      {adds.length > 0 && (
        <details className="small">
          <summary>What it adds{aiCodes ? " (with AI-suggested codes to check)" : ""}</summary>
          <ul className="fz-adds">
            {adds.map((a) => (
              <li key={a}>{a}</li>
            ))}
          </ul>
        </details>
      )}
      {placeholder && !readonly && (
        <label className="fz-pick-fill small">
          If you tick it, fill: {placeholder}
          <input name={`how:${value}`} form={form} maxLength={300} placeholder="— please fill" data-testid="fz-pick-how" />
        </label>
      )}
    </div>
  );
}

/** Claude's stored suggestions (checked) and the button to ask. With `pickForm`, its options are tick boxes of that form. */
export function AiBlock({ studyId, item, suggestion, guidance, readonly, ai, compact, pickForm }: { studyId: string; item: StudyItem; suggestion?: StoredSuggestion; guidance: Guidance; readonly: boolean; ai: { allowed: boolean | null; on: boolean }; compact?: boolean; pickForm?: string }) {
  const canAsk = !readonly && ai.allowed === true && ai.on;
  if (!suggestion && !canAsk) {
    if (compact || readonly) return null;
    return (
      <p className="small muted fz-ai-off">
        {ai.allowed !== true ? "Asking Claude for ideas needs the customer's permission for AI reading (Protocol step 1)." : "Asking Claude is off: the hub has no Anthropic API key."}
      </p>
    );
  }
  return (
    <div className={`fz-ai-suggest ${compact ? "fz-ai-compact" : ""}`} data-testid="fz-ai-suggest">
      {suggestion && (
        <>
          <p className="fz-playbook-title">
            Ideas from Claude (AI) <span className="fz-chip-ai">AI-suggested</span>
          </p>
          <p className="small">{suggestion.summary}</p>
          {suggestion.options.length > 0 && (
            <ul className="fz-options">
              {suggestion.options.map((o, n) => (
                <li key={n} data-testid="fz-ai-option">
                  {pickForm ? (
                    <PickOption
                      form={pickForm}
                      value={`ai:${n}`}
                      label={o.label}
                      why={o.why}
                      adds={o.items.map((a) => `${KIND_LABEL[a.kind]} · ${DOMAIN_LABEL[a.domain]}: ${a.wording}${a.codes ? ` (${a.codes})` : ""}`)}
                      readonly={readonly}
                      aiCodes={o.items.some((a) => a.codes)}
                    />
                  ) : (
                    <>
                      <p>
                        <strong>{o.label}</strong>
                      </p>
                      <p className="small muted">{o.why}</p>
                    </>
                  )}
                </li>
              ))}
            </ul>
          )}
          {!pickForm && item.decision && suggestion.options.length > 0 && (
            <p className="small">
              <a href={`?tab=criteria&view=decisions#dec-${item.id}`}>Settle the open decision with these in the Decisions stage →</a>
            </p>
          )}
          {suggestion.codes.length > 0 && (
            <form action={addSuggestedCodes} className="fz-inline small" data-testid="fz-ai-codes">
              <input type="hidden" name="id" value={studyId} />
              <input type="hidden" name="itemId" value={item.id} />
              <input type="hidden" name="source" value="ai" />
              <input type="hidden" name="codes" value={[...new Set(suggestion.codes.map((c) => c.system))].map((s) => `${s}: ${suggestion.codes.filter((c) => c.system === s).map((c) => c.code).join(", ")}`).join("\n")} />
              <span>Codes for this item:</span>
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
                  Add these codes to the item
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
