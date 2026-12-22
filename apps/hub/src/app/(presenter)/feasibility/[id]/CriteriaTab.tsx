import Link from "next/link";
import { feasibilityGuidance, type LoadedStudy } from "@/lib/feasibility";
import { codeHelpFor, itemGaps, needFixes, playbookFor, type CodeHelp, type Gap, type GapField } from "@/lib/feasibility-guidance-model";
import { attentionSummary, attentionText, customerQuestions, inView, itemAttention, mainFields, nextToSettle, teamPoints, type Attention, type FormField } from "@/lib/feasibility-settle-model";
import { CodeEditor, type EditorCode } from "@/components/feasibility/CodeEditor";
import { ConfirmButton } from "@/components/feasibility/ConfirmButton";
import { KeepDraft } from "@/components/feasibility/KeepDraft";
import { QuestionsActions } from "@/components/feasibility/QuestionsActions";
import { emlDraft } from "@/lib/leave-behind-email";
import { QUESTION_KIND, questionsEmail } from "@/lib/questions-email";
import { T } from "@/components/feasibility/Term";
import { CODE_TAG, DOMAIN_LABEL, FACET_LABEL, KIND_HELP, KIND_LABEL, KIND_ORDER, codeLookupUrl, itemFacet, valuesText, type AskedOf, type StudyItem, type StudyQuestion } from "@/lib/feasibility-model";
import { ITEM_DOMAINS, ITEM_KINDS, findQuote, foldWithMap } from "@/lib/protocol-check";
import { whereLabel, type Layout } from "@/lib/protocol-layout";
import { codeChip } from "./ProtocolTab";
import { addPoint, confirmCodeList, deleteItem, explainAiCodes, moveItem, saveItem, saveStudyPoint } from "../actions";
import { AiBlock, FixForms, GapChips, SettleSuggestions } from "./SettleHelp";
import { FocusField } from "./FocusField";

export type CriteriaView = "" | "clear" | "settle" | "look" | "codes" | "questions";
const ALL_FIELDS = new Set<FormField>(["domain", "codes", "window", "ages", "duration", "period", "arm"]);

/** Who settles an open point: the customer (it goes into the questions and their email) or the team (it never does). */
const ASKED: Record<AskedOf, { label: string; hint: string; tag: string }> = {
  customer: { label: "Ask the customer", hint: "in the questions for the customer and their email", tag: "Ask the customer" },
  team: { label: "We settle it ourselves", hint: "blocks too, never in the customer's email", tag: "We settle it" },
};

function AskedOfChoice({ name = "askedOf", value = "customer", disabled, testId }: { name?: string; value?: AskedOf; disabled?: boolean; testId?: string }) {
  return (
    <fieldset className="fz-asked" data-testid={testId}>
      <legend className="small">Who settles it</legend>
      {(["customer", "team"] as const).map((a) => (
        <label key={a} className="fz-check small">
          <input type="radio" name={name} value={a} defaultChecked={value === a} disabled={disabled} data-testid={testId ? `${testId}-${a}` : undefined} /> <span className="fz-asked-label">{ASKED[a].label}</span>{" "}
          <span className="muted">({ASKED[a].hint})</span>
        </label>
      ))}
    </fieldset>
  );
}

interface FormProps {
  studyId: string;
  item?: StudyItem;
  readonly: boolean;
  prefill?: string;
  formId: string;
  gaps?: Gap[];
  focus?: string;
  view: CriteriaView;
  /** The next item to settle, for "Save and next" */
  next?: string;
  codes: EditorCode[];
  help: CodeHelp[];
}

/**
 * One form per item: settling its open decision, its wording, codes and window are saved together.
 * The fields an item of its kind needs come first; the rest sit under "More fields". The add form
 * shows every field.
 */
