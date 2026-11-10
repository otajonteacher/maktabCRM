import {securityWatermark,securityContext} from './security-context';
import {maskedPhone} from './security-catalog';
// Shared, data-only OOXML styling. Cells are always explicit text, including
// values beginning with =, +, -, @ and URLs; no formula or hyperlink is emitted.
const SS = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const OFFICE =
  "http://schemas.openxmlformats.org/officeDocument/2006/relationships/";
const REL = "http://schemas.openxmlformats.org/package/2006/relationships";
const TYPES = "http://schemas.openxmlformats.org/package/2006/content-types";
export const XLSX_MIME =
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
export const escapeXml = (value: string) =>
  value
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, "\ufffd")
    .replace(
      /[&<>"']/g,
      (char) =>
        ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&apos;",
        })[char]!,
    );
export function columnName(index: number) {
  let name = "";
  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26))
    name = String.fromCharCode(65 + ((n - 1) % 26)) + name;
  return name;
}
export const workbookStyles = `<styleSheet xmlns="${SS}">
<fonts count="2"><font><sz val="11"/><name val="Calibri"/><color rgb="FF203047"/></font><font><b/><sz val="11"/><name val="Calibri"/><color rgb="FFFFFFFF"/></font></fonts>
<fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF4472C4"/><bgColor indexed="64"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFF1F5FB"/><bgColor indexed="64"/></patternFill></fill></fills>
<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left style="thin"><color rgb="FFE1E6EF"/></left><right style="thin"><color rgb="FFE1E6EF"/></right><top style="thin"><color rgb="FFE1E6EF"/></top><bottom style="thin"><color rgb="FFE1E6EF"/></bottom><diagonal/></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="4"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
<xf numFmtId="49" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>
<xf numFmtId="49" fontId="1" fillId="2" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
<xf numFmtId="49" fontId="0" fillId="3" borderId="1" xfId="0" applyNumberFormat="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf></cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;
export function worksheet(
  rows: readonly (readonly string[])[],
  widths: readonly number[],
  maxBytes = Infinity,
) {
  const exportContext=securityContext.getStore();if(exportContext?.exporting)exportContext.generatedRows=(exportContext.generatedRows??0)+Math.max(0,rows.length-1);
  const chunks = [
    `<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="${SS}"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A2" sqref="A2"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="22"/><cols>${widths.map((width, i) => `<col min="${i + 1}" max="${i + 1}" width="${width}" customWidth="1" style="1"/>`).join("")}</cols><sheetData>`,
  ];
  let size = Buffer.byteLength(chunks[0]);
  rows.forEach((values, i) => {
    const style = i === 0 ? 2 : i % 2 === 0 ? 3 : 1;
    const cells = values.map((value, col) => {
      const ctx=securityContext.getStore();if(ctx?.actorId&&!/template|shablon/.test(ctx.path)&&/^\+?998\d{9}$/.test(value.replace(/[ ()-]/g,'')))value=maskedPhone(value);
      const cell = `<c r="${columnName(col)}${i + 1}" s="${style}" t="inlineStr"`;
      return value === ""
        ? cell + "/>"
        : cell + `><is><t xml:space="preserve">${escapeXml(value)}</t></is></c>`;
    }).join("");
    const chunk = `<row r="${i + 1}"${i === 0 ? ' ht="42" customHeight="1"' : ""}>${cells}</row>`;
    size += Buffer.byteLength(chunk);
    if (size + 32 > maxBytes) throw new RangeError("Workbook size limit");
    chunks.push(chunk);
  });
  chunks.push("</sheetData></worksheet>");
  return chunks.join("");
}
export function workbookParts(
  sheets: { name: string; xml: string }[],
  activeTab = 0,
): Record<string, string> {
  const watermark=securityWatermark();if(watermark&&!sheets.some(s=>/maktabcrm:[a-z-]+:v\d+/.test(s.xml)))sheets=[...sheets,{name:'Suv belgisi',xml:worksheet([['Maxfiy ichki hujjat'],[watermark]],[110])}];
  const parts: Record<string, string> = {
    "[Content_Types].xml": `<Types xmlns="${TYPES}"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${XLSX_MIME}.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((_sheet, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("")}</Types>`,
    "_rels/.rels": `<Relationships xmlns="${REL}"><Relationship Id="rId1" Type="${OFFICE}officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    "xl/workbook.xml": `<workbook xmlns="${SS}" xmlns:r="${OFFICE.slice(0, -1)}"><bookViews><workbookView activeTab="${activeTab}"/></bookViews><sheets>${sheets.map((sheet, i) => `<sheet name="${escapeXml(sheet.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets></workbook>`,
    "xl/_rels/workbook.xml.rels": `<Relationships xmlns="${REL}"><Relationship Id="rIdStyles" Type="${OFFICE}styles" Target="styles.xml"/>${sheets.map((_sheet, i) => `<Relationship Id="rId${i + 1}" Type="${OFFICE}worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("")}</Relationships>`,
    "xl/styles.xml": workbookStyles,
  };
  sheets.forEach((sheet, i) => {
    parts[`xl/worksheets/sheet${i + 1}.xml`] = sheet.xml;
  });
  return parts;
}
