import { describe, expect, it } from "vitest";
import { createRequire } from "node:module";
import { ZipFile } from "yazl";
const require = createRequire(import.meta.url),
  {
    templateParts,
    zipParts,
    parseInWorker,
    parseTeacherXlsx,
    XLSX_LIMIT,
  } = require("../apps/api/dist/teacher-xlsx");
const row = [
  "00001",
  "O‘rinov",
  "Sinov",
  "",
  "+998901234567",
  "2026-09-01",
  "MATH",
];
async function changed(name: string, from: string, to: string) {
  const parts = templateParts([row]);
  parts[name] = parts[name].replace(from, to);
  return zipParts(parts);
}
async function rejects(buffer: Buffer) {
  await expect(parseInWorker(buffer)).rejects.toThrow();
}
describe("bounded XLSX OOXML/ZIP worker", () => {
  it.each(['subjects','rooms'])('keeps the %s catalog schema strict and rejects active workbook content',async(kind)=>{
    const rows=kind==='subjects'?[['O‘qish','faol']]:[['101-xona','','dars xona','','faol']];
    const parts=templateParts(rows,kind);expect(await parseInWorker(await zipParts(parts),kind)).toEqual(rows);
    await expect(parseInWorker(await zipParts(parts),kind==='subjects'?'rooms':'subjects')).rejects.toThrow();
    for(const [name,from,to]of [
      ['xl/worksheets/sheet2.xml','<is>','<f>1+1</f><is>'],
      ['xl/_rels/workbook.xml.rels','Target="worksheets/sheet1.xml"','TargetMode="External" Target="https://example.invalid/secret"'],
      ['xl/worksheets/sheet2.xml','<row r="2">','<row r="2" hidden="1">'],
      ['xl/worksheets/sheet2.xml',kind==='subjects'?'Fan nomi':'Xona nomi','Kod'],
      ['xl/workbook.xml','<workbook','<!DOCTYPE workbook [<!ENTITY e SYSTEM "file:///private">]><workbook'],
    ]){const changed={...parts,[name]:parts[name].replace(from,to)};await expect(parseInWorker(await zipParts(changed),kind)).rejects.toThrow()}
    await expect(parseInWorker(await zipParts({...parts,'xl/vbaProject.bin':'synthetic'}),kind)).rejects.toThrow();
  });
  it("accepts empty inline text cells produced by spreadsheet editors", async () => {
    const parts = templateParts([row]);
    parts["xl/worksheets/sheet2.xml"] = parts[
      "xl/worksheets/sheet2.xml"
    ].replace(
      '<c r="D2" s="1" t="inlineStr"/>',
      '<c r="D2" s="1" t="inlineStr"><is><t xml:space="preserve"></t></is></c>',
    );
    expect(await parseInWorker(await zipParts(parts))).toEqual([row]);
  });
  it("round-trips the versioned template, apostrophes, leading zeros and a text +998 phone", async () => {
    const bytes = await zipParts(templateParts([row]));
    expect(await parseInWorker(bytes)).toEqual([row]);
    expect(await parseInWorker(await zipParts(templateParts()))).toEqual([]);
  });
  it("rejects formulas including cached, shared and array formulas in any sheet", async () => {
    for (const formula of [
      "<f>1+1</f><v>2</v>",
      '<f t="shared" si="0"/>',
      '<f t="array">DDE("x")</f>',
    ])
      for (const sheet of [
        "xl/worksheets/sheet2.xml",
        "xl/worksheets/sheet3.xml",
      ])
        await rejects(await changed(sheet, "<is>", formula + "<is>"));
  });
  it("rejects DTD/entities, external relationships, macros and embedded/unsupported parts", async () => {
    await rejects(
      await changed(
        "xl/workbook.xml",
        "<workbook",
        '<!DOCTYPE workbook [<!ENTITY x SYSTEM "https://evil.invalid/">]><workbook',
      ),
    );
    await rejects(
      await changed(
        "xl/_rels/workbook.xml.rels",
        'Target="worksheets/sheet1.xml"',
        'TargetMode="External" Target="https://evil.invalid/file"',
      ),
    );
    for (const name of [
      "xl/vbaProject.bin",
      "xl/macrosheets/sheet1.xml",
      "xl/embeddings/oleObject1.bin",
      "xl/activeX/activeX1.xml",
      "xl/externalLinks/externalLink1.xml",
      "xl/connections.xml",
      "xl/queryTables/query1.xml",
      "xl/worksheets/_rels/sheet2.xml.rels",
    ]) {
      const parts = templateParts([row]);
      parts[name] = "unsafe";
      await rejects(await zipParts(parts));
    }
    await rejects(
      await changed(
        "[Content_Types].xml",
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml",
        "application/vnd.ms-excel.sheet.macroEnabled.main+xml",
      ),
    );
  });
  it("rejects hidden rows/columns/sheets, extra headers, numeric data and an incorrect version", async () => {
    for (const [name, from, to] of [
      ["xl/worksheets/sheet2.xml", '<row r="2">', '<row r="2" hidden="1">'],
      [
        "xl/worksheets/sheet2.xml",
        "<sheetData>",
        '<cols><col min="1" max="1" hidden="1"/></cols><sheetData>',
      ],
      [
        "xl/workbook.xml",
        'name="Malumotlar"',
        'state="hidden" name="Malumotlar"',
      ],
      [
        "xl/worksheets/sheet2.xml",
        '<row r="1" ht="42" customHeight="1">',
        '<row r="1"><c r="H1" t="inlineStr"><is><t>role</t></is></c>',
      ],
      ["xl/worksheets/sheet2.xml", "xodim_raqami", "role"],
      [
        "xl/worksheets/sheet1.xml",
        "maktabcrm:teachers:v1",
        "maktabcrm:teachers:v2",
      ],
      [
        "xl/worksheets/sheet2.xml",
        '<c r="A2" s="1" t="inlineStr"><is><t xml:space="preserve">00001</t></is></c>',
        '<c r="A2"><v>1</v></c>',
      ],
    ])
      await rejects(await changed(name, from, to));
  });
  it("rejects corrupt/truncated/non-XLSX payloads, local/central name mismatch and CRC corruption", async () => {
    for (const bytes of [
      Buffer.from("MZ exe"),
      Buffer.from("%PDF"),
      Buffer.alloc(XLSX_LIMIT + 1),
      Buffer.from("PK\x03\x04"),
    ])
      await rejects(bytes);
    const bytes = await zipParts(templateParts([row]));
    await rejects(bytes.subarray(0, bytes.length - 20));
    await rejects(
      Buffer.concat([bytes, Buffer.from("hidden trailing payload")]),
    );
    const directory = Buffer.from(bytes);
    directory.writeUInt32LE(0, directory.length - 22 + 16);
    await rejects(directory);
    const mismatch = Buffer.from(bytes);
    mismatch[30] ^= 1;
    await rejects(mismatch);
    const corrupt = Buffer.from(bytes);
    const length = corrupt.readUInt16LE(26),
      extra = corrupt.readUInt16LE(28);
    corrupt[30 + length + extra + 8] ^= 1;
    await rejects(corrupt);
  });
  it("rejects duplicate ZIP names and unsafe traversal/absolute/backslash names before extraction", async () => {
    const duplicate: Buffer = await new Promise((resolve, reject) => {
      const z = new ZipFile(),
        out: Buffer[] = [];
      z.outputStream
        .on("data", (c) => out.push(c))
        .on("error", reject)
        .on("end", () => resolve(Buffer.concat(out)));
      z.addBuffer(Buffer.from("<a/>"), "same.xml");
      z.addBuffer(Buffer.from("<a/>"), "same.xml");
      z.end();
    });
    await rejects(duplicate);
    for (const fake of ["/secret", ".\x00.xml", "..\\x.xml"]) {
      const source = await zipParts({ "safe.xml": "x" });
      const bytes = Buffer.from(source);
      const original = Buffer.from("safe.xml"),
        replacement = Buffer.from(fake.padEnd(8, "x").slice(0, 8));
      for (
        let at = bytes.indexOf(original);
        at !== -1;
        at = bytes.indexOf(original, at + 8)
      )
        replacement.copy(bytes, at);
      await rejects(bytes);
    }
  });
  it("stops compressed expansion, excess entry/row/cell/depth budgets inside the worker", async () => {
    await rejects(
      await zipParts({
        "xl/sharedStrings.xml": Buffer.alloc(50 * 1024 * 1024 + 1, 65),
      }),
    );
    const parts: Record<string, string> = {};
    for (let i = 0; i < 513; i++) parts[`entry${i}.xml`] = "x";
    await rejects(await zipParts(parts));
    await rejects(
      await zipParts(
        templateParts(
          Array.from({ length: 5001 }, (_, i) => [String(i), ...row.slice(1)]),
        ),
      ),
    );
    await rejects(
      await zipParts(
        templateParts([
          [...row.slice(0, 1), "x".repeat(2001), ...row.slice(2)],
        ]),
      ),
    );
    await rejects(
      await changed(
        "xl/worksheets/sheet2.xml",
        "<sheetData>",
        "<sheetData>" + Array(30).fill("<is>").join(""),
      ),
    );
  });
  it("accepts the documented 5000-row boundary within the isolated worker", async () => {
    const rows = Array.from({ length: 5000 }, (_, i) => [
      String(i).padStart(6, "0"),
      ...row.slice(1),
    ]);
    expect(
      (await parseInWorker(await zipParts(templateParts(rows)))).length,
    ).toBe(5000);
  });
  it("streams all 5000 student rows with their full sixteen columns intact", async () => {
    const rows = Array.from({ length: 5000 }, (_, i) => [
      "",
      "Suniy",
      "Pupil_" + i,
      "",
      "2013-01-15",
      "OGIL",
      "",
      "",
      "Suniy",
      "Guardian",
      "",
      "OTA",
      "+998901234567",
      "",
      "",
      "",
    ]);
    const result = await parseInWorker(
      await zipParts(templateParts(rows, "students")),
      "students",
    );
    expect(result).toEqual(rows);
  });
  it("does not stop validation after streamed rows or accept a late protected worksheet", async () => {
    const parts = templateParts([row]);
    parts["xl/worksheets/sheet2.xml"] = parts[
      "xl/worksheets/sheet2.xml"
    ].replace("</sheetData>", "</sheetData><sheetProtection/>");
    await rejects(await zipParts(parts));
  });
  it("keeps warmed parsers bounded and isolates concurrently parsed schemas and values", async () => {
    const student = [
      "",
      "Suniy",
      "Other_pupil",
      "",
      "2013-01-15",
      "QIZ",
      "",
      "",
      "Suniy",
      "Guardian",
      "",
      "ONA",
      "+998900000000",
      "",
      "",
      "",
    ];
    const a = await zipParts(templateParts([row])),
      b = await zipParts(templateParts([student], "students"));
    const first = parseInWorker(a),
      second = parseInWorker(b, "students");
    await expect(parseInWorker(a)).rejects.toThrow("Parser busy");
    expect(await first).toEqual([row]);
    expect(await second).toEqual([student]);
    expect(await parseInWorker(a)).toEqual([row]);
  });
  it("replaces a failed single-use parser without carrying its state into the next file", async () => {
    const invalid = templateParts([row]);
    invalid["xl/worksheets/sheet2.xml"] = invalid[
      "xl/worksheets/sheet2.xml"
    ].replace("</sheetData>", "<f>1+1</f></sheetData>");
    await rejects(await zipParts(invalid));
    expect(await parseInWorker(await zipParts(templateParts([row])))).toEqual([
      row,
    ]);
  });
  it('keeps level-result templates bounded and rejects formula content with the shared isolated parser',async()=>{
    const rows=[['stud0001','Boshlang‘ich',''],['stud0002','','75']],parts=templateParts(rows,'level-results');
    expect(await parseInWorker(await zipParts(parts),'level-results')).toEqual(rows);
    parts['xl/worksheets/sheet2.xml']=parts['xl/worksheets/sheet2.xml'].replace('<is><t xml:space="preserve">75</t></is>','<f>1+1</f><v>2</v>');
    await expect(parseInWorker(await zipParts(parts),'level-results')).rejects.toThrow();
  });

});
