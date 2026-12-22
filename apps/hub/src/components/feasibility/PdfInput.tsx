"use client";

import { useState } from "react";

/** The upload limit, as the server checks it (Next's server-action body limit is "20mb", i.e. 20 MiB). */
export const PDF_LIMIT_BYTES = 20 * 1024 * 1024;

const mb = (n: number) => (n / (1024 * 1024)).toFixed(1).replace(/\.0$/, "");

/**
 * The protocol PDF picker. A file over the limit is refused here, in the browser, before anything is sent:
 * sent anyway, the server rejects the request before the hub can answer and the page shows "couldn't load".
 */
export function PdfInput({ disabled }: { disabled?: boolean }) {
  const [tooBig, setTooBig] = useState("");
  return (
    <>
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
        }}
      />
      {tooBig && (
        <span className="issue-error small" role="alert" data-testid="fz-pdf-too-big">
          {tooBig}
        </span>
      )}
    </>
  );
}
