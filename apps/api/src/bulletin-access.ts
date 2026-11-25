import { hasScopedFinance } from "./finance-page-permissions";
import {permissionDenied} from "./employee-permission-policy";
import {SecurityAction} from "./security-catalog";
import {employeeGrant} from "./delegated-access";
import { ForbiddenException, NotFoundException } from "@nestjs/common";
import { AuthRequest } from "./security";
import { BulletinAccess, BulletinTx } from "./bulletin-types";
import { dateOnly, schoolToday } from "./student-rules";
import { cap } from "./bulletin-policy";
export async function bulletinAccess(tx: BulletinTx, r: AuthRequest, action?: SecurityAction): Promise<BulletinAccess> {
  const access = await nativeOrDelegatedBulletinAccess(tx,r,action);
  if (["DIRECTOR","PARENT","STUDENT"].includes(r.actor.role)) return access;
  const [row] = await tx.$queryRaw<{denied:string[] | null; financeHidden:boolean}[]>`
    SELECT ARRAY(SELECT jsonb_array_elements_text(COALESCE(
      employee_operational_grant(${r.actor.id}::uuid,${r.actor.schoolId},'bulletin')->'personal'->'deniedActions',
      '[]'::jsonb))) AS denied,
      CASE WHEN ${access.finance}::boolean AND ${!r.permissions}::boolean
        THEN EXISTS (
          SELECT 1 FROM (SELECT employee_operational_grant(${r.actor.id}::uuid,${r.actor.schoolId},'finance') AS grants) context
          WHERE COALESCE(grants->'personal'->'deniedActions' ? 'read', false)
            OR jsonb_typeof(grants->'personal'->'financePermissions') = 'array'
            OR jsonb_typeof(grants->'role'->'financePermissions') = 'array'
        )
        ELSE false END AS "financeHidden"`;
  const denied = row?.denied ?? [];
  if (denied.includes("read")) return {
    ...access, mode:"PERSONAL", readAll:false, send:false, approve:false, export:false,
    settings:false, finance:false, classIds:[], groupIds:[], studentIds:[], homeIds:[],
  };
  return {
    ...access,
    finance:access.finance && !hasScopedFinance(r) && !row?.financeHidden && !permissionDenied(r.permissions,"finance"),
    send:access.send && !denied.includes("create"),
    approve:access.approve && !denied.includes("approve"),
    export:access.export && !denied.includes("export"),
  };
}