function ItemForm({ studyId, item, readonly, prefill, formId, gaps = [], focus, view, next, codes, help }: FormProps) {
  const v = item?.values ?? {};
  const main = item ? mainFields(item) : ALL_FIELDS;
  // A field the item still lacks is highlighted with its placeholder; the one asked for gets the focus.
  const gap = (f: GapField) => gaps.find((g) => g.field === f);
  const need = (f: GapField, ph = "") => {
    const g = gap(f);
    return g ? { className: "fz-need", placeholder: `${g.label} (${g.hint}${g.example ? `, e.g. ${g.example}` : ""})`, autoFocus: focus === f } : { placeholder: ph };
  };
  const codeGap = gap("codes");
  const domainHelp = item ? codeHelpFor(item.domain, help) : undefined;
  const moreOpen = !!focus && !!item && !["decision", "wording", "codes", "window", "months", "from", "to", "arm", "minAge"].includes(focus);

  const kind = (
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
  );
  const domain = (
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
  );
  const arm = (
    <label>
      Arm <span className="muted small">(comparative studies)</span>
      <input name="arm" defaultValue={item?.arm ?? ""} maxLength={120} disabled={readonly} {...need("arm")} />
    </label>
  );
  const num = (k: "minAge" | "maxAge" | "days" | "months" | "years", t: string) => (
    <label key={k}>
      {t}
      <input name={k} type="number" step="any" defaultValue={v[k] ?? ""} disabled={readonly} {...(k === "minAge" || k === "months" ? need(k) : {})} />
    </label>
  );
  const ages = [num("minAge", "Age from"), num("maxAge", "Age to")];
  const duration = [num("days", "Days"), num("months", "Months"), num("years", "Years")];
  const period = [
    <label key="from">
      From
      <input name="from" defaultValue={v.from ?? ""} disabled={readonly} {...need("from", "2015 or 2015-01-01")} />
    </label>,
    <label key="to">
      To
      <input name="to" defaultValue={v.to ?? ""} disabled={readonly} {...need("to")} />
    </label>,
  ];
  const codeField = (
    <div className="fz-field">
      <span className="fz-field-label">
        Codes <span className="muted small">choose the system, type the code, Add</span>
      </span>
      <CodeEditor
        key={codes.map((c) => `${c.system} ${c.code} ${c.origin}`).join("|")}
        codes={codes}
        defaultSystem={domainHelp?.system ?? codes[0]?.system ?? "ICD-10"}
        disabled={readonly}
        need={codeGap ? { placeholder: `${codeGap.label} (${codeGap.hint}${codeGap.example ? `, e.g. ${codeGap.example}` : ""})`, autoFocus: focus === "codes" } : undefined}
        find={domainHelp ? { title: domainHelp.find_title, url: domainHelp.find_url } : undefined}
      />
    </div>
  );
  const windowField = (
    <label>
      Window <span className="muted small">time around the index date, e.g. within 90 days before</span>
      <input name="window" defaultValue={item?.window ?? ""} maxLength={300} disabled={readonly} {...need("window", "e.g. within 90 days before index")} />
    </label>
  );
  const openDecision = (
    <div className="fz-field">
      <label>
        Open decision <span className="muted small">(a point the protocol leaves unclear, to settle later)</span>
        <input name="decision" defaultValue="" maxLength={500} disabled={readonly} />
      </label>
      <AskedOfChoice name="decisionFor" value={item?.decisionFor ?? "customer"} disabled={readonly} />
    </div>
  );
  const notes = (
    <label>
      Notes <span className="muted small">(internal)</span>
      <input name="notes" defaultValue={item?.notes ?? ""} maxLength={2000} disabled={readonly} />
    </label>
  );
  const values = [...(main.has("ages") ? ages : []), ...(main.has("duration") ? duration : []), ...(main.has("period") ? period : [])];
  const moreValues = [...(!main.has("ages") ? ages : []), ...(!main.has("duration") ? duration : []), ...(!main.has("period") ? period : [])];

  return (
    <form action={saveItem} className="fz-form fz-item-form" id={formId}>
      <input type="hidden" name="id" value={studyId} />
      {view && <input type="hidden" name="view" value={view} />}
      {item && <input type="hidden" name="itemId" value={item.id} />}
      {item && next && <input type="hidden" name="next" value={next} />}
      {!item && prefill && <input type="hidden" name="quote" value={prefill} />}
      {item?.decision ? (
        <div className="fz-settle" data-testid="fz-settle-box">
          <input type="hidden" name="decision" value={item.decision} />
          <p className="fz-settle-q">
            <span className="fz-settle-tag">To decide</span> {item.decision}
          </p>
          <AskedOfChoice name="decisionFor" value={item.decisionFor ?? "customer"} disabled={readonly} testId="fz-settle-who" />
          <label className="fz-settle-answer">
            <span className="small">
              Decision <span className="muted">(fill it to settle this point; correct the wording, codes and window below in the same save)</span>
            </span>
            <input name="answer" maxLength={500} className="fz-need" placeholder="Decision: — (please write what was decided)" aria-label="How it was settled" data-focus="decision" disabled={readonly} autoFocus={focus === "decision"} />
          </label>
        </div>
      ) : null}
      {!item && <div className="fz-row">{kind}{domain}{arm}</div>}
      <div className={item ? "fz-row fz-row-wd" : ""}>
        <label>
          Wording
          <input name="wording" required minLength={3} maxLength={500} defaultValue={item?.wording ?? prefill ?? ""} disabled={readonly} />
        </label>
        {item && main.has("domain") && domain}
        {item && main.has("arm") && arm}
      </div>
      {(main.has("codes") || main.has("window")) && (
        <div className="fz-row">
          {main.has("codes") && codeField}
          {main.has("window") && windowField}
        </div>
      )}
      {values.length > 0 && <div className="fz-row fz-row-values">{values}</div>}
      {item ? (
        <details className="fz-more" open={moreOpen}>
          <summary className="small">More fields</summary>
          <div className="fz-row">
            {kind}
            {!main.has("domain") && domain}
            {!main.has("arm") && arm}
          </div>
          {(!main.has("codes") || !main.has("window")) && (
            <div className="fz-row">
              {!main.has("codes") && codeField}
              {!main.has("window") && windowField}
            </div>
          )}
          {moreValues.length > 0 && <div className="fz-row fz-row-values">{moreValues}</div>}
          <div className="fz-row">
            {!item.decision && openDecision}
            {notes}
          </div>
        </details>
      ) : (
        <div className="fz-row">
          {openDecision}
          {notes}
        </div>
      )}
      {!readonly && (
        <div className="fz-inline fz-form-actions">
          <button type="submit" data-testid={item ? "fz-item-save" : "fz-item-add"}>
            {item ? "Save" : "Add item"}
          </button>
          {item && next && (
            <button type="submit" name="go" value="next" className="secondary" data-testid="fz-item-save-next">
              Save and next
            </button>
          )}
        </div>
      )}
      <KeepDraft formId={formId} />
    </form>
  );
}

