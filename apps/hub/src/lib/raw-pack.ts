/**
 * Synthea's raw CSV files, made ready for the hub in the admin's own browser: only the files and columns the BC Unify
 * walkthrough uses are read, names, addresses, identifiers and social answers are dropped, and what is left is packed by
 * patient. Pure (no DOM, no Node), so the server and the tests use the same code. Never for real patients.
 */

export const RAW_FORMAT = "demo-hub-raw-1";
export const RAW_FILES = ["encounters", "conditions", "medications", "observations", "procedures", "immunizations", "allergies", "careplans", "devices", "supplies", "imaging_studies"] as const;
export type RawFile = (typeof RAW_FILES)[number];

/**
 * What is kept of each file, in the file's own order and names. Never read: names, addresses, birthdays, identifiers, costs,
 * insurers, doctors, organisations and the serial numbers of devices. VISIT stands for ENCOUNTER: the visit's place in this
 * patient's list instead of its identifier. IMAGES counts the pictures of an imaging study, which has one line each.
 */
export const RAW_COLUMNS: Record<RawFile, readonly string[]> = {
  encounters: ["START", "STOP", "ENCOUNTERCLASS", "CODE", "DESCRIPTION", "REASONCODE", "REASONDESCRIPTION"],
  conditions: ["START", "STOP", "VISIT", "SYSTEM", "CODE", "DESCRIPTION"],
  medications: ["START", "STOP", "VISIT", "CODE", "DESCRIPTION", "DISPENSES", "REASONCODE", "REASONDESCRIPTION"],
  observations: ["DATE", "VISIT", "CATEGORY", "CODE", "DESCRIPTION", "VALUE", "UNITS", "TYPE"],
  procedures: ["START", "STOP", "VISIT", "SYSTEM", "CODE", "DESCRIPTION", "REASONCODE", "REASONDESCRIPTION"],
  immunizations: ["DATE", "VISIT", "CODE", "DESCRIPTION"],
  allergies: ["START", "STOP", "VISIT", "CODE", "SYSTEM", "DESCRIPTION", "TYPE", "CATEGORY", "REACTION1", "DESCRIPTION1", "SEVERITY1", "REACTION2", "DESCRIPTION2", "SEVERITY2"],
  careplans: ["START", "STOP", "VISIT", "CODE", "DESCRIPTION", "REASONCODE", "REASONDESCRIPTION"],
  devices: ["START", "STOP", "VISIT", "CODE", "DESCRIPTION"],
  supplies: ["DATE", "VISIT", "CODE", "DESCRIPTION", "QUANTITY"],
  imaging_studies: ["DATE", "VISIT", "BODYSITE_CODE", "BODYSITE_DESCRIPTION", "MODALITY_CODE", "MODALITY_DESCRIPTION", "PROCEDURE_CODE", "IMAGES"],
};
/** Columns a file cannot do without; the others differ between Synthea's versions and may be empty. */
const NEEDED: Record<RawFile, readonly string[]> = {
  encounters: ["Id", "START", "PATIENT", "ENCOUNTERCLASS", "CODE", "DESCRIPTION"],
  conditions: ["START", "PATIENT", "ENCOUNTER", "CODE", "DESCRIPTION"],
  medications: ["START", "PATIENT", "ENCOUNTER", "CODE", "DESCRIPTION"],
  observations: ["DATE", "PATIENT", "ENCOUNTER", "CODE", "DESCRIPTION", "VALUE", "UNITS", "TYPE"],
  procedures: ["PATIENT", "ENCOUNTER", "CODE", "DESCRIPTION"],
  immunizations: ["DATE", "PATIENT", "ENCOUNTER", "CODE", "DESCRIPTION"],
  allergies: ["START", "PATIENT", "ENCOUNTER", "CODE", "DESCRIPTION"],
  careplans: ["START", "PATIENT", "ENCOUNTER", "CODE", "DESCRIPTION"],
  devices: ["START", "PATIENT", "ENCOUNTER", "CODE", "DESCRIPTION"],
  supplies: ["DATE", "PATIENT", "ENCOUNTER", "CODE", "DESCRIPTION"],
  imaging_studies: ["Id", "DATE", "PATIENT", "ENCOUNTER", "MODALITY_CODE"],
};
const PATIENT_NEEDED = ["Id", "BIRTHDATE", "DEATHDATE", "GENDER"];

/**
 * Nothing social is taken; a word such as "stress" in "stress test" is medical. The same words as in export-patients.sql (a
 * test compares the two), so that both uploads leave out the same records.
 */
const SOCIAL_WORDS =
  "social|violence|abused?|misuses?|substance use|drug use|alcohol use|alcohol drinking|homeless\\w*|housing|prison|jail|refugee|\\w*employ\\w*|labor force|\\w*education|educated|criminal\\w*|risk activity|veteran|armed forces|military|migrant|farm work|income|stress|partner|insurance|language|race|hispanic|ethnic\\w*|address|transport\\w*|unable to get|emotionally safe|living or staying|see or talk to people|PRAPARE|HARK|DAST-10|AUDIT-C|medication review due|QALY|DALY|QOLS";
