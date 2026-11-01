import { describe, expect, it } from "vitest";
import { Prisma } from "@prisma/client";
import { examStorageError } from "../apps/api/src/exam-storage-error";

const privateText =
  "Synthetic SQL with private connection/password and pupil answer";
const error = (code: string, meta = {}) =>
  new Prisma.PrismaClientKnownRequestError(privateText, {
    code,
    clientVersion: "synthetic",
    meta,
  });
describe("exam schema error privacy", () => {
  it.each([
    error("P2021"),
    error("P2022"),
    error("P2010", { code: "42P01" }),
    error("P2010", { code: "42703" }),
  ])(
    "reports the upgrade requirement without copying database details",
    (cause) => {
      const result = examStorageError(cause, "/api/exam-studio/list?page=1");
      expect(result?.getStatus()).toBe(503);
      expect(result?.getResponse()).toMatchObject({
        code: "EXAM_STORAGE_UPGRADE_REQUIRED",
      });
      expect(JSON.stringify(result?.getResponse())).not.toContain(privateText);
      expect(JSON.stringify(result?.getResponse())).not.toMatch(
        /Prisma|password|pupil|SQL/,
      );
    },
  );
  it("does not disguise permission, validation or unrelated application failures as an upgrade", () => {
    for (const path of ["/api/journal", "/api/exam-studio-unrelated/list"])
      expect(examStorageError(error("P2022"), path)).toBeNull();
    for (const cause of [
      error("P2010", { code: "42501" }),
      error("P2025"),
      new Error(privateText),
      { code: "P2022", message: privateText },
    ])
      expect(examStorageError(cause, "/api/exams")).toBeNull();
  });
});