/** One status per item, in the box's top-right corner: the same three groups as the views. */
const STATUS = {
  block: { label: "Blocker", title: "Blocks the criteria: an open decision or a code to correct. Listed under “To settle”." },
  look: { label: "Worth a look", title: "Does not block: AI-suggested codes to check or fields to complete. Listed under “Worth a look”." },
  clear: { label: "✓ Clear", title: "Nothing to settle or check: no open decision, every code confirmed or entered by hand, nothing left to fill." },
} as const;

function ItemStatus({ a }: { a: Attention }) {
  const kind = a.blocking ? "block" : a.reasons.length ? "look" : "clear";
  return (
    <span className={`fz-status fz-status-${kind}`} data-testid="fz-item-status" data-status={kind} title={STATUS[kind].title}>
      {STATUS[kind].label}
    </span>
  );
}

/** Attention labels in the item's head: what it still needs, in plain words. */
function AttentionTags({ a, decision, codesHref, gapsShown }: { a: Attention; decision: string; codesHref?: string; gapsShown?: boolean }) {
  // "To complete: …" repeats the "Still to fill" placeholders when they are shown on the item.
  const labels = gapsShown ? a.labels.filter((t) => !t.startsWith("To complete")) : a.labels;
  if (!labels.length) return null;
  return (
    <span className="fz-att-tags">
      {labels.map((t) => (
        codesHref && t.includes("AI-suggested") ? (
          <a key={t} className="fz-att" href={codesHref} title="Check them in the list of AI-suggested codes">
            {t}
          </a>
        ) : (
          <span key={t} className={`fz-att ${t === "To decide" || t === "Code to correct" ? "fz-att-block" : ""}`} title={t === "To decide" ? decision : undefined}>
            {t}
          </span>
        )
      ))}
    </span>
  );
}

function CodeChips({ item, text, layout }: { item: StudyItem; text: string; layout: Layout | null }) {
  if (!item.codes.length) return null;
  return (
    <span className="fz-codes">
      {item.codes.map((c) => {
        const chip = codeChip(c, text, layout);
        const url = codeLookupUrl(c.system, c.code);
        return (
          <span key={c.system + c.code} className={chip.cls} title={chip.title}>
            {chip.label}
            {url && (
              <>
                {" "}
                <a href={url} target="_blank" rel="noreferrer noopener" className="fz-code-look" data-testid="fz-code-look" aria-label={`Look up ${c.system} ${c.code} (opens a new tab)`}>
                  look up ↗
                </a>
              </>
            )}
          </span>
        );
      })}
    </span>
  );
}

