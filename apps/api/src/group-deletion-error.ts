import { SettingsError } from './settings-rules';
// Deferred constraints can arrive as adapter errors at COMMIT, outside Prisma's
// normal query-error wrapper. Read only bounded, exact diagnostic fields.
export function groupDeletionError(error: unknown): SettingsError | null {
    const messages: Record<string, string> = {
        CLASS_GROUP_MINIMUM_TWO: 'Sinf guruhlaridan bittasini qoldirib bo‘lmaydi. Ikkala guruh foydalanilmagan bo‘lsa, o‘chirish oynasidan foydalaning.',
        LEVEL_MINIMUM_TWO: 'Kamida ikkita faol daraja qolishi kerak. Oxirgi ikkita daraja faqat birgalikda bekor qilinadi.',
        LEVEL_LAST_CHILD: 'Darajaning oxirgi ichki guruhi alohida olib tashlanmaydi. Bekor qilish oynasidan foydalaning.',
        LEVEL_SEAT_BUDGET: 'Darajalar o‘rinlari tanlangan sinflardagi o‘quvchilar sonidan oshmasin. O‘rinlarni qayta taqsimlang.',
        LEVEL_CLASS_SCOPE: 'Sinf tanlangan daraja sxemasiga tegishli emas.',
        LEVEL_SCOPE_IMMUTABLE: 'Tasdiqlangan sxemaning sinflarini o‘zgartirish mumkin emas.',
        LEVEL_CANCELLED_IMMUTABLE: 'Bekor qilingan darajani qayta faollashtirish mumkin emas.',
        LEVEL_ZERO_CAPACITY: 'Nol o‘rin faqat o‘rinlari hisoblanadigan daraja guruhida mumkin.'
    };
    let code = '';
    const visited = new Set<object>();
    function matches(value: unknown, depth = 0): boolean {
        if (!value || typeof value !== 'object' || depth > 4 || visited.has(value))
            return false;
        visited.add(value);
        const v = value as Record<string, unknown>;
        for (const k of ['originalMessage', 'message', 'constraint'])
            if (typeof v[k] === 'string' && messages[v[k] as string]) {
                code = v[k] as string;
                return true;
            }
        return ['cause', 'meta', 'driverAdapterError', 'error'].some(k => matches(v[k], depth + 1));
    }
    return matches(error) ? new SettingsError(messages[code], 409) : null;
}
