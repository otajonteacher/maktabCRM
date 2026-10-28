import { Prisma } from '@prisma/client';
import type { AuthRequest } from './security';
import { audit } from './audit';
import { dateOnly, schoolToday } from './student-rules';
import { groupPeak } from './group-rules';
import { SettingsError } from './settings-rules';
export function equalSeats(total: number, count: number) { return Array.from({ length: count }, (_, i) => Math.floor(total / count) + (i < total % count ? 1 : 0)); }
// Allocate only spare seats, never shrink below actual occupancy.
export function seatTargets(total: number, groups: {
    id: string;
    minimum: number;
    maximum?: number;
}[]) {
    const result = new Map(groups.map(g => [g.id, g.minimum]));
    let spare = total - groups.reduce((n, g) => n + g.minimum, 0);
    if (spare < 0 || (!groups.length && total))
        throw new SettingsError('Ajratilgan o‘rinlar o‘quvchilar uchun yetarli emas.', 409);
    while (spare > 0) {
        const g = groups.filter(g => (result.get(g.id) ?? 0) < (g.maximum ?? 5000)).sort((a, b) => result.get(a.id)! - result.get(b.id)! || groups.indexOf(a) - groups.indexOf(b))[0];
        if (!g)
            throw new SettingsError('O‘rinlarni guruhlarga taqsimlab bo‘lmadi.', 409);
        result.set(g.id, result.get(g.id)! + 1);
        spare--;
    }
    return result;
}
export async function schemePool(tx: Prisma.TransactionClient, sid: string, id: string) { const [v] = await tx.$queryRaw<{
    n: number;
}[]> `SELECT public.level_scheme_pool(${sid},${id}::uuid) n`; return v.n; }
export async function budgetState(tx: Prisma.TransactionClient, sid: string, id: string, excluded: string[] = []) {
    const s = await tx.groupScheme.findFirstOrThrow({
        where: { id, schoolId: sid },
        select: { id: true, levelBudgetManaged: true, levelPool: true, startDate: true, endDate: true,
            plans: { orderBy: { classId: 'asc' }, select: { classId: true } },
            levels: { where: { active: true }, orderBy: { ordinal: 'asc' }, select: { id: true, seats: true, version: true } },
            groups: { where: { active: true, deletedAt: null, id: { notIn: excluded } }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
                select: { id: true, name: true, levelId: true, capacity: true, version: true, roomId: true, room: { select: { capacity: true, active: true, state: true } } } }
        }
    });
    const at = new Date(Math.max(+s.startDate, +dateOnly(schoolToday()))), pool = await schemePool(tx, sid, id);
    if (pool > 5000)
        throw new SettingsError('Bitta daraja sxemasida 5000 tagacha o‘quvchi bo‘lishi mumkin.', 409);
    const counts = new Map<string, number>();
    for (const g of s.groups)
        counts.set(g.id, await groupPeak(tx, g.id, at, s.endDate));
    const levels = s.levels.filter(l => s.groups.some(g => g.levelId === l.id));
    const minimum = levels.map(l => ({ id: l.id, minimum: s.groups.filter(g => g.levelId === l.id).reduce((n, g) => n + (counts.get(g.id) ?? 0), 0), maximum: s.levelBudgetManaged ? l.seats : s.groups.filter(g => g.levelId === l.id).reduce((n, g) => n + g.capacity, 0) }));
    const available = Math.min(pool, minimum.reduce((n, l) => n + l.maximum, 0));
    const quotas = seatTargets(Math.max(available, minimum.reduce((n, l) => n + l.minimum, 0)), minimum);
    const capacities = s.groups.map(g => ({ id: g.id, capacity: 0, version: g.version }));
    for (const l of levels) {
        const gs = s.groups.filter(g => g.levelId === l.id), quota = quotas.get(l.id) ?? 0;
        const previous = gs.reduce((n, g) => n + g.capacity, 0);
        // An unrelated level must retain its exact capacities. Population loss
        // only removes free seats; cancelling a child redistributes its seats
        // inside that same level and never changes another level's groups.
        const targets = quota === previous ? new Map(gs.map(g => [g.id, g.capacity])) : seatTargets(quota, gs.map(g => ({ id: g.id, minimum: counts.get(g.id) ?? 0, maximum: quota < previous ? g.capacity : 500 })));
        for (const g of gs)
            capacities.find(x => x.id === g.id)!.capacity = targets.get(g.id)!;
    }
    return { s, pool, counts, quotas, capacities };
}
export async function applyBudget(tx: Prisma.TransactionClient, r: AuthRequest, p: Awaited<ReturnType<typeof budgetState>>, reason: string) {
    const changes: unknown[] = [];
    await tx.groupScheme.update({ where: { id: p.s.id }, data: { levelBudgetManaged: true, levelClassIds: [...new Set(p.s.plans.map(p => p.classId))].sort(), levelPool: p.pool, version: { increment: 1 } } });
    for (const l of p.s.levels) {
        const seats = p.quotas.get(l.id);
        if (seats !== undefined && l.seats !== seats) {
            await tx.groupLevel.update({ where: { id: l.id }, data: { seats, version: { increment: 1 } } });
            changes.push({ levelId: l.id, before: l.seats, seats });
        }
    }
    for (const c of p.capacities) {
        const g = p.s.groups.find(g => g.id === c.id)!;
        if (c.capacity === g.capacity)
            continue;
        if (g.room && c.capacity > g.room.capacity)
            throw new SettingsError('Yangi taqsimot uchun xona sig‘imi yetmaydi. Avval kattaroq xona tanlang.', 409);
        await tx.teachingGroup.update({ where: { id: c.id }, data: { capacity: c.capacity, version: { increment: 1 } } });
        changes.push({ groupId: c.id, before: g.capacity, capacity: c.capacity });
    }
    await audit(tx, { actorId: r.actor.id, actorName: r.actor.name, actorRole: r.actor.role, action: 'GROUP_DIRECTORY_CHANGED', entityId: p.s.id, reason, after: JSON.parse(JSON.stringify({ levelBudget: true, pool: p.pool, changes })) });
}
// Called inside the existing identity/session/school transaction, both before
// and after writes. Leaving a school/class never erases membership or capacity history.
export async function normalizeLevelBudgets(tx: Prisma.TransactionClient, r: AuthRequest) {
    if (!['DIRECTOR', 'ASSISTANT'].includes(r.actor.role))
        return;
    const changed = await tx.$queryRaw<{
        id: string;
    }[]> `SELECT id FROM "GroupScheme" s WHERE "schoolId"=${r.actor.schoolId} AND "levelBudgetManaged" AND active AND "deletedAt" IS NULL AND "endDate">GREATEST("startDate",(CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Tashkent')::date) AND "levelPool"<>public.level_scheme_pool(${r.actor.schoolId},s.id) ORDER BY id LIMIT 101`;
    if (changed.length > 100)
        throw new SettingsError('Daraja sxemalari chegaradan oshdi.', 409);
    if (!changed.length)
        return;
    if (r.actor.role === 'ASSISTANT' && !await tx.staffProfile.count({ where: { schoolId: r.actor.schoolId, userId: r.actor.id, active: true, employmentStatus: 'ACTIVE', staffType: { in: ['MMIBDO', 'OIBDO'] }, startDate: { lte: dateOnly(schoolToday()) }, OR: [{ endDate: null }, { endDate: { gte: dateOnly(schoolToday()) } }] } }))
        return;
    for (const { id } of changed)
        await applyBudget(tx, r, await budgetState(tx, r.actor.schoolId, id), 'Tanlangan sinflardagi o‘quvchilar soniga o‘rinlarni moslashtirish');
}