export function CriteriaTab({ l, biomarkerWords, readonly, prefill, edit, focus, aiOn, view: viewIn, point }: { l: LoadedStudy; biomarkerWords: string[]; readonly: boolean; prefill?: string; edit?: string; focus?: string; aiOn: boolean; view?: string; point?: string }) {
  const s = l.study;
  const layout = l.layout;
  // "attention" was the earlier name of "settle" (kept so older links still work).
  const view: CriteriaView = viewIn === "attention" ? "settle" : viewIn === "clear" || viewIn === "settle" || viewIn === "look" || viewIn === "codes" || viewIn === "questions" ? viewIn : "";
  const listed = view === "" || view === "clear" || view === "settle" || view === "look";
  const folded = layout ? foldWithMap(s.protocolText) : null;
  /** Page and section of an item's quote in an extracted PDF ("p. 3 · 5.1 Inclusion criteria"). */
  const quoteWhere = (quote: string) => {
    if (!layout || !folded || !quote) return "";
    const span = findQuote(s.protocolText, quote, folded);
    return span ? whereLabel(span[0], layout) : "";
  };
  const guidance = feasibilityGuidance();
  const ai = { allowed: s.aiAllowed, on: aiOn };
  const blockers = l.issues.filter((i) => i.level === "blocker");
  // Checks on items are counted in "Worth a look" (same rules as the item labels); the others (e.g. protocol sentences no item covers) are listed.
  const otherChecks = l.issues.filter((i) => i.level === "check" && !i.itemId);

  // Page order (kind, then attrition order) and what each item still needs.
  const ordered = KIND_ORDER.flatMap((k) => l.items.filter((i) => i.kind === k));
  const gapsOf = new Map(ordered.map((it) => [it.id, itemGaps(it, guidance.code_help)]));
  const attOf = new Map(ordered.map((it) => [it.id, itemAttention(it, gapsOf.get(it.id)!)]));
  const summary = attentionSummary(ordered.map((item) => ({ item, attention: attOf.get(item.id)! })));
  // "Save and next" stays within the view: the next blocking item in "To settle", the next non-blocking one in "Worth a look".
  const order = ordered.map((it) => {
    const a = attOf.get(it.id)!;
    return { id: it.id, needs: a.reasons.length > 0 && inView(a, view) };
  });
  const also: Record<string, string> = {};
  for (const [id, sg] of Object.entries(l.suggestions)) if (sg.askCustomer) also[id] = sg.askCustomer;
  const questions = customerQuestions(l.items, also, quoteWhere, l.questions);
  const openPoints = l.questions.filter((q) => !q.answer.trim());
  const ourselves = teamPoints(l.items, l.questions);
  const viewHref = (v: CriteriaView) => `/feasibility/${s.id}?tab=criteria${v ? `&view=${v}` : ""}`;
  const chipsFor = (it: StudyItem): EditorCode[] => it.codes.map((c) => ({ system: c.system, code: c.code, origin: c.origin, meaning: c.meaning, ...codeChip(c, s.protocolText, layout) }));

  const views: [CriteriaView, string, number | null][] = [
    ["", "All items", l.items.length],
    ["clear", "Clear", summary.clear],
    ["settle", "To settle", summary.settle + openPoints.length],
    ["look", "Worth a look", summary.look],
    ["codes", "AI codes to check", summary.aiCodes],
    ["questions", "Questions for the customer", questions.length],
  ];

  return (
    <>
      {(view === "" || view === "settle") && (
        <section className={`card fz-ready ${blockers.length ? "" : "fz-ready-ok"}`} data-testid="fz-ready">
          <h2>{blockers.length ? `Not ready yet: ${blockers.length} thing${blockers.length === 1 ? "" : "s"} to settle` : "The criteria are ready"}</h2>
          {blockers.length > 0 && (
            <ul className="fz-issues" data-testid="fz-blockers">
              {blockers.map((i, n) => (
                <li key={n} id={i.need ? `fix-${i.need}` : undefined}>
                  {i.itemId ? (
                    <>
                      {i.text} <a href={`#item-${i.itemId}`} className="small">How to settle ↓</a>
                    </>
                  ) : i.questionId ? (
                    <>
                      {i.text} <a href={`#point-${i.questionId}`} className="small">Settle it ↓</a>
                    </>
                  ) : (
                    i.text
                  )}
                  {i.need && (
                    <details className="fz-howto" open data-testid="fz-howto">
                      <summary className="small">How to settle</summary>
                      <FixForms studyId={s.id} fixes={needFixes(i.need, { items: l.items, condition: s.condition, help: guidance.code_help })} readonly={readonly} />
                    </details>
                  )}
                </li>
              ))}
            </ul>
          )}
          {(summary.look > 0 || otherChecks.length > 0) && (
            <div className="fz-ready-look" data-testid="fz-checks">
              {summary.look > 0 && (
                <p className="small">
                  Not blocking: {summary.look} item{summary.look === 1 ? " is" : "s are"} worth a look (AI-suggested codes to check, fields to complete).{" "}
                  <Link href={viewHref("look")} data-testid="fz-checks-look">
                    Show them
                  </Link>
                </p>
              )}
              {otherChecks.length > 0 && (
                <ul className="fz-issues fz-issues-check">
                  {otherChecks.map((i, n) => (
                    <li key={n}>{/Protocol tab/.test(i.text) ? <Link href={`/feasibility/${s.id}?tab=protocol`}>{i.text}</Link> : i.text}</li>
                  ))}
                </ul>
              )}
            </div>
          )}
          <p className="small muted">
            <T>{"The order of inclusion and exclusion items is the attrition order partners count in (Version 2). Each item says whether public catalogue metadata can check it (Version 1)."}</T>
          </p>
        </section>
      )}

      {l.items.length > 0 && (
        <nav className="fz-views no-print" aria-label="Criteria views" data-testid="fz-views">
          {views.map(([v, label, n]) =>
            v === view ? (
              <span key={v || "all"} className="fz-view fz-view-on" aria-current="page">
                {label} ({n})
              </span>
            ) : (
              <Link key={v || "all"} className="fz-view" href={viewHref(v)} data-testid={`fz-view-${v || "all"}`}>
                {label} ({n})
              </Link>
            ),
          )}
          <span className="small muted fz-progress" data-testid="fz-progress">
            {summary.items || openPoints.length ? attentionText(summary, openPoints.length) : `All ${summary.total} items clear: nothing left to settle or look at.`}
          </span>
        </nav>
      )}

      {view === "codes" && <CodesToCheck studyId={s.id} items={ordered} readonly={readonly} viewHref={viewHref} ai={ai} />}
      {view === "questions" && (
        <CustomerQuestionsView
          email={questions.length ? withDraft(questionsEmail({ title: s.title, protocolRef: s.protocolRef, questions })) : null}
          questions={questions}
          ourselves={ourselves}
          viewHref={viewHref}
        />
      )}

      {(view === "" || view === "settle") && l.questions.length > 0 && <StudyPoints studyId={s.id} points={l.questions} readonly={readonly} view={view} />}
      {!readonly && (view === "" || view === "settle") && <AddPoint studyId={s.id} items={ordered} preselect={point} view={view} />}

      {view === "clear" && summary.clear > 0 && (
        <p className="small muted" data-testid="fz-clear-intro">
          These need nothing more: no open decision, every code confirmed or entered by hand, nothing left to fill. Editing one can bring it back to the other views.
        </p>
      )}
      {view === "look" && summary.look > 0 && (
        <p className="small muted" data-testid="fz-look-intro">
          These do not block the criteria. Check the AI-suggested codes and fill what is missing when you can; the customer report waits only for the AI codes to be checked.
        </p>
      )}

      {listed &&
        KIND_ORDER.map((kind) => {
          const all = l.items.filter((i) => i.kind === kind);
          const items = all.filter((i) => inView(attOf.get(i.id)!, view));
          if (!items.length) return null;
          return (
            <section key={kind} className="card fz-group" data-testid={`fz-group-${kind}`}>
              <h2>
                {KIND_LABEL[kind]} <span className="muted small">{all.length}</span>
              </h2>
              <p className="small muted fz-kind-help" data-testid="fz-kind-help">
                <T>{KIND_HELP[kind]}</T>
                {!readonly && view === "" && all.length > 1 && (kind === "inclusion" || kind === "exclusion") && " Use ↑ and ↓ to change the order."}
              </p>
              <ol className="fz-items">
                {items.map((it, n) => {
                  const facet = itemFacet(it, biomarkerWords);
                  const gaps = gapsOf.get(it.id)!;
                  const att = attOf.get(it.id)!;
                  const needs = att.reasons.length > 0;
                  // Only what blocks (an open decision, a wrong code) opens the form; the rest stays one line with links.
                  const open = !readonly && (att.blocking || edit === it.id);
                  const where = quoteWhere(it.quote);
                  const form = (
                    <ItemForm
                      studyId={s.id}
                      item={it}
                      readonly={readonly}
                      formId={`fz-item-${it.id}`}
                      gaps={gaps}
                      focus={edit === it.id ? focus : undefined}
                      view={view}
                      next={nextToSettle(order, it.id)}
                      codes={chipsFor(it)}
                      help={guidance.code_help}
                    />
                  );
                  const remove = (
                    <form action={deleteItem} className="fz-delete">
                      <input type="hidden" name="id" value={s.id} />
                      <input type="hidden" name="itemId" value={it.id} />
                      {view && <input type="hidden" name="view" value={view} />}
                      <ConfirmButton className="secondary" confirm={`Remove "${it.wording}" from the criteria?`}>
                        Remove this item
                      </ConfirmButton>
                    </form>
                  );
                  return (
                    <li key={it.id} id={`item-${it.id}`} className={`fz-item ${open ? "fz-item-open" : "fz-item-compact"}`} data-testid="fz-item" data-needs={needs ? "1" : "0"}>
                      <div className="fz-item-main">
                        <p className="fz-item-wording">
                          <strong>{it.wording}</strong> <AttentionTags a={att} decision={it.decision} codesHref={readonly ? undefined : viewHref("codes")} gapsShown={!readonly && gaps.length > 0} />
                          {it.decision.trim() && (
                            <span className={`fz-who fz-who-${it.decisionFor ?? "customer"}`} data-testid="fz-item-who" title={ASKED[it.decisionFor ?? "customer"].hint}>
                              {ASKED[it.decisionFor ?? "customer"].tag}
                            </span>
                          )}
                          {!readonly && !it.decision.trim() && (
                            <a className="fz-add-point-link small" href={`${viewHref(view)}&point=${it.id}#add-point`} data-testid="fz-item-add-point">
                              + point to settle
                            </a>
                          )}
                        </p>
                        <p className="fz-item-tags small">
                          <span className="fz-domain" title="Domain: the kind of data this item needs">
                            {DOMAIN_LABEL[it.domain]}
                          </span>
                          {it.arm && <span className="fz-domain">Arm: {it.arm}</span>}
                          {(Object.keys(it.values).length > 0 || it.window) && (
                            <span className="fz-values">
                              {valuesText(it.values)}
                              {it.window && `${Object.keys(it.values).length ? " · " : ""}window: ${it.window}`}
                            </span>
                          )}
                          {where && (
                            <a className="fz-where" href={`/feasibility/${s.id}?tab=protocol#qi-${it.id}`} title="Where the item's quote is in the protocol">
                              {where}
                            </a>
                          )}
                          <span className={`fz-facet ${facet ? "" : "fz-facet-none"}`} title="What public catalogue metadata can check (Version 1)">
                            {facet ? `Public data can check: ${FACET_LABEL[facet].toLowerCase()}` : "Public data cannot check this"}
                          </span>
                          {!open && <CodeChips item={it} text={s.protocolText} layout={layout} />}
                          {!readonly && <GapChips studyId={s.id} item={it} gaps={gaps} readonly={readonly} view={view} />}
                        </p>
                        {readonly && it.decision && (
                          <p className="fz-settle-q small">
                            <span className="fz-settle-tag">To decide</span> {it.decision}
                          </p>
                        )}
                        {it.notes && (
                          <p className="small muted fz-note" title={it.notes}>
                            Note: {it.notes}
                          </p>
                        )}
                        {open ? (
                          <div className="fz-item-body">
                            {it.quote && <blockquote className="fz-quote small">“{it.quote}”</blockquote>}
                            {form}
                            {edit === it.id && focus && <FocusField itemId={it.id} field={focus} />}
                            {it.decision ? (
                              <SettleSuggestions studyId={s.id} item={it} entries={playbookFor(it, guidance.playbook)} guidance={guidance} suggestion={l.suggestions[it.id]} readonly={readonly} ai={ai} />
                            ) : (
                              (l.suggestions[it.id] || gaps.some((g) => g.field === "codes")) && <AiBlock studyId={s.id} item={it} suggestion={l.suggestions[it.id]} guidance={guidance} readonly={readonly} ai={ai} compact />
                            )}
                            {remove}
                          </div>
                        ) : (
                          <details className="fz-edit">
                            <summary className="small">{readonly ? "Protocol text" : "Edit"}</summary>
                            {it.quote && <blockquote className="fz-quote small">“{it.quote}”</blockquote>}
                            {!readonly && form}
                            {!readonly && l.suggestions[it.id] && <AiBlock studyId={s.id} item={it} suggestion={l.suggestions[it.id]} guidance={guidance} readonly={readonly} ai={ai} compact />}
                            {!readonly && remove}
                          </details>
                        )}
                      </div>
                      <div className="fz-item-side">
                      <ItemStatus a={att} />
                      {!readonly && view === "" && all.length > 1 && (
                        <form action={moveItem} className="fz-move">
                          <input type="hidden" name="id" value={s.id} />
                          <input type="hidden" name="itemId" value={it.id} />
                          <button type="submit" name="dir" value="up" className="secondary" disabled={n === 0} aria-label={`Move "${it.wording}" up`}>
                            ↑
                          </button>
                          <button type="submit" name="dir" value="down" className="secondary" disabled={n === all.length - 1} aria-label={`Move "${it.wording}" down`}>
                            ↓
                          </button>
                        </form>
                      )}
                      </div>
                    </li>
                  );
                })}
              </ol>
            </section>
          );
        })}

      {view === "settle" && !summary.settle && !openPoints.length && l.items.length > 0 && (
        <p className="card" data-testid="fz-all-settled">
          Nothing blocks the criteria.{" "}
          {summary.look > 0 ? (
            <>
              {summary.look} item{summary.look === 1 ? " is" : "s are"} still <Link href={viewHref("look")}>worth a look</Link>.
            </>
          ) : (
            <Link href={viewHref("")}>See all items</Link>
          )}
        </p>
      )}
      {view === "clear" && !summary.clear && l.items.length > 0 && (
        <p className="card" data-testid="fz-none-clear">
          No item is clear yet. Start with <Link href={viewHref("settle")}>what blocks</Link>, then what is <Link href={viewHref("look")}>worth a look</Link>.
        </p>
      )}
      {view === "look" && !summary.look && l.items.length > 0 && (
        <p className="card" data-testid="fz-all-looked">
          Nothing else to look at. <Link href={viewHref("")}>See all items</Link>.
        </p>
      )}

      {!l.items.length && (
        <p className="card muted">
          No items yet. <Link href={`/feasibility/${s.id}?tab=protocol`}>Read the protocol</Link>, or add the first item below.
        </p>
      )}

      {!readonly && (view === "" || view === "settle") && (
        <section className="card" id="add" data-testid="fz-add">
          <h2>Add an item</h2>
          {prefill && <p className="small muted">From the protocol: “{prefill}”. Shorten the wording; the protocol&apos;s words are kept as its quote.</p>}
          <ItemForm studyId={s.id} readonly={readonly} prefill={prefill} formId="fz-add-form" view={view} codes={[]} help={guidance.code_help} />
        </section>
      )}
    </>
  );
}

