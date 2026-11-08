import {
  Injectable,
  ForbiddenException,
  NotFoundException,
} from "@nestjs/common";
import { BulletinCore } from "./bulletin-core";
import { CommunicationsService } from "./communications";
import { AuthRequest } from "./security";
import { CommunityQuery } from "./community-dto";
import { BulletinInboxQuery } from "./bulletin-dto";
@Injectable()
export class BulletinInbox {
  constructor(
    readonly core: BulletinCore,
    readonly legacy: CommunicationsService,
  ) {}
  async data(r: AuthRequest, q: BulletinInboxQuery, unreadOnly = false) {
    const inbox = await this.legacy.inbox(
      r,
      Object.assign(new CommunityQuery(), {
        page: q.page,
        kind:
          q.tab === "messages"
            ? "MESSAGE"
            : q.tab === "announcements"
              ? "ANNOUNCEMENT"
              : undefined,
      }),
      unreadOnly,
    );
    return this.core.run(r, async (tx) => {
      const receipts = await tx.communicationRecipient.findMany({
          where: {
            schoolId: r.actor.schoolId,
            id: { in: inbox.items.map((p: any) => p.receiptId) },
            userId: r.actor.id,
          },
          select: {
            id: true,
            communicationId: true,
            acknowledgedAt: true,
            seenAt: true,
          },
        }),
        posts = await tx.bulletinPost.findMany({
          where: {
            schoolId: r.actor.schoolId,
            currentId: { in: receipts.map((p) => p.communicationId) },
          },
          select: {
            id: true,
            currentId: true,
            category: true,
            mandatory: true,
            requireAck: true,
            banner: true,
            attachmentId: true,
            eventAt: true,
          },
        });
      return {
        ...inbox,
        items: inbox.items.map((item: any) => {
          const receipt = receipts.find((p) => p.id === item.receiptId),
            post = posts.find((p) => p.currentId === receipt?.communicationId);
          return {
            ...item,
            category: post?.category ?? "GENERAL",
            mandatory: post?.mandatory ?? false,
            banner: post?.banner ?? false,
            requireAck: post?.requireAck ?? false,
            acknowledgedAt: receipt?.acknowledgedAt ?? null,
            seenAt: receipt?.seenAt ?? null,
            attachmentId: post?.attachmentId ?? null,
            postId: post?.id ?? null,
          };
        }),
        oneWay: true,
        telegramReady: false,
      };
    });
  }
  mark(r: AuthRequest, id: string, kind: "SEEN" | "READ" | "ACK") {
    return this.core.run(
      r,
      async (tx) => {
        const x = await tx.communicationRecipient.findFirst({
          where: { id, schoolId: r.actor.schoolId, userId: r.actor.id },
        });
        if (x?.renderedBody) {
          if (!(await this.legacy.eligible(tx, r, x)))
            throw new NotFoundException();
          const c = await tx.communication.findFirst({
            where: {
              id: x.communicationId,
              schoolId: r.actor.schoolId,
              status: "PUBLISHED",
              publishAt: { lte: new Date() },
              OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
            },
          });
          if (
            !c ||
            x.platformHidden ||
            x.suppressedReason ||
            (x.availableAt && x.availableAt > new Date())
          )
            throw new NotFoundException();
          const p = await tx.bulletinPost.findFirst({
            where: { schoolId: r.actor.schoolId, currentId: c.id },
          });
          if (!p) throw new NotFoundException();
          await tx.communicationRecipient.update({
            where: { id },
            data: {
              seenAt: x.seenAt ?? new Date(),
              ...(kind !== "SEEN" ? { readAt: x.readAt ?? new Date() } : {}),
              ...(kind === "ACK"
                ? { acknowledgedAt: x.acknowledgedAt ?? new Date() }
                : {}),
            },
          });
        } else if (kind !== "SEEN") await this.legacy.readIn(tx, r, id, true);
        else throw new NotFoundException();
        await this.core.record(tx, r, "RECEIPT_" + kind, id, { kind });
        return { ok: true };
      },
      true,
    );
  }
  async allRead(r: AuthRequest) {
    let marked = 0;
    for (let n = 0; n < 20; n++) {
      const d = await this.data(
        r,
        Object.assign(new BulletinInboxQuery(), { page: 1 }),
        true,
      );
      for (const p of d.items as any[])
        if (!p.readAt) {
          await this.mark(r, p.receiptId, "READ");
          marked++;
        }
      if (!d.hasNext) return { marked, hasNext: false };
    }
    return { marked, hasNext: true };
  }
  async banner(r: AuthRequest) {
    if (r.actor.role !== "DIRECTOR") {
      const d = await this.data(
        r,
        Object.assign(new BulletinInboxQuery(), { tab: "announcements" }),
      );
      const item = d.items.find((p: any) => p.pinned && p.banner);
      return item
        ? { id: item.postId, title: item.title, body: item.body }
        : null;
    }
    return this.core.run(r, async (tx) => {
      const rows = await tx.$queryRaw<
        { id: string; title: string; body: string }[]
      >`SELECT b.id,c.title,c.body FROM "BulletinPost" b JOIN "Communication" c ON c.id=b."currentId" AND c."schoolId"=b."schoolId" WHERE b."schoolId"=${r.actor.schoolId} AND b.kind='ANNOUNCEMENT' AND b.state='PUBLISHED' AND b.banner AND c.pinned AND c.status='PUBLISHED' AND c."publishAt"<=${new Date()} AND (c."expiresAt" IS NULL OR c."expiresAt">${new Date()}) ORDER BY c."publishAt" DESC,b.id LIMIT 1`;
      return rows[0]
        ? { ...rows[0], href: "/dashboard/announcements?post=" + rows[0].id }
        : null;
    });
  }
}
