"use client";

import { useRef, useState, useTransition } from "react";
import { RAW_PACK_ENDING, RawFilesError } from "@/lib/raw-pack";
import { fromFolder, fromZip, packRaw } from "@/lib/raw-folder";

/**
 * The raw folder box on Admin uploads: the folder (or a zip) is read here in the browser, names, addresses, identifiers and
 * social answers are dropped, and only the packed rest is sent, so the size of the folder does not matter.
 */
export function RawFolderUpload({ kind, title, send }: { kind: string; title: string; send: (f: FormData) => Promise<void> }) {
  const folder = useRef<HTMLInputElement>(null);
  const zip = useRef<HTMLInputElement>(null);
  const [doing, setDoing] = useState<{ text: string; share: number } | null>(null);
  const [error, setError] = useState("");
  const [sending, start] = useTransition();
  const busy = doing !== null || sending;

  const take = async (files: File[]) => {
    if (!files.length) return;
    setError("");
    setDoing({ text: "Looking at the files", share: 0 });
    try {
      const zipped = files.length === 1 && /\.zip$/i.test(files[0].name);
      const name = zipped ? files[0].name.replace(/\.zip$/i, "") : (files[0].webkitRelativePath.split("/")[0] || "csv");
      let last = 0;
      const pack = await packRaw(zipped ? await fromZip(files[0]) : fromFolder(files), (file, share) => {
        if (share < 1 && Date.now() - last < 120) return;
        last = Date.now();
        setDoing({ text: `Reading ${file} on your computer`, share });
      });
      setDoing({ text: `Sending ${(pack.blob.size / 1e6).toFixed(1)} MB: ${pack.head.patients} patients, without ${pack.left.toLocaleString("en-GB")} social answers. Checking them against the OMOP patients takes up to a minute`, share: 1 });
      const f = new FormData();
      f.set("kind", kind);
      f.set("file", new File([pack.blob], `${name}${RAW_PACK_ENDING}`, { type: "application/gzip" }));
      start(async () => {
        await send(f);
        setDoing(null);
      });
    } catch (e) {
      setDoing(null);
      setError(e instanceof RawFilesError ? e.message : "The files could not be read in this browser. Try the current Chrome or Edge.");
    }
    if (folder.current) folder.current.value = "";
    if (zip.current) zip.current.value = "";
  };

  return (
    <div className="au-raw">
      <input ref={folder} type="file" hidden multiple data-testid={`au-folder-${kind}`} aria-label={`${title}: folder`} {...{ webkitdirectory: "" }} onChange={(e) => void take([...(e.target.files ?? [])])} />
      <input ref={zip} type="file" hidden accept=".zip" data-testid={`au-zip-${kind}`} aria-label={`${title}: zip`} onChange={(e) => void take([...(e.target.files ?? [])])} />
      <p className="au-raw-buttons">
        <button type="button" disabled={busy} onClick={() => folder.current?.click()} data-testid={`au-choose-${kind}`}>
          Choose the csv folder
        </button>
        <button type="button" className="secondary" disabled={busy} onClick={() => zip.current?.click()}>
          or a zip of it
        </button>
      </p>
      {doing && (
        <p className="small au-raw-doing" role="status" data-testid={`au-doing-${kind}`}>
          <progress value={doing.share} max={1} /> {doing.text} …
        </p>
      )}
      {error && (
        <p className="small issue-error" role="alert" data-testid={`au-raw-error-${kind}`}>
          {error}
        </p>
      )}
    </div>
  );
}
