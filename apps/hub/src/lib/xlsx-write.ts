import { zipStore } from "./zip-store";

/** A small Excel file to fill in (pure; no library): sheets of text with a title, a heading row and cells marked to be filled. */
export interface SheetCell {
  t: string;
  style?: "title" | "head" | "key" | "fill";
}
export interface Sheet {
  name: string;
  /** Column widths, in characters. */
  widths: number[];
  rows: SheetCell[][];
}
const esc = (s: string) =>
  s
    // Characters XML does not allow
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const MAIN = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const RELS = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
/** In the order of `cellXfs` below; 0 is a line of its own, not wrapped (programs take 0 as "no format"), and 5 plain text, wrapped. */
const STYLE = { title: 1, head: 2, key: 3, fill: 4 } as const;
/** `colours`: of the heading row and of the cells to fill in, as RRGGBB. */
const styles = (c: { head: string; fill: string; line: string }) =>
  `${XML}<styleSheet xmlns="${MAIN}"><fonts count="4"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="14"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font><font><sz val="9"/><color rgb="FF808080"/><name val="Calibri"/></font></fonts><fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF${c.head}"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FF${c.fill}"/></patternFill></fill></fills><borders count="2"><border/><border><left style="thin"><color rgb="FF${c.line}"/></left><right style="thin"><color rgb="FF${c.line}"/></right><top style="thin"><color rgb="FF${c.line}"/></top><bottom style="thin"><color rgb="FF${c.line}"/></bottom></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="6"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf fontId="1" applyFont="1"/><xf fontId="2" fillId="2" applyFont="1" applyFill="1"/><xf fontId="3" applyFont="1" applyAlignment="1"><alignment vertical="top"/></xf><xf fillId="3" borderId="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf><xf fontId="0" applyFont="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;

export function writeXlsx(sheets: Sheet[], colours: { head: string; fill: string; line: string }): Buffer {
  const col = (i: number) => String.fromCharCode(65 + i);
  const sheet = (s: Sheet) => {
    const rows = s.rows.map(
      (r, n) =>
        `<row r="${n + 1}">${r
          .map((c, i) => {
            const at = `r="${col(i)}${n + 1}"${c.style ? ` s="${STYLE[c.style]}"` : r.length === 1 ? "" : ' s="5"'}`;
            return c.t ? `<c ${at} t="inlineStr"><is><t xml:space="preserve">${esc(c.t)}</t></is></c>` : `<c ${at}/>`;
          })
          .join("")}</row>`,
    );
    return `${XML}<worksheet xmlns="${MAIN}"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><cols>${s.widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join("")}</cols><sheetData>${rows.join("")}</sheetData><pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/></worksheet>`;
  };
  const files = [
    {
      name: "[Content_Types].xml",
      data: `${XML}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("")}</Types>`,
    },
    { name: "_rels/.rels", data: `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${RELS}/officeDocument" Target="xl/workbook.xml"/></Relationships>` },
    { name: "xl/workbook.xml", data: `${XML}<workbook xmlns="${MAIN}" xmlns:r="${RELS}"><sheets>${sheets.map((s, i) => `<sheet name="${esc(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets></workbook>` },
    { name: "xl/_rels/workbook.xml.rels", data: `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${RELS}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("")}<Relationship Id="rId${sheets.length + 1}" Type="${RELS}/styles" Target="styles.xml"/></Relationships>` },
    { name: "xl/styles.xml", data: styles(colours) },
    ...sheets.map((s, i) => ({ name: `xl/worksheets/sheet${i + 1}.xml`, data: sheet(s) })),
  ];
  return zipStore(files);
}
