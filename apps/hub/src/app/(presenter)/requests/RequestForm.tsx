"use client";

import type { StorylineRequestInput } from "@demo-hub/content";
import { useActionState, useEffect, useState } from "react";
import { Funnel } from "@/components/charts/Funnel";
import { HeroNumber } from "@/components/charts/HeroNumber";
import type { SimulatorResult } from "@/lib/simulator-query";
import { saveRequest, type RequestFormState } from "./actions";
import type { FormOptions } from "./options";

type Req = StorylineRequestInput;
type Status = "tested" | "positive" | "negative";

const toggle = (list: string[], v: string, on: boolean) => (on ? [...list, v] : list.filter((x) => x !== v));

/** Drop empty rows before saving, so lists only hold what was filled in. */
function cleaned(r: Req): Req {
  const nonEmpty = (xs: string[] | undefined) => (xs ?? []).map((x) => x.trim()).filter(Boolean);
  return {
    ...r,
    priorities: nonEmpty(r.priorities),
    open_questions: nonEmpty(r.open_questions),
    next_step: { ...r.next_step, owners: nonEmpty(r.next_step.owners) },
    known_limits: (r.known_limits ?? []).filter((l) => l.title.trim() || l.text.trim()),
    claims_needed: (r.claims_needed ?? []).filter((c) => c.statement.trim()),
    meeting: { ...r.meeting, meeting_date: r.meeting.meeting_date || undefined },
  };
}

function Section({ n, title, hint, children }: { n: number; title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section className="card req-section">
      <h2>
        <span className="req-n">{n}</span>
        {title}
      </h2>
      {hint && <p className="muted small">{hint}</p>}
      <div className="req-fields">{children}</div>
    </section>
  );
}

function StringList({
  label,
  items,
  onChange,
  min = 0,
  max = 10,
  placeholder,
}: {
  label: string;
  items: string[];
  onChange: (xs: string[]) => void;
  min?: number;
  max?: number;
  placeholder?: string;
}) {
  return (
    <fieldset className="req-list">
      <legend>{label}</legend>
      {items.map((v, i) => (
        <div key={i} className="req-row">
          <span className="req-row-n">{i + 1}</span>
          <input
            aria-label={`${label} ${i + 1}`}
            value={v}
            placeholder={placeholder}
            onChange={(e) => onChange(items.map((x, j) => (j === i ? e.target.value : x)))}
          />
          <button type="button" className="secondary req-icon" aria-label={`Remove ${label} ${i + 1}`} disabled={items.length <= min} onClick={() => onChange(items.filter((_, j) => j !== i))}>
            ✕
          </button>
        </div>
      ))}
      {items.length < max && (
        <button type="button" className="secondary req-add" onClick={() => onChange([...items, ""])}>
          + Add
        </button>
      )}
    </fieldset>
  );
}

