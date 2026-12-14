"use server";
import { redirect } from "next/navigation";
import { importEmaExport } from "@/lib/ema-rwd";
import { requireAdmin } from "@/lib/session";

const MAX_BYTES = 20 * 1024 * 1024;

/** Admins load the HMA-EMA catalogue's own export (.xlsx) into Site Intelligence's copy; the file is not kept. */
export async function uploadEmaExport(formData: FormData) {
  await requireAdmin();
  const file = formData.get("file");
  let msg: string;
  if (!(file instanceof File) || file.size === 0) msg = "err:Choose the .xlsx file exported from the EMA catalogue.";
  else if (file.size > MAX_BYTES) msg = "err:The file is larger than 20 MB.";
  else if (!/\.xlsx$/i.test(file.name)) msg = "err:The file must be the .xlsx export from the EMA catalogue.";
  else {
    try {
      const r = await importEmaExport(Buffer.from(await file.arrayBuffer()));
      msg = r.loaded ? `ok:${r.loaded}:${r.added}` : `err:${r.problems.join(" ") || "Nothing could be read from the file."}`;
    } catch (e) {
      msg = `err:The file could not be read (${e instanceof Error ? e.message : "unknown error"}).`;
    }
  }
  redirect(`/sites?mode=rwd&upload=${encodeURIComponent(msg)}`);
}
