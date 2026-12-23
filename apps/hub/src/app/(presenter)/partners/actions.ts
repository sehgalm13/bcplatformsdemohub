"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { NETWORK_FILE_MAX, importNetworkList, importNetworkMembers } from "@/lib/partner-network";
import { MembersImportError, membersMessage } from "@/lib/partner-match-model";
import { PartnerImportError, importMessage, isPartnerList } from "@/lib/partner-import-model";
import { requireAdmin } from "@/lib/session";

const to = (q: string) => `/partners?${q}#uploads`;
const msg = (m: string) => `msg=${encodeURIComponent(m)}`;
const err = (m: string) => `error=${encodeURIComponent(m)}`;
const str = (f: FormData, k: string) => (typeof f.get(k) === "string" ? (f.get(k) as string).trim() : "");

/** Admins: update one of BC Platforms' partner lists (direct data partners, data networks) from its export of the Unify data partner app. */
export async function uploadPartnerList(f: FormData) {
  const admin = await requireAdmin();
  const list = str(f, "list");
  if (!isPartnerList(list)) redirect(to(err("Choose which list the file is: direct data partners or data networks.")));
  const file = f.get("file");
  if (!(file instanceof File) || !file.size) redirect(to(err("Choose the exported file first (.csv or .xlsx).")));
  if (file.size > NETWORK_FILE_MAX) redirect(to(err("That file is over 5 MB: export the partner list only.")));
  let text: string;
  try {
    const { meta, imp } = await importNetworkList(list, file.name, Buffer.from(await file.arrayBuffer()), admin.username);
    text = importMessage(meta, imp);
  } catch (e) {
    if (e instanceof PartnerImportError) redirect(to(err(e.message)));
    console.error("partner list import failed", e instanceof Error ? e.message : e);
    redirect(to(err("The file could not be read. Export it again as .csv or .xlsx and upload it.")));
  }
  revalidatePath("/partners");
  revalidatePath("/feasibility", "layout");
  redirect(to(msg(text)));
}

/** Admins: the data networks' member hospitals, a file the team builds from each network's public pages. Replaces the previous copy. */
export async function uploadNetworkMembers(f: FormData) {
  const admin = await requireAdmin();
  const file = f.get("file");
  if (!(file instanceof File) || !file.size) redirect(to(err("Choose the members file first (.csv or .xlsx).")));
  if (file.size > NETWORK_FILE_MAX) redirect(to(err("That file is over 5 MB.")));
  let text: string;
  try {
    text = membersMessage(await importNetworkMembers(file.name, Buffer.from(await file.arrayBuffer()), admin.username));
  } catch (e) {
    if (e instanceof MembersImportError) redirect(to(err(e.message)));
    console.error("network members import failed", e instanceof Error ? e.message : e);
    redirect(to(err("The file could not be read. Save it again as .csv or .xlsx and upload it.")));
  }
  revalidatePath("/partners");
  revalidatePath("/feasibility", "layout");
  redirect(to(msg(text)));
}
