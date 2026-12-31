"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";

/** The upload limit, checked by the server too (`/feasibility/<id>/protocol-pdf`). */
const PDF_LIMIT_BYTES = 20 * 1024 * 1024;

const mb = (n: number) => (n / (1024 * 1024)).toFixed(1).replace(/\.0$/, "");
const INSTEAD = "Print the protocol to a new PDF and upload that, or paste its text below.";

/** Why the upload did not arrive, when the hub itself did not answer. */
function refused(status: number): string {
  if (status === 403) return `The firewall in front of the hub refused this file before it reached the hub. ${INSTEAD}`;
  if (status === 413) return `The file is too large. ${INSTEAD}`;
  return `The hub did not answer (${status}). Wait a minute and try again.`;
}

/**
 * The protocol PDF: chosen, checked and sent as a plain PDF to its own address, never as a server action
 * (Render's firewall takes some PDFs in those for an attack, see `lib/protocol-upload.ts`). Whatever goes
 * wrong is said here; the page stays as it is.
 */
export function PdfUpload({ id, extract, disabled }: { id: string; extract: boolean; disabled?: boolean }) {
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [tooBig, setTooBig] = useState("");
  const [error, setError] = useState("");
  useEffect(() => setReady(true), []);

  const send = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const file = e.currentTarget.querySelector<HTMLInputElement>('input[name="pdf"]')?.files?.[0];
    if (!file || busy) return;
    setError("");
    setBusy(true);
    try {
      const res = await fetch(`/feasibility/${id}/protocol-pdf?name=${encodeURIComponent(file.name)}`, { method: "POST", headers: { "Content-Type": "application/pdf" }, body: file });
      const answer = (await res.json().catch(() => null)) as { to?: string; error?: string } | null;
      if (answer?.to) {
        router.push(answer.to);
        router.refresh();
      } else setError(answer?.error ?? refused(res.status));
    } catch {
      setError("The file could not be sent. Check your connection, and that the PDF still is where you chose it, then try again.");
    }
    setBusy(false);
  };

  return (
    <form onSubmit={send} className="fz-inline fz-upload">
      <label>
        Upload the PDF{" "}
        <span className="muted small">{extract ? "(up to 20 MB, about 10 seconds a page)" : "(up to 20 MB; Claude cites the study sections word for word, with pages)"}</span>
        <input
          type="file"
          name="pdf"
          accept="application/pdf,.pdf"
          required
          disabled={disabled}
          data-testid="fz-pdf-input"
          onChange={(e) => {
            const input = e.currentTarget;
            const file = input.files?.[0];
            const message =
              file && file.size > PDF_LIMIT_BYTES
                ? `This PDF is ${mb(file.size)} MB; the limit is 20 MB. Save a smaller copy (for example in Adobe Acrobat: File, Save as Other, Reduced Size PDF, or print it to PDF), or paste the protocol text below instead.`
                : "";
            input.setCustomValidity(message);
            setTooBig(message);
            setError("");
          }}
        />
        {tooBig && (
          <span className="issue-error small" role="alert" data-testid="fz-pdf-too-big">
            {tooBig}
          </span>
        )}
      </label>
      <button type="submit" className="secondary" aria-busy={busy} disabled={disabled || !ready || busy} data-testid="fz-upload">
        {busy ? (extract ? "Uploading…" : "Reading the PDF…") : extract ? "Extract the text" : "Cite the sections"}
      </button>
      {busy && !extract && (
        <span className="small muted" role="status">
          This can take a minute or two.
        </span>
      )}
      {error && (
        <span className="issue-error small" role="alert" data-testid="fz-pdf-error">
          {error}
        </span>
      )}
    </form>
  );
}