export const SOCIAL_SQL = `\\m(${SOCIAL_WORDS})\\M`;
const SOCIAL = new RegExp(`\\b(?:${SOCIAL_WORDS})\\b`, "i");
/** "Opioid abuse" is a diagnosis: OMOP calls it "Harmful pattern of use of opioid", so the query keeps it. */
const MEDICAL = /stress test|abuse-deterrent|opioid abuse/i;
export const isSocial = (text: string) => SOCIAL.test(text) && !MEDICAL.test(text);

export type RawRow = (string | number)[];
/** One patient as sent: no name, no identifier, the year of birth only. */
export interface RawPatient {
  sex: "F" | "M";
  born: number;
  died: string | null;
  rows: Record<RawFile, RawRow[]>;
  /** Records left out on purpose, by file: counted, never sent. */
  left: Partial<Record<RawFile, number>>;
}
export interface RawHead {
  format: typeof RAW_FORMAT;
  patients: number;
  /** Lines read of each file, the left out ones included (imaging: lines, not studies). */
  read: Record<RawFile, number>;
  /** Columns the files have that say in which system a code is, so that the walkthrough can say where it is missing. */
  systems: Partial<Record<RawFile, boolean>>;
}

export class RawFilesError extends Error {}

/** Splits a CSV that arrives in pieces into rows. Quoted cells may hold commas, quotes and line breaks. */
export class CsvStream {
  private rest = "";
  /** The first line decides how many cells a row has. */
  push(piece: string, row: (cells: string[]) => void) {
    const text = this.rest + piece;
    let from = 0;
    for (let at = text.indexOf("\n"); at >= 0; at = text.indexOf("\n", at + 1)) {
      const line = text.slice(from, at);
      if (line.includes('"') && (line.split('"').length - 1) % 2) continue; // a line break inside quotes
      from = at + 1;
      this.line(line, row);
    }
    this.rest = text.slice(from);
  }
  end(row: (cells: string[]) => void) {
    if (this.rest.trim()) this.line(this.rest, row);
    this.rest = "";
  }
  private line(raw: string, row: (cells: string[]) => void) {
    const line = raw.endsWith("\r") ? raw.slice(0, -1) : raw;
    if (!line) return;
    if (!line.includes('"')) return row(line.split(","));
    const cells: string[] = [];
    let cell = "";
    let quoted = false;
    for (let i = 0; i < line.length; i++) {
      const c = line[i];
      if (quoted) {
        if (c === '"' && line[i + 1] === '"') cell += line[++i];
        else if (c === '"') quoted = false;
        else cell += c;
      } else if (c === '"') quoted = true;
      else if (c === ",") {
        cells.push(cell);
        cell = "";
      } else cell += c;
    }
    cells.push(cell);
    row(cells);
  }
}

/** The file a path stands for ("output/csv/conditions.csv"), or null for one that is not needed. */
export function rawFileOf(path: string): RawFile | "patients" | null {
  if (/(^|\/)(__MACOSX|\.)/.test(path)) return null;
  const name = /([^/\\]+)\.csv$/i.exec(path)?.[1].toLowerCase();
  return name === "patients" || RAW_FILES.includes(name as RawFile) ? (name as RawFile | "patients") : null;
}

const emptyRows = () => Object.fromEntries(RAW_FILES.map((f) => [f, [] as RawRow[]])) as Record<RawFile, RawRow[]>;
const clean = (s: string | undefined) => (s ?? "").replace(/[\u0000-\u001f]+/g, " ").trim();
const dayOf = (s: string) => /^\d{4}-\d{2}-\d{2}/.exec(s)?.[0] ?? null;

/** Collects the files, in any order except that patients and encounters come first (`ORDER`), and gives the patients out. */
export const RAW_ORDER: readonly (RawFile | "patients")[] = ["patients", ...RAW_FILES];
export class RawPacker {
  private patients = new Map<string, RawPatient>();
  private visits = new Map<string, number>();
  private studies = new Map<string, RawRow>();
  private seen = new Set<string>();
  readonly head: RawHead = { format: RAW_FORMAT, patients: 0, read: Object.fromEntries(RAW_FILES.map((f) => [f, 0])) as Record<RawFile, number>, systems: {} };

