import Link from "next/link";
import { PageBand } from "@/components/brand/PageBand";
import { RawFolderUpload } from "@/components/admin/RawFolderUpload";
import { uploadKinds, uploadStatuses, type UploadKind, type UploadStatus } from "@/lib/admin-uploads";
import { requireAdmin } from "@/lib/session";
import { AdminTabs } from "../AdminTabs";
import { uploadFile } from "./actions";

export const dynamic = "force-dynamic";

type Params = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : "");
const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const mb = (bytes: number) => `${Math.round(bytes / 1024 / 1024)} MB`;

/** Admin uploads: every file the hub is given by hand, grouped by where it is used, one box each. */
export default async function AdminUploadsPage({ searchParams }: { searchParams: Promise<Params> }) {
  await requireAdmin();
  const sp = await searchParams;
  const kinds = uploadKinds();
  const status = await uploadStatuses(kinds);
  const groups = [...new Set(kinds.map((k) => k.group))];
  const done = one(sp.kind);
  const missing = kinds.filter((k) => !status[k.id]).length;
  return (
    <>
      <PageBand eyebrow="Admin" icon="users" title="Uploads" testid="au-band">
        Every file the hub is given by hand, in one place. Each upload replaces the previous copy of its file; the file itself is not kept.
      </PageBand>
      <AdminTabs current="uploads" />
      {sp.error && !done && (
        <p className="card issue-error small" role="alert">
          {one(sp.error)}
        </p>
      )}
      <p className="small muted" data-testid="au-summary">
        {kinds.length} files{missing ? `, ${missing} not uploaded yet` : ", all uploaded"}.
      </p>
      {groups.map((g) => (
        <section key={g} className="au-group" aria-labelledby={`au-${g}`}>
          <h2 id={`au-${g}`}>{g}</h2>
          <div className="au-grid">
            {kinds
              .filter((k) => k.group === g)
              .map((k) => (
                <UploadCard key={k.id} k={k} s={status[k.id]} msg={done === k.id ? one(sp.msg) : ""} error={done === k.id ? one(sp.error) : ""} />
              ))}
          </div>
        </section>
      ))}
    </>
  );
}

function UploadCard({ k, s, msg, error }: { k: UploadKind; s: UploadStatus | null; msg: string; error: string }) {
  return (
    <article className={`card au-card ${s && !s.outdated ? "au-done" : "au-todo"}`} id={k.id} data-testid={`au-${k.id}`}>
      <div className="au-head">
        <h3>{k.title}</h3>
        <span className="small" data-testid={`au-status-${k.id}`} title={s?.file ? `${s.file}${s.by ? `, uploaded by ${s.by}` : ""}` : undefined}>
          {s ? `✓ ${s.summary} · ${day(s.at)}${s.by ? ` · ${s.by}` : ""}` : "Not uploaded yet"}
        </span>
      </div>
      <p className="small muted au-used">
        Used in: <Link href={k.used.href}>{k.used.text}</Link>
      </p>
      <ol className="small au-steps">
        {k.steps.map((t) => (
          <li key={t}>{t}</li>
        ))}
      </ol>
      {k.links.length > 0 && (
        <p className="small au-links">
          {k.links.map((l, i) => (
            <span key={l.url}>
              {i > 0 && " · "}
              <a href={l.url} target="_blank" rel="noreferrer" data-testid={`au-link-${k.id}`}>
                {l.label} ↗
              </a>
            </span>
          ))}
        </p>
      )}
      {msg && (
        <p className="small au-ok" role="status" data-testid={`au-result-${k.id}`}>
          {msg}
        </p>
      )}
      {error && (
        <p className="small issue-error" role="alert" data-testid={`au-result-${k.id}`}>
          {error}
        </p>
      )}
      {s?.outdated && (
        <p className="small issue-error" data-testid={`au-outdated-${k.id}`}>
          {s.outdated}
        </p>
      )}
      {k.folder ? (
        <RawFolderUpload kind={k.id} title={k.title} send={uploadFile} />
      ) : (
      <form action={uploadFile} className="au-form">
        <input type="hidden" name="kind" value={k.id} />
        <input type="file" name="file" accept={k.accept.join(",")} required aria-label={`${k.title}: ${k.accept.join(" or ")} file`} data-testid={`au-file-${k.id}`} />
        <button type="submit" data-testid={`au-submit-${k.id}`}>
          Upload
        </button>
      </form>
      )}
      <details className="small muted au-reads">
        <summary>{k.folder ? "What is read, and what never leaves your computer" : `What is read (${k.accept.join(", ")}, up to ${mb(k.maxBytes)})`}</summary>
        <p>{k.reads}</p>
      </details>
    </article>
  );
}
