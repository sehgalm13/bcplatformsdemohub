import Link from "next/link";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { StorylineRequestSchema, checkRequestChoices, questionInWords, requestBrief, type StorylineRequestInput } from "@demo-hub/content";
import { getContent } from "@/lib/content";
import { sitesSearchHref } from "@/lib/site-intel-model";
import { db } from "@/lib/db";
import { requirePresenter, requireSignedIn } from "@/lib/session";
import { deleteDraft, setRequestStatus, withdrawRequest } from "../actions";
import { RequestForm } from "../RequestForm";
import { formOptions } from "../options";
import { STATUS_LABEL } from "../status";
import { BriefActions } from "./BriefActions";

export const dynamic = "force-dynamic";

async function origin() {
  if (process.env.HUB_PUBLIC_URL) return process.env.HUB_PUBLIC_URL.replace(/\/$/, "");
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  return `${h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https")}://${host}`;
}

export default async function RequestPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ submitted?: string }>;
}) {
  const username = await requirePresenter();
  const me = await requireSignedIn();
  const { id } = await params;
  const { submitted } = await searchParams;
  const r = await db.storylineRequest.findUnique({ where: { id } });
  if (!r || (r.status === "draft" && r.createdBy !== username && !me.isAdmin)) notFound();

  const options = formOptions();
  const cfg = getContent().synthetic;
  const editable = r.status === "draft" && (r.createdBy === username || me.isAdmin);
  const parsed = StorylineRequestSchema.safeParse(r.data);
  const brief =
    parsed.success && checkRequestChoices(parsed.data, cfg).length === 0
      ? requestBrief(parsed.data, cfg, { id: r.id, createdBy: r.createdBy, status: STATUS_LABEL[r.status] ?? r.status, hubUrl: await origin() })
      : null;

  const question = parsed.success ? parsed.data.question : null;
  const indication = question ? cfg.indications.find((i) => i.id === question.indication) : undefined;
  const sitesHref =
    question && indication
      ? sitesSearchHref(
          indication.name,
          question.countries.map((c) => cfg.countries.find((x) => x.code === c)?.name ?? c),
        )
      : null;

  return (
    <>
      <p className="muted small">
        <Link href="/requests">Storyline requests</Link> / {r.id}
      </p>
      <div className="chart-head">
        <h1>{r.title}</h1>
        <span className={`status status-${r.status}`} data-testid="request-status">
          {STATUS_LABEL[r.status] ?? r.status}
        </span>
      </div>
      <p className="muted small">
        By {r.createdBy} · updated {r.updatedAt.toISOString().slice(0, 16).replace("T", " ")}
        {r.storylineId && (
          <>
            {" "}
            · <Link href={`/storylines/${r.storylineId}`}>open the storyline</Link>
          </>
        )}
        {sitesHref && (
          <>
            {" "}
            ·{" "}
            <Link href={sitesHref} data-testid="request-sites-link">
              Find candidate sites (real public registries)
            </Link>
          </>
        )}
      </p>
      {submitted && <p className="ok">Request submitted. The brief below is what turns into the storyline.</p>}
      {r.reviewNote && (
        <div className="card">
          <strong>Note from the reviewer:</strong> {r.reviewNote}
        </div>
      )}

      {editable ? (
        <>
          <RequestForm id={r.id} initial={r.data as StorylineRequestInput} options={options} />
          <form action={deleteDraft} className="no-print" style={{ marginTop: 12 }}>
            <input type="hidden" name="id" value={r.id} />
            <button type="submit" className="secondary">
              Delete draft
            </button>
          </form>
        </>
      ) : (
        <>
          {parsed.success && (
            <div className="rs-grid">
              <div className="card">
                <h2>Feasibility question</h2>
                <p>{questionInWords(parsed.data, cfg)}</p>
                <p className="muted small">
                  {parsed.data.meeting.prospect} · {parsed.data.meeting.kind} · {parsed.data.meeting.duration_minutes} min ·{" "}
                  {parsed.data.buying_group.length} persona{parsed.data.buying_group.length === 1 ? "" : "s"}
                </p>
              </div>
              <div className="card">
                <h2>Next step</h2>
                <p>{parsed.data.next_step.description}</p>
                <p className="muted small">
                  {parsed.data.next_step.owners.join("; ")} · {parsed.data.next_step.date}
                </p>
              </div>
            </div>
          )}
          {r.status === "submitted" && r.createdBy === username && (
            <form action={withdrawRequest} style={{ marginBottom: 16 }}>
              <input type="hidden" name="id" value={r.id} />
              <button type="submit" className="secondary">
                Withdraw to edit
              </button>
            </form>
          )}
        </>
      )}

      {brief && !editable && (
        <div className="card" data-testid="request-brief">
          <div className="chart-head">
            <h2>Brief for /new-storyline</h2>
            <BriefActions brief={brief} filename={`storyline-request-${r.id}.md`} />
          </div>
          <p className="muted small">
            Paste this into Claude Code and run <code>/new-storyline</code>. It contains the form and a storyline skeleton
            that already follows the demo principles; Claude fills in slide text, scripts and the leave-behind.
          </p>
          <pre className="brief">{brief}</pre>
        </div>
      )}

      {me.isAdmin && r.status !== "draft" && (
        <div className="card no-print">
          <h2>Review (admin)</h2>
          <form action={setRequestStatus} className="stack">
            <input type="hidden" name="id" value={r.id} />
            <label>
              Status
              <select name="status" defaultValue={r.status}>
                <option value="submitted">Submitted</option>
                <option value="in_progress">In progress</option>
                <option value="done">Done</option>
                <option value="declined">Declined</option>
              </select>
            </label>
            <label>
              Storyline id, once built
              <input name="storylineId" defaultValue={r.storylineId ?? ""} placeholder="e.g. example-pharma-nsclc" />
            </label>
            <label>
              Note to the requester
              <textarea name="reviewNote" defaultValue={r.reviewNote} rows={2} />
            </label>
            <div>
              <button type="submit">Save review</button>
            </div>
          </form>
        </div>
      )}
    </>
  );
}
