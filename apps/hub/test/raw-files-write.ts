/** Synthea's raw csv files for the invented patients of `detailed-export-write.ts`, with invented names and answers that must never be sent. */
import { deflateRawSync } from "node:zlib";
import { exportLines, type Line } from "./detailed-export-write";

const uuid = (kind: number, n: number) => `${String(kind).padStart(8, "0")}-0000-4000-8000-${String(n).padStart(12, "0")}`;
const day = (d: string) => `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}`;
const time = (d: string) => `${day(d)}T09:30:00Z`;
export const SECRETS = ["Abc604", "Defg12", "999-12-3456", "12 Example Street", "Exampletown", "S99900011", uuid(1, 1), "Full-time employment", "EX-SOCIAL-1"];

export function rawFiles(lines: Line[] = exportLines()): Record<string, string> {
  const concept = new Map(lines.filter((l) => l[0] === "concept").map((l) => [String(l[3]), { vocabulary: l[2], code: l[4].split("|")[1], name: l[4].split("|")[2] }]));
  const rows: Record<string, (string | number)[][]> = {
    patients: [["Id", "BIRTHDATE", "DEATHDATE", "SSN", "DRIVERS", "FIRST", "LAST", "GENDER", "ADDRESS", "CITY"]],
    encounters: [["Id", "START", "STOP", "PATIENT", "ORGANIZATION", "PROVIDER", "PAYER", "ENCOUNTERCLASS", "CODE", "DESCRIPTION", "BASE_ENCOUNTER_COST", "REASONCODE", "REASONDESCRIPTION"]],
    conditions: [["START", "STOP", "PATIENT", "ENCOUNTER", "SYSTEM", "CODE", "DESCRIPTION"]],
    medications: [["START", "STOP", "PATIENT", "PAYER", "ENCOUNTER", "CODE", "DESCRIPTION", "BASE_COST", "DISPENSES", "REASONCODE", "REASONDESCRIPTION"]],
    observations: [["DATE", "PATIENT", "ENCOUNTER", "CATEGORY", "CODE", "DESCRIPTION", "VALUE", "UNITS", "TYPE"]],
    procedures: [["START", "STOP", "PATIENT", "ENCOUNTER", "SYSTEM", "CODE", "DESCRIPTION", "BASE_COST", "REASONCODE", "REASONDESCRIPTION"]],
    immunizations: [["DATE", "PATIENT", "ENCOUNTER", "CODE", "DESCRIPTION", "BASE_COST"]],
    allergies: [["START", "STOP", "PATIENT", "ENCOUNTER", "CODE", "SYSTEM", "DESCRIPTION", "TYPE", "CATEGORY", "REACTION1", "DESCRIPTION1", "SEVERITY1", "REACTION2", "DESCRIPTION2", "SEVERITY2"]],
    careplans: [["Id", "START", "STOP", "PATIENT", "ENCOUNTER", "CODE", "DESCRIPTION", "REASONCODE", "REASONDESCRIPTION"]],
    devices: [["START", "STOP", "PATIENT", "ENCOUNTER", "CODE", "DESCRIPTION", "UDI"]],
    supplies: [["DATE", "PATIENT", "ENCOUNTER", "CODE", "DESCRIPTION", "QUANTITY"]],
    imaging_studies: [["Id", "DATE", "PATIENT", "ENCOUNTER", "SERIES_UID", "BODYSITE_CODE", "BODYSITE_DESCRIPTION", "MODALITY_CODE", "MODALITY_DESCRIPTION", "INSTANCE_UID", "PROCEDURE_CODE"]],
  };
  const visits = new Map<string, string>();
  let e = 0;
  const visit = (p: string, d: string, cls: string, name: string, stop = d) => {
    const id = uuid(2, ++e);
    rows.encounters.push([id, time(d), time(stop), uuid(1, Number(p)), "org", "doctor", "payer", cls, "EX-90", name, 85, "", ""]);
    if (!visits.has(`${p}|${d}`)) visits.set(`${p}|${d}`, id);
    return id;
  };
  for (const l of lines.filter((x) => x[0] === "patient")) {
    const [g, born, died] = l[4].split("|");
    rows.patients.push([uuid(1, Number(l[1])), `${born}-05-06`, died ? "2020-02-27" : "", "999-12-3456", "S99900011", "Abc604", "Defg12", g === "8532" ? "F" : "M", "12 Example Street", "Exampletown"]);
  }
  for (const l of lines.filter((x) => x[0] === "records" && x[2] === "visit")) for (const r of l[4].split(";")) visit(String(l[1]), r.split(",")[0], "ambulatory", "Encounter for check up (procedure)");
  const urgent = visit("1", "20260815", "urgentcare", "Urgent care clinic (environment)");
  for (const l of lines.filter((x) => x[0] === "records" && x[2] !== "visit")) {
    const p = String(l[1]);
    const pid = uuid(1, Number(p));
    for (const r of l[4].split(";")) {
      const [d, end = "", cid, source = "", num = "", , unit = "", text = ""] = r.split(",");
      const c = concept.get(source || cid)!;
      const at = visits.get(`${p}|${d}`) ?? "";
      if (l[2] === "condition") rows.conditions.push([day(d), end && day(end), pid, at, "SNOMED-CT", c.code, c.name]);
      else if (l[2] === "drug") rows.medications.push([time(d), end && time(end), pid, "payer", at, c.code, c.name, 1.32, 12, /metformin/.test(c.name) ? "EX-1" : "", /metformin/.test(c.name) ? "Type 2 diabetes, example (disorder)" : ""]);
      else if (l[2] === "procedure") rows.procedures.push([time(d), time(d), pid, at, "SNOMED-CT", c.code, c.name, 431, "", ""]);
      else if (l[2] === "device") rows.devices.push([time(d), "", pid, at, c.code, c.name, "(01)12345678901234"]);
      else if (!/substance/.test(c.name)) rows.observations.push([time(d), pid, at, "laboratory", c.code, c.name, num ? (num.includes(".") ? `${num}0` : `${num}.0`) : text, unit ? concept.get(unit)!.code : "", num ? "numeric" : "text"]);
    }
  }
  for (const l of lines.filter((x) => x[0] === "original")) {
    const pid = uuid(1, Number(l[1]));
    for (const r of l[4].split(";")) {
      const [d, end, ...f] = r.split("|");
      const at = visits.get(`${l[1]}|${d}`) ?? "";
      if (l[2] === "vaccination") rows.immunizations.push([time(d), pid, at, f[0], f[1], 136]);
      else if (l[2] === "allergy") rows.allergies.push([day(d), end && day(end), pid, at, f[0], "Unknown", f[1], f[2], f[3], "1", f[4], f[5], "", "", ""]);
      else if (l[2] === "care plan") rows.careplans.push([uuid(3, 1), day(d), "", pid, at, f[0], f[1], "EX-1", f[2]]);
      else if (l[2] === "dropped condition") rows.conditions.push([day(d), "", pid, at, "SNOMED-CT", f[0], f[1]]);
    }
  }
  const one = uuid(1, 1);
  rows.allergies.push(["2000-01-01", "", one, "", "1191", "Unknown", "Aspirin", "allergy", "medication", "", "", "", "", "", ""]);
  rows.supplies.push(["2026-08-15", one, urgent, "EX-70", "Example strips (physical object)", 50]);
  for (const k of [1, 2]) rows.imaging_studies.push([uuid(4, 1), time("20260301"), one, visits.get("1|20260301")!, "1.2.3", "EX-80", "Example body part (body structure)", "CT", "Computed Tomography", `1.2.3.${k}`, "EX-81"]);
  // Social answers: left out in the browser, only counted.
  rows.conditions.push(["2026-01-01", "", one, "", "SNOMED-CT", "EX-SOCIAL-1", "Full-time employment (finding)"]);
  rows.observations.push([time("20260101"), one, "", "survey", "93038-8", "Stress level", "A little bit", "", "text"]);
  const text = (r: (string | number)[]) => r.map((c) => (/[",]/.test(String(c)) ? `"${String(c).replace(/"/g, '""')}"` : c)).join(",");
  return { ...Object.fromEntries(Object.entries(rows).map(([k, v]) => [k, `${v.map(text).join("\n")}\n`])), claims: "never,opened\nbroken" };
}
export const asFiles = (files: Record<string, string>) => Object.entries(files).map(([k, v]) => new File([v], `${k}.csv`));

/** A zip of the files in a folder, as Windows makes it. */
export function asZip(files: Record<string, string>, stored = false): Buffer {
  const locals: Buffer[] = [];
  const dir: Buffer[] = [];
  let at = 0;
  for (const [k, v] of Object.entries(files)) {
    const name = Buffer.from(`csv/${k}.csv`);
    const raw = Buffer.from(v);
    const data = stored ? raw : deflateRawSync(raw);
    const l = Buffer.alloc(30);
    l.writeUInt32LE(0x04034b50, 0);
    l.writeUInt16LE(stored ? 0 : 8, 8);
    l.writeUInt32LE(data.length, 18);
    l.writeUInt32LE(raw.length, 22);
    l.writeUInt16LE(name.length, 26);
    const c = Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50, 0);
    c.writeUInt16LE(stored ? 0 : 8, 10);
    c.writeUInt32LE(data.length, 20);
    c.writeUInt32LE(raw.length, 24);
    c.writeUInt16LE(name.length, 28);
    c.writeUInt32LE(at, 42);
    locals.push(l, name, data);
    dir.push(c, name);
    at += 30 + name.length + data.length;
  }
  const d = Buffer.concat(dir);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(Object.keys(files).length, 8);
  end.writeUInt16LE(Object.keys(files).length, 10);
  end.writeUInt32LE(d.length, 12);
  end.writeUInt32LE(at, 16);
  return Buffer.concat([...locals, d, end]);
}
