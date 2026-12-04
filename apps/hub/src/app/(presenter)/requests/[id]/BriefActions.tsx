"use client";

import { useState } from "react";

export function BriefActions({ brief, filename }: { brief: string; filename: string }) {
  const [copied, setCopied] = useState(false);
  const download = () => {
    const url = URL.createObjectURL(new Blob([brief], { type: "text/markdown" }));
    const a = Object.assign(document.createElement("a"), { href: url, download: filename });
    a.click();
    URL.revokeObjectURL(url);
  };
  return (
    <div className="story-actions">
      <button
        type="button"
        onClick={async () => {
          await navigator.clipboard.writeText(brief);
          setCopied(true);
          setTimeout(() => setCopied(false), 2000);
        }}
      >
        {copied ? "Copied" : "Copy brief"}
      </button>
      <button type="button" className="secondary" onClick={download}>
        Download brief (.md)
      </button>
    </div>
  );
}