async function nativeOrDelegatedBulletinAccess(
  tx: BulletinTx,
  r: AuthRequest,
  action?: SecurityAction,
): Promise<BulletinAccess> {
  const base: BulletinAccess = {
      mode: "PERSONAL",
      send: false,
      approve: false,
      export: false,
      settings: false,
      staffId: null,
      classIds: [],
      groupIds: [],
      homeIds: [],
      studentIds: [],
      finance: false,
    },
    sid = r.actor.schoolId,
    day = dateOnly(schoolToday());
  const delegated=await employeeGrant(tx,r,'bulletin',action);
  if(delegated?.scope==='ALL')return {...base,mode:'DEPUTY',readAll:true,send:delegated.create,approve:delegated.approve,export:delegated.export,settings:false,finance:!!r.permissions?.find(g=>g.module==='finance')?.read||!!await employeeGrant(tx,r,'finance','read')};
  if (r.actor.role === "DIRECTOR")
    return {
      ...base,
      mode: "DIRECTOR",
      send: true,
      approve: true,
      export: true,
      settings: true,
      finance: true,
    };
  if (["PARENT", "STUDENT"].includes(r.actor.role)) return base;
  const p = await tx.staffProfile.findFirst({
    where: {
      schoolId: sid,
      userId: r.actor.id,
      active: true,
      employmentStatus: { in: ["ACTIVE", "PROBATION"] },
      startDate: { lte: day },
      OR: [{ endDate: null }, { endDate: { gte: day } }],
    },
    select: {
      id: true,
      kind: true,
      staffType: true,
      homeroomClasses: {
        where: { active: true, academicYear: { status: "ACTIVE" } },
        select: { id: true },
      },
    },
  });
  if (p?.staffType === "CASHIER")
    return { ...base, mode: "CASHIER", staffId: p.id };
  if (r.actor.role === "ACCOUNTANT")
    return {
      ...base,
      mode: "ACCOUNTANT",
      send: true,
      export: true,
      finance: true,
      staffId: p?.id ?? null,
    };
  const permission = await tx.bulletinPermission.findUnique({
    where: { schoolId_userId: { schoolId: sid, userId: r.actor.id } },
  });
  if (r.actor.role === "ASSISTANT") {
    const deputy = p && ["MMIBDO", "OIBDO"].includes(p.staffType),
      legacy = await tx.communityPermission.findUnique({
        where: { userId: r.actor.id },
      });
    return {
      ...base,
      mode: "DEPUTY",
      staffId: p?.id ?? null,
      send:
        !!deputy || (permission ? permission.canSend : !!legacy?.canMessage),
      approve: !!deputy || !!permission?.canApprove,
      export: !!deputy || !!permission?.canExport,
    };
  }
  if (r.actor.role !== "TEACHER" || p?.kind !== "TEACHER") return base;
  const homes = p.homeroomClasses.map((c) => c.id),
    plans = await tx.classTeachingPlan.findMany({
      where: {
        schoolId: sid,
        teacherId: p.id,
        mode: "WHOLE_CLASS",
        startDate: { lte: day },
        endDate: { gt: day },
        schoolClass: { active: true, academicYear: { status: "ACTIVE" } },
      },
      select: { classId: true },
      take: 1001,
    }),
    groups = await tx.groupTeacherAssignment.findMany({
      where: {
        schoolId: sid,
        teacherId: p.id,
        startDate: { lte: day },
        endDate: { gt: day },
        group: { active: true, deletedAt: null },
      },
      select: { groupId: true },
      take: 1001,
    });
  cap(plans, 1000);
  cap(groups, 1000);
  const classIds = [...new Set([...homes, ...plans.map((p) => p.classId)])],
    groupIds = [...new Set(groups.map((g) => g.groupId))];
  const enrollments = await tx.classEnrollment.findMany({
      where: {
        schoolId: sid,
        classId: { in: classIds },
        startDate: { lte: day },
        endDate: { gt: day },
        student: { status: { in: ["ACTIVE", "PROBATION", "PAUSED"] } },
      },
      select: { studentId: true },
      take: 10001,
    }),
    members = await tx.groupMember.findMany({
      where: {
        schoolId: sid,
        groupId: { in: groupIds },
        startDate: { lte: day },
        endDate: { gt: day },
        enrollment: { startDate: { lte: day }, endDate: { gt: day } },
      },
      select: { studentId: true },
      take: 10001,
    });
  cap(enrollments);
  cap(members);
  return {
    ...base,
    mode: "TEACHER",
    send: classIds.length > 0 || groupIds.length > 0,
    export: true,
    staffId: p.id,
    classIds,
    groupIds,
    homeIds: homes,
    studentIds: [
      ...new Set([...enrollments, ...members].map((e) => e.studentId)),
    ],
  };
}
export function requireSender(a: BulletinAccess, category?: string) {
  if (
    (!a.send && !a.readAll) ||
    (a.mode === "ACCOUNTANT" && category && category !== "FINANCE") ||
    (!a.finance && category === "FINANCE")
  )
    throw new ForbiddenException();
}
export function managePost(
  a: BulletinAccess,
  r: AuthRequest,
  post: { ownerId: string; category: string; kind: string },
  approve = false,
) {
  requireSender(a, post.category);
  if (
    post.ownerId !== r.actor.id &&
    !["DIRECTOR", "DEPUTY", "ACCOUNTANT"].includes(a.mode)
  )
    throw new NotFoundException();
  if (a.mode === "DEPUTY" && post.ownerId !== r.actor.id && !a.approve && !a.readAll)
    throw new NotFoundException();
  if (approve && !a.approve) throw new ForbiddenException();
}
