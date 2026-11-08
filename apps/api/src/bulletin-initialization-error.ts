import { Prisma } from "@prisma/client";
import { CommunityError } from "./community-core";

export type BulletinInitializationStage =
  | "SESSION"
  | "INITIALIZE"
  | "CHOICES"
  | "TEMPLATES"
  | "SETTINGS"
  | "BUDGET"
  | "COMMIT";
const stages: readonly string[] = [
  "SESSION",
  "INITIALIZE",
  "CHOICES",
  "TEMPLATES",
  "SETTINGS",
  "BUDGET",
  "COMMIT",
];
const clientCodes: readonly string[] = [
  "P1000",
  "P1001",
  "P1002",
  "P1008",
  "P1010",
  "P1011",
  "P1017",
  "P2000",
  "P2002",
  "P2003",
  "P2004",
  "P2010",
  "P2011",
  "P2021",
  "P2022",
  "P2023",
  "P2024",
  "P2028",
  "P2034",
];
const sqlStates: readonly string[] = [
  "08000",
  "08001",
  "08003",
  "08006",
  "0A000",
  "22001",
  "22003",
  "22P02",
  "23502",
  "23503",
  "23505",
  "23514",
  "25P02",
  "40001",
  "40P01",
  "42501",
  "42703",
  "42704",
  "42804",
  "42883",
  "42P01",
  "53000",
  "53100",
  "53200",
  "53300",
  "53400",
  "55P03",
  "57014",
  "57P01",
  "P0001",
];
const record = (v: unknown): Record<string, unknown> =>
  v !== null && typeof v === "object" ? (v as Record<string, unknown>) : {};

// Only fixed classifications leave the server. Never copy messages, SQL,
// connection details, metadata, identifiers, stack traces or error properties.
export class BulletinInitializationError extends CommunityError {
  constructor(stage: BulletinInitializationStage, error: unknown) {
    let family = "INTERNAL",
      state: string | undefined;
    try {
      const root = record(error),
        meta = record(root.meta),
        driver = record(record(meta.driverAdapterError).cause),
        cause = record(root.cause);
      if (typeof root.code === "string" && clientCodes.includes(root.code))
        family = root.code;
      else if (error instanceof Prisma.PrismaClientValidationError)
        family = "CLIENT";
      else if (error instanceof Prisma.PrismaClientInitializationError)
        family = "CONNECT";
      else if (error instanceof Prisma.PrismaClientUnknownRequestError)
        family = "DRIVER";
      state = [
        meta.code,
        driver.originalCode,
        driver.code,
        cause.originalCode,
        cause.code,
        root.originalCode,
        root.code,
      ].find(
        (v): v is string => typeof v === "string" && sqlStates.includes(v),
      );
    } catch {
      /* Do not let an error getter expose its own exception. */
    }
    const diagnostic = [
      "BLT",
      stages.includes(stage) ? stage : "UNKNOWN",
      family,
      ...(state ? [state] : []),
    ].join("-");
    super(
      `Axborotnoma sozlamalari yuklanmadi. Texnik kod: ${diagnostic}.`,
      500,
    );
  }
}
