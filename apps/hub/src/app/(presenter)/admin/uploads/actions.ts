"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { recordUpload, uploadKinds, UploadError } from "@/lib/admin-uploads";
import { requireAdmin } from "@/lib/session";

const back = (kind: string, q: string) => `/admin/uploads?kind=${encodeURIComponent(kind)}&${q}#${kind}`;

/** Admins: one action for every kind of file on Admin uploads. The file is read, imported and not kept. */
export async function uploadFile(f: FormData) {
  const admin = await requireAdmin();
  const id = typeof f.get("kind") === "string" ? (f.get("kind") as string) : "";
  const kind = uploadKinds().find((k) => k.id === id);
  if (!kind) redirect(`/admin/uploads?error=${encodeURIComponent("Unknown kind of file.")}`);
  const file = f.get("file");
  const fail = (m: string) => redirect(back(kind.id, `error=${encodeURIComponent(m)}`));
  if (!(file instanceof File) || !file.size) fail("Choose the file first.");
  const upload = file as File;
  if (upload.size > kind.maxBytes) fail(`That file is over ${Math.round(kind.maxBytes / 1024 / 1024)} MB.`);
  if (!kind.accept.some((ext) => upload.name.toLowerCase().endsWith(ext))) fail(`This box takes ${kind.accept.join(", ")} files; ${upload.name} is not one.`);
  let message: string;
  try {
    const r = await kind.run(upload, admin.username);
    message = r.message;
    await recordUpload(kind.id, { at: new Date().toISOString(), by: admin.username, file: upload.name, summary: r.summary });
  } catch (e) {
    if (e instanceof UploadError) fail(e.message);
    console.error(`admin upload ${kind.id} failed:`, e instanceof Error ? e.message : e);
    fail(`The file could not be read (${e instanceof Error ? e.message : "unknown error"}). Check it is the right file and upload it again.`);
  }
  revalidatePath("/admin/uploads");
  revalidatePath("/partners");
  revalidatePath("/sites");
  revalidatePath("/feasibility", "layout");
  redirect(back(kind.id, `msg=${encodeURIComponent(message!)}`));
}
