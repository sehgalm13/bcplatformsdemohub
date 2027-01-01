import "server-only";
import { db } from "./db";
import { readJsonGz, writeJsonGz } from "./snapshot-io";
import { forgetOverviews } from "./shared";
import { importEmaExport } from "./ema-rwd";
import { importEmaStudies } from "./ema-studies";
import { DETAILED_INDEX, importDetailedPatients } from "./detailed-patients";
import { DetailedImportError } from "./detailed-patients-model";
import { RAW_PACK_ENDING, RawFilesError } from "./raw-pack";
import { importRawFiles, RAW_INDEX, rawOutdated } from "./raw-patients";
import { importNetworkList, importNetworkMembers, NETWORK_FILE_MAX } from "./partner-network";
import { importMessage, PARTNER_NETWORK_URL, PartnerImportError } from "./partner-import-model";
import { MembersImportError, membersMessage } from "./partner-match-model";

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
  /** A folder, read and packed in the browser (`RawFolderUpload`) instead of one file. */
  folder?: boolean;
  maxBytes: number;
  /** Where the copy is kept, for the status of files uploaded before the upload log existed. */
  snapshot: string;
  unit: string;
  /** Imports the file: the message for the admin and a short summary for the status line. */
  run: (file: File, by: string) => Promise<{ message: string; summary: string }>;
}

export class UploadError extends Error {}

const MB = 1024 * 1024;

function partnerList(list: "direct" | "network"): UploadKind {
  return {
    id: list === "direct" ? "partners-direct" : "partners-network",
    group: "Data partners",
    title: list === "direct" ? "Direct data partners" : "Data networks",
    used: { text: "Data partners page; feasibility studies (partner picker, partner marks); Site Intelligence partner marks", href: "/partners" },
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
      used: { text: "Data partners page; partner marks in Site Intelligence and its feasibility studies", href: "/partners" },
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
        forgetOverviews();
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
        forgetOverviews();
        if (!r.loaded) throw new UploadError(r.problems.join(" ") || "Nothing could be read from the file.");
        return { message: `Loaded ${r.loaded} studies from ${file.name} (${r.added} not in the previous upload). It replaces the previous copy; institutions are matched to ROR in the background.`, summary: `${r.loaded} studies` };
      },
    },
    {
      id: "detailed-patients",
      group: "Demo data",
      title: "Synthetic patients (Synthea, OMOP)",
      used: { text: "Detailed patients; BC Unify, patient summary and the other EHDS categories", href: "/data/patients" },
      steps: ["Generate patients with Synthea and convert them to OMOP with ETL-Synthea on your computer.", "In pgAdmin, open export-patients.sql on that database, run it (F5) and save the result (F8).", "Upload that file here."],
      links: [],
      reads: "Only patients made with Synthea: never real ones. The query leaves out names, addresses, identifiers, exact birthdays, race, insurance, costs and social findings; a file with text that looks like any of them is refused. Each upload replaces the previous patients, and only once the whole file has been checked.",
      accept: [".csv"],
      maxBytes: 20 * MB,
      snapshot: DETAILED_INDEX,
      unit: "patients",
      run: async (file) => {
        try {
          const r = await importDetailedPatients(file.name, await file.text());
          return { message: `Loaded ${r.patients} synthetic patients with ${r.records.toLocaleString("en-GB")} records from ${file.name}; ${r.diseases} diseases can be picked. They replace the previous upload.${r.unlisted.length ? ` ${r.unlisted.length === 1 ? "One diagnosis is" : `${r.unlisted.length} diagnoses are`} new to the hub's disease list and ${r.unlisted.length === 1 ? "has" : "have"} no ICD-10 category yet: ${r.unlisted.slice(0, 12).join(", ")}${r.unlisted.length > 12 ? " and others" : ""}. Ask for ${r.unlisted.length === 1 ? "it" : "them"} to be added.` : ""}`, summary: `${r.patients} patients, ${r.diseases} diseases` };
        } catch (e) {
          if (e instanceof DetailedImportError) throw new UploadError(e.message);
          throw e;
        }
      },
    },
    {
      id: "raw-patients",
      group: "Demo data",
      title: "Raw files of the same patients (Synthea, before OMOP)",
      used: { text: "BC Unify: from the real raw files to OMOP", href: "/unify" },
      steps: ["Upload the OMOP patients first (the box before this one).", "Find the folder “csv” in Synthea's output folder, from the same run.", "Choose that folder, or a zip of it. Its size does not matter."],
      links: [],
      reads:
        "The folder is read on your computer, and only part of it is sent: visits, diagnoses, medicines, results, procedures, vaccinations, allergies, care plans, devices, supplies and imaging, and of each patient the sex, year of birth and date of death. Names, addresses, birthdays, identifiers and social answers are dropped before anything is sent; billing, insurance, doctors and hospitals are not opened. The hub then finds every OMOP patient in the files and refuses files of another run.",
      accept: [RAW_PACK_ENDING],
      folder: true,
      maxBytes: 20 * MB,
      snapshot: RAW_INDEX,
      unit: "patients",
      run: async (file) => {
        try {
          const r = await importRawFiles(Buffer.from(await file.arrayBuffer()));
          return {
            message: `Loaded ${r.records.toLocaleString("en-GB")} raw records of ${r.patients} patients. Every patient was found in OMOP, and ${r.unexplained ? `${r.unexplained.toLocaleString("en-GB")} OMOP records have no raw record` : "every OMOP record has its raw record"}.`,
            summary: `${r.patients} patients, ${r.records.toLocaleString("en-GB")} raw records`,
          };
        } catch (e) {
          if (e instanceof RawFilesError) throw new UploadError(e.message);
          throw e;
        }
      },
    },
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
  /** Uploaded, but no longer used, and why. */
  outdated?: string;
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
  if (out["raw-patients"] && (await rawOutdated())) out["raw-patients"].outdated = "The OMOP patients were replaced after this upload: choose the raw folder of the new patients.";
  return out;
}
