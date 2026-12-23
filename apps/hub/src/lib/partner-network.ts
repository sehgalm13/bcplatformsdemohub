import "server-only";
import { db } from "./db";
import { PARTNER_LISTS, PartnerImportError, importPartners, parseDelimited, type NetworkMeta, type PartnerImport, type PartnerList } from "./partner-import-model";
import { readXlsx } from "./xlsx-lite";
import { MembersImportError, buildPartnerIndex, importMembers, type MembersMeta, type NetworkMember, type PartnerIndex } from "./partner-match-model";
import type { DirectoryPartner } from "./partner-directory-model";

const sourceOf = (list: PartnerList) => `partner-list-${list}`;
export const NETWORK_FILE_MAX = 5 * 1024 * 1024;

/** Rows of the uploaded export: the first sheet of an .xlsx that has a partner name column, or a CSV / TSV text. */
function rowsOf(file: string, buf: Buffer): string[][][] {
  if (/\.xlsx$/i.test(file)) return [...readXlsx(buf).values()];
  if (/\.(csv|tsv|txt)$/i.test(file)) return [parseDelimited(buf.toString("utf8"))];
  throw new PartnerImportError("Upload the export as .csv or .xlsx.");
}

/**
 * Reads one list's export and updates the shared partner list. Partners are matched by name (case ignored).
 * Only this list's entries are touched: uploading one list never marks the other's as dropped.
 */
export async function importNetworkList(list: PartnerList, file: string, buf: Buffer, by: string): Promise<{ meta: NetworkMeta; imp: PartnerImport }> {
  let imp: PartnerImport | null = null;
  let firstError: unknown = null;
  for (const rows of rowsOf(file, buf)) {
    try {
      imp = importPartners(rows);
      break;
    } catch (e) {
      firstError ??= e;
    }
  }
  if (!imp) throw firstError instanceof PartnerImportError ? firstError : new PartnerImportError("The file could not be read.");
  const existing = await db.dataPartner.findMany({ select: { id: true, name: true, list: true } });
  const byName = new Map(existing.map((p) => [p.name.toLowerCase(), p]));
  const seen = new Set<string>();
  let added = 0;
  let updated = 0;
  let moved = 0;
  const writes: (() => Promise<unknown>)[] = [];
  for (const p of imp.partners) {
    const found = byName.get(p.name.toLowerCase());
    // Only facts the export gives overwrite what is stored; an empty cell keeps the stored value.
    const facts = Object.fromEntries(Object.entries(p).filter(([k, v]) => k !== "name" && v)) as Partial<typeof p>;
    if (found) {
      seen.add(found.id);
      updated++;
      if (found.list && found.list !== list) moved++;
      writes.push(() => db.dataPartner.update({ where: { id: found.id }, data: { ...facts, list } }));
    } else {
      added++;
      writes.push(() => db.dataPartner.create({ data: { ...facts, name: p.name, country: p.country || "not stated", list, createdBy: by } }));
    }
  }
  for (let i = 0; i < writes.length; i += 10) await Promise.all(writes.slice(i, i + 10).map((w) => w()));
  const left = existing.filter((p) => p.list === list && !seen.has(p.id));
  if (left.length) await db.dataPartner.updateMany({ where: { id: { in: left.map((p) => p.id) } }, data: { list: "" } });
  const meta: NetworkMeta = { list, moved, at: new Date().toISOString(), by, file: file.slice(0, 120), partners: imp.partners.length, added, updated, left: left.length, used: imp.used, personal: imp.personal, ignored: imp.ignored };
  const data = Buffer.from(JSON.stringify(meta));
  const source = sourceOf(list);
  await db.registrySnapshot.upsert({ where: { source }, update: { fetchedAt: new Date(), records: meta.partners, data }, create: { source, fetchedAt: new Date(), records: meta.partners, data } });
  return { meta, imp };
}

/** Each list's last upload, or null where it has not been uploaded. */
export async function networkMeta(): Promise<Record<PartnerList, NetworkMeta | null>> {
  const rows = await db.registrySnapshot.findMany({ where: { source: { in: PARTNER_LISTS.map(sourceOf) } } });
  const read = (list: PartnerList): NetworkMeta | null => {
    const s = rows.find((r) => r.source === sourceOf(list));
    if (!s) return null;
    try {
      return JSON.parse(Buffer.from(s.data).toString("utf8")) as NetworkMeta;
    } catch {
      return null;
    }
  };
  return { direct: read("direct"), network: read("network") };
}