/** Every AI-suggested code of the study in one list: look each up, tick it, confirm the ticked ones. */
function CodesToCheck({ studyId, items, readonly, viewHref, ai }: { studyId: string; items: StudyItem[]; readonly: boolean; viewHref: (v: CriteriaView) => string; ai: { allowed: boolean | null; on: boolean } }) {
  const isAi = (c: StudyItem["codes"][number]) => c.origin === "ai" && !c.problem;
  const withAi = items.filter((it) => it.codes.some(isAi));
  if (!withAi.length)
    return (
      <p className="card" data-testid="fz-codes-none">
        No AI-suggested codes left to check. <Link href={viewHref("")}>See all items</Link>.
      </p>
    );
  const unexplained = withAi.reduce((n, it) => n + it.codes.filter((c) => isAi(c) && !c.meaning).length, 0);
  return (
    <section className="card" data-testid="fz-codes-list">
      <h2>AI-suggested codes to check</h2>
      <p className="small muted">
        Claude suggested these codes; nobody has confirmed them yet. For each one: read what the item is about, open the code in the code system&apos;s own browser (&ldquo;look up&rdquo;) and compare what the code
        stands for there with the name Claude gives (after &ldquo;AI-suggested&rdquo;). Tick the codes that are right, then confirm them: they become &ldquo;AI-suggested, manually confirmed&rdquo;. Remove a wrong code in its item&apos;s form.
      </p>
      {unexplained > 0 && !readonly && (
        <div className="fz-codes-explain" data-testid="fz-codes-explain">
          {ai.allowed === true && ai.on ? (
            <form action={explainAiCodes}>
              <input type="hidden" name="id" value={studyId} />
              <span className="small">
                {unexplained} code{unexplained === 1 ? " does" : "s do"} not say yet what {unexplained === 1 ? "it stands" : "they stand"} for.{" "}
              </span>
              <button type="submit" className="secondary" data-testid="fz-codes-explain-button">
                Ask Claude what {unexplained === 1 ? "it stands" : "they stand"} for
              </button>
              <span className="small muted"> Sends only these items&apos; wordings, the protocol&apos;s words for them and their codes.</span>
            </form>
          ) : (
            <p className="small muted">
              {unexplained} code{unexplained === 1 ? " does" : "s do"} not say what {unexplained === 1 ? "it stands" : "they stand"} for; use &ldquo;look up&rdquo;.
              {ai.allowed !== true ? " Claude can say it once the customer allows AI reading (Protocol step 1)." : ""}
            </p>
          )}
        </div>
      )}
      <form action={confirmCodeList}>
        <input type="hidden" name="id" value={studyId} />
        <ul className="fz-codes-check">
          {withAi.map((it) => (
            <li key={it.id} data-testid="fz-codes-item">
              <p className="fz-codes-for">
                <span className="small muted">
                  {KIND_LABEL[it.kind]} · {DOMAIN_LABEL[it.domain]}
                </span>
                <br />
                <a href={`${viewHref("")}#item-${it.id}`}>
                  <strong>{it.wording}</strong>
                </a>
              </p>
              {it.quote && (
                <p className="small fz-codes-quote" title={it.quote}>
                  Protocol: &ldquo;{it.quote}&rdquo;
                </p>
              )}
              <ul className="fz-codes-row">
                {it.codes.filter(isAi).map((c) => {
                  const url = codeLookupUrl(c.system, c.code);
                  return (
                    <li key={c.system + c.code} data-testid="fz-code-row">
                      <label className="fz-check">
                        <input type="checkbox" name="code" value={`${it.id}|${c.system}|${c.code}`} disabled={readonly} data-testid="fz-code-tick" />
                        <code>
                          {c.system} {c.code}
                        </code>
                      </label>
                      <span className="fz-code-meaning" data-testid="fz-code-label">
                        <span className="muted">· {CODE_TAG.ai} ·</span>{" "}
                        {c.meaning ? (
                          <span data-testid="fz-code-meaning" title="What the code stands for, in Claude's words: compare it with the look-up">
                            {c.meaning}
                          </span>
                        ) : (
                          <span className="muted" data-testid="fz-code-meaning-none">
                            name not given
                          </span>
                        )}
                      </span>
                      {url ? (
                        <a href={url} target="_blank" rel="noreferrer noopener" className="fz-code-look small" aria-label={`Look up ${c.system} ${c.code} (opens a new tab)`}>
                          look up ↗
                        </a>
                      ) : (
                        <span className="small muted">no public browser for {c.system}</span>
                      )}
                    </li>
                  );
                })}
              </ul>
            </li>
          ))}
        </ul>
        {!readonly && (
          <button type="submit" data-testid="fz-codes-confirm">
            Confirm the ticked codes
          </button>
        )}
      </form>
    </section>
  );
}

