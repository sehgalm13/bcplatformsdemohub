import "server-only";
import { db } from "./db";
import { readJsonGz, writeJsonGz } from "./snapshot-io";
import { importEmaExport } from "./ema-rwd";
import { importEmaStudies } from "./ema-studies";
import { importNetworkList, importNetworkMembers, NETWORK_FILE_MAX } from "./partner-network";
import { importMessage, PARTNER_NETWORK_URL, PartnerImportError } from "./partner-import-model";
import { MembersImportError, membersMessage } from "./partner-match-model";
import { importOecdTable, OecdImportError } from "./oecd-copy";
import { oecdDownloadUrl, type OecdFlow } from "./epi-model";
import { epiConditions, OECD_TABLES } from "./epi";

/**
 * Admin uploads (`/admin/uploads`): every file the hub is given by hand, in one place. Each kind says where its file
 * comes from, what reads it, and how it is imported; the page and its one action (`uploadFile`) read this list, so a
 * new kind of file is one more entry here. Files are never kept: each import keeps what the hub reads from it.
 */

export const EMA_SOURCES_EXPORT_URL = "https://catalogues.ema.europa.eu/search?f%5B0%5D=content_type%3Adarwin_data_source&f%5B1%5D=data_source_domain%3Ahuman&clean_compare=1";
export const EMA_STUDIES_EXPORT_URL = "https://catalogues.ema.europa.eu/search?f%5B0%5D=content_type%3Adarwin_study";

export interface UploadLink {
  label: string;
  url: string;
}

export interface UploadKind {
  id: string;
  group: string;
  title: string;
  /** Where the hub uses it, with a link. */
  used: { text: string; href: string };
  /** How to get the file, in steps; links open in the admin's own browser (the hub never calls them). */
  steps: string[];
  links: UploadLink[];
  /** What is read from the file and what never is. */
  reads: string;
  accept: string[];
  maxBytes: number;
  /** Where the copy is kept, for the status of files uploaded before the upload log existed. */
  snapshot: string;
  unit: string;
  /** Imports the file: the message for the admin and a short summary for the status line. */
  run: (file: File, by: string) => Promise<{ message: string; summary: string }>;
}

export class UploadError extends Error {}

const MB = 1024 * 1024;

function oecdKind(flow: OecdFlow): UploadKind {
  const field = flow === "DF_COM" ? "cause" : "cancer_site";
  const codes = epiConditions().flatMap((c) => (c.oecd?.[field] ? [c.oecd[field] as string] : []));
  const table = OECD_TABLES[flow];
  return {
    id: `oecd-${flow}`,
    group: "Site Intelligence: disease epidemiology",
    title: `OECD ${table.short.toLowerCase()}`,
    used: { text: "Disease epidemiology, the OECD Health Statistics card", href: "/sites?mode=epi" },
    steps: [
      "Click the download link: your browser saves a CSV file from OECD (every country, the conditions in the hub's mapping).",
      "Upload that file here.",
      "Do it again when OECD publishes new figures (about once a year).",
    ],
    links: [
      { label: `Download the ${table.short.toLowerCase()} file (CSV)`, url: oecdDownloadUrl(flow, codes, new Date().getUTCFullYear() - 12) },
      { label: "The table on OECD's Data Explorer", url: table.url },
    ],
    reads: `Country, year, cause${flow === "DF_C" ? " or cancer site" : ""}, sex and the figures the card shows (${flow === "DF_COM" ? "deaths, age-standardised and crude death rates" : "new cancer cases per 100 000"}). Each upload replaces the previous copy of this table.`,
    accept: [".csv"],
    maxBytes: 20 * MB,
    snapshot: `oecd-${flow}`,
    unit: "figures",
    run: async (file, by) => {
      try {
        const r = await importOecdTable(file.name, await file.text(), by);
        if (r.flow !== flow) throw new UploadError(`That file is the ${OECD_TABLES[r.flow].short.toLowerCase()} table: upload it in its own box.`);
        const cover = `${r.rows} figures, ${r.countries} countries, ${r.first} to ${r.last}`;
        return { message: `${table.short} loaded from ${file.name}: ${cover}. It replaces the previous copy.`, summary: cover };
      } catch (e) {
        if (e instanceof OecdImportError) throw new UploadError(e.message);
        throw e;
      }
    },
  };
}

function partnerList(list: "direct" | "network"): UploadKind {
  return {
    id: list === "direct" ? "partners-direct" : "partners-network",
    group: "Data partners",
    title: list === "direct" ? "Direct data partners" : "Data networks",
    used: { text: "Data partners page; Feasibility (partner picker, partner marks); Site Intelligence partner marks", href: "/partners" },
    steps: [`Open the Unify data partner app (BC Platforms sign-in) and export the ${list === "direct" ? "direct data partners" : "data networks"} list as CSV or Excel.`, "Upload that file here."],
    links: [{ label: "Unify data partner app", url: PARTNER_NETWORK_URL }],
    reads:
      "Columns found by name: name, country, setting, data model, data period, refresh, access route. Columns about people (contacts, emails, phones, owners) and cells with an email or phone number are never read. Names are matched: new ones added, known ones updated, none deleted.",
    accept: [".csv", ".tsv", ".txt", ".xlsx"],
    maxBytes: NETWORK_FILE_MAX,
    snapshot: `partner-list-${list}`,
    unit: list === "direct" ? "partners" : "networks",
    run: async (file, by) => {
      try {
        const { meta, imp } = await importNetworkList(list, file.name, Buffer.from(await file.arrayBuffer()), by);
        return { message: importMessage(meta, imp), summary: `${meta.partners} ${list === "direct" ? "partners" : "networks"}` };
      } catch (e) {
        if (e instanceof PartnerImportError) throw new UploadError(e.message);
        throw e;
      }
    },
  };
}