// ---------- the data networks' members (a file the team builds from each network's public pages) ----------

const MEMBERS_SOURCE = "partner-network-members";

/** Reads the members file and replaces the stored copy. The file itself is not kept. */
export async function importNetworkMembers(file: string, buf: Buffer, by: string): Promise<MembersMeta> {
  let imp: ReturnType<typeof importMembers> | null = null;
  let firstError: unknown = null;
  const sheets = /\.xlsx$/i.test(file) ? [...readXlsx(buf).values()] : /\.(csv|tsv|txt)$/i.test(file) ? [parseDelimited(buf.toString("utf8"))] : null;
  if (!sheets) throw new MembersImportError("Upload the members file as .csv or .xlsx.");
  for (const rows of sheets) {
    try {
      imp = importMembers(rows);
      break;
    } catch (e) {
      firstError ??= e;
    }
  }
  if (!imp) throw firstError instanceof MembersImportError ? firstError : new MembersImportError("The file could not be read.");
  const meta: MembersMeta = {
    at: new Date().toISOString(),
    by,
    file: file.slice(0, 120),
    members: imp.members.length,
    networks: [...new Set(imp.members.map((m) => m.network))],
    unnamed: imp.unnamed,
    used: imp.used,
    ignored: imp.ignored,
  };
  const data = Buffer.from(JSON.stringify({ meta, members: imp.members }));
  await db.registrySnapshot.upsert({ where: { source: MEMBERS_SOURCE }, update: { fetchedAt: new Date(), records: meta.members, data }, create: { source: MEMBERS_SOURCE, fetchedAt: new Date(), records: meta.members, data } });
  return meta;
}

async function readMembers(): Promise<{ meta: MembersMeta; members: NetworkMember[] } | null> {
  const s = await db.registrySnapshot.findUnique({ where: { source: MEMBERS_SOURCE } });
  if (!s) return null;
  try {
    return JSON.parse(Buffer.from(s.data).toString("utf8")) as { meta: MembersMeta; members: NetworkMember[] };
  } catch {
    return null;
  }
}

export async function membersMeta(): Promise<MembersMeta | null> {
  return (await readMembers())?.meta ?? null;
}

/** The index the public search's marks are computed with: the two Unify lists and the members file. Null when none is uploaded. */
export async function loadPartnerIndex(): Promise<PartnerIndex | null> {
  const [partners, m] = await Promise.all([db.dataPartner.findMany({ where: { list: { in: ["direct", "network"] } }, select: { name: true, country: true, list: true } }), readMembers()]);
  if (!partners.length && !m?.members.length) return null;
  return buildPartnerIndex(
    partners.map((p) => ({ name: p.name, country: p.country, list: p.list as "direct" | "network" })),
    m?.members ?? [],
  );
}

/** Everything the Data partners page shows: both Unify lists, partners added by hand, the members file, and each upload's record. */
export async function loadDirectory(): Promise<{ partners: DirectoryPartner[]; members: NetworkMember[]; meta: Record<PartnerList, NetworkMeta | null>; membersMeta: MembersMeta | null }> {
  const [rows, m, meta] = await Promise.all([
    db.dataPartner.findMany({
      select: {
        id: true, name: true, country: true, setting: true, dataModel: true, dataPeriod: true, refresh: true, accessRoute: true, list: true,
        studies: { where: { study: { sample: false } }, select: { study: { select: { id: true, title: true } } } },
      },
    }),
    readMembers(),
    networkMeta(),
  ]);
  const partners: DirectoryPartner[] = rows
    // Hand-added partners that no real study asks (e.g. left by the sample) are not ours to list.
    .filter((r) => r.list || r.studies.length)
    .map(({ studies, ...r }) => ({ ...r, studies: studies.map((s) => s.study) }));
  return { partners, members: m?.members ?? [], meta, membersMeta: m?.meta ?? null };
}
