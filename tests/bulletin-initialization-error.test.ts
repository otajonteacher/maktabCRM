import { describe, expect, it } from "vitest";
import { Prisma } from "@prisma/client";
import { BulletinInitializationError } from "../apps/api/src/bulletin-initialization-error";

const secret = "synthetic-password-person-cookie-postgresql-private-host";
describe("private bulletin initialization diagnostics", () => {
  it("does not project arbitrary error fields or private messages", () => {
    const error = Object.assign(new Error(secret), {
      code: secret,
      query: secret,
      meta: { code: secret, message: secret, params: [secret] },
    });
    const failure = new BulletinInitializationError("INITIALIZE", error);
    expect(failure.getStatus()).toBe(500);
    expect(failure.getResponse()).toEqual({
      message:
        "Axborotnoma sozlamalari yuklanmadi. Texnik kod: BLT-INITIALIZE-INTERNAL.",
    });
    expect(JSON.stringify(failure.getResponse())).not.toContain(secret);
  });
  it("classifies a timeout without exposing its message", () => {
    const error = new Prisma.PrismaClientKnownRequestError(secret, {
      code: "P2028",
      clientVersion: "synthetic",
    });
    expect(
      new BulletinInitializationError("INITIALIZE", error).getResponse(),
    ).toEqual({
      message:
        "Axborotnoma sozlamalari yuklanmadi. Texnik kod: BLT-INITIALIZE-P2028.",
    });
  });
  it("recognizes both raw-query and adapter SQL states", () => {
    for (const meta of [
      { code: "42501", message: secret },
      {
        driverAdapterError: {
          cause: { originalCode: "42501", originalMessage: secret },
        },
      },
    ]) {
      const error = new Prisma.PrismaClientKnownRequestError(secret, {
        code: "P2010",
        clientVersion: "synthetic",
        meta,
      });
      const response = new BulletinInitializationError(
        "COMMIT",
        error,
      ).getResponse();
      expect(response).toEqual({
        message:
          "Axborotnoma sozlamalari yuklanmadi. Texnik kod: BLT-COMMIT-P2010-42501.",
      });
      expect(JSON.stringify(response)).not.toContain(secret);
    }
  });
  it("recognizes a stale client without copying validation details", () => {
    const error = new Prisma.PrismaClientValidationError(secret, {
      clientVersion: "synthetic",
    });
    expect(
      new BulletinInitializationError("TEMPLATES", error).getResponse(),
    ).toEqual({
      message:
        "Axborotnoma sozlamalari yuklanmadi. Texnik kod: BLT-TEMPLATES-CLIENT.",
    });
  });
  it("fails closed for arbitrary stages and throwing error getters", () => {
    const error = Object.defineProperty({}, "meta", {
      get() {
        throw new Error(secret);
      },
    });
    const response = new BulletinInitializationError(
      secret as "SESSION",
      error,
    ).getResponse();
    expect(response).toEqual({
      message:
        "Axborotnoma sozlamalari yuklanmadi. Texnik kod: BLT-UNKNOWN-INTERNAL.",
    });
    expect(JSON.stringify(response)).not.toContain(secret);
  });
});