/** The email with its Outlook draft (.eml). */
const withDraft = (e: ReturnType<typeof questionsEmail>) => ({ ...e, eml: emlDraft(e) });

/** The open decisions as an email to the customer (sent from the presenter's own mail app), with links to write each answer in its item. */
function CustomerQuestionsView({ email, questions, ourselves, viewHref }: { email: ReturnType<typeof withDraft> | null; questions: ReturnType<typeof customerQuestions>; ourselves: number; viewHref: (v: CriteriaView) => string }) {
  const team =
    ourselves > 0 ? (
      <p className="small muted" data-testid="fz-q-team">
        {ourselves} open point{ourselves === 1 ? "" : "s"} we settle ourselves {ourselves === 1 ? "is" : "are"} not in this email (<Link href={viewHref("settle")}>To settle</Link>).
      </p>
    ) : null;
  if (!questions.length || !email)
    return (
      <div className="card" data-testid="fz-questions-none">
        <p>
          No open points for the customer: nothing to ask. <Link href={viewHref("")}>See all items</Link>.
        </p>
        {team}
      </div>
    );
  return (
    <section className="card fz-questions" data-testid="fz-questions">
      <h2>Questions for the customer</h2>
      <p className="small muted">
        {questions.length === 1 ? "The point" : `The ${questions.length} points`} the protocol leaves open, as an email to the customer: the protocol&apos;s own words and where they are, the
        question, and a space under each for their answer, so they can reply in place. Internal notes and codes are not included. You send it from your own mailbox; the hub sends
        nothing. Subject: <strong data-testid="fz-q-subject">{email.subject}</strong>.
      </p>
      {team}
      <QuestionsActions subject={email.subject} html={email.html} text={email.text} eml={email.eml} />
      <iframe className="email-preview" title="Email preview" sandbox="" srcDoc={email.html} data-testid="fz-q-preview" />
      <h3>When the customer answers</h3>
      <p className="small muted">Write each answer where the point is: the link opens its form.</p>
      <ol className="fz-q-list">
        {questions.map((q) => (
          <li key={q.itemId || q.questionId} data-testid="fz-question">
            <strong>
              {q.kind === "study" ? QUESTION_KIND.study : `${KIND_LABEL[q.kind]}: ${q.wording}`}
            </strong>{" "}
            <span className="muted">· Question: {q.question}</span>{" "}
            <a className="small" href={q.kind === "study" ? `${viewHref("settle")}#point-${q.questionId}` : `${viewHref("settle")}&edit=${q.itemId}&focus=decision#item-${q.itemId}`}>
              write the answer
            </a>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** Points about the study as a whole: open ones block the criteria; settled ones stay as a record with who and when. */
function StudyPoints({ studyId, points, readonly, view }: { studyId: string; points: StudyQuestion[]; readonly: boolean; view: CriteriaView }) {
  const open = points.filter((p) => !p.answer.trim());
  const settled = points.filter((p) => p.answer.trim());
  return (
    <section className="card fz-group" id="study-points" data-testid="fz-study-points">
      <h2>
        About the study as a whole <span className="muted small">{open.length} open</span>
      </h2>
      <p className="small muted fz-kind-help">Points not tied to one item. An open point blocks the criteria until it is settled.</p>
      {open.length > 0 && (
        <ol className="fz-items">
          {open.map((p) => {
            const formId = `fz-point-${p.id}`;
            return (
              <li key={p.id} id={`point-${p.id}`} className="fz-item fz-item-open" data-testid="fz-study-point">
                <div className="fz-item-main">
                  <p className="fz-item-wording">
                    <strong>{p.question}</strong>{" "}
                    <span className={`fz-who fz-who-${p.askedOf}`} data-testid="fz-point-who" title={ASKED[p.askedOf].hint}>
                      {ASKED[p.askedOf].tag}
                    </span>
                  </p>
                  {!readonly && (
                    <div className="fz-item-body">
                      <form action={saveStudyPoint} className="fz-form fz-item-form" id={formId}>
                        <input type="hidden" name="id" value={studyId} />
                        <input type="hidden" name="questionId" value={p.id} />
                        {view && <input type="hidden" name="view" value={view} />}
                        <div className="fz-settle">
                          <label className="fz-settle-answer">
                            <span className="small">
                              Decision <span className="muted">(fill it to settle this point)</span>
                            </span>
                            <input name="answer" maxLength={500} className="fz-need" placeholder="Decision: — (please write what was decided)" aria-label="How it was settled" data-testid="fz-point-answer" />
                          </label>
                          <AskedOfChoice value={p.askedOf} testId="fz-point-asked" />
                        </div>
                        <div className="fz-inline fz-form-actions">
                          <button type="submit" data-testid="fz-point-save">
                            Save
                          </button>
                          <ConfirmButton name="op" value="delete" className="secondary" formNoValidate testid="fz-point-delete" confirm={`Delete the point "${p.question}"?`}>
                            Delete this point
                          </ConfirmButton>
                        </div>
                        <KeepDraft formId={formId} />
                      </form>
                    </div>
                  )}
                </div>
                <div className="fz-item-side">
                  <span className="fz-status fz-status-block" data-testid="fz-item-status" data-status="block" title={STATUS.block.title}>
                    {STATUS.block.label}
                  </span>
                </div>
              </li>
            );
          })}
        </ol>
      )}
      {settled.length > 0 && (
        <details className="fz-edit" data-testid="fz-points-settled">
          <summary className="small">
            {settled.length} settled point{settled.length === 1 ? "" : "s"}
          </summary>
          <ul className="small">
            {settled.map((p) => (
              <li key={p.id} data-testid="fz-point-settled">
                <strong>{p.question}</strong> · Decision: {p.answer} <span className="muted">({[p.settledBy, p.settledOn].filter(Boolean).join(", ")})</span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}

/** Add a point to settle, about the whole study or one item, asked of the customer or settled by the team. */
function AddPoint({ studyId, items, preselect, view }: { studyId: string; items: StudyItem[]; preselect?: string; view: CriteriaView }) {
  const free = items.filter((it) => !it.decision.trim());
  const chosen = preselect && free.some((it) => it.id === preselect) ? preselect : "study";
  // Folded to one line until asked for ("+ point to settle" on an item, or a refused save, open it).
  return (
    <details className="card fz-add-point" id="add-point" data-testid="fz-add-point" open={!!preselect}>
      <summary data-testid="fz-add-point-open">
        <span className="fz-add-point-title">+ Add a point to settle</span>{" "}
        <span className="small muted">something the protocol leaves open that the reading did not raise</span>
      </summary>
      <p className="small muted">
        It blocks the criteria until it is settled. Asked of the customer, it goes into the questions for the customer and their email; settled by us, it never does.
      </p>
      <form action={addPoint} className="fz-form" id="fz-add-point-form">
        <input type="hidden" name="id" value={studyId} />
        {view && <input type="hidden" name="view" value={view} />}
        <div className="fz-row">
          <label>
            About
            <select name="target" defaultValue={chosen} key={chosen} data-testid="fz-point-target">
              <option value="study">The study as a whole</option>
              {KIND_ORDER.map((k) => {
                const of = free.filter((it) => it.kind === k);
                return of.length ? (
                  <optgroup key={k} label={KIND_LABEL[k]}>
                    {of.map((it) => (
                      <option key={it.id} value={it.id}>
                        {it.wording.length > 90 ? `${it.wording.slice(0, 89)}…` : it.wording}
                      </option>
                    ))}
                  </optgroup>
                ) : null;
              })}
            </select>
          </label>
          <label>
            The point <span className="muted small">(written as a question if you ask the customer)</span>
            <input name="point" required minLength={3} maxLength={500} autoFocus={!!preselect} data-testid="fz-point-text" placeholder="e.g. Should patients treated in a clinical trial be left out?" />
          </label>
        </div>
        <AskedOfChoice testId="fz-point-new-asked" />
        <div className="fz-inline fz-form-actions">
          <button type="submit" data-testid="fz-point-add">
            Add the point
          </button>
        </div>
        <KeepDraft formId="fz-add-point-form" />
      </form>
      {items.length > free.length && <p className="small muted">Items that already have an open point are not listed: settle that point first, or add this one to the whole study.</p>}
    </details>
  );
}
