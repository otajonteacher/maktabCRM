import { describe, expect, it } from "vitest";
import { createRequire } from "node:module";
import { withFilterMetadata, withOfficeMetadata } from "./fixtures/office-xlsx";
const require = createRequire(import.meta.url);
const {
  templateParts,
  zipParts,
  parseInWorker,
} = require("../apps/api/dist/teacher-xlsx");
const row = [
  "00002",
  "Sinov",
  "O‘rin",
  "",
  "+998900000000",
  "2026-09-01",
  "00",
];
describe("strict Microsoft Office save metadata compatibility", () => {
  it("discards only the built-in bounded filter range for both import schemas without changing cells", async () => {
    for (const [kind, columns, values] of [
      ["teachers", "G", row],
      [
        "students",
        "P",
        [
          "00002",
          "Sinov",
          "O‘quvchi",
          "",
          "2013-01-15",
          "OGIL",
          "7-A",
          "2026-09-01",
          "Sinov",
          "Vasiy",
          "",
          "ONA",
          "+998900000000",
          "",
          "",
          "",
        ],
      ],
    ] as const) {
      const parts = withFilterMetadata(
        withOfficeMetadata(templateParts([[...values]], kind)),
        columns,
      );
      expect(await parseInWorker(await zipParts(parts), kind)).toEqual([
        [...values],
      ]);
      const empty = withOfficeMetadata(templateParts([[...values]], kind));
      empty["xl/workbook.xml"] = empty["xl/workbook.xml"].replace(
        "</workbook>",
        "<definedNames/></workbook>",
      );
      expect(await parseInWorker(await zipParts(empty), kind)).toEqual([
        [...values],
      ]);
    }
  });
  it("rejects formulas, external or oversized ranges, wrong scopes, spoofed attributes and duplicate filter names", async () => {
    for (const [from, to] of [
      ["_xlnm._FilterDatabase", "OtherName"],
      ["'Malumotlar'!$A$1:$G$2", 'HYPERLINK("https://evil.invalid/")'],
      ["'Malumotlar'!$A$1:$G$2", "'[external.xlsx]Malumotlar'!$A$1:$G$2"],
      ["'Malumotlar'!$A$1:$G$2", "'Malumotlar'!$A$1:$G$5002"],
      ["'Malumotlar'!$A$1:$G$2", "'Malumotlar'!$A$1:$H$2"],
      ["'Malumotlar'!$A$1:$G$2", "'Malumotlar'!$A$1:$G$0"],
      ['localSheetId="1"', 'localSheetId="0"'],
      ['localSheetId="1"', 'localSheetId="3"'],
      ['localSheetId="1"', 'localSheetId="1" role="DIRECTOR"'],
      [
        'localSheetId="1"',
        'xmlns:x="http://schemas.openxmlformats.org/spreadsheetml/2006/main" x:localSheetId="1"',
      ],
      ['hidden="1"', 'hidden="0"'],
      ["</definedName>", "<c/></definedName>"],
      [
        "</definedNames>",
        '<definedName name="_xlnm._FilterDatabase" localSheetId="1" hidden="1">Malumotlar!$A$1:$G$2</definedName></definedNames>',
      ],
    ]) {
      const parts = withFilterMetadata(templateParts([row]));
      parts["xl/workbook.xml"] = parts["xl/workbook.xml"].replace(from, to);
      await expect(parseInWorker(await zipParts(parts))).rejects.toThrow();
    }
  });
  it("keeps hidden rows, formulas, active filters and filter names outside workbook metadata forbidden", async () => {
    for (const [part, from, to] of [
      ["xl/worksheets/sheet2.xml", '<row r="2">', '<row r="2" hidden="1">'],
      [
        "xl/worksheets/sheet2.xml",
        "<sheetData>",
        '<definedNames><definedName name="_xlnm._FilterDatabase" localSheetId="1" hidden="1">Malumotlar!$A$1:$G$2</definedName></definedNames><sheetData>',
      ],
      [
        "xl/worksheets/sheet2.xml",
        "</sheetData>",
        '</sheetData><autoFilter ref="A1:G2"/>',
      ],
      ["xl/workbook.xml", "'Malumotlar'!$A$1:$G$2", "<f>1+1</f>"],
      [
        "xl/workbook.xml",
        "<definedNames>",
        '<definedNames xmlns="http://schemas.invalid/metadata">',
      ],
    ]) {
      const parts = withFilterMetadata(templateParts([row]));
      parts[part] = parts[part].replace(from, to);
      await expect(parseInWorker(await zipParts(parts))).rejects.toThrow();
    }
  });
  it("accepts and discards known path/revision/default style/theme metadata without changing values", async () => {
    const rows = await parseInWorker(
      await zipParts(withOfficeMetadata(templateParts([row]))),
    );
    expect(rows).toEqual([row]);
    expect(JSON.stringify(rows)).not.toContain("/synthetic/");
    expect(JSON.stringify(rows)).not.toContain("synthetic-document");
  });
  it("rejects unknown or spoofed extension IDs, namespaces and extra metadata attributes", async () => {
    for (const [part, from, to] of [
      ["xl/styles.xml", "EB79DEF2", "AB79DEF2"],
      ["xl/theme/theme1.xml", "05A4C25C", "15A4C25C"],
      ["xl/styles.xml", "2009/9/main", "2009/9/unknown"],
      [
        "xl/workbook.xml",
        'url="/synthetic/unused/"',
        'url="/synthetic/unused/" role="DIRECTOR"',
      ],
    ]) {
      const parts = withOfficeMetadata(templateParts([row]));
      parts[part] = parts[part].replace(from, to);
      await expect(parseInWorker(await zipParts(parts))).rejects.toThrow();
    }
  });
  it("rejects hidden formulas/objects/alternative branches inside accepted metadata", async () => {
    for (const [part, from, to] of [
      [
        "xl/styles.xml",
        'defaultSlicerStyle="SlicerStyleLight1"/>',
        'defaultSlicerStyle="SlicerStyleLight1"><f>1+1</f></x14:slicerStyles>',
      ],
      [
        "xl/theme/theme1.xml",
        'vid="synthetic-version"/>',
        'vid="synthetic-version"><a:oleObject/></thm15:themeFamily>',
      ],
      [
        "xl/workbook.xml",
        "</mc:Choice>",
        "</mc:Choice><mc:Fallback><sheets/></mc:Fallback>",
      ],
      [
        "xl/workbook.xml",
        'xr10:uidLastSave="synthetic-revision"/>',
        'xr10:uidLastSave="synthetic-revision"><sheet/></xr:revisionPtr>',
      ],
    ]) {
      const parts = withOfficeMetadata(templateParts([row]));
      parts[part] = parts[part].replace(from, to);
      await expect(parseInWorker(await zipParts(parts))).rejects.toThrow();
    }
  });
  it("rejects Office metadata moved to a worksheet and every unknown style extension descendant", async () => {
    const parts = withOfficeMetadata(templateParts([row]));
    parts["xl/worksheets/sheet2.xml"] = parts[
      "xl/worksheets/sheet2.xml"
    ].replace(
      "<sheetData>",
      '<xr:revisionPtr xmlns:xr="http://schemas.microsoft.com/office/spreadsheetml/2014/revision"/><sheetData>',
    );
    await expect(parseInWorker(await zipParts(parts))).rejects.toThrow();
    const nested = withOfficeMetadata(templateParts([row]));
    nested["xl/styles.xml"] = nested["xl/styles.xml"].replace(
      'defaultTimelineStyle="TimeSlicerStyleLight1"/>',
      'defaultTimelineStyle="TimeSlicerStyleLight1"><x15:unknown/></x15:timelineStyles>',
    );
    await expect(parseInWorker(await zipParts(nested))).rejects.toThrow();
  });
});
