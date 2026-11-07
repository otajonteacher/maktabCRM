import { describe, it, expect } from "vitest";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url),
  { financeArithmetic } = require("../apps/api/dist/finance-import-arithmetic");
describe("bounded finance arithmetic", () => {
  it.each([
    ["=5000000*0.5", "2500000.00"],
    ["=(100+20)/3", "40.00"],
    ["=1/3", "0.33"],
    ["=0.1+0.2", "0.30"],
    ["=-5+10", "5.00"],
    ["=C2+D2", "150.00"],
    ["=$C$2*0.5", "50.00"],
  ])("calculates %s exactly and rounds once", (f, result) =>
    expect(financeArithmetic(f, ["", "", "100", "50"], 2, [2, 3]).value).toBe(
      result,
    ),
  );
  it.each([
    "=SUM(C2:D2)",
    "=IF(1,2,3)",
    '=WEBSERVICE("https://example.com")',
    "=C3+1",
    "=Sheet1!C2",
    "=A2+1",
    "=C2:D2",
    "=1/0",
    "=1e10",
    "=1**2",
    "=2^3",
    "=1;2",
    "=1+",
    "=NaN",
    "=Infinity",
    "=9999999999999999999999999",
    "=1-2",
    "=((((((((((((((1))))))))))))))",
  ])("rejects %s", (f) =>
    expect(() =>
      financeArithmetic(f, ["", "", "100", "50"], 2, [2, 3]),
    ).toThrow(),
  );
  it("rejects formula references to another formula or itself", () =>
    expect(() =>
      financeArithmetic("=D2", ["", "", "100", "=C2/2"], 2, [2, 3]),
    ).toThrow());
});

describe("finance-only OOXML exception", () => {
  it("keeps formulas rejected in existing employee/student/timetable parsers", async () => {
    const {
      templateParts,
      zipParts,
      parseTeacherXlsx,
    } = require("../apps/api/dist/teacher-xlsx");
    const parts = templateParts(
      [["X-001", "Synthetic", "Teacher", "", "", "2026-01-01", ""]],
      "teachers",
    );
    parts["xl/worksheets/sheet2.xml"] = parts[
      "xl/worksheets/sheet2.xml"
    ].replace(/<c r="C2"[^>]*>.*?<\/c>/, '<c r="C2"><f>1+1</f><v>2</v></c>');
    await expect(
      parseTeacherXlsx(await zipParts(parts), "teachers"),
    ).rejects.toThrow();
  });
});
