"use client";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { Dialog } from "./student-controls";
import s from "./electronic-journal.module.css";
type GradeType = { code: string; name: string; group: string };
type Settings = {
  currentWeight: number;
  controlWeight: number;
  finalWeight: number;
  passingScore: number;
  correctionDays: number;
  notifyParents: boolean;
  blockAbsent: boolean;
  types: GradeType[];
};
type Policy = {
  id: string;
  effectiveFrom: string;
  minimumCount: number;
  settings: Settings;
  createdAt: string;
};
type Config = {
  years: { id: string; name: string; status: string }[];
  yearId?: string;
  terms: {
    id: string;
    name: string;
    startDate: string;
    endDate: string;
    status: string;
  }[];
  items: Policy[];
  initial: boolean;
  defaults: Settings & { minimumCount: number };
  serverDate: string;
};
const groups: Record<string, string> = {
  CURRENT: "Joriy",
  CONTROL: "Nazorat",
  FINAL: "Yakuniy",
};
const color: Record<string, string> = {
  CURRENT: s.blue,
  CONTROL: s.yellow,
  FINAL: s.green,
};
export function GradingSettings() {
  const [data, setData] = useState<Config | null>(null),
    [year, setYear] = useState(""),
    [term, setTerm] = useState(""),
    [settings, setSettings] = useState<Settings | null>(null),
    [minimum, setMinimum] = useState(5),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [revision, setRevision] = useState(0),
    [reason, setReason] = useState(""),
    [confirm, setConfirm] = useState(false),
    [weightsOpen, setWeightsOpen] = useState(false),
    [typeEdit, setTypeEdit] = useState<{
      index: number;
      type: GradeType;
    } | null>(null);
  useEffect(() => {
    const c = new AbortController();
    setData(null);
    setSettings(null);
    setError("");
    api<Config>(
      "/journal-workspace/policy" + (year ? "?academicYearId=" + year : ""),
      { signal: c.signal },
    )
      .then((d) => {
        if (c.signal.aborted) return;
        setData(d);
        if (!year) setYear(d.yearId || "");
        setTerm((x) =>
          d.terms.some((t) => t.id === x)
            ? x
            : d.terms.find((t) => t.startDate.slice(0, 10) > d.serverDate)
                ?.id ||
              (d.initial
                ? d.terms.find((t) => t.status !== "CLOSED")?.id
                : d.terms.at(-1)?.id) ||
              "",
        );
      })
      .catch(
        (e) =>
          !c.signal.aborted &&
          setError(e instanceof Error ? e.message : "Siyosat yuklanmadi."),
      );
    return () => c.abort();
  }, [year, revision]);
  useEffect(() => {
    if (!data) return;
    const t = data.terms.find((t) => t.id === term),
      p =
        data.items.find(
          (p) => p.effectiveFrom.slice(0, 10) === t?.startDate.slice(0, 10),
        ) ||
        data.items.find(
          (p) =>
            p.effectiveFrom.slice(0, 10) <= (t?.startDate.slice(0, 10) || ""),
        );
    setSettings(structuredClone(p?.settings || data.defaults));
    setMinimum(p?.minimumCount ?? data.defaults.minimumCount);
  }, [data, term]);
  const selected = data?.terms.find((t) => t.id === term),
    existing = data?.items.find(
      (p) => p.effectiveFrom.slice(0, 10) === selected?.startDate.slice(0, 10),
    ),
    sum = settings
      ? settings.currentWeight + settings.controlWeight + settings.finalWeight
      : 0,
    editable =
      !!selected &&
      selected.status !== "CLOSED" &&
      !!data?.years.some(
        (y) => y.id === year && !["CLOSED", "ARCHIVED"].includes(y.status),
      ) &&
      (data.initial || selected.startDate.slice(0, 10) > data.serverDate);
  function change<K extends keyof Settings>(key: K, value: Settings[K]) {
    setSettings((x) => (x ? { ...x, [key]: value } : x));
    setNotice("");
  }
  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!settings || busy || !editable) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await api("/journal-workspace/policy", {
        method: "POST",
        body: JSON.stringify({
          academicYearId: year,
          termId: term,
          ...(existing ? { baseId: existing.id } : {}),
          minimumCount: minimum,
          ...settings,
          reason: reason.trim(),
        }),
      });
      setConfirm(false);
      setReason("");
      setNotice(
        "Baholash siyosati saqlandi. Tanlangan chorak boshidan amal qiladi.",
      );
      setRevision((v) => v + 1);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Saqlanmadi.");
    } finally {
      setBusy(false);
    }
  }
  function applyType(e: React.FormEvent) {
    e.preventDefault();
    if (!typeEdit || !settings) return;
    if (
      settings.types.some(
        (t, i) => i !== typeEdit.index && t.code === typeEdit.type.code,
      )
    ) {
      setError("Bu kod bilan baho turi mavjud.");
      return;
    }
    change(
      "types",
      typeEdit.index < 0
        ? [...settings.types, typeEdit.type]
        : settings.types.map((t, i) =>
            i === typeEdit.index ? typeEdit.type : t,
          ),
    );
    setTypeEdit(null);
    setError("");
  }
  return (
    <div className={s.workspace}>
      <header className={s.header}>
        <div>
          <div className={s.breadcrumbRow}>
            <a href="/dashboard/journal" className={s.back} aria-label="Jurnalga qaytish">‹</a>
            <p className={s.breadcrumb}>Elektron jurnal › Baholash siyosati</p>
          </div>
          <h1>Baholash siyosati</h1>
        </div>
        <button
          className={s.primary}
          disabled={!settings || busy || !editable || sum !== 100}
          onClick={() => {
            setReason("");
            setConfirm(true);
          }}
        >
          Saqlash
        </button>
      </header>
      {error && (
        <p className={s.error} role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p className={s.success} role="status">
          {notice}
        </p>
      )}
      <details className={s.policyContext}>
        <summary>{data?.years.find((y) => y.id === year)?.name || "O‘quv yili"} · {selected?.name || "Chorakni tanlang"}</summary>
        <div className={s.policyMeta}>
        <label>
          O‘quv yili
          <select
            aria-label="O‘quv yili"
            value={year}
            onChange={(e) => {
              setYear(e.target.value);
              setTerm("");
            }}
            disabled={busy}
          >
            {data?.years.map((y) => (
              <option key={y.id} value={y.id}>
                {y.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Amal qilish choragi
          <select
            aria-label="Amal qilish choragi"
            value={term}
            onChange={(e) => setTerm(e.target.value)}
            disabled={busy}
          >
            {!data?.terms.length && <option value="">Chorak yo‘q</option>}
            {data?.terms.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name} · {t.startDate.slice(0, 10)}
              </option>
            ))}
          </select>
        </label>
        <p className={s.muted}>
          {editable
            ? `Saqlansa ${selected?.name} boshidan amal qiladi. O‘tgan choraklar saqlanadi.`
            : "Bu chorak siyosati faqat ko‘rish uchun. O‘zgartirish uchun kelgusi chorakni tanlang."}
        </p>
        </div>
      </details>
      {!settings && !error && (
        <p role="status">Baholash qoidalari yuklanmoqda…</p>
      )}
      {settings && (
        <div className={s.policyColumns}>
          <div>
            <section className={s.card}>
              <div className={s.cardTitle}>
                <h2>Shkala va o‘tish bali</h2>
                <span className={s.pill + " " + s.green}>100 ballik</span>
              </div>
              <div className={s.twoFields}>
                <label>
                  Eng yuqori ball
                  <input
                    type="number"
                    value={100}
                    readOnly
                    aria-label="Eng yuqori ball"
                  />
                </label>
                <label>
                  O‘tish bali
                  <input
                    type="number"
                    value={56}
                    readOnly
                    aria-label="O‘tish bali"
                  />
                </label>
              </div>
              <table>
                <thead>
                  <tr>
                    <th>Ball</th>
                    <th>Daraja</th>
                    <th>5 ballik</th>
                    <th>Rang</th>
                  </tr>
                </thead>
                <tbody>
                  {[
                    ["86 – 100", "A’lo", "5", "yashil", s.green],
                    ["71 – 85", "Yaxshi", "4", "ko‘k", s.blue],
                    ["56 – 70", "Qoniqarli", "3", "sariq", s.yellow],
                    ["0 – 55", "Qoniqarsiz", "2", "qizil", s.red],
                  ].map(([range, name, n, label, c]) => (
                    <tr key={n}>
                      <td>{range}</td>
                      <td>{name}</td>
                      <td>{n}</td>
                      <td>
                        <span className={s.pill + " " + c}>{label}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className={s.muted}>
                5 ballik qiymat faqat hujjatlar va hisobotlar uchun (ixtiyoriy).
              </p>
            </section>
            <section className={s.card}>
              <div className={s.cardTitle}>
                <h2>Baho turlari</h2>
                <button
                  disabled={!editable || settings.types.length >= 20}
                  onClick={() =>
                    setTypeEdit({
                      index: -1,
                      type: { code: "", name: "", group: "CURRENT" },
                    })
                  }
                >
                  + Yangi tur
                </button>
              </div>
              <table>
                <thead>
                  <tr>
                    <th>Kod</th>
                    <th>Nomi</th>
                    <th>Guruh</th>
                    <th>Eng ko‘p</th>
                  </tr>
                </thead>
                <tbody>
                  {settings.types.map((t, i) => (
                    <tr key={t.code}>
                      <td>
                        <span className={s.pill}>{t.code}</span>
                      </td>
                      <td>
                        <button
                          className={s.textButton}
                          disabled={!editable}
                          onClick={() =>
                            setTypeEdit({ index: i, type: { ...t } })
                          }
                        >
                          {t.name}
                        </button>
                      </td>
                      <td>
                        <span className={s.pill + " " + color[t.group]}>
                          {groups[t.group]}
                        </span>
                      </td>
                      <td>100</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          </div>
          <div>
            <section className={s.card}>
              <div className={s.cardTitle}>
                <h2>Chorak bahosi qanday hisoblanadi</h2>
                <span
                  className={s.pill + " " + (sum === 100 ? s.green : s.red)}
                >
                  Yig‘indi {sum}% {sum === 100 ? "✓" : ""}
                </span>
              </div>
              <button className={s.weightBar} type="button" aria-label="Vaznlarni sozlash" aria-expanded={weightsOpen} onClick={() => setWeightsOpen((v) => !v)}>
                <span style={{ width: settings.currentWeight + "%" }}>
                  Joriy {settings.currentWeight}%
                </span>
                <span style={{ width: settings.controlWeight + "%" }}>
                  Nazorat {settings.controlWeight}%
                </span>
                <span style={{ width: settings.finalWeight + "%" }}>
                  Yakuniy {settings.finalWeight}%
                </span>
              </button>
              {weightsOpen && <div className={s.weightsInputs}>
                  {[
                    ["currentWeight", "Joriy"],
                    ["controlWeight", "Nazorat"],
                    ["finalWeight", "Yakuniy"],
                  ].map(([key, name]) => (
                    <label key={key}>
                      {name}
                      <input
                        type="number"
                        aria-label={name + " vazni"}
                        min={0}
                        max={100}
                        disabled={!editable}
                        value={settings[key as "currentWeight"]}
                        onChange={(e) =>
                          change(key as "currentWeight", Number(e.target.value))
                        }
                      />
                      %
                    </label>
                  ))}
              </div>}
              <div className={s.formula}>
                <strong>Chorak bahosi = </strong>Joriy o‘rtacha ×{" "}
                {(settings.currentWeight / 100).toFixed(2).replace(".", ",")} + Nazorat o‘rtacha ×{" "}
                {(settings.controlWeight / 100).toFixed(2).replace(".", ",")} + Imtihon ×{" "}
                {(settings.finalWeight / 100).toFixed(2).replace(".", ",")}
                <p className={s.muted}>
                  Misol: 78 × {(settings.currentWeight / 100).toFixed(2).replace(".", ",")} + 72 ×{" "}
                  {(settings.controlWeight / 100).toFixed(2).replace(".", ",")} + 80 ×{" "}
                  {(settings.finalWeight / 100).toFixed(2).replace(".", ",")} ={" "}
                  {(
                    (78 * settings.currentWeight) / 100 +
                    (72 * settings.controlWeight) / 100 +
                    (80 * settings.finalWeight) / 100
                  ).toFixed(1).replace(".", ",")}{" "}
                  →{" "}
                  <strong>
                    {Math.round(
                      (78 * settings.currentWeight) / 100 +
                        (72 * settings.controlWeight) / 100 +
                        (80 * settings.finalWeight) / 100,
                    )}
                  </strong>
                </p>
              </div>
              <div className={s.rule}>
                <span>
                  Yaxlitlash<small>Eng yaqin butun songa</small>
                </span>
                <span className={s.pill}>Butun son</span>
              </div>
              <div className={s.rule}>
                <span>
                  Yillik baho<small>To‘rtta chorak ballining o‘rtachasi</small>
                </span>
                <span className={s.pill}>O‘rtacha</span>
              </div>
            </section>
            <section className={s.card}>
              <h2>Qoidalar</h2>
              <div className={s.rule}>
                <span>
                  Chorak bahosi uchun joriy baholarning minimal soni
                  <small>Kamroq bo‘lsa, baho “taxminiy” deb belgilanadi</small>
                </span>
                <label className={s.numberPill}><input
                  aria-label="Minimal joriy baholar soni"
                  type="number"
                  min={1}
                  max={100}
                  value={minimum}
                  disabled={!editable}
                  onChange={(e) => setMinimum(Number(e.target.value))}
                /> ta</label>
              </div>
              <div className={s.rule}>
                <span>
                  “Qatnashmadi” (A) nazorat ishida
                  <small>Hisobga olinmaydi, qayta topshirish belgilanadi</small>
                </span>
                <span className={s.pill}>Hisobga olinmaydi</span>
              </div>
              <div className={s.rule}>
                <span>
                  Qayta topshirish
                  <small>Yangi baho eskisini almashtiradi</small>
                </span>
                <span className={s.pill}>Almashtiradi</span>
              </div>
              <div className={s.rule}>
                <span>
                  Bahoni o‘qituvchi tuzatish muddati
                  <small>Keyin zavuch tasdig‘i bilan, sabab yozib</small>
                </span>
                <label className={s.numberPill}>
                  <input
                    aria-label="Bahoni tuzatish muddati"
                    type="number"
                    min={0}
                    max={3}
                    value={settings.correctionDays}
                    disabled={!editable}
                    onChange={(e) =>
                      change("correctionDays", Number(e.target.value))
                    }
                  />{" "}
                  kun
                </label>
              </div>
              <div className={s.rule}>
                <span>Yangi baho haqida ota-onaga xabar</span>
                <Switch
                  checked={settings.notifyParents}
                  disabled={!editable}
                  label="Ota-onaga baho xabari"
                  onChange={(v) => change("notifyParents", v)}
                />
              </div>
              <div className={s.rule}>
                <span>Kelmagan o‘quvchiga kundalik baho qo‘yishni to‘sish</span>
                <Switch
                  checked={settings.blockAbsent}
                  disabled={!editable}
                  label="Kelmaganga baho qo‘yishni to‘sish"
                  onChange={(v) => change("blockAbsent", v)}
                />
              </div>
              <div className={s.rule}>
                <span>
                  Yopilgan chorakda baho o‘zgartirish
                  <small>Faqat bosh admin qayta ochadi</small>
                </span>
                <Switch
                  checked={false}
                  disabled
                  label="Yopilgan chorakni tahrirlash"
                  onChange={() => {}}
                />
              </div>
            </section>
          </div>
        </div>
      )}
      <footer>
        Baholanmaydigan fanlar “Fan rejasi”da belgilanadi. Siyosat o‘zgarsa,
        faqat yangi choraklarga qo‘llanadi; o‘tgan choraklar ballari
        o‘zgarmaydi. Bu sahifa faqat ruxsati bor rollarga ochiq.
      </footer>
      {confirm && settings && (
        <Dialog
          title="Baholash siyosatini saqlash"
          onClose={() => !busy && setConfirm(false)}
          className={s.dialog}
        >
          <form onSubmit={save} aria-busy={busy}>
            <p>
              {selected?.name} · {selected?.startDate.slice(0, 10)} dan. Joriy{" "}
              {settings.currentWeight}%, nazorat {settings.controlWeight}%,
              yakuniy {settings.finalWeight}%.
            </p>
            <label>
              O‘zgarish sababi
              <textarea
                autoFocus
                required
                minLength={5}
                maxLength={300}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
            </label>
            {error && (
              <p className={s.error} role="alert">
                {error}
              </p>
            )}
            <div className={s.actions}>
              <button
                type="button"
                disabled={busy}
                onClick={() => setConfirm(false)}
              >
                Bekor qilish
              </button>
              <button className={s.primary} disabled={busy}>
                Saqlash
              </button>
            </div>
          </form>
        </Dialog>
      )}
      {typeEdit && (
        <Dialog
          title={
            typeEdit.index < 0 ? "Yangi baho turi" : "Baho turini tahrirlash"
          }
          onClose={() => setTypeEdit(null)}
          className={s.dialog}
        >
          <form onSubmit={applyType}>
            <label>
              Kod
              <input
                autoFocus
                required
                pattern="[A-Z][A-Z0-9]{0,7}"
                maxLength={8}
                value={typeEdit.type.code}
                onChange={(e) =>
                  setTypeEdit({
                    ...typeEdit,
                    type: {
                      ...typeEdit.type,
                      code: e.target.value.toUpperCase(),
                    },
                  })
                }
              />
            </label>
            <label>
              Nomi
              <input
                required
                maxLength={60}
                value={typeEdit.type.name}
                onChange={(e) =>
                  setTypeEdit({
                    ...typeEdit,
                    type: { ...typeEdit.type, name: e.target.value },
                  })
                }
              />
            </label>
            <label>
              Guruh
              <select
                value={typeEdit.type.group}
                onChange={(e) =>
                  setTypeEdit({
                    ...typeEdit,
                    type: { ...typeEdit.type, group: e.target.value },
                  })
                }
              >
                {Object.entries(groups).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </label>
            <button className={s.primary}>Qo‘llash</button>
            {error && <p role="alert">{error}</p>}
          </form>
        </Dialog>
      )}
    </div>
  );
}
function Switch({
  checked,
  disabled,
  label,
  onChange,
}: {
  checked: boolean;
  disabled?: boolean;
  label: string;
  onChange: (v: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-label={label}
      aria-checked={checked}
      disabled={disabled}
      className={s.switch}
      onClick={() => onChange(!checked)}
    />
  );
}
