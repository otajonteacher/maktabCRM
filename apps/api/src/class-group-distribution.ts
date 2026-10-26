import { createHash } from 'node:crypto';
import { SettingsError } from './settings-rules';
export type DistributionMethod = 'ALPHABETICAL' | 'RANDOM' | 'GRADES' | 'MINIMAL' | 'NONE' | 'FILL';
export type DistributionStudent = {
    id: string;
    lastName: string;
    firstName: string;
    middleName: string;
    studentNo: string;
    groupId: string | null;
    pinned?: boolean;
    average?: number | null;
};
export function balancedSizes(total: number, count: number) { return Array.from({ length: count }, (_, i) => Math.floor(total / count) + (i < total % count ? 1 : 0)); }
export function distribute(students: DistributionStudent[], groups: {
    id: string;
    capacity: number;
}[], method: DistributionMethod, seed: string, keepManual: boolean) {
    const placements = new Map<string, string | null>(students.map(s => [s.id, s.groupId]));
    if (method === 'NONE')
        return placements;
    const sizes = new Map(groups.map(g => [g.id, 0])), capacity = new Map(groups.map(g => [g.id, g.capacity]));
    const fixed = students.filter(s => method === 'FILL' ? !!s.groupId : keepManual && s.pinned);
    for (const s of fixed)
        if (s.groupId) {
            if (!capacity.has(s.groupId))
                throw new SettingsError('Biriktirilgan guruh o‘zgargan.', 409);
            sizes.set(s.groupId, sizes.get(s.groupId)! + 1);
        }
    if (groups.some(g => sizes.get(g.id)! > g.capacity))
        throw new SettingsError('Joyida qoladigan o‘quvchilar yangi sig‘imga sig‘maydi. Qo‘lda saqlash tanlovini o‘zgartiring yoki o‘quvchini ko‘chiring.', 409);
    const fixedIds = new Set(fixed.map(s => s.id)), movable = students.filter(s => !fixedIds.has(s.id));
    const nameOrder = (a: DistributionStudent, b: DistributionStudent) => a.lastName.localeCompare(b.lastName, 'uz') || a.firstName.localeCompare(b.firstName, 'uz') || a.middleName.localeCompare(b.middleName, 'uz') || a.studentNo.localeCompare(b.studentNo, 'uz', { numeric: true }) || a.id.localeCompare(b.id);
    movable.sort(nameOrder);
    if (method === 'RANDOM')
        movable.sort((a, b) => createHash('sha256').update(seed + a.id).digest('hex').localeCompare(createHash('sha256').update(seed + b.id).digest('hex')) || a.id.localeCompare(b.id));
    if (method === 'GRADES')
        movable.sort((a, b) => (b.average ?? -1) - (a.average ?? -1) || nameOrder(a, b));
    const assignable = students.length - fixed.filter(s => !s.groupId).length;
    if (assignable > groups.reduce((sum, g) => sum + g.capacity, 0))
        throw new SettingsError('Guruhlar sig‘imi o‘quvchilar uchun yetarli emas.', 409);
    const targets = new Map(groups.map(g => [g.id, sizes.get(g.id)!]));
    for (let n = 0; n < assignable - fixed.filter(s => s.groupId).length; n++) {
        const target = groups.filter(g => targets.get(g.id)! < g.capacity).sort((a, b) => targets.get(a.id)! - targets.get(b.id)! || groups.indexOf(a) - groups.indexOf(b))[0];
        if (!target)
            throw new SettingsError('Guruh sig‘imi yetarli emas.', 409);
        targets.set(target.id, targets.get(target.id)! + 1);
    }
    const pending: DistributionStudent[] = [];
    for (const s of movable) {
        if ((method === 'MINIMAL' || method === 'FILL') && s.groupId && sizes.get(s.groupId)! < targets.get(s.groupId)!) {
            placements.set(s.id, s.groupId);
            sizes.set(s.groupId, sizes.get(s.groupId)! + 1);
        }
        else
            pending.push(s);
    }
    const gradeTotals = new Map(groups.map(g => [g.id, fixed.filter(s => s.groupId === g.id).reduce((sum, s) => sum + (s.average ?? 0), 0)]));
    for (const s of pending) {
        let available = groups.filter(g => sizes.get(g.id)! < targets.get(g.id)!);
        if (method === 'GRADES')
            available = available.sort((a, b) => sizes.get(a.id)! - sizes.get(b.id)! || gradeTotals.get(a.id)! - gradeTotals.get(b.id)! || groups.indexOf(a) - groups.indexOf(b));
        if (method === 'FILL')
            available = available.sort((a, b) => sizes.get(a.id)! - sizes.get(b.id)! || groups.indexOf(a) - groups.indexOf(b));
        const target = available[0];
        if (!target)
            throw new SettingsError('Taqsimlash sig‘imga mos emas.', 409);
        placements.set(s.id, target.id);
        sizes.set(target.id, sizes.get(target.id)! + 1);
        gradeTotals.set(target.id, gradeTotals.get(target.id)! + (s.average ?? 0));
    }
    return placements;
}
