import { Injectable, OnModuleInit, OnModuleDestroy } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { Database } from './database';
import { SubstitutionService } from './substitutions';
import { SmsProvider } from './sms-provider';
import { AuthRequest } from './security';
import { schoolClock } from './school-clock';
import { dateOnly } from './student-rules';
import { audit } from './audit';
import { digest } from './crypto';
export async function noticeRecipient(tx: Prisma.TransactionClient, n: {
    schoolId: string;
    substitutionId: string;
    profileKind: string;
    profileId: string;
    userId: string | null;
}) {
    const s = await tx.lessonSubstitution.findFirst({ where: { id: n.substitutionId, schoolId: n.schoolId } });
    if (!s)
        return null;
    if (n.profileKind === 'STAFF') {
        const p = await tx.staffProfile.findFirst({ where: { id: n.profileId, schoolId: n.schoolId, active: true, employmentStatus: { in: ['ACTIVE', 'PROBATION'] }, startDate: { lte: dateOnly(schoolClock().date) }, OR: [{ endDate: null }, { endDate: { gte: dateOnly(schoolClock().date) } }] }, select: { phone: true, userId: true } });
        return p && p.userId === n.userId ? p : null;
    }
    const day = dateOnly(s.date.toISOString().slice(0, 10)), now = new Date();
    return tx.guardian.findFirst({ where: { id: n.profileId, schoolId: n.schoolId, userId: n.userId, active: true, cabinetBlocked: false, deletedAt: null, mergedIntoId: null, notifyAnnouncements: true, students: { some: { schoolId: n.schoolId, notifications: true, validFrom: { lte: now }, OR: [{ validTo: null }, { validTo: { gt: now } }], student: { status: { in: ['ACTIVE', 'PROBATION'] }, enrollments: { some: { schoolId: n.schoolId, classId: { in: s.classIds }, startDate: { lte: day }, endDate: { gt: day } } }, ...(s.groupId ? { groupMemberships: { some: { schoolId: n.schoolId, groupId: s.groupId, startDate: { lte: day }, endDate: { gt: day } } } } : {}) } } } }, select: { phone: true, userId: true } });
}
@Injectable()
export class SubstitutionWorker implements OnModuleInit, OnModuleDestroy {
    private timer?: ReturnType<typeof setInterval>;
    private busy = false;
    private stopped = false;
    constructor(private db: Database, private service: SubstitutionService, private sms: SmsProvider) { }
    onModuleInit() { if (process.env.NODE_ENV !== 'test') {
        this.timer = setInterval(() => { if (!this.busy && !this.stopped) {
            this.busy = true;
            this.once().catch(() => { }).finally(() => this.busy = false);
        } }, 10000);
        this.timer.unref();
    } }
    onModuleDestroy() { this.stopped = true; if (this.timer)
        clearInterval(this.timer); }
    async once() {
        const clock = schoolClock();
        const rows = await this.db.lessonSubstitution.findMany({ where: { status: 'CONFIRMED', teacherResponse:'ACCEPTED', OR: [{ targetDate: { lt: dateOnly(clock.date) } }, { targetDate: dateOnly(clock.date), endMinute: { lte: clock.minute } }] }, select: { id: true, schoolId: true }, orderBy: { targetDate: 'asc' }, take: 20 });
        for (const row of rows)
            await this.db.$transaction(async (tx) => { await tx.$queryRaw `SELECT id FROM "School" WHERE id=${row.schoolId} FOR UPDATE`; const s = await tx.lessonSubstitution.findFirst({ where: { id: row.id, schoolId: row.schoolId, teacherResponse:'ACCEPTED', status: 'CONFIRMED' } }); if (!s)
                return; await tx.lessonSubstitution.update({ where: { id: s.id, version: s.version }, data: { status: 'COMPLETED', version: { increment: 1 } } }); await audit(tx, { actorId: null, actorName: 'Jadval xizmati', actorRole: 'SYSTEM', action: 'SUBSTITUTION_COMPLETED', entityId: s.id, after: { status: 'COMPLETED' }, reason: 'Tasdiqlangan dars vaqti tugadi' }); });
        if (!this.sms.ready() || this.stopped)
            return;
        const pending = await this.db.substitutionNotice.findFirst({ where: { smsState: 'QUEUED' }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] });
        if (!pending)
            return;
        const job = await this.db.$transaction(async (tx) => {
            await tx.$queryRaw `SELECT id FROM "User" WHERE id=${pending.createdById}::uuid FOR UPDATE`;
            await tx.$queryRaw `SELECT id FROM "School" WHERE id=${pending.schoolId} FOR UPDATE`;
            const n = await tx.substitutionNotice.findFirst({ where: { id: pending.id, smsState: 'QUEUED' } });
            if (!n)
                return null;
            const [managed]=await tx.$queryRaw<{allowed:boolean}[]>`SELECT bulletin_legacy_notice_allowed(${n.schoolId},'SCHEDULE',${n.createdAt}) AND bulletin_preference_allowed(${n.schoolId},${n.userId}::uuid,'GENERAL','SMS',false) AS allowed`;if(!managed.allowed){await tx.substitutionNotice.update({where:{id:n.id},data:{smsState:'SKIPPED'}});await audit(tx,{actorId:null,actorName:'Axborotnoma',actorRole:'SYSTEM',action:'SUBSTITUTION_NOTICE_SKIPPED',entityId:n.id,after:{reason:'BULLETIN_POLICY'}});return null;}

            const u = await tx.user.findUnique({ where: { id: n.createdById }, select: { id: true, schoolId: true, role: true, securityVersion: true, active: true, name: true, login: true } });
            const r = { actor: u } as unknown as AuthRequest;
            const recipient = await noticeRecipient(tx, n), s = await tx.lessonSubstitution.findFirst({ where: { id: n.substitutionId, schoolId: n.schoolId } }), authorized = u && u.schoolId === n.schoolId && u.active && u.securityVersion === n.securityVersion && await this.service.manager(tx, r), phone = recipient?.phone.replace(/\D/g, '') ?? '', expired = schoolClock(n.createdAt).date !== clock.date, stale = !s || n.event === 'CONFIRMED' && s.status === 'CANCELLED';
            const units = (n.title + '\n' + n.body).length <= 70 ? 1 : Math.ceil((n.title + '\n' + n.body).length / 67), key = { schoolId: n.schoolId, month: clock.date.slice(0, 7) }, budget = await tx.smsBudget.findUnique({ where: { schoolId_month: key } });
            const duplicate = phone ? await tx.substitutionNotice.count({ where: { schoolId: n.schoolId, substitutionId: n.substitutionId, event: n.event, phoneHash: digest('substitution-phone:' + phone), smsState: { in: ['SENDING', 'ACCEPTED', 'UNKNOWN'] } } }) : 0;
            if (!n.phoneHash||n.phoneHash!==digest('substitution-phone:'+phone)||duplicate || !authorized || !recipient || !/^998\d{9}$/.test(phone) || expired || stale || !budget || budget.reserved + units > budget.limit) {
                await tx.substitutionNotice.update({ where: { id: n.id }, data: { smsState: 'SKIPPED' } });
                await audit(tx, { actorId: null, actorName: 'Xabar xizmati', actorRole: 'SYSTEM', action: 'SUBSTITUTION_NOTICE_SKIPPED', entityId: n.id, after: { state: 'SKIPPED' } });
                return null;
            }
            await tx.smsBudget.update({ where: { schoolId_month: key }, data: { reserved: { increment: units }, version: { increment: 1 } } });
            await audit(tx, { actorId: u!.id, actorName: u!.name, actorRole: u!.role, action: 'SMS_BUDGET_CHANGED', entityId: n.schoolId + ':' + key.month, after: { reserved: budget.reserved + units, limit: budget.limit } });
            await tx.substitutionNotice.update({ where: { id: n.id }, data: { smsState: 'SENDING', phoneHash: digest('substitution-phone:' + phone) } });
            await this.service.record(tx, r, n.id, 'NOTICE_SENDING', { state: 'SENDING' });
            return { id: n.id, schoolId: n.schoolId, phone, text: n.title + '\n' + n.body };
        });
        if (!job)
            return;
        const result = await this.sms.send(job.phone, job.text);
        await this.db.$transaction(async (tx) => { await tx.$queryRaw `SELECT id FROM "School" WHERE id=${job.schoolId} FOR UPDATE`; const changed = await tx.substitutionNotice.updateMany({ where: { id: job.id, schoolId: job.schoolId, smsState: 'SENDING' }, data: { smsState: result.state } }); if (changed.count)
            await audit(tx, { actorId: null, actorName: 'Xabar xizmati', actorRole: 'SYSTEM', action: 'SUBSTITUTION_NOTICE_RESULT', entityId: job.id, after: { state: result.state } }); });
    }
}