/** Every kind of file, in the order the page shows them. */
export function uploadKinds(): UploadKind[] {
  return [
    partnerList("direct"),
    partnerList("network"),
    {
      id: "partners-members",
      group: "Data partners",
      title: "Network members",
      used: { text: "Data partners page; partner marks in Feasibility and Site Intelligence", href: "/partners" },
      steps: ["Build the file from each network's own public pages (columns Network, Member, Town, Country, Kind, Source page, Read on).", "Upload it here."],
      links: [],
      reads: "The columns above, found by name. Emails and phone numbers are left out, and a row whose member cell holds one is dropped. Each upload replaces the previous copy.",
      accept: [".csv", ".tsv", ".txt", ".xlsx"],
      maxBytes: NETWORK_FILE_MAX,
      snapshot: "partner-network-members",
      unit: "members",
      run: async (file, by) => {
        try {
          const m = await importNetworkMembers(file.name, Buffer.from(await file.arrayBuffer()), by);
          return { message: membersMessage(m), summary: `${m.members - m.unnamed} members of ${m.networks.length} networks` };
        } catch (e) {
          if (e instanceof MembersImportError) throw new UploadError(e.message);
          throw e;
        }
      },
    },
    {
      id: "ema-sources",
      group: "Site Intelligence: real-world data",
      title: "HMA-EMA catalogue: data sources",
      used: { text: "Real-world data sources: HMA-EMA catalogue, claims tab and All sources overview", href: "/sites?mode=rwd" },
      steps: ["Open the catalogue's human data sources.", 'Click "Export Results": your browser saves an .xlsx file.', "Upload that file here."],
      links: [{ label: "HMA-EMA catalogue: human data sources", url: EMA_SOURCES_EXPORT_URL }],
      reads: "Only the fields the tool shows; the contact name and email columns are never read; veterinary sources are left out. Each upload replaces the previous copy; data holders are matched to ROR in the background.",
      accept: [".xlsx"],
      maxBytes: 20 * MB,
      snapshot: "ema-rwd",
      unit: "data sources",
      run: async (file) => {
        const r = await importEmaExport(Buffer.from(await file.arrayBuffer()));
        if (!r.loaded) throw new UploadError(r.problems.join(" ") || "Nothing could be read from the file.");
        return { message: `Loaded ${r.loaded} human data sources from ${file.name} (${r.added} not in the previous upload). It replaces the previous copy; data holders are matched to ROR in the background.`, summary: `${r.loaded} data sources` };
      },
    },
    {
      id: "ema-studies",
      group: "Site Intelligence: real-world data",
      title: "HMA-EMA catalogue: studies",
      used: { text: "Real-world data sources: HMA-EMA catalogue, Studies view, and the All sources overview", href: "/sites?mode=rwd&view=studies" },
      steps: ["Open the catalogue's studies.", 'Click "Export Results": your browser saves a .csv file.', "Upload that file here."],
      links: [{ label: "HMA-EMA catalogue: studies", url: EMA_STUDIES_EXPORT_URL }],
      reads: "Only the study fields the tool shows; the main and alternate contacts are never read, and free-text fields keep organisations only. Each upload replaces the previous copy; institutions are matched to ROR in the background.",
      accept: [".csv"],
      maxBytes: 20 * MB,
      snapshot: "ema-studies",
      unit: "studies",
      run: async (file) => {
        const r = await importEmaStudies(await file.text());
        if (!r.loaded) throw new UploadError(r.problems.join(" ") || "Nothing could be read from the file.");
        return { message: `Loaded ${r.loaded} studies from ${file.name} (${r.added} not in the previous upload). It replaces the previous copy; institutions are matched to ROR in the background.`, summary: `${r.loaded} studies` };
      },
    },
    oecdKind("DF_COM"),
    oecdKind("DF_C"),
  ];
}

// ---------- the upload log: who uploaded what, when ----------

export interface UploadRecord {
  at: string;
  by: string;
  file: string;
  summary: string;
}

const LOG = "admin-upload-log";

async function readLog(): Promise<Record<string, UploadRecord>> {
  const row = await db.registrySnapshot.findUnique({ where: { source: LOG } });
  return row ? await readJsonGz<Record<string, UploadRecord>>(row.data) : {};
}

export async function recordUpload(kind: string, rec: UploadRecord): Promise<void> {
  const log = { ...(await readLog()), [kind]: rec };
  const data = await writeJsonGz(log);
  const at = new Date();
  const records = Object.keys(log).length;
  await db.registrySnapshot.upsert({ where: { source: LOG }, create: { source: LOG, fetchedAt: at, records, data }, update: { fetchedAt: at, records, data } });
}

export interface UploadStatus {
  at: string;
  by?: string;
  file?: string;
  summary: string;
}

/** The last upload of every kind: from the log, else (files uploaded before it existed) from the stored copy's date and size. */
export async function uploadStatuses(kinds: UploadKind[]): Promise<Record<string, UploadStatus | null>> {
  const [log, snaps] = await Promise.all([readLog(), db.registrySnapshot.findMany({ where: { source: { in: kinds.map((k) => k.snapshot) } }, select: { source: true, fetchedAt: true, records: true } })]);
  const out: Record<string, UploadStatus | null> = {};
  for (const k of kinds) {
    const l = log[k.id];
    const s = snaps.find((x) => x.source === k.snapshot);
    out[k.id] = l ? { at: l.at, by: l.by, file: l.file, summary: l.summary } : s ? { at: s.fetchedAt.toISOString(), summary: `${s.records} ${k.unit}` } : null;
  }
  return out;
}
