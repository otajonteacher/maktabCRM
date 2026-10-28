import { Body, Controller, ForbiddenException, HttpCode, Injectable, NotFoundException, Param, ParseUUIDPipe, Post, Req } from '@nestjs/common';
import { IsInt, IsString, MaxLength, Min, MinLength, Matches } from 'class-validator';
import { Prisma } from '@prisma/client';
import { createCipheriv, createDecipheriv, createHash, hkdfSync, randomBytes } from 'node:crypto';
import { config } from './config';
import { JournalService } from './journal';
import { AcademicService } from './academic';
import { GroupDirectoryService } from './group-directory';
import { GroupService } from './groups';
import { AuthRequest, Authenticated } from './security';
import {budgetState,applyBudget} from './level-budget';
import { SettingsError } from './settings-rules';
import { dateOnly, schoolToday } from './student-rules';
type Tx = Prisma.TransactionClient;
export class DeletionPreview {
    @IsInt()
    @Min(0)
    version!: number;
}
export class DeletionConfirm {
    @IsString()
    @MinLength(40)
    @MaxLength(5000)
    @Matches(/^[A-Za-z0-9_-]+$/)
    token!: string;
    @IsString()
    @MinLength(5)
    @MaxLength(300)
    reason!: string;
}
const key = Buffer.from(hkdfSync('sha256', config.encryptionKey, Buffer.alloc(0), 'maktabcrm:unused-group-deletion:v1', 32));
const hash = (v: unknown) => createHash('sha256').update(JSON.stringify(v)).digest('hex');
type Ticket = {
    actor: string;
    session: string;
    school: string;
    id: string;
    version: number;
    hash: string;
    expires: number;
    cancel?: boolean;
};
function seal(t: Ticket) { const iv = randomBytes(12), c = createCipheriv('aes-256-gcm', key, iv); c.setAAD(Buffer.from('unused-group-delete:v1')); const bytes = Buffer.concat([c.update(JSON.stringify(t)), c.final()]); return Buffer.concat([iv, c.getAuthTag(), bytes]).toString('base64url'); }
function open(token: string, r: AuthRequest, id: string) { try {
    const b = Buffer.from(token, 'base64url'), c = createDecipheriv('aes-256-gcm', key, b.subarray(0, 12));
    c.setAAD(Buffer.from('unused-group-delete:v1'));
    c.setAuthTag(b.subarray(12, 28));
    const t = JSON.parse(Buffer.concat([c.update(b.subarray(28)), c.final()]).toString()) as Ticket;
    if (t.actor !== r.actor.id || t.session !== r.sessionId || t.school !== r.actor.schoolId || t.id !== id)
        throw Error();
    if (t.expires < Date.now())
        throw new SettingsError('Tasdiq muddati tugadi. O‘chirish oynasini qayta oching.', 410);
    return t;
}
catch (e) {
    if (e instanceof SettingsError)
        throw e;
    throw new SettingsError('O‘chirish tasdig‘i yaroqsiz.', 403);
} }
@Injectable()
export class GroupDeletionService {
    constructor(private journal: JournalService, private directory: GroupDirectoryService, private academic: AcademicService, private groups: GroupService) { }
    private async plan(tx: Tx, r: AuthRequest, id: string, version: number, cancel = false) {
        if (!(await this.directory.access(tx, r)).manage)
            throw new ForbiddenException();
        const sid = r.actor.schoolId, today = dateOnly(schoolToday());
        const target = await tx.teachingGroup.findFirst({ where: { id, schoolId: sid, deletedAt: null, active: true }, include: { scheme: { include: { academicYear: true, levels:{where:{active:true},orderBy:{ordinal:'asc'}}, subject:{select:{name:true}}, plans:{orderBy:{id:'asc'},select:{schoolClass:{select:{code:true}}}} } } } });
        if (!target || target.scheme.deletedAt || !target.scheme.active)
            throw new NotFoundException();
        this.academic.editable(target.scheme.academicYear.status);
        this.academic.version(target, version);
        if (target.endDate <= today || target.startDate >= target.endDate)
            throw new SettingsError('Tugagan guruh o‘chirilmaydi. Tarix arxivda saqlanadi.', 409);
        const all = await tx.teachingGroup.findMany({ where: { schoolId: sid, schemeId: target.schemeId, active: true, deletedAt: null, startDate: { lt: target.endDate }, endDate: { gt: new Date(Math.max(today.getTime(), target.startDate.getTime())) } }, orderBy: { id: 'asc' }, select: { id: true, levelId:true, version: true, code: true, name: true, startDate: true, endDate: true } });
        if (all.length > (target.scheme.levelManaged?200:100))
            throw new SettingsError('Guruhlar qamrovi chegaradan oshdi.', 409);
        const managed=target.scheme.levelManaged;
        const lastChild=managed&&!all.some(g=>g.levelId===target.levelId&&g.id!==id);
        const cancelScheme=target.scheme.mode==='INTERNAL_GROUP'&&all.length<=2||lastChild&&target.scheme.levels.length<=2;
        const scope=cancelScheme?all:all.filter(g=>g.id===id);
        const removedLevels=managed&&lastChild?target.scheme.levels.filter(l=>cancelScheme||l.id===target.levelId):[];
        const keptLevels=target.scheme.levels.filter(l=>!removedLevels.some(x=>x.id===l.id));
        let previous=-1;
        const ranges=removedLevels.length&&!cancelScheme?keptLevels.map((l,i)=>{const minimum=previous+1,maximum=i===keptLevels.length-1?100:l.maximum;previous=maximum;return{id:l.id,name:l.name,before:[l.minimum,l.maximum],minimum,maximum};}):[];
        const budget=managed&&!cancelScheme?await budgetState(tx,sid,target.schemeId,scope.map(g=>g.id)):null;
        if(budget?.capacities.some(c=>{const g=budget.s.groups.find(g=>g.id===c.id)!;return g.room&&c.capacity>g.room.capacity;}))throw new SettingsError('Qolgan ichki guruhlar uchun xona sig‘imi yetmaydi. Avval kattaroq xona tanlang.',409);
        if(!managed&&!cancel&&cancelScheme&&await tx.teachingGroup.count({where:{schoolId:sid,schemeId:target.schemeId,deletedAt:null,id:{notIn:scope.map(g=>g.id)}}}))throw new SettingsError('Sxemada boshqa davr yoki arxiv guruhlari bor. Tarixni saqlash uchun sxemani yakunlang.',409);
        if(cancelScheme&&await tx.teachingGroup.count({where:{schoolId:sid,schemeId:target.schemeId,active:true,deletedAt:null,id:{notIn:scope.map(g=>g.id)},endDate:{gt:today}}}))throw new SettingsError('Sxemada boshqa davrning faol guruhlari bor. Avval shu davrni yakunlang.',409);
        const ids = scope.map(g => g.id);
        const [members, teachers, lessons, journal, exams] = await Promise.all([
            tx.groupMember.count({ where: { schoolId: sid, groupId: { in: ids }, ...(cancel ? {endDate:{gt:today},NOT:{startDate:{equals:tx.groupMember.fields.endDate}}} : {}) } }), tx.groupTeacherAssignment.count({ where: { schoolId: sid, groupId: { in: ids }, ...(cancel ? {endDate:{gt:today},NOT:{startDate:{equals:tx.groupTeacherAssignment.fields.endDate}}} : {}) } }), tx.scheduleLesson.count({ where: { schoolId: sid, groupId: { in: ids }, ...(cancel ? {endDate:{gt:today},NOT:{startDate:{equals:tx.scheduleLesson.fields.endDate}}} : {}) } }), tx.journalLesson.count({ where: { schoolId: sid, scopeId: { in: ids } } }), tx.examScope.count({ where: { schoolId: sid, sourceId: { in: ids } } })
        ]);
        const payments = await tx.financeOperation.count({where:{schoolId:sid,sourceId:{in:ids}}});
        if (cancel && (members || teachers || lessons || journal || exams || payments)) throw new SettingsError(members ? 'Guruhda amaldagi yoki kelgusi o‘quvchi biriktirishi bor. Avval biriktirishni yakunlang.' : teachers ? 'Guruhda amaldagi yoki kelgusi o‘qituvchi biriktirishi bor. Avval biriktirishni yakunlang.' : lessons ? 'Guruhga kelgusi darslar biriktirilgan. Avval jadvaldan chiqaring.' : 'Guruhda jurnal, imtihon yoki to‘lov yozuvi bor. Faqat arxivlash mumkin.',409);
        if (members || teachers || lessons || journal || exams || payments)
            throw new SettingsError(cancelScheme ? 'Ikki guruhdan birortasiga o‘qituvchi, o‘quvchi yoki dars biriktirilgan. Ikkalasi ham saqlanadi; bitta sinf guruhi qoldirib bo‘lmaydi.' : 'Guruhga oldin yoki hozir o‘qituvchi, o‘quvchi yoki dars biriktirilgan. O‘chirish o‘rniga arxivlash/yakunlashdan foydalaning.', 409);
        const [remaining] = await tx.$queryRaw<{
            blocked: boolean;
        }[]> `SELECT public.group_deletion_leaves_one(${target.schemeId}::uuid,${sid},${target.startDate}::date,${target.endDate}::date,${ids}::uuid[]) AS blocked`;
        if (remaining.blocked)
            throw new SettingsError('O‘chirishdan keyin ayrim sanalarda bitta sinf guruhi qoladi. Guruhlar davrini tekshiring.', 409);
        const plans = await tx.classTeachingPlan.findMany({ where: { schoolId: sid, schemeId: target.schemeId }, select: { id: true, version: true, startDate: true, endDate: true }, orderBy: { id: 'asc' } });
        return { target, scope, all, plans, cancelScheme, removedLevels,ranges,budget, date: schoolToday() };
    }
    private response(p:Awaited<ReturnType<GroupDeletionService['plan']>>,r:AuthRequest,id:string,version:number,cancel:boolean){return{
        context:p.target.scheme.subject.name+' · '+[...new Set(p.target.scheme.plans.map(v=>v.schoolClass.code))].sort((a,b)=>a.localeCompare(b,'uz',{numeric:true})).join(', '),
        groups:p.scope.map(g=>({id:g.id,code:g.code,name:g.name})),cancelScheme:p.cancelScheme,remaining:p.cancelScheme?0:p.all.length-p.scope.length,
        removedLevels:p.removedLevels.map(l=>l.name),remainingLevels:p.target.scheme.levels.length-p.removedLevels.length,ranges:p.ranges,
        capacityChanges:p.budget?.capacities.filter(c=>c.capacity!==p.budget!.s.groups.find(g=>g.id===c.id)!.capacity).map(c=>({...c,name:p.budget!.s.groups.find(g=>g.id===c.id)!.name,before:p.budget!.s.groups.find(g=>g.id===c.id)!.capacity}))??[],
        token:seal({actor:r.actor.id,session:r.sessionId,school:r.actor.schoolId,id,version,hash:hash(p),expires:Date.now()+10*60000,cancel})};}
    preview(r:AuthRequest,id:string,b:DeletionPreview){return this.journal.read(r,async tx=>this.response(await this.plan(tx,r,id,b.version),r,id,b.version,false));}
    cancelPreview(r:AuthRequest,id:string,b:DeletionPreview){return this.journal.read(r,async tx=>this.response(await this.plan(tx,r,id,b.version,true),r,id,b.version,true));}
    confirm(r: AuthRequest, id: string, b: DeletionConfirm, cancel = false) {
        const t = open(b.token, r, id);
        if (!!t.cancel !== cancel) throw new SettingsError('Tasdiq boshqa amalga tegishli.',403);
        if (b.reason.trim().length < 5)
            throw new SettingsError(cancel?'Bekor qilish sababini kiriting.':'O‘chirish sababini kiriting.',400);
        return this.journal.transaction(r, async (tx) => {
            if (t.expires < Date.now())
                throw new SettingsError('Tasdiq muddati tugadi. O‘chirish oynasini qayta oching.', 410);
            const p = await this.plan(tx, r, id, t.version, cancel);
            if (t.hash !== hash(p))
                throw new SettingsError('Guruhlar o‘zgargan. O‘chirish oynasini qayta oching.', 409);
            const date = dateOnly(schoolToday()), ids = p.scope.map(g => g.id);
            for (const g of p.scope) {
                await tx.teachingGroup.update({ where: { id: g.id }, data: { active: false, ...(cancel ? {cancelledAt:new Date(),cancellationReason:b.reason.trim()} : {deletedAt:new Date()}), version: { increment: 1 } } });
                await this.groups.record(tx, r, 'GROUP_DIRECTORY_CHANGED', g.id, { deleted: !cancel, cancelled:cancel, groupIds: ids, cancelScheme: p.cancelScheme, date: p.date }, { code: g.code, name: g.name, version: g.version }, b.reason.trim());
            }
            for(const l of p.removedLevels)await tx.groupLevel.update({where:{id:l.id},data:{active:false,cancelledAt:new Date(),cancellationReason:b.reason.trim(),version:{increment:1}}});
            for(const l of p.ranges)await tx.groupLevel.update({where:{id:l.id},data:{minimum:l.minimum,maximum:l.maximum,version:{increment:1}}});
            if(p.budget)await applyBudget(tx,r,p.budget,b.reason.trim());
            if(p.removedLevels.length)await this.groups.record(tx,r,'GROUP_DIRECTORY_CHANGED',p.target.schemeId,{removedLevels:p.removedLevels.map(l=>l.id),ranges:p.ranges},undefined,b.reason.trim());
            if (p.cancelScheme) {
                for (const plan of p.plans) {
                    const endDate = plan.endDate > date ? new Date(Math.max(plan.startDate.getTime(), date.getTime())) : plan.endDate;
                    if (endDate.getTime() !== plan.endDate.getTime())
                        await tx.classTeachingPlan.update({ where: { id: plan.id }, data: { endDate, version: { increment: 1 } } });
                }
                await tx.groupImport.updateMany({ where: { schoolId: r.actor.schoolId, schemeId: p.target.schemeId, status: { notIn: ['COMPLETED', 'CANCELLED'] } }, data: { status: 'CANCELLED', encryptedPreview: null } });
                await tx.groupScheme.update({ where: { id: p.target.schemeId }, data: { active: false, ...(!cancel ? {deletedAt:new Date()} : {}), version: { increment: 1 } } });
                await this.groups.record(tx, r, 'GROUP_DIRECTORY_CHANGED', p.target.schemeId, { deleted: !cancel, cancelled:cancel, groupIds: ids, plansEnded: true }, { version: p.target.scheme.version }, b.reason.trim());
            }
            return { deletedIds: ids, schemeDeleted: p.cancelScheme, remaining: p.cancelScheme ? 0 : p.all.length - p.scope.length };
        });
    }
}
@Controller('group-deletion')
@Authenticated()
export class GroupDeletionController {
    constructor(private service: GroupDeletionService) { }
    @Post(':id/cancel-preview') @HttpCode(200)
    cancelPreview(@Req() r:AuthRequest,@Param('id',new ParseUUIDPipe()) id:string,@Body() b:DeletionPreview){return this.service.cancelPreview(r,id,b);}
    @Post(':id/cancel-confirm') @HttpCode(200)
    cancelConfirm(@Req() r:AuthRequest,@Param('id',new ParseUUIDPipe()) id:string,@Body() b:DeletionConfirm){return this.service.confirm(r,id,b,true);}
    @Post(':id/preview')
    @HttpCode(200)
    preview(
    @Req()
    r: AuthRequest, 
    @Param('id', new ParseUUIDPipe())
    id: string, 
    @Body()
    b: DeletionPreview) { return this.service.preview(r, id, b); }
    @Post(':id/confirm')
    @HttpCode(200)
    confirm(
    @Req()
    r: AuthRequest, 
    @Param('id', new ParseUUIDPipe())
    id: string, 
    @Body()
    b: DeletionConfirm) { return this.service.confirm(r, id, b); }
}
