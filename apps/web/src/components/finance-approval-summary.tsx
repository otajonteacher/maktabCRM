import { FinanceApproval, FinanceCatalog, financeNames, formatMoney } from '@/lib/finance';
export function FinanceApprovalSummary({ approval: a, catalog }: {
    approval: FinanceApproval;
    catalog: FinanceCatalog;
}) {
    const fieldNames: Record<string, string> = { amount: 'Taklif qilingan summa', direction: 'Hisob o‘zgarishi', value: 'Chegirma miqdori', kind: 'Chegirma turi', fromMonth: 'Boshlanish oyi', toMonth: 'Oxirgi oy', startMonth: 'Yangi tarif boshlanishi', billMonths: 'To‘lanadigan oylar', dueDay: 'Individual to‘lov kuni', debt: 'Boshlang‘ich qarz', advance: 'Boshlang‘ich avans', date: 'Qoldiq sanasi', active: 'Chegirma holati' };
    const currentNames: Record<string, string> = { number: 'Bog‘langan hujjat', total: 'Joriy umumiy summa', paid: 'Hisobga to‘langan', balance: 'Hozirgi qarz', available: 'Taqsimlanmagan qism', returned: 'Qaytarilgan qism' };
    const value = (key: string, v: unknown) => { if (['amount', 'debt', 'advance'].includes(key) || key === 'value' && a.payload.kind === 'FIXED')
        return formatMoney(String(v)) + ' UZS'; if (key === 'value' && a.payload.kind === 'PERCENT')
        return v + '%'; if (Array.isArray(v))
        return v.join(' · '); if (key === 'direction')
        return v === 'REDUCE' ? 'Kamaytirish' : 'Oshirish'; if (key === 'kind')
        return v === 'PERCENT' ? 'Foiz' : 'Aniq summa'; if (key === 'active')
        return v ? 'Faol' : 'Tugatilgan'; return String(v); };
    return <div className="finance-approved"><strong>{financeNames[a.kind] || a.kind}{a.studentName ? ' · ' + a.studentName : ''}</strong><p>{a.reason}</p><dl>{Object.entries(a.current || {}).map(([k, v]) => <div key={'current-' + k}><dt>{currentNames[k]}</dt><dd>{k === 'number' ? v : formatMoney(v) + ' UZS'}</dd></div>)}{typeof a.payload.serviceId === 'string' && <div><dt>Xizmat</dt><dd>{catalog.services.find(s => s.id === a.payload.serviceId)?.name || 'Xizmat topilmadi'}</dd></div>}{typeof a.payload.academicYearId === 'string' && <div><dt>O‘quv yili</dt><dd>{catalog.years.find(y => y.id === a.payload.academicYearId)?.name}</dd></div>}{Array.isArray(a.payload.serviceIds) && <div><dt>Xizmatlar</dt><dd>{a.payload.serviceIds.map(id => catalog.services.find(s => s.id === id)?.name || 'Noma’lum xizmat').join(' · ')}</dd></div>}{Object.entries(a.payload).filter(([k]) => fieldNames[k]).map(([k, v]) => <div key={k}><dt>{fieldNames[k]}</dt><dd>{value(k, v)}</dd></div>)}</dl><p className="muted">Joriy qoldiqlar bajarish vaqtida serverda qayta tekshiriladi.</p></div>;
}
