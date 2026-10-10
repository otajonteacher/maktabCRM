import { describe, expect, it } from "vitest";
import { createRequire } from "node:module";
import { readXlsx, sheetCells } from "./fixtures/read-xlsx";
const require = createRequire(import.meta.url);
const {
  templateParts,
  zipParts,
  parseInWorker,
} = require("../apps/api/dist/teacher-xlsx");
const {
  worksheet,
  workbookParts,
  columnName,
} = require("../apps/api/dist/xlsx-workbook");
describe("styled, data-only Excel workbooks", () => {
  it("keeps teacher/student schemas, freeze panes, text columns, blue/white headers, borders and alternating rows", async () => {
    for (const [kind, row] of [
      [
        "teachers",
        ["00001", "Suniy", "Sinov", "", "+998900000000", "2026-09-01", "MATH"],
      ],
      [
        "students",
        [
          "",
          "Suniy",
          "Sinov",
          "",
          "2013-01-15",
          "OGIL",
          "",
          "",
          "Suniy",
          "Vasiy",
          "",
          "OTA",
          "+998900000000",
          "",
          "",
          "",
        ],
      ],
    ] as const) {
      const rows = [...Array(2)].map(() => [...row]);
      const bytes = await zipParts(templateParts(rows, kind)),
        parts = await readXlsx(bytes);
      expect(await parseInWorker(bytes, kind)).toEqual(rows);
      expect(parts["xl/styles.xml"]).toContain('rgb="FF4472C4"');
      expect(parts["xl/styles.xml"]).toContain('rgb="FFFFFFFF"');
      expect(parts["xl/styles.xml"]).toContain('style="thin"');
      expect(parts["xl/worksheets/sheet2.xml"]).toContain('state="frozen"');
      expect(parts["xl/worksheets/sheet2.xml"]).toContain('topLeftCell="A2"');
      expect(parts["xl/worksheets/sheet2.xml"]).toContain('ht="42"');
      const cells = sheetCells(parts["xl/worksheets/sheet2.xml"]);
      expect(cells[0].every((c) => c.style === "2")).toBe(true);
      expect(cells[1].every((c) => c.style === "1")).toBe(true);
      expect(cells[2].every((c) => c.style === "3")).toBe(true);
      expect(cells.flat().every((c) => c.type === "inlineStr")).toBe(true);
      expect(cells[1].map((c) => c.value)).toEqual(row);
    }
  });
  it("exports formula-like and URL text as literal values, with valid escaped XML and no active contents", async () => {
    const values = [
      '=HYPERLINK("https://evil.invalid","x")',
      "+cmd",
      "-1+2",
      "@SUM(A1)",
      "https://evil.invalid",
      "00001",
      "<img src=x onerror=alert(1)>",
      "A&B",
      "+998900000000",
    ];
    const bytes = await zipParts(
        workbookParts([
          {
            name: "Sinov",
            xml: worksheet(
              [values, values],
              values.map(() => 24),
            ),
          },
        ]),
      ),
      parts = await readXlsx(bytes);
    expect(
      sheetCells(parts["xl/worksheets/sheet1.xml"])[1].map((c) => c.value),
    ).toEqual(values);
    expect(parts["xl/worksheets/sheet1.xml"]).not.toMatch(
      /<(?:f|hyperlink|oleObject|autoFilter)(?:[\s>])/,
    );
    expect(
      Object.keys(parts).some((name) =>
        /vba|external|embeddings|activeX/i.test(name),
      ),
    ).toBe(false);
    expect(parts["xl/_rels/workbook.xml.rels"]).not.toContain(
      'TargetMode="External"',
    );
    expect(columnName(25)).toBe("Z");
    expect(columnName(26)).toBe("AA");
  });
  it("enforces the generated XML byte budget instead of producing a truncated sheet", () => {
    expect(() =>
      worksheet([["Header"], ["x".repeat(2000)]], [24], 1024),
    ).toThrow(RangeError);
  });
});
