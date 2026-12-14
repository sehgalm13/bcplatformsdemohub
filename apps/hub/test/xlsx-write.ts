// Test helper: writes a minimal .xlsx (zip of XML, shared strings) so tests need no binary fixtures.
import { deflateRawSync } from "node:zlib";

const CRC = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (b: Buffer) => {
  let c = 0xffffffff;
  for (const x of b) c = CRC[(c ^ x) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const col = (i: number) => {
  let s = "";
  for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
};

export function makeXlsx(sheets: Record<string, string[][]>): Buffer {
  const strings: string[] = [];
  const idx = (s: string) => {
    let i = strings.indexOf(s);
    if (i < 0) i = strings.push(s) - 1;
    return i;
  };
  const files: [string, string][] = [];
  const names = Object.keys(sheets);
  names.forEach((name, n) => {
    const rows = sheets[name]
      .map((r, ri) => `<row r="${ri + 1}">${r.map((v, ci) => (v === "" ? "" : `<c r="${col(ci)}${ri + 1}" t="s"><v>${idx(v)}</v></c>`)).join("")}</row>`)
      .join("");
    files.push([`xl/worksheets/sheet${n + 1}.xml`, `<?xml version="1.0"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${rows}</sheetData></worksheet>`]);
  });
  files.push([
    "xl/workbook.xml",
    `<?xml version="1.0"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${names.map((nm, n) => `<sheet name="${esc(nm)}" sheetId="${n + 1}" r:id="rId${n + 1}"/>`).join("")}</sheets></workbook>`,
  ]);
  files.push([
    "xl/_rels/workbook.xml.rels",
    `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${names.map((_, n) => `<Relationship Id="rId${n + 1}" Type="worksheet" Target="worksheets/sheet${n + 1}.xml"/>`).join("")}</Relationships>`,
  ]);
  files.push(["xl/sharedStrings.xml", `<?xml version="1.0"?><sst>${strings.map((s) => `<si><t xml:space="preserve">${esc(s)}</t></si>`).join("")}</sst>`]);
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  for (const [name, content] of files) {
    const raw = Buffer.from(content, "utf8");
    const data = deflateRawSync(raw);
    const nameBuf = Buffer.from(name, "utf8");
    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0);
    lh.writeUInt16LE(20, 4);
    lh.writeUInt16LE(8, 8);
    lh.writeUInt32LE(crc32(raw), 14);
    lh.writeUInt32LE(data.length, 18);
    lh.writeUInt32LE(raw.length, 22);
    lh.writeUInt16LE(nameBuf.length, 26);
    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014b50, 0);
    ch.writeUInt16LE(20, 4);
    ch.writeUInt16LE(20, 6);
    ch.writeUInt16LE(8, 10);
    ch.writeUInt32LE(crc32(raw), 16);
    ch.writeUInt32LE(data.length, 20);
    ch.writeUInt32LE(raw.length, 24);
    ch.writeUInt16LE(nameBuf.length, 28);
    ch.writeUInt32LE(offset, 42);
    locals.push(lh, nameBuf, data);
    centrals.push(ch, nameBuf);
    offset += 30 + nameBuf.length + data.length;
  }
  const cd = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(cd.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cd, end]);
}

/** A fictional HMA-EMA export: two human sources, one veterinary row, and contact columns that must never be read. */
export function fictionalEmaExport(): Buffer {
  const head = [
    "Data source name", "Date of last update", "Last published", "Outdated", "Data source domain", "Data Source ID", "Data source acronym", "Data holder",
    "Data source type", "Care setting", "DARWIN EU data partner?", "Data Source website", "Main contact: First name", "Main contact: Last name",
    "Main contact: Email", "Data source countries", "First collection", "Disease information", "Disease information collected",
    "Disease information collected, other", "Rare diseases", "Genetic data", "Biomarker data", "Data source refresh",
  ];
  const row = (o: Record<string, string>) => head.map((h) => o[h] ?? "");
  return makeXlsx({
    Data_sources: [
      head,
      row({ "Data source name": "Musterstadt Lung Registry (fictional)", "Date of last update": "10/11/2026 - 11:41", "Last published": "10/11/2026 - 11:41", Outdated: "No", "Data source domain": "Human", "Data Source ID": "1000009101", "Data source acronym": "MLR", "Data holder": "Musterstadt University (fictional)", "Data source type": "Disease registry; Other", "Care setting": "Hospital inpatient care", "DARWIN EU data partner?": "Yes", "Data Source website": "https://mlr.example.org", "Main contact: First name": "Erika", "Main contact: Last name": "Musterfrau", "Main contact: Email": "erika@example.org", "Data source countries": "Germany; Austria", "First collection": "01/01/2015", "Disease information": "Yes", "Disease information collected": "Non-small cell lung cancer; Small cell lung cancer", "Rare diseases": "No", "Genetic data": "Yes", "Biomarker data": "Yes", "Data source refresh": "Yearly" }),
      row({ "Data source name": "Beispielland Claims Database (fictional)", "Date of last update": "01/03/2025 - 09:00", Outdated: "Yes", "Data source domain": "Human", "Data Source ID": "1000009102", "Data holder": "Beispielland Health Insurance (fictional)", "Data source type": "Administrative healthcare records (e.g., claims)", "DARWIN EU data partner?": "No", "Data source countries": "France", "Disease information": "No", "Genetic data": "No", "Biomarker data": "No" }),
      row({ "Data source name": "Livestock Antibiotics (fictional)", "Data source domain": "Veterinary", "Data Source ID": "2000009103" }),
    ],
    CDM_Mapping: [
      ["Data source name", "Data Source ID", "CDM mapping", "CDM name", "CDM name (other)", "Data source ETL CDM version", "Data source ETL status"],
      ["Musterstadt Lung Registry (fictional)", "1000009101", "Yes", "OMOP", "Not applicable", "5.4", "Completed"],
      ["Beispielland Claims Database (fictional)", "1000009102", "No", "", "", "", ""],
    ],
    Data_source_linkage: [
      ["Data source name", "Data Source ID", "Linkage"],
      ["Musterstadt Lung Registry (fictional)", "1000009101", "Yes"],
    ],
    Population_Size_By_Age_Group: [
      ["Data source name", "Data Source ID", "Age group", "Population size", "Active population size"],
      ["Musterstadt Lung Registry (fictional)", "1000009101", "Adults (18 to < 46 years)", "1200", "300"],
      ["Musterstadt Lung Registry (fictional)", "1000009101", "Elderly (≥ 65 years)", "3400", "900"],
      ["Beispielland Claims Database (fictional)", "1000009102", "", "5000000", "4100000"],
    ],
  });
}
