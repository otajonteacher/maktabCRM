import { allowedOperationalPage, bulletinKindPage, operationalGrant } from "./operational-page-permissions";
import {
  Injectable,
  NotFoundException,
  ForbiddenException,
} from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { BulletinCore } from "./bulletin-core";
import { BulletinPosts } from "./bulletin-posts";
import { AuthRequest } from "./security";
import { requireSender } from "./bulletin-access";
import { sanitizeExcuseDocument } from "./excuse-document";
import { decrypt, encrypt } from "./crypto";
import { CommunicationsService } from "./communications";
@Injectable()
export class BulletinFiles {
  constructor(
    readonly core: BulletinCore,
    readonly posts: BulletinPosts,
    readonly legacy: CommunicationsService,
  ) {}
  async upload(
    r: AuthRequest,
    file?: { buffer: Buffer; size: number; originalname: string },
  ) {
    await this.core.run(r, async (_tx, a) => requireSender(a));
    const result = await sanitizeExcuseDocument(r.actor.id, file),
      id = randomUUID(),
      name = (file?.originalname ?? "ilova")
        .replace(/[\r\n\u0000-\u001f\/\\<>]/g, "_")
        .slice(0, 110);
    return this.core.run(
      r,
      async (tx, a) => {
        requireSender(a);
        if (
          (await tx.bulletinAttachment.count({
            where: {
              schoolId: r.actor.schoolId,
              ownerId: r.actor.id,
              createdAt: { gte: new Date(Date.now() - 3600000) },
            },
          })) >= 20
        )
          this.core.error("Bir soatda 20 ta ilovagacha.", 429);
        await tx.bulletinAttachment.create({
          data: {
            id,
            schoolId: r.actor.schoolId,
            ownerId: r.actor.id,
            name,
            mime: result.mime,
            size: result.bytes.length,
            encrypted: encrypt(
              JSON.stringify({
                purpose: "bulletin-file",
                id,
                bytes: result.bytes.toString("base64"),
              }),
            ),
            expiresAt: new Date(Date.now() + 3600000),
          },
        });
        await this.core.record(tx, r, "ATTACHMENT_UPLOADED", id, {
          mime: result.mime,
          size: result.bytes.length,
        });
        result.bytes.fill(0);
        return { id, name, mime: result.mime, size: result.bytes.length };
      },
      true,
    );
  }
  get(r: AuthRequest, id: string) {
    return this.core.run(r, async (tx, a) => {
      const file = await tx.bulletinAttachment.findFirst({
        where: { id, schoolId: r.actor.schoolId },
      });
      if (!file) throw new NotFoundException();
      const posts = await tx.bulletinPost.findMany({
        where: { schoolId: r.actor.schoolId, attachmentId: id },
        select: {
          id: true,
          ownerId: true,
          currentId: true,
          state: true,
          category: true,
          kind: true,
        },
        take: 100,
      });
      const scoped = operationalGrant(r, "bulletin")?.pagePermissions != null;
      let allowed = (!scoped || !posts.length) && file.ownerId === r.actor.id && file.expiresAt > new Date();
      for (const p of posts) {
        try {
          if (allowedOperationalPage(r, "bulletin", bulletinKindPage(p.kind))) {
            await this.posts.target(tx, r, a, p.id);
            allowed = true;
            break;
          }
        } catch (e) {
          if (
            !(e instanceof NotFoundException || e instanceof ForbiddenException)
          )
            throw e;
        }
        if (p.state !== "PUBLISHED" || !allowedOperationalPage(r, "bulletin", "inbox")) continue;
        const c = await tx.communication.findFirst({
          where: {
            id: p.currentId,
            schoolId: r.actor.schoolId,
            status: "PUBLISHED",
            publishAt: { lte: new Date() },
            OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
          },
        });
        if (!c) continue;
        const receipt = await tx.communicationRecipient.findFirst({
          where: {
            schoolId: r.actor.schoolId,
            communicationId: c.id,
            userId: r.actor.id,
            suppressedReason: null,
            platformHidden: false,
            OR: [{ availableAt: null }, { availableAt: { lte: new Date() } }],
          },
        });
        if (receipt && (await this.legacy.eligible(tx, r, receipt))) {
          allowed = true;
          break;
        }
      }
      if (!allowed) throw new NotFoundException();
      let content: { purpose: string; id: string; bytes: string };
      try {
        content = JSON.parse(decrypt(file.encrypted));
      } catch {
        this.core.error("Ilova ochilmadi.", 409);
      }
      if (content!.purpose !== "bulletin-file" || content!.id !== id)
        this.core.error("Ilova nusxasi mos emas.", 409);
      await this.core.record(tx, r, "ATTACHMENT_DOWNLOADED", id, {
        mime: file.mime,
        size: file.size,
      });
      return { bytes: Buffer.from(content!.bytes, "base64"), mime: file.mime };
    });
  }
}