export function RequestForm({ id, initial, options }: { id?: string; initial: Req; options: FormOptions }) {
  const [req, setReq] = useState<Req>(initial);
  const [state, action, pending] = useActionState<RequestFormState, FormData>(saveRequest, { errors: [] });
  const [preview, setPreview] = useState<SimulatorResult | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);

  const q = req.question;
  const ind = options.indications.find((i) => i.id === q.indication) ?? options.indications[0];
  const supply = req.meeting.kind === "supply-side";
  const personaChoices = options.personas.filter((p) => (supply ? p.side === "partner" : p.side === "buying"));
  const bmStatus = (bid: string) => q.biomarkers?.find((b) => b.id === bid)?.status ?? "";

  const set = (patch: Partial<Req>) => setReq((r) => ({ ...r, ...patch }));
  const setMeeting = (patch: Partial<Req["meeting"]>) => setReq((r) => ({ ...r, meeting: { ...r.meeting, ...patch } }));
  const setQ = (patch: Partial<Req["question"]>) => setReq((r) => ({ ...r, question: { ...r.question, ...patch } }));
  const setNext = (patch: Partial<Req["next_step"]>) => setReq((r) => ({ ...r, next_step: { ...r.next_step, ...patch } }));

  // Live preview of the feasibility question, from the same simulator the slides use.
  useEffect(() => {
    if (!q.indication || !q.countries.length) {
      setPreview(null);
      return;
    }
    const ctrl = new AbortController();
    const t = setTimeout(async () => {
      try {
        const res = await fetch("/api/simulator", {
          method: "POST",
          headers: { "content-type": "application/json" },
          signal: ctrl.signal,
          body: JSON.stringify({
            indication: q.indication,
            countries: q.countries,
            minAge: q.min_age,
            maxAge: q.max_age,
            stages: q.stages,
            subtypes: q.subtypes,
            biomarkers: q.biomarkers,
            treatment: q.treatment,
            dataTypes: q.data_types,
            minFollowUp: q.min_follow_up,
            survivalBy: q.survival_by,
          }),
        });
        const body = await res.json();
        if (res.ok) {
          setPreview(body);
          setPreviewError(null);
        } else setPreviewError(body.error ?? "Preview failed");
      } catch {
        /* aborted */
      }
    }, 300);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [q]);

  const group = req.buying_group ?? [];
  const move = (i: number, d: -1 | 1) => {
    const g = [...group];
    [g[i], g[i + d]] = [g[i + d], g[i]];
    set({ buying_group: g });
  };

  return (
    <form action={action} className="req-form" data-testid="request-form">
      <input type="hidden" name="id" value={id ?? ""} />
      <input type="hidden" name="payload" value={JSON.stringify(cleaned(req))} />

      <Section n={1} title="Meeting" hint="Use a fictional prospect for practice demos and mark it as such.">
        <label>
          Working title
          <input value={req.meeting.title} onChange={(e) => setMeeting({ title: e.target.value })} placeholder="What the storyline shows, in one line" />
        </label>
        <div className="req-grid">
          <label>
            Prospect
            <input value={req.meeting.prospect} onChange={(e) => setMeeting({ prospect: e.target.value })} placeholder="Organisation name" />
          </label>
          <label className="req-check">
            <input type="checkbox" checked={req.meeting.fictional ?? false} onChange={(e) => setMeeting({ fictional: e.target.checked })} />
            Fictional prospect (practice or example)
          </label>
        </div>
        <div className="req-grid req-grid-3">
          <label>
            Storyline type
            <select
              value={req.meeting.kind}
              onChange={(e) => {
                const kind = e.target.value as Req["meeting"]["kind"];
                const keep = (p: string) => (kind === "supply-side" ? p.startsWith("partner-") : !p.startsWith("partner-"));
                setReq((r) => ({ ...r, meeting: { ...r.meeting, kind }, buying_group: (r.buying_group ?? []).filter(keep) }));
              }}
            >
              <option value="offering">Offering (life-science customer)</option>
              <option value="flagship">Flagship (full platform)</option>
              <option value="supply-side">Supply-side (hospital or data partner)</option>
            </select>
          </label>
          <label>
            Meeting length (minutes)
            <input type="number" min={20} max={120} step={5} value={req.meeting.duration_minutes} onChange={(e) => setMeeting({ duration_minutes: Number(e.target.value) })} />
          </label>
          <label>
            Meeting date (optional)
            <input type="date" value={req.meeting.meeting_date ?? ""} onChange={(e) => setMeeting({ meeting_date: e.target.value })} />
          </label>
        </div>
      </Section>

      <Section n={2} title="Their situation" hint="Three to five sentences, in the prospect's words. This becomes the recap slide.">
        <textarea aria-label="Their situation" rows={5} value={req.situation} onChange={(e) => set({ situation: e.target.value })} />
      </Section>

      <Section n={3} title="Priorities, in their order" hint="Two to five. The proof slides follow this order.">
        <StringList label="Priority" items={req.priorities ?? []} min={1} max={5} onChange={(priorities) => set({ priorities })} />
      </Section>

      <Section n={4} title="Who is in the room" hint="Pick up to five, then order them by the priority they care about. Each gets one proof slide.">
        <div className="chips">
          {personaChoices.map((p) => (
            <label key={p.id} className="chip" title={p.proof}>
              <input
                type="checkbox"
                checked={group.includes(p.id as never)}
                disabled={!group.includes(p.id as never) && group.length >= 5}
                onChange={(e) => set({ buying_group: toggle(group, p.id, e.target.checked) as Req["buying_group"] })}
              />
              {p.title}
            </label>
          ))}
        </div>
        {group.length > 0 && (
          <ol className="req-order" data-testid="buying-order">
            {group.map((pid, i) => {
              const p = options.personas.find((x) => x.id === pid);
              return (
                <li key={pid}>
                  <span>
                    <strong>{p?.title}</strong>
                    <span className="muted small"> · proof: {p?.proof}</span>
                  </span>
                  <span className="req-order-actions">
                    <button type="button" className="secondary req-icon" aria-label={`Move ${p?.title} up`} disabled={i === 0} onClick={() => move(i, -1)}>
                      ↑
                    </button>
                    <button type="button" className="secondary req-icon" aria-label={`Move ${p?.title} down`} disabled={i === group.length - 1} onClick={() => move(i, 1)}>
                      ↓
                    </button>
                  </span>
                </li>
              );
            })}
          </ol>
        )}
        <label>
          Who decides (optional)
          <input value={req.decision_maker ?? ""} onChange={(e) => set({ decision_maker: e.target.value })} placeholder="Role, not a name, if the account is real" />
        </label>
      </Section>

      <Section n={5} title="Feasibility question" hint="This drives the payoff map, funnel and charts. Only choices the synthetic data supports are offered.">
        <div className="req-question">
          <div className="req-fields">
            <label>
              Indication
              <select
                value={q.indication}
                onChange={(e) => setQ({ indication: e.target.value, stages: [], subtypes: [], biomarkers: [], treatment: undefined, survival_by: "treatment" })}
              >
                {options.indications.map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.name}
                  </option>
                ))}
              </select>
            </label>
            <fieldset>
              <legend>Countries</legend>
              <div className="chips">
                {options.countries.map((c) => (
                  <label key={c.code} className="chip">
                    <input type="checkbox" checked={q.countries.includes(c.code)} onChange={(e) => setQ({ countries: toggle(q.countries, c.code, e.target.checked) })} />
                    {c.name}
                  </label>
                ))}
              </div>
            </fieldset>
            <div className="req-grid">
              <label>
                Age from
                <input type="number" min={0} max={120} value={q.min_age ?? 18} onChange={(e) => setQ({ min_age: Number(e.target.value) })} />
              </label>
              <label>
                Age to
                <input type="number" min={0} max={120} value={q.max_age ?? 120} onChange={(e) => setQ({ max_age: Number(e.target.value) })} />
              </label>
            </div>
            {ind.stages.length > 0 && (
              <fieldset>
                <legend>Stage</legend>
                <div className="chips">
                  {ind.stages.map((s) => (
                    <label key={s} className="chip">
                      <input type="checkbox" checked={q.stages?.includes(s) ?? false} onChange={(e) => setQ({ stages: toggle(q.stages ?? [], s, e.target.checked) })} />
                      {s}
                    </label>
                  ))}
                </div>
              </fieldset>
            )}
            {ind.subtypes && (
              <fieldset>
                <legend>{ind.subtypes.name}</legend>
                <div className="chips">
                  {ind.subtypes.values.map((s) => (
                    <label key={s} className="chip">
                      <input type="checkbox" checked={q.subtypes?.includes(s) ?? false} onChange={(e) => setQ({ subtypes: toggle(q.subtypes ?? [], s, e.target.checked) })} />
                      {s}
                    </label>
                  ))}
                </div>
              </fieldset>
            )}
            {ind.biomarkers.length > 0 && (
              <div className="req-grid">
                {ind.biomarkers.map((b) => (
                  <label key={b.id}>
                    {b.name}
                    <select
                      value={bmStatus(b.id)}
                      onChange={(e) => {
                        const rest = (q.biomarkers ?? []).filter((x) => x.id !== b.id);
                        setQ({ biomarkers: e.target.value ? [...rest, { id: b.id, status: e.target.value as Status }] : rest });
                      }}
                    >
                      <option value="">Any</option>
                      <option value="tested">Tested</option>
                      <option value="positive">Detected</option>
                      <option value="negative">Not detected</option>
                    </select>
                  </label>
                ))}
              </div>
            )}
            <div className="req-grid">
              <label>
                First-line treatment
                <select value={q.treatment ?? ""} onChange={(e) => setQ({ treatment: e.target.value || undefined })}>
                  <option value="">Any</option>
                  {ind.treatments.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Minimum follow-up (months)
                <input type="number" min={0} max={240} value={q.min_follow_up ?? 0} onChange={(e) => setQ({ min_follow_up: Number(e.target.value) })} />
              </label>
            </div>
            <fieldset>
              <legend>Must have</legend>
              <div className="chips">
                {options.dataTypes.map((d) => (
                  <label key={d.id} className="chip">
                    <input type="checkbox" checked={q.data_types?.includes(d.id) ?? false} onChange={(e) => setQ({ data_types: toggle(q.data_types ?? [], d.id, e.target.checked) })} />
                    {d.name}
                  </label>
                ))}
              </div>
            </fieldset>
            {ind.survival && (
              <label>
                Compare survival by
                <select value={q.survival_by ?? "treatment"} onChange={(e) => setQ({ survival_by: e.target.value })}>
                  <option value="treatment">First-line treatment</option>
                  {ind.biomarkers.map((b) => (
                    <option key={b.id} value={`biomarker:${b.id}`}>
                      {b.name} status
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>
          <aside className="req-preview" data-testid="request-preview" aria-live="polite">
            <p className="eyebrow-hub">Live preview</p>
            {!q.countries.length && <p className="muted small">Choose at least one country to see the answer.</p>}
            {previewError && <p className="issue-error small">{previewError}</p>}
            {preview && q.countries.length > 0 && (
              <>
                <HeroNumber result={preview} />
                <Funnel result={preview} />
                {preview.total.value !== null && preview.total.value < 50 && (
                  <p className="issue-warning small">Very few patients. Consider relaxing a criterion so the slides have something to show.</p>
                )}
              </>
            )}
          </aside>
        </div>
      </Section>

      <Section n={6} title="Sensitivities" hint="Legal or DPO conditions, topics to avoid, anything the presenter must not say.">
        <textarea aria-label="Sensitivities" rows={3} value={req.sensitivities ?? ""} onChange={(e) => set({ sensitivities: e.target.value })} />
        <label>
          Procurement route (optional)
          <input value={req.procurement_route ?? ""} onChange={(e) => set({ procurement_route: e.target.value })} placeholder="For example: AWS Marketplace, direct contract" />
        </label>
      </Section>

      <Section n={7} title="Known limits" hint="Up to three things their study needs that this data may not answer. They go on the honest-limits slide.">
        {(req.known_limits ?? []).map((l, i) => (
          <div key={i} className="req-row req-row-2">
            <input aria-label={`Limit ${i + 1} title`} placeholder="Short title" value={l.title} onChange={(e) => set({ known_limits: (req.known_limits ?? []).map((x, j) => (j === i ? { ...x, title: e.target.value } : x)) })} />
            <input aria-label={`Limit ${i + 1} explanation`} placeholder="One sentence" value={l.text} onChange={(e) => set({ known_limits: (req.known_limits ?? []).map((x, j) => (j === i ? { ...x, text: e.target.value } : x)) })} />
            <button type="button" className="secondary req-icon" aria-label={`Remove limit ${i + 1}`} onClick={() => set({ known_limits: (req.known_limits ?? []).filter((_, j) => j !== i) })}>
              ✕
            </button>
          </div>
        ))}
        {(req.known_limits ?? []).length < 3 && (
          <button type="button" className="secondary req-add" onClick={() => set({ known_limits: [...(req.known_limits ?? []), { title: "", text: "" }] })}>
            + Add limit
          </button>
        )}
      </Section>

      <Section n={8} title="Next step to propose" hint="What you will ask for at the end, with owners on both sides.">
        <label>
          Next step
          <input value={req.next_step.description} onChange={(e) => setNext({ description: e.target.value })} placeholder="For example: Scoped feasibility study for the external comparator." />
        </label>
        <StringList label="Owner" items={req.next_step.owners} min={1} max={4} onChange={(owners) => setNext({ owners })} placeholder="Role and organisation" />
        <label>
          Target date
          <input value={req.next_step.date} onChange={(e) => setNext({ date: e.target.value })} placeholder="A date, or TBD - agree in the meeting" />
        </label>
      </Section>

      <Section n={9} title="Claims needed" hint="Any figure, certification or capability statement you want on a slide. Without an approved claim it shows as pending.">
        {(req.claims_needed ?? []).map((c, i) => (
          <div key={i} className="req-row req-row-3">
            <input aria-label={`Claim ${i + 1} statement`} placeholder="Statement" value={c.statement} onChange={(e) => set({ claims_needed: (req.claims_needed ?? []).map((x, j) => (j === i ? { ...x, statement: e.target.value } : x)) })} />
            <input aria-label={`Claim ${i + 1} source`} placeholder="Source (document or link)" value={c.source ?? ""} onChange={(e) => set({ claims_needed: (req.claims_needed ?? []).map((x, j) => (j === i ? { ...x, source: e.target.value } : x)) })} />
            <input aria-label={`Claim ${i + 1} owner`} placeholder="Owner" value={c.owner ?? ""} onChange={(e) => set({ claims_needed: (req.claims_needed ?? []).map((x, j) => (j === i ? { ...x, owner: e.target.value } : x)) })} />
            <button type="button" className="secondary req-icon" aria-label={`Remove claim ${i + 1}`} onClick={() => set({ claims_needed: (req.claims_needed ?? []).filter((_, j) => j !== i) })}>
              ✕
            </button>
          </div>
        ))}
        <button type="button" className="secondary req-add" onClick={() => set({ claims_needed: [...(req.claims_needed ?? []), { statement: "", source: "", owner: "" }] })}>
          + Add claim
        </button>
      </Section>

      <Section n={10} title="Still to confirm with the prospect" hint="Open discovery questions. They go on the run sheet.">
        <StringList label="Question" items={req.open_questions ?? []} max={8} onChange={(open_questions) => set({ open_questions })} />
      </Section>

      <div className="card req-submit">
        {state.errors.length > 0 && <p className="small muted">Not submitted yet. Fix these, then submit again:</p>}
        {state.errors.length > 0 && (
          <ul className="issues" data-testid="request-errors">
            {state.errors.map((e, i) => (
              <li key={i} className="issue-error">
                {e}
              </li>
            ))}
          </ul>
        )}
        {state.saved && <p className="ok">Draft saved.</p>}
        <div className="story-actions">
          <button type="submit" name="intent" value="draft" className="secondary" disabled={pending}>
            Save draft
          </button>
          <button type="submit" name="intent" value="submit" disabled={pending}>
            Submit request
          </button>
        </div>
        <p className="muted small">Submitting checks every field and every choice against the synthetic data. You can withdraw a submitted request to edit it.</p>
      </div>
    </form>
  );
}
