"use client";
import { FormEvent, useEffect, useState } from "react";
import Link from "next/link";
import { api } from "@/lib/api";
import { post, errorMessage } from "@/lib/staff-hub";
import { staffTypes } from "@/lib/staff-directory";
import {
  kpi,
  KpiRanking,
  KpiEstimate,
  KpiRate,
  kpiFormat,
  kpiMoney,
  kpiLevelNames,
} from "@/lib/kpi-studio";
import { KpiDialog } from "./kpi-studio-common";
import s from "./staff-hub.module.css";
import r from "./kpi-results.module.css";
const colors: Record<string, string> = {
  EXCELLENT: "#17764e",
  GOOD: "#35559c",
  SATISFACTORY: "#dfac00",
  LOW: "#bb2921",
};
export function KpiResultsAnalysis({
  data,
  estimate,
  onEstimate,
  canEstimate,
}: {
  data: KpiRanking;
  estimate: KpiEstimate | null;
  onEstimate: () => void;
  canEstimate: boolean;
}) {
  const [policyId, setPolicyId] = useState(""),
    policy = data.policies.find((p) => p.id === policyId) || data.policies[0],
    settings = policy?.settings,
    levels = ["LOW", "SATISFACTORY", "GOOD", "EXCELLENT"].map((level) => ({
      level,
      count: data.analysis.levels.find((v) => v.level === level)?.count || 0,
    })),
    max = Math.max(1, ...levels.map((v) => v.count)),
    low = data.analysis.lowest,
    rows = settings
      ? [
          {
            range: settings.excellent + "–100",
            level: "EXCELLENT",
            percent: settings.excellentBonus,
          },
          {
            range: settings.good + "–" + kpiFormat(settings.excellent - 1),
            level: "GOOD",
            percent: settings.goodBonus,
          },
          {
            range: settings.satisfactory + "–" + kpiFormat(settings.good - 1),
            level: "SATISFACTORY",
            percent: settings.satisfactoryBonus,
          },
          {
            range: settings.satisfactory + " dan past",
            level: "LOW",
            percent: null,
          },
        ]
      : [],
    amount = estimate?.total ?? data.payroll.amount;
  const label = (level: string) =>
    data.policies.length !== 1 || !settings
      ? kpiLevelNames[level]
      : level === "LOW"
        ? settings.satisfactory + " dan past"
        : level === "SATISFACTORY"
          ? settings.satisfactory + "–" + (settings.good - 1)
          : level === "GOOD"
            ? settings.good + "–" + (settings.excellent - 1)
            : settings.excellent + " va yuqori";
  return (
    <div className={r.analysisGrid}>
      <div className={r.analysisColumn}>
        <section className={s.card + " " + s.stack}>
          <div className={r.sectionTitle}>
            <h2>KPI taqsimoti</h2>
            <small>{data.summary.evaluated} xodim</small>
          </div>
          <div>
            <div className={r.histogram}>
              {levels.map((v) => (
                <div key={v.level}>
                  <b>{v.count}</b>
                  <i
                    style={{
                      height: Math.max(2, (v.count / max) * 125),
                      background: colors[v.level],
                    }}
                  />
                </div>
              ))}
            </div>
            <div className={r.histogramLabels}>
              {levels.map((v) => (
                <span key={v.level}>{label(v.level)}</span>
              ))}
            </div>
          </div>
          <p className={r.chartNote}>
            O‘rtacha {kpiFormat(data.summary.average)} · eng yuqori{" "}
            {kpiFormat(data.summary.highest)} · eng past{" "}
            {kpiFormat(data.summary.lowest)}
          </p>
        </section>
        <section className={s.card + " " + s.stack}>
          <h2>Fan bo‘yicha o‘rtacha KPI</h2>
          <div className={r.barRows}>
            {data.analysis.bySubject.map((v) => (
              <div className={r.barRow} key={v.id}>
                <span>{v.name}</span>
                <span className={r.track}>
                  <i style={{ width: v.value + "%", background: "#35559c" }} />
                </span>
                <strong>{kpiFormat(v.value)}</strong>
              </div>
            ))}
          </div>
          {!data.analysis.bySubject.length && (
            <p className={s.help}>Fan bo‘yicha natija yo‘q.</p>
          )}
        </section>
      </div>
      <div className={r.analysisColumn}>
        <section className={s.card + " " + s.stack}>
          <div className={r.sectionTitle}>
            <h2>Maktab bo‘yicha qaysi mezon past</h2>
            <small>bajarilish %</small>
          </div>
          <div className={r.barRows}>
            {data.analysis.groups.map((v) => (
              <div className={r.barRow} key={v.key}>
                <span>{v.name}</span>
                <span className={r.track}>
                  <i
                    style={{
                      width: v.value + "%",
                      background:
                        v.value < 70
                          ? "#bb2921"
                          : v.value < 85
                            ? "#dfac00"
                            : "#17764e",
                    }}
                  />
                </span>
                <strong>{kpiFormat(v.value, 0)}%</strong>
              </div>
            ))}
          </div>
          {low && (
            <p className={r.tip}>
              {low.name} jamoa bo‘yicha eng past.{" "}
              {low.name.toLocaleLowerCase().includes("metodik")
                ? "Ochiq darslar va malaka oshirishni rejalashtirish tavsiya etiladi."
                : "Shu guruh mezonlari bo‘yicha dalillarni ko‘rib, jamoaga kerakli yordamni rejalashtiring."}
            </p>
          )}
          {data.analysis.lowestCriterion && (
            <p className={r.chartNote}>
              Eng past alohida mezon: {data.analysis.lowestCriterion.name} ·{" "}
              {kpiFormat(data.analysis.lowestCriterion.value)}%.
            </p>
          )}
          {!low && (
            <p className={s.help}>Tahlil uchun yakunlangan natija yo‘q.</p>
          )}
        </section>
        <section className={s.card + " " + s.stack}>
          <h2>Tur bo‘yicha o‘rtacha</h2>
          <div className={r.typeRows}>
            {data.analysis.byType.map((v) => (
              <div key={v.name}>
                <span>
                  {staffTypes[v.name as keyof typeof staffTypes] || v.name}
                </span>
                <small>{v.count} xodim</small>
                <strong>{kpiFormat(v.value)}</strong>
              </div>
            ))}
          </div>
          {!data.analysis.byType.length && (
            <p className={s.help}>Xodim turi bo‘yicha natija yo‘q.</p>
          )}
        </section>
      </div>
      <div className={r.analysisColumn}>
        <section className={s.card + " " + s.stack}>
          <div className={r.sectionTitle}>
            <h2>Mukofot jadvali</h2>
            {data.access.director ? (
              <Link href="/dashboard/kpi/criteria" className={s.help}>
                Mezonlarda sozlash →
              </Link>
            ) : (
              <span className={s.tag}>Shablon bo‘yicha</span>
            )}
          </div>
          {data.policies.length > 1 && (
            <select
              aria-label="Mukofot shabloni"
              value={policy?.id || ""}
              onChange={(e) => setPolicyId(e.target.value)}
            >
              {data.policies.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} · {p.revision}-versiya
                </option>
              ))}
            </select>
          )}
          <table className={s.table + " " + r.bonusTable}>
            <thead>
              <tr>
                <th>KPI</th>
                <th>Daraja</th>
                <th>Mukofot</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((v) => (
                <tr key={v.level}>
                  <td>{v.range}</td>
                  <td>
                    <span className={r.level} data-level={v.level}>
                      {kpiLevelNames[v.level]}
                    </span>
                  </td>
                  <td>
                    {v.percent === null ? (
                      <span className={s.help}>reja</span>
                    ) : (
                      <strong>
                        {v.percent > 0 ? "+" : ""}
                        {kpiFormat(v.percent)}%
                      </strong>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!rows.length && (
            <p className={s.help}>Tasdiqlangan shablon kutilmoqda.</p>
          )}
          <div className={r.estimateNote}>
            <strong>
              Taxminiy mukofot: {data.payroll.count} xodim · {kpiMoney(amount)}
            </strong>
            <span>
              A’lo {data.payroll.excellent} · Yaxshi {data.payroll.good}
            </span>
            {data.cycles.some(
              (c) => c.stage === "CLOSED" && !c.publishedAt,
            ) && <p>Moliyaga yuborishdan oldin natijalarni e’lon qiling.</p>}
            <p>
              {amount === null
                ? "Summa uchun oylik stavkalarni kiriting. "
                : ""}
              Tizim tavsiya beradi, to‘lovni buxgalter alohida tasdiqlaydi.
            </p>
          </div>
          {data.access.director && canEstimate && amount === null && (
            <p className={r.toolbarNote}>
              Moliyaga yuborish uchun avval oylik stavkalarni kiritib, taxminiy
              mukofotni hisoblang.
            </p>
          )}
          {data.access.director && (
            <button
              disabled={!canEstimate || !data.payroll.count}
              onClick={onEstimate}
            >
              Oylik stavkalar · Hisoblash
            </button>
          )}
          {data.access.director && !canEstimate && (
            <p className={r.toolbarNote}>
              Hisoblash va Moliyaga yuborish uchun bitta siklni tanlang, fan,
              daraja va qidiruv filtrlarini tozalang.
            </p>
          )}
          {data.access.director && (
            <Link className={s.help} href="/dashboard/finance/kpi-bonuses">
              Moliyadagi tavsiyalar →
            </Link>
          )}
        </section>
      </div>
    </div>
  );
}
export function KpiEstimateDialog({
  cycleId,
  initialRates,
  close,
  applied,
}: {
  cycleId: string;
  initialRates: KpiRate[];
  close: () => void;
  applied: (data: KpiEstimate, rates: KpiRate[]) => void;
}) {
  const [data, setData] = useState<KpiEstimate | null>(null),
    [rates, setRates] = useState<Record<string, string>>(
      Object.fromEntries(initialRates.map((v) => [v.staffId, v.monthlySalary])),
    ),
    [common, setCommon] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [calculated, setCalculated] = useState(false);
  useEffect(() => {
    const ac = new AbortController();
    api<KpiEstimate>(kpi + "/results/estimate", {
      ...post({ cycleId, rates: initialRates }),
      signal: ac.signal,
    })
      .then((x) => {
        if (!ac.signal.aborted) {
          setData(x);
          setCalculated(x.missing === 0);
        }
      })
      .catch((e) => {
        if (!ac.signal.aborted) setError(errorMessage(e));
      });
    return () => ac.abort();
  }, [cycleId]);
  const normalize = (s: string) => s.replace(/\s/g, "").replace(",", ".");
  async function calculate(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const body = Object.entries(rates)
        .filter(([, monthlySalary]) => monthlySalary !== "")
        .map(([staffId, monthlySalary]) => ({ staffId, monthlySalary }));
      const x = await api<KpiEstimate>(
        kpi + "/results/estimate",
        post({ cycleId, rates: body }),
      );
      setData(x);
      setCalculated(true);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <KpiDialog
      title="Taxminiy mukofotni hisoblash"
      subtitle="Oylik stavka × shablondagi mukofot foizi"
      close={close}
      busy={busy}
    >
      <form className={s.stack} onSubmit={calculate}>
        <div className={s.formGrid}>
          <label>
            Umumiy oylik stavka (ixtiyoriy)
            <input
              inputMode="decimal"
              maxLength={15}
              value={common}
              onChange={(e) => setCommon(normalize(e.target.value))}
              placeholder="Masalan: 5000000"
            />
          </label>
          <div style={{ display: "flex", alignItems: "end" }}>
            <button
              type="button"
              disabled={!common || !data || busy}
              onClick={() => {
                setRates(
                  Object.fromEntries(
                    data!.items.map((v) => [v.staffId, common]),
                  ),
                );
                setCalculated(false);
              }}
            >
              Hammasiga qo‘llash
            </button>
          </div>
        </div>
        <p className={s.help}>
          Har bir xodim uchun haqiqiy stavkani alohida kiriting. Bu hisob to‘lov
          yaratmaydi; Moliyaga yuborilganda stavka va taxminiy summa buxgalterga
          ko‘rinadi.
        </p>
        {!data && !error && (
          <p role="status">Tavsiya qilingan xodimlar yuklanmoqda…</p>
        )}
        {data && (
          <div className={r.salaryList}>
            <table className={s.table}>
              <thead>
                <tr>
                  <th>Xodim</th>
                  <th>Oylik stavka, so‘m</th>
                  <th>Foiz</th>
                  <th>Mukofot</th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((v) => (
                  <tr key={v.staffId}>
                    <td>
                      {v.name}
                      <small className={r.staffCode}>{v.employeeNo}</small>
                    </td>
                    <td>
                      <input
                        aria-label={v.name + " oylik stavkasi"}
                        inputMode="decimal"
                        maxLength={15}
                        value={rates[v.staffId] || ""}
                        onChange={(e) => {
                          setRates({
                            ...rates,
                            [v.staffId]: normalize(e.target.value),
                          });
                          setCalculated(false);
                        }}
                      />
                    </td>
                    <td>{v.percent}%</td>
                    <td>{calculated ? kpiMoney(v.amount) : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {data && (
          <div className={r.estimateNote}>
            <strong>
              Taxminiy jami: {calculated ? kpiMoney(data.total) : "—"}
            </strong>
            {calculated && data.missing > 0 && (
              <p>{data.missing} xodimning stavkasi kiritilmagan.</p>
            )}
          </div>
        )}
        {error && (
          <p className={s.error} role="alert">
            {error}
          </p>
        )}
        <footer>
          <button type="button" disabled={busy} onClick={close}>
            Bekor qilish
          </button>
          <button disabled={busy || !data}>
            {busy ? "Hisoblanmoqda…" : "Hisoblash"}
          </button>
          <button
            type="button"
            className={s.primary}
            disabled={!data || !calculated || data.missing > 0 || busy}
            onClick={() =>
              data &&
              applied(
                data,
                Object.entries(rates).map(([staffId, monthlySalary]) => ({
                  staffId,
                  monthlySalary,
                })),
              )
            }
          >
            Natijani qo‘llash
          </button>
        </footer>
      </form>
    </KpiDialog>
  );
}
