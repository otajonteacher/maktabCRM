import { Injectable, NotFoundException } from "@nestjs/common";
import { randomUUID, randomBytes } from "node:crypto";
import * as argon2 from "argon2";
import { SecurityCore, SecurityError } from "./security-core";
import { SecurityAccounts } from "./security-accounts";
import { SecurityImportConfirm, SecurityReason } from "./security-dto";
import type { AuthRequest } from "./security";
import { parseInWorker, zipParts } from "./teacher-xlsx";
import { workbookParts, worksheet } from "./xlsx-workbook";
import { canonical, digest, encrypt, decrypt } from "./crypto";
import { maskedPhone } from "./security-catalog";
type PreviewRow = {
  number: number;
  id: string | null;
  name: string;
  phone: string;
  position: string;
  role: string;
  state: "NEW" | "EXISTING" | "ERROR";
  message: string;
  fingerprint: string;
};
const fingerprint = (p: any) =>
  digest(
    "security-staff:" +
      canonical({
        id: p.id,
        version: p.version,
        phone: p.phone,
        userId: p.userId,
        status: p.employmentStatus,
        active: p.active,
        staffType: p.staffType,
      }),
  );
@Injectable()
export class SecurityImports {
  constructor(
    readonly core: SecurityCore,
    readonly accounts: SecurityAccounts,
  ) {}
  async template(r: AuthRequest) {
    return this.core.run(
      r,
      async () => ({
        bytes: await zipParts(
          workbookParts([
            {
              name: "Yoriqnoma",
              xml: worksheet(
                [
                  ["maktabcrm:security-accounts:v1"],
                  [
                    "Faqat mavjud kadr yozuvi uchun. F.I.O., telefon va lavozim kadrlardagi qiymat bilan mos bo‘lsin. Rol fayldan berilmaydi. 200 qatorgacha.",
                  ],
                  [
                    "Faqat Malumotlar varag‘i import qilinadi. Formula, makros, tashqi bog‘lanish va qo‘shimcha ustun rad etiladi.",
                  ],
                ],
                [110],
              ),
            },
            {
              name: "Malumotlar",
              xml: worksheet(
                [["Xodim kodi", "F.I.O.", "Telefon", "Lavozim"]],
                [25, 35, 25, 25],
              ),
            },
            {
              name: "Namuna",
              xml: worksheet(
                [
                  ["Xodim kodi", "F.I.O.", "Telefon", "Lavozim"],
                  ["XODIM001", "Namuna xodim", "+998901234567", "O‘qituvchi"],
                ],
                [25, 35, 25, 25],
              ),
            },
          ]),
        ),
        mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        name: "xodim_hisoblari_shablon.xlsx",
      }),
      "director",
    );
  }
  async preview(
    r: AuthRequest,
    file: { buffer: Buffer; originalname: string },
    reason: string,
  ) {
    await this.core.run(r, async () => true, "director");
    if (
      !file ||
      !file.originalname.toLowerCase().endsWith(".xlsx") ||
      !file.buffer.length ||
      file.buffer.length > 2 * 1024 * 1024
    )
      throw new SecurityError("Faqat 2 MiBgacha haqiqiy XLSX fayl.");
    let values: string[][];
    try {
      values = await parseInWorker(file.buffer, "security-accounts");
    } catch {
      throw new SecurityError(
        "XLSX tuzilishi yaroqsiz. Shablondan foydalaning; formula, makros va rol ustuni qabul qilinmaydi.",
      );
    }
    if (!values.length || values.length > 200)
      throw new SecurityError("1–200 qator bo‘lishi kerak.", 413);
    return this.core.run(
      r,
      async (tx) => {
        if (
          (await tx.securityImport.count({
            where: {
              schoolId: r.actor.schoolId,
              ownerId: r.actor.id,
              expiresAt: { gt: new Date() },
            },
          })) >= 5
        )
          throw new SecurityError("Faol importlar soni chegaraga yetdi.", 429);
        const codes = [
            ...new Set(values.map((v) => v[0]?.trim()).filter(Boolean)),
          ],
          people = await tx.staffProfile.findMany({
            where: { schoolId: r.actor.schoolId, employeeNo: { in: codes } },
            select: {
              id: true,
              employeeNo: true,
              lastName: true,
              firstName: true,
              middleName: true,
              phone: true,
              position: true,
              staffType: true,
              kind: true,
              active: true,
              employmentStatus: true,
              version: true,
              userId: true,
            },
          }),
          seen = new Set<string>(),
          rows: PreviewRow[] = values.map((v, i) => {
            const code = v[0]?.trim() ?? "",
              p = people.find((p) => p.employeeNo === code),
              name = (v[1] ?? "").trim().slice(0, 200),
              clean = (s: string) =>
                s.toLocaleLowerCase().replace(/\s+/g, " ").trim(),
              numbers = (s: string) => s.replace(/\D/g, "");
            let state: PreviewRow["state"] = "NEW",
              message = "Yangi, bir martalik taklif yaratiladi";
            if (!p || seen.has(code)) {
              state = "ERROR";
              message = p
                ? "Faylda takrorlangan xodim"
                : "Kadrlar yozuvi topilmadi";
            } else if (
              !p.active ||
              !["ACTIVE", "PROBATION"].includes(p.employmentStatus)
            ) {
              state = "ERROR";
              message = "Faol xodim emas";
            } else if (
              numbers(v[2] ?? "") !== numbers(p.phone) ||
              !/^998\d{9}$/.test(numbers(p.phone))
            ) {
              state = "ERROR";
              message = "Telefon asosiy kadrlar bazasiga mos emas";
            } else if (
              clean(name) !==
                clean(
                  [p.lastName, p.firstName, p.middleName]
                    .filter(Boolean)
                    .join(" "),
                ) ||
              clean(v[3] ?? "") !== clean(p.position)
            ) {
              state = "ERROR";
              message = "F.I.O. yoki lavozim kadrlar bazasiga mos emas";
            } else if (p.userId) {
              state = "EXISTING";
              message = "Hisob mavjud, o‘tkaziladi";
            }
            seen.add(code);
            return {
              number: i + 1,
              id: p?.id ?? null,
              name,
              phone: maskedPhone(v[2] ?? ""),
              position: (v[3] ?? "").slice(0, 100),
              role:
                p?.kind === "TEACHER"
                  ? "TEACHER"
                  : p?.staffType === "ACCOUNTANT"
                    ? "ACCOUNTANT"
                    : ["OIBDO", "MMIBDO"].includes(p?.staffType ?? "")
                      ? "DEPUTY"
                      : p?.staffType === "CASHIER"
                        ? "CASHIER"
                        : "LIMITED",
              state,
              message,
              fingerprint: p ? fingerprint(p) : "",
            };
          });
        const id = randomUUID(),
          payload = {
            purpose: "security-account-import:v1",
            id,
            schoolId: r.actor.schoolId,
            ownerId: r.actor.id,
            rows,
            index: 0,
            links: [],
          },
          job = await tx.securityImport.create({
            data: {
              id,
              schoolId: r.actor.schoolId,
              ownerId: r.actor.id,
              ownerVersion: r.actor.securityVersion,
              payloadEncrypted: encrypt(JSON.stringify(payload)),
              sourceHash: digest(file.buffer.toString("base64")),
              total: rows.length,
              expiresAt: new Date(Date.now() + 30 * 60000),
            },
          });
        await this.core.record(
          tx,
          r,
          "IMPORT_PREVIEWED",
          id,
          {
            rows: rows.length,
            new: rows.filter((x) => x.state === "NEW").length,
            existing: rows.filter((x) => x.state === "EXISTING").length,
            errors: rows.filter((x) => x.state === "ERROR").length,
          },
          reason,
        );
        return {
          id,
          version: 0,
          expiresAt: job.expiresAt,
          rows: rows.map(({ fingerprint, ...x }) => x),
          newCount: rows.filter((x) => x.state === "NEW").length,
          existingCount: rows.filter((x) => x.state === "EXISTING").length,
          errorCount: rows.filter((x) => x.state === "ERROR").length,
        };
      },
      "director",
    );
  }
  unpack(job: any, r: AuthRequest) {
    if (
      job.ownerId !== r.actor.id ||
      job.ownerVersion !== r.actor.securityVersion ||
      job.expiresAt <= new Date()
    )
      throw new SecurityError("Import muddati yoki vakolati o‘zgargan.", 410);
    let p: any;
    try {
      p = JSON.parse(decrypt(job.payloadEncrypted));
    } catch {
      throw new SecurityError("Import yaroqsiz.", 410);
    }
    if (
      p.purpose !== "security-account-import:v1" ||
      p.id !== job.id ||
      p.schoolId !== r.actor.schoolId ||
      p.ownerId !== r.actor.id
    )
      throw new SecurityError("Import yaroqsiz.", 410);
    return p;
  }
  async confirm(r: AuthRequest, b: SecurityImportConfirm) {
    const plan = await this.core.run(
      r,
      async (tx) => {
        const job = await tx.securityImport.findFirst({
          where: { id: b.id, schoolId: r.actor.schoolId, ownerId: r.actor.id },
        });
        if (!job) throw new NotFoundException();
        const p = this.unpack(job, r);
        if (job.state === "COMPLETED") return { done: true, job };
        if (job.version !== b.version)
          throw new SecurityError("Import holati o‘zgargan.", 409);
        return {
          done: false,
          job,
          p,
          batch: p.rows.slice(p.index, p.index + 5) as PreviewRow[],
        };
      },
      "director",
    );
    if (plan.done)
      return {
        id: b.id,
        version: plan.job.version,
        done: true,
        accepted: plan.job.accepted,
      };
    const hashes = new Map<string, string>();
    for (const row of plan.batch!.filter((x) => x.state === "NEW"))
      hashes.set(
        row.id!,
        await argon2.hash(randomBytes(32), {
          type: argon2.argon2id,
          memoryCost: 65536,
          timeCost: 3,
        }),
      );
    return this.core.run(
      r,
      async (tx) => {
        await tx.$queryRaw`SELECT id FROM "SecurityImport" WHERE id=${b.id}::uuid AND "schoolId"=${r.actor.schoolId} FOR UPDATE`;
        const job = await tx.securityImport.findFirst({
          where: { id: b.id, schoolId: r.actor.schoolId, ownerId: r.actor.id },
        });
        if (!job || job.version !== b.version)
          throw new SecurityError("Import holati o‘zgargan.", 409);
        const p = this.unpack(job, r);
        let accepted = job.accepted;
        for (const row of p.rows.slice(p.index, p.index + 5) as PreviewRow[]) {
          if (row.state !== "NEW") continue;
          const person = await tx.staffProfile.findFirst({
            where: { id: row.id!, schoolId: r.actor.schoolId },
            select: {
              id: true,
              version: true,
              phone: true,
              userId: true,
              employmentStatus: true,
              active: true,
              staffType: true,
            },
          });
          if (!person || fingerprint(person) !== row.fingerprint)
            throw new SecurityError(
              "Kadrlar ma’lumoti o‘zgargan. Faylni qayta tekshiring.",
              409,
            );
          const invite = await this.accounts.inviteInTx(
            tx,
            r,
            { type: "STAFF", profileId: row.id!, reason: b.reason },
            hashes.get(row.id!)!,
          );
          p.links.push({
            name: row.name,
            phone: row.phone,
            url: invite.url,
            expiresAt: invite.expiresAt,
          });
          accepted++;
        }
        p.index = Math.min(p.rows.length, p.index + 5);
        const done = p.index >= p.rows.length;
        await tx.securityImport.update({
          where: { id: b.id },
          data: {
            accepted,
            state: done ? "COMPLETED" : "RUNNING",
            payloadEncrypted: encrypt(JSON.stringify(p)),
            version: { increment: 1 },
          },
        });
        await this.core.record(
          tx,
          r,
          "IMPORT_BATCH_CREATED",
          b.id,
          { accepted, done, version: b.version + 1 },
          b.reason,
        );
        return {
          id: b.id,
          version: b.version + 1,
          done,
          accepted,
          processed: p.index,
          total: p.rows.length,
        };
      },
      "director",
    );
  }
  file(r: AuthRequest, id: string, b: SecurityReason) {
    return this.core.run(
      r,
      async (tx) => {
        const job = await tx.securityImport.findFirst({
          where: {
            id,
            schoolId: r.actor.schoolId,
            ownerId: r.actor.id,
            state: "COMPLETED",
          },
        });
        if (!job) throw new NotFoundException();
        const day = new Intl.DateTimeFormat("sv-SE", {
          timeZone: "Asia/Tashkent",
        }).format(new Date());
        if (
          (await tx.auditEvent.count({
            where: {
              actorId: r.actor.id,
              action: {
                in: [
                  "SECURITY_EXPORT_CREATED",
                  "SECURITY_FILE_DELIVERED",
                  "SECURITY_INVITE_EXPORT_CREATED",
                ],
              },
              createdAt: { gte: new Date(day + "T00:00:00+05:00") },
            },
          })) >= 5
        )
          throw new SecurityError("Kunlik eksport limiti — 5 ta.", 429);
        const p = this.unpack(job, r),
          watermark =
            r.actor.name +
            " · " +
            new Date().toISOString() +
            " · " +
            digest(id).slice(0, 12);
        const bytes = await zipParts(
          workbookParts([
            {
              name: "Takliflar",
              xml: worksheet(
                [
                  ["Shaxsiy bir martalik takliflar"],
                  [watermark],
                  ["F.I.O.", "Telefon (niqobli)", "Taklif havolasi", "Muddati"],
                  ...p.links.map((x: any) => [
                    x.name,
                    x.phone,
                    x.url,
                    new Date(x.expiresAt).toISOString(),
                  ]),
                ],
                [35, 25, 100, 30],
              ),
            },
          ]),
        );
        await this.core.record(
          tx,
          r,
          "INVITE_EXPORT_CREATED",
          id,
          { rows: p.links.length, watermark: digest(id).slice(0, 12) },
          b.reason,
        );
        return {
          bytes,
          mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          name: "xodim_takliflari.xlsx",
        };
      },
      "director",
    );
  }
}
