import Link from "next/link";
import { feasibilityGuidance, type LoadedStudy } from "@/lib/feasibility";
import { codeHelpFor, itemGaps, needFixes, playbookFor, type CodeHelp, type Gap, type GapField } from "@/lib/feasibility-guidance-model";
import { STAGES, asQuestionsSent, customerQuestions, questionsState, detailGaps, firstStage, itemAsk, itemAttention, itemStatus, mainFields, parseView, stageCounts, stageLine, stageOpen, teamPoints, type CriteriaView, type QuestionsSent, type FormField, type ItemStatusKind, type Stage, type StageCounts } from "@/lib/feasibility-settle-model";
import { CodeEditor, type EditorCode } from "@/components/feasibility/CodeEditor";
import { ConfirmButton } from "@/components/feasibility/ConfirmButton";
import { KeepDraft } from "@/components/feasibility/KeepDraft";
import { QuestionsActions } from "@/components/feasibility/QuestionsActions";
import { emlDraft } from "@/lib/leave-behind-email";
import { QUESTION_KIND, questionsEmail } from "@/lib/questions-email";
import { InfoTip } from "@/components/sites/Info";
import { CODE_TAG, DOMAIN_LABEL, FACET_LABEL, KIND_ASK, KIND_HELP, KIND_LABEL, KIND_ORDER, codeLookupUrl, itemFacet, valuesText, type AskedOf, type StudyItem, type StudyQuestion } from "@/lib/feasibility-model";
import type React from "react";
import { CODE_SYSTEMS, ITEM_DOMAINS, ITEM_KINDS, findQuote, foldWithMap } from "@/lib/protocol-check";
import { whereLabel, type Layout } from "@/lib/protocol-layout";
import { codeChip } from "./ProtocolTab";
import { addPoint, confirmCodeList, markQuestionsSent, deleteItem, explainAiCodes, fillDetails, moveItem, removeCode, saveItem, deleteStudyPoint, settleDecision } from "../actions";
import { AiBlock, FixForms, SettleSuggestions } from "./SettleHelp";

const ALL_FIELDS = new Set<FormField>(["domain", "codes", "window", "ages", "duration", "period", "arm"]);

/** Who settles an open point: the customer (it goes into the questions and their email) or the team (it never does). */
const ASKED: Record<AskedOf, { label: string; hint: string }> = {
  customer: { label: "Ask the customer", hint: "in the questions for the customer and their email" },
  team: { label: "We settle it ourselves", hint: "blocks too, never in the customer's email" },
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
  codes: EditorCode[];
  help: CodeHelp[];
}

/**
 * One form per item: settling its open decision, its wording, codes and window are saved together.
 * The fields an item of its kind needs come first; the rest sit under "More fields". The add form
 * shows every field.
 */
function ItemForm({ studyId, item, readonly, prefill, formId, gaps = [], codes, help }: FormProps) {
  const v = item?.values ?? {};
  const main = item ? mainFields(item) : ALL_FIELDS;
  // A field the item still lacks is highlighted with its placeholder.
  const gap = (f: GapField) => gaps.find((g) => g.field === f);
  const need = (f: GapField, ph = "") => {
    const g = gap(f);
    return g ? { className: "fz-need", placeholder: `${g.label} (${g.hint}${g.example ? `, e.g. ${g.example}` : ""})` } : { placeholder: ph };
  };
  const codeGap = gap("codes");
  const domainHelp = item ? codeHelpFor(item.domain, help) : undefined;
  const k = item?.kind;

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
      Domain <InfoTip title="Domain" text={"The type of record that holds it."} />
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
      {k === "arm" ? "Arm or cohort name" : "Arm"}{" "}
      <InfoTip title="Arm" text={k === "arm" ? "A short name, e.g. Treatment A." : "Only when this item applies to one arm: its name. Empty when it applies to all."} />
      <input name="arm" defaultValue={item?.arm ?? ""} maxLength={120} disabled={readonly} {...need("arm")} />
    </label>
  );
  const num = (k: "minAge" | "maxAge" | "days" | "months" | "years", t: string) => (
    <label key={k}>
      {t}
      <input name={k} type="number" step="any" defaultValue={v[k] ?? ""} disabled={readonly} {...(k === "minAge" || k === "months" ? need(k) : {})} />
    </label>
  );
  const ages = [num("minAge", "Age from (years)"), num("maxAge", "Age to (years)")];
  const duration = [
    <p key="dur-help" className="fz-field-help small">
      <strong>{k === "outcome" ? "Follow-up for this outcome" : "Time this item states"}</strong>{" "}
      <span className="muted">{k === "outcome" ? "how long patients are followed for it, e.g. 5 years; fill one box" : "e.g. 6 for \"at least 6 months of follow-up\"; fill one box, the others stay empty"}</span>
    </p>,
    num("days", "Days"),
    num("months", "Months"),
    num("years", "Years"),
  ];
  const period = [
    <label key="from">
      From <InfoTip title="From" text={"First year or date of the data."} />
      <input name="from" defaultValue={v.from ?? ""} disabled={readonly} {...need("from", "e.g. 2015 or 2015-01-01")} />
    </label>,
    <label key="to">
      To <InfoTip title="To" text={"Last year or date of the data."} />
      <input name="to" defaultValue={v.to ?? ""} disabled={readonly} {...need("to", "e.g. 2023 or 2023-12-31")} />
    </label>,
  ];
  const codeField = (
    <div className="fz-field">
      <span className="fz-field-label">
        Codes <InfoTip title="Codes" text={"The codes that find it in the data: choose the system, type the code, then \"Add code\"."} />
      </span>
      <CodeEditor
        key={codes.map((c) => `${c.system} ${c.code} ${c.origin}`).join("|")}
        codes={codes}
        defaultSystem={domainHelp?.system ?? codes[0]?.system ?? "ICD-10"}
        disabled={readonly}
        need={codeGap ? { placeholder: `${codeGap.label} (${codeGap.hint})` } : undefined}
        find={domainHelp ? { title: domainHelp.find_title, url: domainHelp.find_url } : undefined}
      />
    </div>
  );
  const windowField = (
    <label>
      Window{" "}
      <InfoTip
        title="Window"
        text={
          k === "outcome"
            ? "When it counts, relative to the index date, e.g. from index to 5 years after."
            : k === "index"
              ? "Rarely needed: the index event is the date windows count from."
              : "When it must be found, relative to the index date. Empty when the protocol sets no limit."
        }
      />
      <input name="window" defaultValue={item?.window ?? ""} maxLength={300} disabled={readonly} {...need("window", k === "outcome" ? "e.g. up to 5 years after index" : "e.g. within 365 days before index")} />
    </label>
  );
  const openDecision = (
    <div className="fz-field">
      <label>
        Open decision <span className="muted small">(optional)</span> <InfoTip title="Open decision" text={"A point the protocol leaves unclear, as a question. It then waits in the Decisions stage."} />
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
      <input type="hidden" name="view" value="all" />
      {item && <input type="hidden" name="itemId" value={item.id} />}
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
              Decision <InfoTip title="Decision" text={"Fill it to settle this point; correct the wording, codes and window below in the same save."} />
            </span>
            <input name="answer" maxLength={500} className="fz-need" placeholder="Decision: — (please write what was decided)" aria-label="How it was settled" disabled={readonly} />
          </label>
        </div>
      ) : null}
      {item && (
        <p className="fz-form-ask small" data-testid="fz-form-ask">
          <strong>What to give here:</strong> {itemAsk(item)}
        </p>
      )}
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
        <details className="fz-more">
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
        </div>
      )}
      <KeepDraft formId={formId} />
    </form>
  );
}

