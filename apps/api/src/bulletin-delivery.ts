import { Injectable } from "@nestjs/common";
import { Communication, CommunicationRecipient } from "@prisma/client";
import { BulletinCore } from "./bulletin-core";
import { BulletinTx } from "./bulletin-types";
import { bulletinAccess, requireSender } from "./bulletin-access";
import { BulletinSelector } from "./bulletin-dto";
import { AuthRequest } from "./security";
import { nextOpen, optionalPreference } from "./bulletin-policy";
/** Fresh authorization at the outbox boundary. No browser session is reused. */
@Injectable()
export class BulletinDelivery {
  constructor(readonly core: BulletinCore) {}
  async workerContext(tx: BulletinTx, sid: string) {
    const u = await tx.user.findFirst({
      where: { schoolId: sid, role: "DIRECTOR", active: true },
      select: { id: true },
    });
    if (!u) return false;
    await tx.$queryRaw`SELECT set_config('app.bulletin_school',${sid},true),set_config('app.bulletin_actor',${u.id},true),set_config('app.bulletin_worker','1',true),set_config('app.bulletin_session','',true)`;
    return true;
  }
  async check(
    tx: BulletinTx,
    r: AuthRequest,
    c: Communication,
    p: CommunicationRecipient,
  ) {
    if (!(await this.workerContext(tx, c.schoolId)))
      return { phone: "", wait: false };
    const revision = await tx.bulletinRevision.findFirst({
      where: { schoolId: c.schoolId, communicationId: c.id },
    });
    if (!revision) return { phone: "", wait: false };
    const post = await tx.bulletinPost.findFirst({
      where: { schoolId: c.schoolId, id: revision.postId, state: "PUBLISHED" },
    });
    if (!post) return { phone: "", wait: false };
    const owner = await tx.user.findFirst({
      where: { schoolId: c.schoolId, id: post.ownerId, active: true },
    });
    if (!owner) return { phone: "", wait: false };
    const author = {
      actor: {
        id: owner.id,
        name: owner.name,
        login: owner.login,
        role: owner.role,
        schoolId: owner.schoolId,
        securityVersion: owner.securityVersion,
      },
    } as AuthRequest;
    const a = await bulletinAccess(tx, author, "create"),
      sender = await bulletinAccess(tx, r, "create");
    try {
      if (!a.send || !sender.send) return { phone: "", wait: false };
      requireSender(a, post.category);
      requireSender(sender, post.category);
    } catch {
      return { phone: "", wait: false };
    }
    const pref = p.userId
      ? await tx.bulletinPreference.findUnique({
          where: {
            schoolId_userId: { schoolId: c.schoolId, userId: p.userId },
          },
        })
      : null;
    if (
      !post.mandatory &&
      pref &&
      (!pref.sms || !pref[optionalPreference(post.category)])
    )
      return { phone: "", wait: false };
    const settings = await this.core.settings(tx, c.schoolId),
      now = new Date();
    if (nextOpen(now, settings, post.mandatory) > now)
      return { phone: "", wait: true };
    const selector = Object.assign(new BulletinSelector(), post.selector, {
      profileKind: p.profileKind,
      ids: [p.profileId],
    });
    const live = await this.core
      .resolve(
        tx,
        author,
        a,
        selector,
        post.category,
        (post.selector as { sourceStudentIds?: string[] }).sourceStudentIds,
      )
      .catch((e) => {
        if (e?.getStatus?.() === 404 || e?.getStatus?.() === 403) return [];
        throw e;
      });
    const recipient = live.find(
      (x) =>
        x.key === p.recipientKey &&
        x.userId === p.userId &&
        p.studentIds.every((id) => x.studentIds.includes(id)),
    );
    return { phone: recipient?.phone ?? "", wait: false };
  }
}
