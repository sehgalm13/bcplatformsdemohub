"use server";
import { redirect } from "next/navigation";
import { importEmaExport } from "@/lib/ema-rwd";
import { importEmaStudies } from "@/lib/ema-studies";
import { requireAdmin } from "@/lib/session";

const MAX_BYTES = 20 * 1024 * 1024;

/**
 * Admins load one of the HMA-EMA catalogue's own exports into Site Intelligence's copy: the data sources
 * (.xlsx) or the studies (.csv). The file is not kept.
 */
export async function uploadEmaExport(formData: FormData) {
  await requireAdmin();
  const file = formData.get("file");
  let msg: string;
  let studies = false;
  if (!(file instanceof File) || file.size === 0) msg = "err:Choose the file exported from the EMA catalogue (.xlsx for data sources, .csv for studies).";
  else if (file.size > MAX_BYTES) msg = "err:The file is larger than 20 MB.";
  else if (!/\.(xlsx|csv)$/i.test(file.name)) msg = "err:The file must be the catalogue's .xlsx export of data sources or its .csv export of studies.";
  else {
    studies = /\.csv$/i.test(file.name);
    try {
      const r = studies ? await importEmaStudies(await file.text()) : await importEmaExport(Buffer.from(await file.arrayBuffer()));
      msg = r.loaded ? `ok:${r.loaded}:${r.added}${studies ? ":studies" : ""}` : `err:${r.problems.join(" ") || "Nothing could be read from the file."}`;
    } catch (e) {
      msg = `err:The file could not be read (${e instanceof Error ? e.message : "unknown error"}).`;
    }
  }
  redirect(`/sites?mode=rwd${studies ? "&view=studies" : ""}&upload=${encodeURIComponent(msg)}`);
}