/** One status per item: nothing left, something for us to do, or only an open point the customer answers. */
const STATUS: Record<ItemStatusKind, { label: string; title: string }> = {
  clear: { label: "✓ Clear", title: "Nothing left: no open point, every code confirmed or entered by hand, nothing to fill." },
  you: { label: "Needs you", title: "Something for us: a decision we take, codes to check or correct, or a field to fill." },
  customer: { label: "Waiting for the customer", title: "Only an open point the customer answers (in the questions for the customer and their email)." },
};

function ItemStatus({ kind }: { kind: ItemStatusKind }) {
  return (
    <span className={`fz-status fz-status-${kind}`} data-testid="fz-item-status" data-status={kind} title={STATUS[kind].title}>
      {STATUS[kind].label}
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

const STAGE_LABEL: Record<Stage, { title: string; need: string; intro: string }> = {
  decisions: {
    title: "Decisions",
    need: "Required: the criteria are not ready while a point is open",
    intro: "Points the protocol leaves open. Decide each one yourselves, or leave it for the customer: their points go to them in one email, and you write each answer here when it comes back.",
  },
  codes: {
    title: "Codes",
    need: "Check before the queries go out",
    intro: "Claude suggested these codes and nobody has checked them yet. A person confirms each one before hospitals run them and the report goes out.",
  },
  details: {
    title: "Details",
    need: "Recommended",
    intro: "Fields the criteria still lack, and only those. Fill what you know and save each item. If a field is not needed for an item, say so and it is not asked for again.",
  },
};

/** A short label for the gap's field ("ICD-10 codes", "Window", …). */
const gapName = (g: Gap) => (g.field === "codes" ? `${g.label.replace(/:\s*—$/, "")} codes` : g.label.replace(/:\s*—$/, ""));

export function CriteriaTab({ l, biomarkerWords, readonly, prefill, edit, aiOn, view: viewIn, point }: { l: LoadedStudy; biomarkerWords: string[]; readonly: boolean; prefill?: string; edit?: string; aiOn: boolean; view?: string; point?: string }) {
  const s = l.study;
  const layout = l.layout;
  const folded = layout ? foldWithMap(s.protocolText) : null;
  /** Page and section of an item's quote in an extracted PDF ("p. 3 · 5.1 Inclusion criteria"). */
  const quoteWhere = (quote: string) => {
    if (!layout || !folded || !quote) return "";
    const span = findQuote(s.protocolText, quote, folded);
    return span ? whereLabel(span[0], layout) : "";
  };
  const guidance = feasibilityGuidance();
  const ai = { on: aiOn };
  const blockers = l.issues.filter((i) => i.level === "blocker");
  // What the study type needs and no item gives (e.g. a condition criterion): settled in the Decisions stage.
  const missing = blockers.filter((i) => i.need && !i.itemId && !i.questionId);
  // Other checks not about one item (e.g. protocol sentences no item covers), listed under All items.
  const otherChecks = l.issues.filter((i) => i.level === "check" && !i.itemId);

  // Page order (kind, then attrition order) and what each item still needs.
  const ordered = KIND_ORDER.flatMap((k) => l.items.filter((i) => i.kind === k));
  const gapsOf = new Map(ordered.map((it) => [it.id, itemGaps(it, guidance.code_help)]));
  const attOf = new Map(ordered.map((it) => [it.id, itemAttention(it, gapsOf.get(it.id)!)]));
  const counts = stageCounts(ordered, (i) => gapsOf.get(ordered[i].id)!, l.questions, missing.length);
  const view: CriteriaView = parseView(viewIn, edit || prefill) || (l.items.length ? firstStage(counts) : "all");
  const also: Record<string, string> = {};
  for (const [id, sg] of Object.entries(l.suggestions)) if (sg.askCustomer) also[id] = sg.askCustomer;
  const questions = customerQuestions(l.items, also, quoteWhere, l.questions);
  const ourselves = teamPoints(l.items, l.questions);
  const viewHref = (v: CriteriaView) => `/feasibility/${s.id}?tab=criteria&view=${v}`;
  const chipsFor = (it: StudyItem): EditorCode[] => it.codes.map((c) => ({ system: c.system, code: c.code, origin: c.origin, meaning: c.meaning, ...codeChip(c, s.protocolText, layout) }));
  const statusOf = (it: StudyItem) => itemStatus(it, attOf.get(it.id)!);
  const nClear = ordered.filter((it) => statusOf(it) === "clear").length;
  const sent = asQuestionsSent(s.questionsSent);
  const asked = questionsState(questions, sent);
  const ourBlockers = blockers.length - questions.length;
  const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;
  const stillOpen = STAGES.some((st) => stageOpen(counts, st) > 0);
  const readyHead = !l.items.length
    ? "No criteria yet"
    : ourBlockers > 0
      ? `Not ready yet: ${plural(ourBlockers, "thing")} for us to settle${questions.length ? `, ${questions.length} waiting for the customer` : ""}`
      : asked.unsent
        ? `Not ready yet: ${plural(asked.unsent, asked.unsent === asked.open ? "question" : "new question")} to send to the customer`
        : asked.open
          ? `Waiting for the customer: ${plural(asked.open, "answer")} (asked on ${asked.sentOn})`
          : "✓ The criteria are ready";
  const readySub = !l.items.length
    ? ""
    : `${nClear} of ${l.items.length} items clear. ${
        ourBlockers > 0 || asked.unsent
          ? "Work through the stages in order; each asks for one kind of thing."
          : asked.open
            ? "You can choose the hospitals meanwhile; the queries and the report wait for the answers."
            : stillOpen
              ? stageOpen(counts, "codes") > 0 ? "Hospitals run these codes, so check them before the queries go out." : "The details still open can wait."
              : "Nothing left to settle."
      }`;

  return (
    <>
      <section className={`card fz-ready ${blockers.length ? "" : "fz-ready-ok"}`} data-testid="fz-ready">
        <p className="fz-ready-line" data-testid="fz-ready-line">
          <strong>{readyHead}</strong>{" "}
          <span className="small muted">{readySub}</span>
          {l.items.length > 0 && ourBlockers <= 0 && !asked.unsent && (
            <Link className={`btn fz-to-ranking ${stageOpen(counts, "codes") > 0 ? "secondary" : ""}`} href={`/feasibility/${s.id}?tab=ranking`} data-testid="fz-to-ranking">
              See the ranked hospitals
            </Link>
          )}
        </p>
        {l.items.length > 0 && (
          <nav className="fz-stages no-print" aria-label="Settling the criteria" data-testid="fz-stages">
            {STAGES.map((st, n) => {
              const open = stageOpen(counts, st);
              const waiting = st === "decisions" && open > 0 && open === counts.decisions.customer;
              const cls = `fz-stage ${view === st ? "fz-stage-on" : ""} ${open ? (waiting ? "fz-stage-wait" : "") : "fz-stage-done"}`;
              return (
                <Link key={st} href={viewHref(st)} className={cls} aria-current={view === st ? "page" : undefined} data-testid={`fz-stage-${st}`} data-open={open}>
                  <span className="fz-stage-n" aria-hidden>
                    {open ? n + 1 : "✓"}
                  </span>
                  <span className="fz-stage-text">
                    <span className="fz-stage-title">
                      {STAGE_LABEL[st].title}
                      {waiting && <span className="fz-stage-waiting"> · waiting for the customer</span>}
                    </span>
                    <span className="fz-stage-line">{stageLine(counts, st)}</span>
                    {open > 0 && <span className="fz-stage-need">{STAGE_LABEL[st].need}</span>}
                  </span>
                </Link>
              );
            })}
          </nav>
        )}
        {l.items.length > 0 && (
          <nav className="fz-views no-print" aria-label="Other views" data-testid="fz-views">
            {(
              [
                ["all", `All items (${l.items.length})`],
                ["questions", `Questions for the customer (${questions.length})`],
              ] as [CriteriaView, string][]
            ).map(([v, label]) =>
              v === view ? (
                <span key={v} className="fz-view fz-view-on" aria-current="page">
                  {label}
                </span>
              ) : (
                <Link key={v} className="fz-view" href={viewHref(v)} data-testid={`fz-view-${v}`}>
                  {label}
                </Link>
              ),
            )}
          </nav>
        )}
      </section>

      {view === "decisions" && (
        <DecisionsStage
          l={l}
          items={ordered.filter((it) => it.decision.trim())}
          missing={missing}
          readonly={readonly}
          quoteWhere={quoteWhere}
          also={also}
          ai={ai}
          point={point}
          viewHref={viewHref}
          nextOpen={stageOpen(counts, "codes") ? "codes" : stageOpen(counts, "details") ? "details" : ""}
          customerCount={questions.length}
          asked={asked}
        />
      )}
      {view === "codes" && <CodesStage studyId={s.id} items={ordered} readonly={readonly} viewHref={viewHref} ai={ai} nextOpen={stageOpen(counts, "details") > 0} />}
      {view === "details" && <DetailsStage studyId={s.id} items={ordered.filter((it) => detailGaps(gapsOf.get(it.id)!).length)} gapsOf={gapsOf} readonly={readonly} quoteWhere={quoteWhere} viewHref={viewHref} counts={counts} />}
      {view === "questions" && (
        <CustomerQuestionsView
          studyId={s.id}
          sent={sent}
          asked={asked}
          readonly={readonly}
          email={questions.length ? withDraft(questionsEmail({ title: s.title, protocolRef: s.protocolRef, questions })) : null}
          questions={questions}
          ourselves={ourselves}
          viewHref={viewHref}
        />
      )}

      {view === "all" && (
        <>
          {otherChecks.length > 0 && (
            <ul className="fz-issues fz-issues-check small" data-testid="fz-checks">
              {otherChecks.map((i, n) => (
                <li key={n}>{/Protocol step/.test(i.text) ? <Link href={`/feasibility/${s.id}?tab=protocol`}>{i.text}</Link> : i.text}</li>
              ))}
            </ul>
          )}
          {KIND_ORDER.map((kind) => {
            const items = l.items.filter((i) => i.kind === kind);
            if (!items.length) return null;
            return (
              <section key={kind} className="card fz-group" data-testid={`fz-group-${kind}`}>
                <h2>
                  {KIND_LABEL[kind]} ({items.length}) <InfoTip title={KIND_LABEL[kind]} text={`${KIND_HELP[kind]}${kind === "inclusion" || kind === "exclusion" ? " The order is the attrition order; ↑ and ↓ change it." : ""}`} />
                </h2>
                <ol className="fz-items">
                  {items.map((it, n) => {
                    const gaps = gapsOf.get(it.id)!;
                    const att = attOf.get(it.id)!;
                    const status = statusOf(it);
                    const where = quoteWhere(it.quote);
                    const facet = itemFacet(it, biomarkerWords);
                    const nAi = it.codes.filter((c) => c.origin === "ai" && !c.problem).length;
                    const details = detailGaps(gaps);
                    // Where this item's open work is: one link per stage.
                    const todo: [string, string, string][] = [];
                    if (it.decision.trim()) todo.push([`${viewHref("decisions")}#dec-${it.id}`, it.decisionFor === "team" ? "Decision for us" : "Question for the customer", "decisions"]);
                    if (att.reasons.includes("code-problem")) todo.push([`${viewHref("codes")}#codes-${it.id}`, "Code to correct", "codes"]);
                    if (nAi) todo.push([`${viewHref("codes")}#codes-${it.id}`, `${nAi} code${nAi === 1 ? "" : "s"} to check`, "codes"]);
                    if (details.length) todo.push([`${viewHref("details")}#det-${it.id}`, `To fill: ${details.map(gapName).join(", ")}`, "details"]);
                    const opened = edit === it.id;
                    return (
                      <li key={it.id} id={`item-${it.id}`} className="fz-item fz-item-compact" data-testid="fz-item" data-needs={status === "clear" ? "0" : "1"}>
                        <div className="fz-item-main">
                          <p className="fz-item-wording">
                            <strong>{it.wording}</strong>
                          </p>
                          {todo.length > 0 && (
                            <p className="fz-todo small" data-testid="fz-item-todo">
                              {todo.map(([href, label, st]) => (
                                <Link key={label} href={href} className={`fz-todo-link fz-todo-${st}`}>
                                  {label} →
                                </Link>
                              ))}
                            </p>
                          )}
                          <p className="fz-item-tags small">
                            <span className="fz-domain" title="Domain: the kind of data this item needs">
                              {DOMAIN_LABEL[it.domain]}
                            </span>
                            {it.arm && <span className="fz-domain">Arm: {it.arm}</span>}
                            {(valuesText(it.values) || it.window) && (
                              <span className="fz-values">
                                {valuesText(it.values)}
                                {it.window && `${valuesText(it.values) ? " · " : ""}window: ${it.window}`}
                              </span>
                            )}
                            {where && (
                              <a className="fz-where" href={`/feasibility/${s.id}?tab=protocol#qi-${it.id}`} title="Where the item's quote is in the protocol">
                                {where}
                              </a>
                            )}
                            <CodeChips item={it} text={s.protocolText} layout={layout} />
                          </p>
                          {it.notes && (
                            <p className="small muted fz-note" title={it.notes}>
                              Note: {it.notes}
                            </p>
                          )}
                          <details className="fz-edit" open={opened}>
                            <summary className="small" data-testid="fz-item-edit">
                              {readonly ? "Protocol text" : "Edit"}
                            </summary>
                            {it.quote && <blockquote className="fz-quote small">“{it.quote}”</blockquote>}
                            <p className="small muted" title="What public catalogue metadata can check">
                              {facet ? `Public data can check: ${FACET_LABEL[facet].toLowerCase()}.` : "Public catalogue data cannot check this item."}
                            </p>
                            {!readonly && (
                              <ItemForm studyId={s.id} item={it} readonly={readonly} formId={`fz-item-${it.id}`} gaps={gaps} codes={chipsFor(it)} help={guidance.code_help} />
                            )}
                            {!readonly && l.suggestions[it.id] && <AiBlock studyId={s.id} item={it} suggestion={l.suggestions[it.id]} guidance={guidance} readonly={readonly} ai={ai} compact />}
                            {!readonly && (
                              <div className="fz-inline fz-edit-more">
                                {!it.decision.trim() && (
                                  <Link className="small" href={`${viewHref("decisions")}&point=${it.id}#add-point`} data-testid="fz-item-add-point">
                                    + Add a point to settle about this item
                                  </Link>
                                )}
                                <form action={deleteItem} className="fz-delete">
                                  <input type="hidden" name="id" value={s.id} />
                                  <input type="hidden" name="itemId" value={it.id} />
                                  <input type="hidden" name="view" value="all" />
                                  <ConfirmButton className="secondary" confirm={`Remove "${it.wording}" from the criteria?`}>
                                    Remove this item
                                  </ConfirmButton>
                                </form>
                              </div>
                            )}
                          </details>
                        </div>
                        <div className="fz-item-side">
                          <ItemStatus kind={status} />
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
                        </div>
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
              <p className="small">
                Choose its kind first, write it in a few words, then fill only what applies to that kind; every other field stays empty. You can complete it later in the Details stage.
              </p>
              <details className="fz-kind-asks small" data-testid="fz-kind-asks">
                <summary>What each kind needs</summary>
                <dl>
                  {ITEM_KINDS.map((k) => (
                    <div key={k}>
                      <dt>{KIND_LABEL[k]}</dt>
                      <dd>{KIND_ASK[k]}</dd>
                    </div>
                  ))}
                </dl>
              </details>
              <ItemForm studyId={s.id} readonly={readonly} prefill={prefill} formId="fz-add-form" codes={[]} help={guidance.code_help} />
            </section>
          )}
        </>
      )}
    </>
  );
}

/** Stage 1: every open point, one card each: what the study lacks, then the decisions we take, then those waiting for the customer. */
function DecisionsStage({
  l,
  items,
  missing,
  readonly,
  quoteWhere,
  also,
  ai,
  point,
  viewHref,
  nextOpen,
  customerCount,
  asked,
}: {
  l: LoadedStudy;
  items: StudyItem[];
  missing: LoadedStudy["issues"];
  readonly: boolean;
  quoteWhere: (q: string) => string;
  also: Record<string, string>;
  ai: { on: boolean };
  point?: string;
  viewHref: (v: CriteriaView) => string;
  nextOpen: "codes" | "details" | "";
  customerCount: number;
  asked: ReturnType<typeof questionsState>;
}) {
  const s = l.study;
  const guidance = feasibilityGuidance();
  const openPoints = l.questions.filter((q) => !q.answer.trim()).sort((a, b) => a.order - b.order);
  const settled = l.questions.filter((q) => q.answer.trim());
  type Card = { key: string; item?: StudyItem; q?: StudyQuestion; who: AskedOf };
  const cards: Card[] = [
    ...openPoints.map((q) => ({ key: `p${q.id}`, q, who: q.askedOf })),
    ...items.map((it) => ({ key: `i${it.id}`, item: it, who: (it.decisionFor ?? "customer") as AskedOf })),
  ];
  const ours = cards.filter((c) => c.who === "team");
  const theirs = cards.filter((c) => c.who !== "team");
  const card = (c: Card) => (
    <DecisionCard key={c.key} studyId={s.id} item={c.item} q={c.q} who={c.who} readonly={readonly} where={c.item?.quote ? quoteWhere(c.item.quote) : ""} also={c.item ? (also[c.item.id] ?? "") : ""} viewHref={viewHref}>
      {c.item && !readonly && (
        <details className="fz-ideas" data-testid="fz-ideas">
          <summary className="small" data-testid="fz-ideas-open">Need ideas? Researched suggestions{ai.on ? " and Claude's options" : ""}</summary>
          <SettleSuggestions studyId={s.id} item={c.item} entries={playbookFor(c.item, guidance.playbook)} guidance={guidance} suggestion={l.suggestions[c.item.id]} readonly={readonly} ai={ai} />
        </details>
      )}
    </DecisionCard>
  );
  return (
    <section className="card fz-stage-body" data-testid="fz-decisions">
      <h2>
        Decisions <InfoTip title="Decisions" text={STAGE_LABEL.decisions.intro} />
      </h2>
      {missing.length > 0 && (
        <div className="fz-missing" data-testid="fz-missing">
          <h3>
            Missing from the criteria <InfoTip title="Missing from the criteria" text={"The study type needs these, and no item gives them yet."} />
          </h3>
          <ul className="fz-issues" data-testid="fz-blockers">
            {missing.map((i, n) => (
              <li key={n} id={`fix-${i.need}`}>
                {i.text}
                <details className="fz-howto" open data-testid="fz-howto">
                  <summary className="small">How to settle</summary>
                  <FixForms studyId={s.id} fixes={needFixes(i.need!, { items: l.items, condition: s.condition, help: guidance.code_help })} readonly={readonly} />
                </details>
              </li>
            ))}
          </ul>
        </div>
      )}
      {ours.length > 0 && (
        <>
          <h3 className="fz-dec-group">For us to decide ({ours.length})</h3>
          <ol className="fz-decs" data-testid="fz-decs-team">
            {ours.map(card)}
          </ol>
        </>
      )}
      {theirs.length > 0 && (
        <>
          <h3 className="fz-dec-group">Waiting for the customer ({theirs.length})</h3>
          <div className="fz-customer-box" data-testid="fz-customer-box">
            <p className="small" data-testid="fz-customer-state">
              {asked.unsent === 0 && asked.sentOn
                ? `Sent to the customer on ${asked.sentOn}. When they reply, write each answer on its point below.`
                : asked.sentOn
                  ? `${asked.unsent} question${asked.unsent === 1 ? " is" : "s are"} new since the email of ${asked.sentOn}: send the email again (it holds every open question).`
                  : `Not sent yet. These go to the customer in one email${customerCount > 1 ? `, all ${customerCount} together` : ""}; when they reply, write each answer on its point below.`}
            </p>
            <Link className={asked.unsent ? "btn" : "btn secondary"} href={viewHref("questions")} data-testid="fz-open-email">
              {asked.unsent ? "Open the email to send" : "See the email"}
            </Link>
          </div>
          <ol className="fz-decs" data-testid="fz-decs-customer">
            {theirs.map(card)}
          </ol>
        </>
      )}
      {!cards.length && !missing.length && (
        <p className="fz-stage-done-msg" data-testid="fz-decisions-done">
          ✓ No open points.{" "}
          {nextOpen ? <Link href={viewHref(nextOpen)}>Next: {nextOpen === "codes" ? "check the codes" : "complete the details"} →</Link> : <Link href={viewHref("all")}>See all items</Link>}
        </p>
      )}
      {!readonly && <AddPoint studyId={s.id} items={l.items} preselect={point} />}
      {settled.length > 0 && (
        <details className="fz-edit" data-testid="fz-points-settled">
          <summary className="small">
            {settled.length} settled point{settled.length === 1 ? "" : "s"} about the study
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

/** One open point: the question, the protocol's words, and the two ways forward. */
function DecisionCard({ studyId, item, q, who, readonly, where, also, viewHref, children }: { studyId: string; item?: StudyItem; q?: StudyQuestion; who: AskedOf; readonly: boolean; where: string; also: string; viewHref: (v: CriteriaView) => string; children?: React.ReactNode }) {
  const question = item ? item.decision : q!.question;
  const anchor = item ? `dec-${item.id}` : `point-${q!.id}`;
  const formId = `fz-dec-form-${item?.id ?? q!.id}`;
  const hidden = (
    <>
      <input type="hidden" name="id" value={studyId} />
      {item ? <input type="hidden" name="itemId" value={item.id} /> : <input type="hidden" name="questionId" value={q!.id} />}
    </>
  );
  return (
    <li id={anchor} className={`fz-dec fz-dec-${who}`} data-testid={item ? "fz-dec" : "fz-study-point"} data-who={who}>
      <p className="fz-dec-about small">
        {item ? (
          <>
            <span className="fz-dec-kind">{KIND_LABEL[item.kind]}</span> {item.wording}{" "}
            <Link href={`${viewHref("all")}#item-${item.id}`} className="muted">
              (the item)
            </Link>
          </>
        ) : (
          <span className="fz-dec-kind">About the study as a whole</span>
        )}
      </p>
      <p className="fz-dec-q" data-testid="fz-dec-question">
        {question}
      </p>
      {item?.quote && (
        <blockquote className="fz-quote small">
          “{item.quote}”{where && <span className="muted"> · {where}</span>}
        </blockquote>
      )}
      {also && also !== question && <p className="small muted">Claude also suggests asking: {also}</p>}
      {!readonly &&
        (who === "team" ? (
          <form action={settleDecision} className="fz-dec-form" id={formId}>
            {hidden}
            <label className="fz-dec-answer">
              <span className="small">
                <strong>Our decision</strong>, in a sentence{" "}
                <span className="muted">{item ? `settles this point; kept in the item's internal notes, never sent to the customer` : "settles this point; kept with it in the list of settled points"}</span>
              </span>
              <textarea name="answer" rows={2} maxLength={500} required data-testid="fz-dec-answer" placeholder="What we decided, in a sentence" />
            </label>
            {item && <p className="small muted fz-dec-note">If the decision changes the item itself (its wording, codes or window), edit the item too: <Link href={`${viewHref("all")}#item-${item.id}`}>open it</Link>.</p>}
            <div className="fz-inline">
              <button type="submit" name="op" value="answer" data-testid="fz-dec-save">
                Save the decision
              </button>
              <button type="submit" name="op" value="customer" className="secondary" formNoValidate data-testid="fz-dec-to-customer">
                Ask the customer instead
              </button>
              <InfoTip title="Ask the customer instead" text={"Puts the question in the email to the customer."} />
            </div>
            <KeepDraft formId={formId} />
          </form>
        ) : (
          <form action={settleDecision} className="fz-dec-form" id={formId}>
            {hidden}
            <p className="small muted fz-dec-note">In the questions email to the customer (above). Nothing to do here until they reply.</p>
            <details className="fz-dec-reply">
              <summary data-testid="fz-dec-reply-open">They replied: write their answer</summary>
              <label className="fz-dec-answer">
                <span className="small">
                  <strong>The customer&apos;s answer</strong>, in a sentence{" "}
                  <span className="muted">{item ? "settles this point; kept in the item's internal notes" : "settles this point; kept with it in the list of settled points"}</span>
                </span>
                <textarea name="answer" rows={2} maxLength={500} data-testid="fz-dec-answer" placeholder="What the customer decided, in a sentence" />
              </label>
              {item && <p className="small muted fz-dec-note">If the answer changes the item itself (its wording, codes or window), edit the item too: <Link href={`${viewHref("all")}#item-${item.id}`}>open it</Link>.</p>}
              <button type="submit" name="op" value="answer" data-testid="fz-dec-save">
                Save the answer
              </button>
            </details>
            <div className="fz-inline fz-dec-switch">
              <span className="small muted">Or, without waiting for the customer:</span>
              <button type="submit" name="op" value="team" className="secondary" formNoValidate data-testid="fz-dec-to-team">
                We decide it ourselves
              </button>
              <InfoTip title="We decide it ourselves" text={"Moves it to \"For us to decide\" and out of the email."} />
            </div>
            <KeepDraft formId={formId} />
          </form>
        ))}
      {!readonly && q && (
        <form action={deleteStudyPoint} className="fz-dec-delete">
          <input type="hidden" name="id" value={studyId} />
          <input type="hidden" name="questionId" value={q.id} />
          <ConfirmButton className="linklike small" testid="fz-point-delete" confirm={`Delete the point "${q.question}"?`}>
            Delete this point
          </ConfirmButton>
        </form>
      )}
      {children}
    </li>
  );
}

/** Stage 3: each item's missing fields, and only those, with "does not apply" for each. */
function DetailsStage({ studyId, items, gapsOf, readonly, quoteWhere, viewHref, counts }: { studyId: string; items: StudyItem[]; gapsOf: Map<string, Gap[]>; readonly: boolean; quoteWhere: (q: string) => string; viewHref: (v: CriteriaView) => string; counts: StageCounts }) {
  const left = stageOpen(counts, "decisions") + stageOpen(counts, "codes");
  return (
    <section className="card fz-stage-body" data-testid="fz-details">
      <h2>
        Details <InfoTip title="Details" text={STAGE_LABEL.details.intro} />
      </h2>
      {!items.length && (
        <p className="fz-stage-done-msg" data-testid="fz-details-done">
          ✓ Nothing left to fill. {left ? <Link href={viewHref(stageOpen(counts, "decisions") ? "decisions" : "codes")}>Back to what is still open →</Link> : <Link href={viewHref("all")}>See all items</Link>}
        </p>
      )}
      <ol className="fz-decs">
        {items.map((it) => {
          const gaps = detailGaps(gapsOf.get(it.id)!);
          const where = quoteWhere(it.quote);
          const formId = `fz-det-${it.id}`;
          return (
            <li key={it.id} id={`det-${it.id}`} className="fz-dec" data-testid="fz-detail">
              <p className="fz-dec-about small">
                <span className="fz-dec-kind">{KIND_LABEL[it.kind]}</span> {DOMAIN_LABEL[it.domain]}
              </p>
              <p className="fz-dec-q">{it.wording}</p>
              {it.quote && (
                <blockquote className="fz-quote small">
                  “{it.quote}”{where && <span className="muted"> · {where}</span>}
                </blockquote>
              )}
              {!readonly && (
                <form action={fillDetails} className="fz-form fz-det-form" id={formId}>
                  <input type="hidden" name="id" value={studyId} />
                  <input type="hidden" name="itemId" value={it.id} />
                  {gaps.map((g) => (
                    <div key={g.field} className="fz-det-field" data-testid="fz-det-field" data-field={g.field}>
                      <DetailInput g={g} />
                      <button type="submit" name="skip" value={g.field} className="linklike small" formNoValidate data-testid="fz-det-skip">
                        {gapName(g)}: not needed for this item
                      </button>
                    </div>
                  ))}
                  <button type="submit" data-testid="fz-det-save">
                    Save
                  </button>
                  <KeepDraft formId={formId} />
                </form>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

/** The input for one missing field, with what to write. */
function DetailInput({ g }: { g: Gap }) {
  const hint = `${g.hint.replace(/^please /, "").replace(/^./, (c) => c.toUpperCase())}${g.example ? ` (e.g. ${g.example})` : ""}.`;
  if (g.field === "codes") {
    const named = g.label.replace(/:\s*—$/, "");
    const sys = (CODE_SYSTEMS as readonly string[]).includes(named) ? named : "ICD-10";
    // The example names its system ("ICD-10: C34"): the box takes the codes only
    const eg = (g.example ?? "").replace(/^[^:]*:\s*/, "");
    return (
      <div className="fz-det-codes">
        <span className="fz-field-label">
          {gapName(g)}{" "}
          {g.find && (
            <a href={g.find.url} target="_blank" rel="noreferrer noopener" className="small">
              {g.find.title} ↗
            </a>
          )}
        </span>
        <div className="fz-inline">
          <select name="codeSystem" defaultValue={sys} aria-label="Code system">
            {CODE_SYSTEMS.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
          <input name="codes" placeholder="the codes for this item, separated by commas" aria-label="Codes" data-testid="fz-det-input" />
        </div>
        <span className="small muted">
          Look the codes up with the link above and type them{eg ? ` in this format: ${eg}` : ""}. Typed codes count as Manually entered.
        </span>
      </div>
    );
  }
  if (g.field === "months")
    return (
      <div className="fz-row fz-row-values">
        <label>
          Follow-up, months
          <input name="months" type="number" step="any" min={0} data-testid="fz-det-input" />
        </label>
        <label>
          or years
          <input name="years" type="number" step="any" min={0} />
        </label>
        <span className="small muted">{hint}</span>
      </div>
    );
  if (g.field === "minAge")
    return (
      <div className="fz-row fz-row-values">
        <label>
          Age from
          <input name="minAge" type="number" step="any" min={0} data-testid="fz-det-input" />
        </label>
        <label>
          Age to
          <input name="maxAge" type="number" step="any" min={0} />
        </label>
        <span className="small muted">{hint}</span>
      </div>
    );
  const name = g.field === "from" ? "from" : g.field === "to" ? "to" : g.field === "arm" ? "arm" : "window";
  return (
    <label>
      {gapName(g)}
      <input name={name} maxLength={name === "window" ? 300 : 120} placeholder={name === "window" ? "e.g. within 365 days before index" : name === "arm" ? "a short name" : "2015 or 2015-01-01"} data-testid="fz-det-input" />
      <span className="small muted">{hint}</span>
    </label>
  );
}

/** Stage 2: codes in a wrong format first (they block), then every AI-suggested code: look each up, tick the right ones, confirm; remove a wrong one. */
function CodesStage({ studyId, items, readonly, viewHref, ai, nextOpen }: { studyId: string; items: StudyItem[]; readonly: boolean; viewHref: (v: CriteriaView) => string; ai: { on: boolean }; nextOpen: boolean }) {
  const isAi = (c: StudyItem["codes"][number]) => c.origin === "ai" && !c.problem;
  const withAi = items.filter((it) => it.codes.some(isAi));
  const wrong = items.filter((it) => it.codes.some((c) => c.problem));
  const unexplained = withAi.reduce((n, it) => n + it.codes.filter((c) => isAi(c) && !c.meaning).length, 0);
  const removeButton = (it: StudyItem, c: StudyItem["codes"][number]) =>
    !readonly && (
      <button type="submit" formAction={removeCode.bind(null, `${it.id}|${c.system}|${c.code}`)} className="linklike small" formNoValidate data-testid="fz-code-remove">
        Remove
      </button>
    );
  return (
    <section className="card fz-stage-body" data-testid="fz-codes-list">
      <h2>
        Codes <InfoTip title="Codes" text={STAGE_LABEL.codes.intro} />
      </h2>
      {withAi.length > 0 && !readonly && (
        <ol className="fz-do-steps small" data-testid="fz-codes-steps">
          <li>
            Open each code with <strong>look up ↗</strong> and check that it stands for what its item needs (the item&apos;s wording and the protocol&apos;s words are above its codes).
          </li>
          <li>
            <strong>Tick</strong> each code that is right. Leave a code unticked if you are not sure yet: it stays here.
          </li>
          <li>
            Press <strong>Confirm the ticked codes</strong> at the bottom. A wrong code: press <strong>Remove</strong> on its line; its item then asks for the right code in Details.
          </li>
        </ol>
      )}
      {!withAi.length && !wrong.length && (
        <p className="fz-stage-done-msg" data-testid="fz-codes-none">
          ✓ No codes left to check. {nextOpen ? <Link href={viewHref("details")}>Next: complete the details →</Link> : <Link href={viewHref("all")}>See all items</Link>}
        </p>
      )}
      {unexplained > 0 && !readonly && (
        <div className="fz-codes-explain" data-testid="fz-codes-explain">
          {ai.on ? (
            <form action={explainAiCodes}>
              <input type="hidden" name="id" value={studyId} />
              <span className="small">
                {unexplained} code{unexplained === 1 ? " does" : "s do"} not say yet what {unexplained === 1 ? "it stands" : "they stand"} for.{" "}
              </span>
              <button type="submit" className="secondary" data-testid="fz-codes-explain-button">
                Ask Claude what {unexplained === 1 ? "it stands" : "they stand"} for
              </button>
              <InfoTip title="What is sent" text={"Only these items' wordings, the protocol's words for them and their codes."} />
            </form>
          ) : (
            <p className="small muted">
              {unexplained} code{unexplained === 1 ? " does" : "s do"} not say what {unexplained === 1 ? "it stands" : "they stand"} for; use &ldquo;look up&rdquo;.
            </p>
          )}
        </div>
      )}
      {(withAi.length > 0 || wrong.length > 0) && (
        <form action={confirmCodeList}>
          <input type="hidden" name="id" value={studyId} />
          {wrong.length > 0 && (
            <>
              <h3>Codes in a wrong format ({wrong.length} item{wrong.length === 1 ? "" : "s"}): these block</h3>
              <p className="small muted">These do not look like codes of their system, so no data source can use them. Remove each one, then type the right code in Details.</p>
              <ul className="fz-codes-check" data-testid="fz-codes-wrong">
                {wrong.map((it) => (
                  <li key={it.id} id={`codes-${it.id}`} data-testid="fz-codes-item">
                    <p className="fz-codes-for">
                      <span className="small muted">{KIND_LABEL[it.kind]} · {DOMAIN_LABEL[it.domain]}</span>
                      <br />
                      <strong>{it.wording}</strong>
                    </p>
                    <ul className="fz-codes-row">
                      {it.codes
                        .filter((c) => c.problem)
                        .map((c) => (
                          <li key={c.system + c.code} data-testid="fz-code-row">
                            <code>
                              {c.system} {c.code}
                            </code>{" "}
                            <span className="fz-code-problem small">{c.problem}</span> {removeButton(it, c)}
                          </li>
                        ))}
                    </ul>
                  </li>
                ))}
              </ul>
            </>
          )}
          {withAi.length > 0 && (
            <>
              {wrong.length > 0 && <h3>AI-suggested codes to check</h3>}
              <ul className="fz-codes-check">
                {withAi.map((it) => (
                  <li key={it.id} id={`codes-${it.id}`} data-testid="fz-codes-item">
                    <p className="fz-codes-for">
                      <span className="small muted">
                        {KIND_LABEL[it.kind]} · {DOMAIN_LABEL[it.domain]}
                      </span>
                      <br />
                      <strong>{it.wording}</strong>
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
                              <input type="checkbox" name="code" value={`${it.id}|${c.system}|${c.code}`} disabled={readonly} title="Tick if this code is right for the item" data-testid="fz-code-tick" />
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
                                  meaning not given yet: look it up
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
                            {removeButton(it, c)}
                          </li>
                        );
                      })}
                    </ul>
                  </li>
                ))}
              </ul>
              {!readonly && (
                <div className="fz-codes-confirm-bar">
                  <button type="submit" data-testid="fz-codes-confirm">
                    Confirm the ticked codes
                  </button>
                  <span className="small muted">Ticked codes become &ldquo;AI-suggested, manually confirmed&rdquo;; unticked ones stay here to check.</span>
                </div>
              )}
            </>
          )}
        </form>
      )}
    </section>
  );
}

/** The email with its Outlook draft (.eml). */
const withDraft = (e: ReturnType<typeof questionsEmail>) => ({ ...e, eml: emlDraft(e) });

/** The open decisions as an email to the customer (sent from the presenter's own mail app), with links to write each answer in its item. */
function CustomerQuestionsView({
  studyId,
  email,
  questions,
  ourselves,
  viewHref,
  sent,
  asked,
  readonly,
}: {
  studyId: string;
  email: ReturnType<typeof withDraft> | null;
  questions: ReturnType<typeof customerQuestions>;
  ourselves: number;
  viewHref: (v: CriteriaView) => string;
  sent: QuestionsSent | null;
  asked: ReturnType<typeof questionsState>;
  readonly: boolean;
}) {
  const team =
    ourselves > 0 ? (
      <p className="small muted" data-testid="fz-q-team">
        {ourselves} open point{ourselves === 1 ? "" : "s"} we settle ourselves {ourselves === 1 ? "is" : "are"} not in this email (<Link href={viewHref("decisions")}>Decisions</Link>).
      </p>
    ) : null;
  if (!questions.length || !email)
    return (
      <div className="card" data-testid="fz-questions-none">
        <p>
          No open points for the customer: nothing to ask. <Link href={viewHref("decisions")}>Back to the decisions</Link>.
        </p>
        {team}
      </div>
    );
  return (
    <section className="card fz-questions" data-testid="fz-questions">
      <h2>
        Questions for the customer <InfoTip title="Questions for the customer" text={"Every point the protocol leaves open, as an email to the customer: the protocol's own words and where they are, the question, and a space under each for their answer, so they can reply in place. Internal notes and codes are not included. You send it from your own mailbox; the hub sends nothing."} />
      </h2>
      {team}
      <ol className="fz-do-steps small" data-testid="fz-q-steps">
        <li>Send it: &ldquo;Send by email&rdquo; (paste into the message it opens) or &ldquo;Download as Outlook draft&rdquo;.</li>
        <li>Then press &ldquo;I sent it&rdquo;, so the study shows that the customer has the questions.</li>
        <li>When they reply, write each answer on its point (links below).</li>
      </ol>
      <p className="small">
        Subject: <strong data-testid="fz-q-subject">{email.subject}</strong>
      </p>
      <QuestionsActions subject={email.subject} html={email.html} text={email.text} eml={email.eml} />
      <div className="fz-q-sent" data-testid="fz-q-sent">
        <p className="small">
          {!sent
            ? "Not recorded as sent yet."
            : asked.unsent
              ? `Sent on ${asked.sentOn} by ${sent.by}; ${asked.unsent} question${asked.unsent === 1 ? " was" : "s were"} added since: send the email again (it holds every open question).`
              : `Sent on ${asked.sentOn} by ${sent.by}, with all ${asked.open} open question${asked.open === 1 ? "" : "s"}.`}
        </p>
        {!readonly && (!sent || asked.unsent > 0) && (
          <form action={markQuestionsSent}>
            <input type="hidden" name="id" value={studyId} />
            <button type="submit" data-testid="fz-q-mark-sent">
              I sent it
            </button>
          </form>
        )}
      </div>
      <iframe className="email-preview" title="Email preview" sandbox="" srcDoc={email.html} data-testid="fz-q-preview" />
      <h3>When the customer answers</h3>
      <ol className="fz-q-list">
        {questions.map((q) => (
          <li key={q.itemId || q.questionId} data-testid="fz-question">
            <strong>
              {q.kind === "study" ? QUESTION_KIND.study : `${KIND_LABEL[q.kind]}: ${q.wording}`}
            </strong>{" "}
            <span className="muted">· Question: {q.question}</span>{" "}
            <a className="small" href={q.kind === "study" ? `${viewHref("decisions")}#point-${q.questionId}` : `${viewHref("decisions")}#dec-${q.itemId}`}>
              write the answer
            </a>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** Add a point to settle, about the whole study or one item, asked of the customer or settled by the team. */
function AddPoint({ studyId, items, preselect }: { studyId: string; items: StudyItem[]; preselect?: string }) {
  const free = items.filter((it) => !it.decision.trim());
  const chosen = preselect && free.some((it) => it.id === preselect) ? preselect : "study";
  // Folded to one line until asked for ("+ point to settle" on an item, or a refused save, open it).
  return (
    <details className="card fz-add-point" id="add-point" data-testid="fz-add-point" open={!!preselect}>
      <summary data-testid="fz-add-point-open">
        <span className="fz-add-point-title">+ Add a point to settle</span>{" "}
        <InfoTip title="Add a point to settle" text={"Something the protocol leaves open that the reading did not raise. It blocks the criteria until it is settled. Asked of the customer, it goes into the questions for the customer and their email; settled by us, it never does."} />
      </summary>
      <form action={addPoint} className="fz-form" id="fz-add-point-form">
        <input type="hidden" name="id" value={studyId} />
        <input type="hidden" name="view" value="decisions" />
        <div className="fz-row">
          <label>
            About <InfoTip title="About" text={"The whole study, or one item. Items that already have an open point are not listed: settle that point first, or add this one to the whole study."} />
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
            The point <InfoTip title="The point" text={"Written as a question if you ask the customer."} />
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
    </details>
  );
}