  /** A reader for one file: call `push` with its text and `end` at the end. */
  file(name: RawFile | "patients") {
    const csv = new CsvStream();
    let head: Map<string, number> | null = null;
    const need = name === "patients" ? PATIENT_NEEDED : NEEDED[name];
    const row = (cells: string[]) => {
      if (!head) {
        head = new Map(cells.map((c, i) => [clean(c.replace(/^\uFEFF/, "")).toUpperCase(), i]));
        const missing = need.filter((c) => !head!.has(c.toUpperCase()));
        if (name === "procedures" && !head.has("START") && !head.has("DATE")) missing.push("START");
        if (missing.length) throw new RawFilesError(`${name}.csv is not Synthea's file: it has no column ${missing.join(", ")}.`);
        if (name !== "patients" && name !== "imaging_studies" && name !== "supplies") this.head.systems[name] = head.has("SYSTEM");
        return;
      }
      const h = head;
      const get = (c: string) => clean(cells[h.get(c) ?? -1]);
      if (cells.length !== h.size) throw new RawFilesError(`${name}.csv has a line with ${cells.length} cells instead of ${h.size}. The file may be damaged or cut off.`);
      if (name === "patients") this.patient(get);
      else this.record(name, get);
    };
    return {
      push: (piece: string) => csv.push(piece, row),
      end: () => {
        csv.end(row);
        if (!head) throw new RawFilesError(`${name}.csv is empty.`);
        this.seen.add(name);
      },
    };
  }

  private patient(get: (c: string) => string) {
    const born = Number(get("BIRTHDATE").slice(0, 4));
    const sex = get("GENDER");
    if ((sex !== "F" && sex !== "M") || !(born > 1850 && born < 2200)) throw new RawFilesError("patients.csv has somebody without a sex or a date of birth.");
    this.patients.set(get("ID"), { sex, born, died: dayOf(get("DEATHDATE")), rows: emptyRows(), left: {} });
  }

  private record(name: RawFile, get: (c: string) => string) {
    const p = this.patients.get(get("PATIENT"));
    if (!p) throw new RawFilesError(`${name}.csv has records of somebody who is not in patients.csv. All files must come from the same run.`);
    this.head.read[name]++;
    if (name === "encounters") {
      this.visits.set(get("ID"), p.rows.encounters.length);
      const reason = get("REASONDESCRIPTION");
      const social = isSocial(get("DESCRIPTION"));
      p.rows.encounters.push(trim([get("START"), get("STOP"), get("ENCOUNTERCLASS"), social ? "" : get("CODE"), social ? "" : get("DESCRIPTION"), isSocial(reason) ? "" : get("REASONCODE"), isSocial(reason) ? "" : reason]));
      return;
    }
    if (name === "imaging_studies") {
      const id = get("ID");
      const had = this.studies.get(id);
      if (had) had[7] = Number(had[7]) + 1;
      else {
        const r: RawRow = [get("DATE"), this.visit(get), get("BODYSITE_CODE"), get("BODYSITE_DESCRIPTION"), get("MODALITY_CODE"), get("MODALITY_DESCRIPTION"), get("PROCEDURE_CODE"), 1];
        this.studies.set(id, r);
        p.rows.imaging_studies.push(r);
      }
      return;
    }
    if (isSocial(`${get("DESCRIPTION")} ${get("CODE")}`)) {
      p.left[name] = (p.left[name] ?? 0) + 1;
      return;
    }
    const reason = isSocial(get("REASONDESCRIPTION"));
    p.rows[name].push(
      trim(
        RAW_COLUMNS[name].map((c) => {
          if (c === "VISIT") return this.visit(get);
          if (c === "START") return get("START") || get("DATE"); // older versions
          if (reason && c.startsWith("REASON")) return "";
          return get(c);
        }),
      ),
    );
  }
  private visit(get: (c: string) => string): number | "" {
    return this.visits.get(get("ENCOUNTER")) ?? "";
  }

  /** The files that are still missing. */
  missing() {
    return RAW_ORDER.filter((f) => !this.seen.has(f));
  }

  /** The packed text: a first line about the files, then one line per patient. */
  *lines(): Generator<string> {
    const missing = this.missing();
    if (missing.length) throw new RawFilesError(`Missing: ${missing.map((m) => `${m}.csv`).join(", ")}. Choose the whole csv folder that Synthea wrote.`);
    if (!this.patients.size) throw new RawFilesError("There are no patients in patients.csv.");
    this.head.patients = this.patients.size;
    yield `${JSON.stringify(this.head)}\n`;
    for (const p of this.patients.values()) yield `${JSON.stringify(p)}\n`;
  }
}

/** Empty cells at the end of a row are not sent. */
function trim(r: RawRow): RawRow {
  let n = r.length;
  while (n && r[n - 1] === "") n--;
  return n === r.length ? r : r.slice(0, n);
}

/** A cell of a packed row by its column. */
export const cell = (file: RawFile, r: RawRow, column: string): string => String(r[RAW_COLUMNS[file].indexOf(column)] ?? "");
export const visitOf = (file: RawFile, r: RawRow): number | null => {
  const v = r[RAW_COLUMNS[file].indexOf("VISIT")];
  return typeof v === "number" ? v : null;
};
/** When it happened, as written: with or without a time. */
export const rawWhen = (file: RawFile, r: RawRow): string => cell(file, r, RAW_COLUMNS[file].includes("START") ? "START" : "DATE");

/** A gzipped file of packed patients is called this. */
export const RAW_PACK_ENDING = ".synthea-raw.gz";
