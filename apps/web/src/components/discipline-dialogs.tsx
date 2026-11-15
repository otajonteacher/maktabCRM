"use client";
import {
  FormEvent,
  ReactNode,
  useEffect,
  useRef,
  useState,
  useId,
} from "react";
import { X, Upload } from "lucide-react";
import { api } from "@/lib/api";
import {
  DisciplineCriterion,
  DisciplineMeta,
  DisciplineRules,
  DisciplineConfig,
  DisciplineStep,
  newDisciplineRules,
  giverNames,
  severityNames,
  disciplineDownload,
} from "@/lib/discipline";
import s from "./discipline.module.css";
export function DisciplineDialog({
  title,
  subtitle,
  children,
  close,
  small = false,
  className = "",
}: {
  title: string;
  subtitle?: string;
  children: ReactNode;
  close: () => void;
  small?: boolean;
  className?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null),
    heading = useId();
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      className={
        s.dialog + (small ? " " + s.quickDialog : "") + " " + className
      }
      aria-labelledby={heading}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
    >
      <div className={s.dialogHeader}>
        <div>
          <h2 id={heading}>{title}</h2>
          {subtitle && <small>{subtitle}</small>}
        </div>
        <button
          className={s.icon}
          type="button"
          aria-label="Oynani yopish"
          onClick={close}
        >
          <X size={16} />
        </button>
      </div>
      {children}
    </dialog>
  );
}
export function Segments({
  options,
  value,
  onChange,
}: {
  options: [string, string][];
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <div className={s.segments}>
      {options.map(([id, name]) => (
        <button
          type="button"
          key={id}
          className={value === id ? s.selected : ""}
          onClick={() => onChange(id)}
        >
          {name}
        </button>
      ))}
    </div>
  );
}
export function DisciplineCriterionEditor({
  kind,
  record,
  meta,
  close,
  saved,
}: {
  kind: string;
  record: DisciplineCriterion | null;
  meta: DisciplineMeta;
  close: () => void;
  saved: () => void;
}) {
  const [name, setName] = useState(record?.name || ""),
    [category, setCategory] = useState(record?.category || "Intizom"),
    [points, setPoints] = useState(record?.points || 1),
    [rules, setRules] = useState<DisciplineRules>(
      record?.rules || newDisciplineRules(),
    ),
    [active, setActive] = useState(record?.active ?? true),
    [reason, setReason] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    lock = useRef(false);
  const change = <K extends keyof DisciplineRules>(
    key: K,
    value: DisciplineRules[K],
  ) => setRules((v) => ({ ...v, [key]: value }));
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      await api("/discipline/criteria", {
        method: "POST",
        body: JSON.stringify({
          ...(record ? { id: record.id } : {}),
          version: record?.version || 0,
          kind,
          name,
          category,
          points,
          active,
          rules: {
            ...rules,
            maximum: rules.pointType === "FIXED" ? points : rules.maximum,
          },
          reason,
        }),
      });
      saved();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Saqlanmadi.");
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return (
    <DisciplineDialog
      title={
        (kind === "REWARD" ? "Rag‘bat" : "Jarima") +
        " mezonini " +
        (record ? "tahrirlash" : "qo‘shish")
      }
      subtitle="Kod avtomatik. O‘zgarishlar faqat yangi yozuvlarga ta’sir qiladi."
      close={() => !busy && close()}
    >
      <form className={s.form} onSubmit={submit}>
        <div className={s.threeGrid}>
          <label>
            Kod
            <input disabled value={record?.code || "Avtomatik"} />
          </label>
          <label>
            Nomi *
            <input
              required
              maxLength={200}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          <label>
            Toifa
            <input
              required
              maxLength={100}
              list="discipline-categories"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
            />
            <datalist id="discipline-categories">
              {[
                ...new Set([
                  "Intizom",
                  "O‘quv jarayoni",
                  "Xulq-atvor",
                  "Tadbirlar va sport",
                  "Sinfga yordam",
                  ...meta.criteria.map((c) => c.category),
                ]),
              ].map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
          </label>
        </div>
        <div>
          <div className={s.fieldTitle}>Ball</div>
          <div className={s.formGrid}>
            <Segments
              options={[
                ["FIXED", "Qat’iy"],
                ["RANGE", "Oraliq"],
              ]}
              value={rules.pointType}
              onChange={(v) => change("pointType", v)}
            />
            <div className={s.actions}>
              <label>
                {rules.pointType === "RANGE" ? "Eng kam" : "Ball"}
                <input
                  type="number"
                  required
                  min={1}
                  max={1000}
                  value={points}
                  onChange={(e) => setPoints(Number(e.target.value))}
                />
              </label>
              {rules.pointType === "RANGE" && (
                <label>
                  Eng ko‘p
                  <input
                    type="number"
                    required
                    min={points}
                    max={1000}
                    value={rules.maximum}
                    onChange={(e) => change("maximum", Number(e.target.value))}
                  />
                </label>
              )}
              <strong className={kind === "REWARD" ? s.green : s.red}>
                → {kind === "REWARD" ? "+" : "−"}
                {points}
                {rules.pointType === "RANGE" ? "…" + rules.maximum : ""}
              </strong>
            </div>
          </div>
          <small>Musbat son yozing; tizim jarimaga minus qo‘yadi.</small>
        </div>
        <div className={s.formGrid}>
          <div>
            <div className={s.fieldTitle}>Og‘irlik</div>
            <Segments
              options={Object.entries(severityNames)}
              value={rules.severity}
              onChange={(v) => {
                change("severity", v);
                if (v === "HEAVY")
                  setRules((x) => ({
                    ...x,
                    severity: v,
                    evidenceRequired: true,
                    approval: true,
                    givers: ["DEPUTY", "DIRECTOR"],
                  }));
              }}
            />
          </div>
          <div>
            <div className={s.fieldTitle}>Kimga · sinf bosqichlari</div>
            <div className={s.segments}>
              {[
                [1, 4],
                [5, 9],
                [10, 11],
              ].map(([a, b]) => (
                <button
                  key={a}
                  type="button"
                  className={
                    Array.from({ length: b - a + 1 }, (_, n) => n + a).every(
                      (n) => rules.grades.includes(n),
                    )
                      ? s.selected
                      : ""
                  }
                  onClick={() => {
                    const group = Array.from(
                        { length: b - a + 1 },
                        (_, n) => n + a,
                      ),
                      all = group.every((n) => rules.grades.includes(n));
                    change(
                      "grades",
                      all
                        ? rules.grades.filter((n) => !group.includes(n))
                        : [...new Set([...rules.grades, ...group])],
                    );
                  }}
                >
                  {a}–{b}
                </button>
              ))}
              <button
                type="button"
                onClick={() =>
                  change("grades", [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11])
                }
              >
                Hamma
              </button>
            </div>
          </div>
        </div>
        <div>
          <div className={s.fieldTitle}>Kim bera oladi</div>
          <div className={s.segments}>
            {Object.entries(giverNames).map(([key, name]) => (
              <button
                disabled={
                  rules.severity === "HEAVY" &&
                  ["TEACHER", "HOMEROOM"].includes(key)
                }
                className={rules.givers.includes(key) ? s.selected : ""}
                type="button"
                key={key}
                onClick={() =>
                  change(
                    "givers",
                    rules.givers.includes(key)
                      ? rules.givers.filter((k) => k !== key)
                      : [...rules.givers, key],
                  )
                }
              >
                {name}
              </button>
            ))}
          </div>
        </div>
        <div>
          <div className={s.fieldTitle}>Talablar</div>
          <div className={s.formGrid}>
            {(
              [
                ["noteRequired", "Izoh majburiy"],
                ["evidenceRequired", "Dalil (fayl) majburiy"],
                ["notify", "Ota-onaga platformada xabar"],
                ["approval", "Zavuch yoki direktor tasdig‘i"],
              ] as const
            ).map(([key, label]) => (
              <label className={s.check} key={key}>
                <input
                  type="checkbox"
                  checked={
                    kind === "PENALTY" && key === "noteRequired"
                      ? true
                      : rules[key]
                  }
                  disabled={
                    (kind === "PENALTY" && key === "noteRequired") ||
                    (rules.severity === "HEAVY" &&
                      ["evidenceRequired", "approval"].includes(key))
                  }
                  onChange={(e) => change(key, e.target.checked)}
                />
                {label}
              </label>
            ))}
          </div>
        </div>
        <div className={s.threeGrid}>
          <label>
            Kuniga · 0 = cheksiz
            <input
              type="number"
              min={0}
              max={100}
              value={rules.daily}
              onChange={(e) => change("daily", Number(e.target.value))}
            />
          </label>
          <label>
            Oyiga · 0 = cheksiz
            <input
              type="number"
              min={0}
              max={1000}
              value={rules.monthly}
              onChange={(e) => change("monthly", Number(e.target.value))}
            />
          </label>
          <label>
            Asos · nizom bandi
            <input
              maxLength={200}
              value={rules.basis}
              onChange={(e) => change("basis", e.target.value)}
            />
          </label>
        </div>
        <label>
          Avtomatik taklif manbai
          <select
            value={rules.source}
            onChange={(e) => change("source", e.target.value)}
          >
            {[
              ["NONE", "Yo‘q"],
              ["LATE", "Davomat · kechikish"],
              ["ABSENT", "Davomat · sababsiz yo‘qlik"],
              ["ATTENDANCE", "Oy davomida 100% davomat"],
              ["EXCELLENT", "Chorak a’lo natijasi"],
              ["EXAM", "Imtihon"],
              ["JOURNAL", "Jurnal"],
            ].map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </label>
        <small>
          Manba faqat taklif qiladi. Avtomatik ball qo‘yilmaydi. Imtihon yoki
          jurnal qoidabuzarligi uchun tekshirilgan holat qo‘lda qayd etiladi.
        </small>
        <div className={s.formGrid}>
          <label>
            Holat
            <select
              value={active ? "ACTIVE" : "ARCHIVED"}
              onChange={(e) => setActive(e.target.value === "ACTIVE")}
            >
              <option value="ACTIVE">Faol</option>
              <option value="ARCHIVED">Arxiv</option>
            </select>
          </label>
          <label>
            O‘zgartirish sababi *
            <input
              required
              minLength={5}
              maxLength={500}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </label>
        </div>
        {error && (
          <p role="alert" className={s.notice + " " + s.error}>
            {error}
          </p>
        )}
        <div className={s.formActions}>
          <button type="button" disabled={busy} onClick={close}>
            Bekor qilish
          </button>
          <button className={s.primary} disabled={busy}>
            Mezonni saqlash
          </button>
        </div>
      </form>
    </DisciplineDialog>
  );
}
export function DisciplineGiveDialog({
  kind,
  meta,
  close,
  saved,
  initialStudent = "",
  initialClass = "",
  initialLesson = "",
  initialDate,
  compact = false,
}: {
  kind: string;
  meta: DisciplineMeta;
  close: () => void;
  saved: () => void;
  initialStudent?: string;
  initialClass?: string;
  initialLesson?: string;
  initialDate?: string;
  compact?: boolean;
}) {
  const [mode, setMode] = useState("ONE"),
    [classId, setClassId] = useState(initialClass || meta.classes[0]?.id || ""),
    [selected, setSelected] = useState<string[]>(
      initialStudent ? [initialStudent] : [],
    ),
    [date, setDate] = useState(initialDate || meta.today),
    [criterionId, setCriterionId] = useState(""),
    [points, setPoints] = useState(1),
    [lessonId, setLessonId] = useState(initialLesson),
    [lessons, setLessons] = useState<
      {
        id: string;
        date: string;
        subjectName: string;
        scopeName: string;
        ordinal: number;
      }[]
    >([]),
    [note, setNote] = useState(""),
    [evidenceId, setEvidenceId] = useState(""),
    [duplicate, setDuplicate] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [fileName, setFileName] = useState(""),
    lock = useRef(false),
    requestKey = useRef(crypto.randomUUID());
  const pupils = meta.pupils.filter(
      (p) =>
        p.enrollments.some(
          (e) =>
            e.classId === classId &&
            e.startDate.slice(0, 10) <= date &&
            e.endDate.slice(0, 10) > date,
        ) && !["WITHDRAWN", "GRADUATED"].includes(p.status),
    ),
    criteria = meta.criteria.filter(
      (c) =>
        c.kind === kind &&
        c.active &&
        (meta.access.director ||
          (meta.access.manage && c.rules.givers.includes("DEPUTY")) ||
          (!meta.access.manage &&
            c.rules.severity !== "HEAVY" &&
            (((meta.access.homerooms || []).includes(classId) &&
              c.rules.givers.includes("HOMEROOM")) ||
              (c.rules.severity === "LIGHT" &&
                c.rules.givers.includes("TEACHER"))))) &&
        c.rules.grades.includes(
          meta.classes.find((x) => x.id === classId)?.grade || 0,
        ),
    ),
    criterion = criteria.find((c) => c.id === criterionId);
  useEffect(() => {
    if (initialLesson) return;
    const c = new AbortController();
    api<{ items: typeof lessons }>(
      "/discipline/lessons?" +
        new URLSearchParams({ date, ...(classId ? { classId } : {}) }),
      {
        signal: c.signal,
      },
    )
      .then((d) => setLessons(d.items))
      .catch(() => {});
    return () => c.abort();
  }, [initialLesson, date, classId]);
  async function upload(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    try {
      const body = new FormData();
      body.set("file", file);
      const d = await api<{ id: string }>("/discipline/evidence", {
        method: "POST",
        body,
      });
      setEvidenceId(d.id);
      setFileName(file.name);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Fayl yuklanmadi.");
    } finally {
      setBusy(false);
    }
  }
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      await api("/discipline/records", {
        method: "POST",
        body: JSON.stringify({
          requestKey: requestKey.current,
          criterionId,
          studentIds: mode === "CLASS" ? pupils.map((p) => p.id) : selected,
          classId,
          date,
          points,
          note,
          ...(lessonId ? { lessonId } : {}),
          ...(evidenceId ? { evidenceId } : {}),
          duplicateConfirmed: duplicate,
        }),
      });
      saved();
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Saqlanmadi.";
      if (msg.startsWith("DUPLICATE:")) setDuplicate(true);
      setError(msg);
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  const evidenceField = (
    <label>
      Dalil{" "}
      {criterion?.rules.evidenceRequired ||
      criterion?.rules.severity === "HEAVY"
        ? "*"
        : "· ixtiyoriy"}
      <input
        type="file"
        accept=".png,.jpg,.jpeg,.webp,.pdf"
        disabled={busy}
        onChange={(e) => upload(e.target.files?.[0])}
      />
      <small>
        {fileName ||
          "Haqiqiy surat yoki PDF, 2 MiBgacha. Fayl xususiy saqlanadi."}
      </small>
    </label>
  );
  const minimum = new Date(
    new Date(meta.today + "T00:00:00Z").getTime() - 7 * 86400000,
  )
    .toISOString()
    .slice(0, 10);
  return (
    <DisciplineDialog
      className={compact ? s.teacherGive : ""}
      title={(kind === "REWARD" ? "Rag‘bat" : "Jarima") + " ball qo‘yish"}
      subtitle={
        compact
          ? "Faqat sizga ruxsat etilgan mezonlar"
          : "Mezon katalogdan tanlanadi. Ball va ruxsatlar serverda tekshiriladi."
      }
      close={() => !busy && close()}
    >
      <form className={s.form} onSubmit={submit}>
        {!compact && (
          <Segments
            options={[
              ["ONE", "Bitta o‘quvchi"],
              ["MANY", "Bir nechta o‘quvchi"],
              ["CLASS", "Butun sinfga"],
            ]}
            value={mode}
            onChange={(v) => {
              setMode(v);
              setSelected(initialStudent ? [initialStudent] : []);
            }}
          />
        )}
        <div className={s.formGrid}>
          <label>
            Sinf
            <select
              value={classId}
              required
              onChange={(e) => {
                setClassId(e.target.value);
                setSelected([]);
                setLessonId("");
              }}
            >
              {meta.classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.code}
                </option>
              ))}
            </select>
          </label>
          <label>
            Sana · 7 kungacha
            <input
              type="date"
              required
              min={minimum}
              max={meta.today}
              value={date}
              onChange={(e) => {
                setDate(e.target.value);
                setDuplicate(false);
              }}
            />
          </label>
        </div>
        {mode === "ONE" ? (
          <label>
            O‘quvchi
            <select
              required
              aria-label="O‘quvchi"
              value={selected[0] || ""}
              onChange={(e) => setSelected([e.target.value])}
            >
              <option value="">Tanlang</option>
              {pupils.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} · {p.studentNo}
                </option>
              ))}
            </select>
          </label>
        ) : mode === "MANY" ? (
          <div>
            <div className={s.fieldTitle}>
              O‘quvchilar · {selected.length} ta tanlandi
            </div>
            <div className={s.studentList}>
              {pupils.map((p) => (
                <label className={s.check} key={p.id}>
                  <input
                    type="checkbox"
                    checked={selected.includes(p.id)}
                    onChange={(e) =>
                      setSelected(
                        e.target.checked
                          ? [...selected, p.id]
                          : selected.filter((x) => x !== p.id),
                      )
                    }
                  />
                  {p.name}
                </label>
              ))}
            </div>
          </div>
        ) : (
          <div className={s.notice + " " + s.info}>
            {pupils.length} ta o‘quvchiga bir xil mezon beriladi.
          </div>
        )}
        <label>
          Mezon *
          <select
            required
            aria-label="Mezon"
            value={criterionId}
            onChange={(e) => {
              setCriterionId(e.target.value);
              setPoints(
                criteria.find((c) => c.id === e.target.value)?.points || 1,
              );
              setDuplicate(false);
            }}
          >
            <option value="">Mezonni tanlang</option>
            {criteria.map((c) => (
              <option key={c.id} value={c.id}>
                {c.code} · {c.name} ({kind === "REWARD" ? "+" : "−"}
                {c.points}
                {c.rules.pointType === "RANGE" ? "…" + c.rules.maximum : ""})
              </option>
            ))}
          </select>
        </label>
        {criterion && (!compact || criterion.rules.pointType === "RANGE") && (
          <div className={s.formGrid}>
            <label>
              Ball
              <input
                type="number"
                required
                min={criterion.points}
                max={criterion.rules.maximum}
                disabled={criterion.rules.pointType === "FIXED"}
                value={points}
                onChange={(e) => setPoints(Number(e.target.value))}
              />
            </label>
            <div>
              <span
                className={s.badge}
                data-tone={
                  criterion.rules.severity === "HEAVY" ? "red" : "green"
                }
              >
                {severityNames[criterion.rules.severity]}
              </span>
              <p>
                {criterion.rules.approval
                  ? "Tasdiq kutiladi."
                  : "Saqlangach darhol tasdiqlanadi."}
              </p>
            </div>
          </div>
        )}
        <label>
          {compact && !(meta.access.homerooms || []).includes(classId)
            ? "Fan va dars *"
            : "Dars · ixtiyoriy"}
          <select
            required={
              compact && !(meta.access.homerooms || []).includes(classId)
            }
            value={lessonId}
            onChange={(e) => setLessonId(e.target.value)}
          >
            <option value="">
              {compact && !(meta.access.homerooms || []).includes(classId)
                ? "Darsni tanlang"
                : "Darsdan tashqari"}
            </option>
            {initialLesson && (
              <option value={initialLesson}>Tanlangan dars</option>
            )}
            {lessons
              .filter((l) => l.date.slice(0, 10) === date)
              .map((l) => (
                <option value={l.id} key={l.id}>
                  {l.scopeName} · {l.subjectName} · {l.ordinal}-dars
                </option>
              ))}
          </select>
        </label>
        <small>
          Fan o‘qituvchisi o‘z darsini tanlaydi. Sinf rahbari o‘z sinfiga
          darsdan tashqari ham ball bera oladi.
        </small>
        <label>
          Izoh{" "}
          {kind === "PENALTY" || criterion?.rules.noteRequired
            ? "*"
            : "· ixtiyoriy"}
          <textarea
            required={kind === "PENALTY" || criterion?.rules.noteRequired}
            minLength={3}
            maxLength={1000}
            rows={3}
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </label>
        {compact ? (
          <details
            open={
              !!criterion?.rules.evidenceRequired ||
              criterion?.rules.severity === "HEAVY"
            }
          >
            <summary>Dalil qo‘shish</summary>
            {evidenceField}
          </details>
        ) : (
          evidenceField
        )}
        {criterion?.rules.notify && (
          <p className={s.notice + " " + s.info}>
            Tasdiqlangach o‘quvchi va ota-ona kabinetida xabar ko‘rinadi.
          </p>
        )}
        {error && (
          <p role="alert" className={s.notice + " " + s.error}>
            {error}
          </p>
        )}
        {duplicate && (
          <label className={s.check}>
            <input
              type="checkbox"
              checked={duplicate}
              onChange={(e) => setDuplicate(e.target.checked)}
            />
            Takroriy yozuv ogohlantirishini ko‘rdim. Davom etaman.
          </label>
        )}
        <div className={s.formActions}>
          <button type="button" disabled={busy} onClick={close}>
            Bekor qilish
          </button>
          <button
            disabled={
              busy ||
              !criterion ||
              !(mode === "CLASS" ? pupils.length : selected.length)
            }
            className={kind === "REWARD" ? s.success : s.danger}
          >
            {kind === "REWARD" ? "Rag‘bat qo‘shish" : "Jarima qo‘shish"}
          </button>
        </div>
      </form>
    </DisciplineDialog>
  );
}
export function DisciplineReasonDialog({
  title,
  description,
  close,
  act,
  extra,
}: {
  title: string;
  description: string;
  close: () => void;
  act: (reason: string) => Promise<void>;
  extra?: ReactNode;
}) {
  const [reason, setReason] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    lock = useRef(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    try {
      await act(reason);
      close();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Amal bajarilmadi.");
    } finally {
      setBusy(false);
      lock.current = false;
    }
  }
  return (
    <DisciplineDialog title={title} close={() => !busy && close()} small>
      <form className={s.form} onSubmit={submit}>
        <p>{description}</p>
        {extra}
        <label>
          Sabab *
          <textarea
            required
            minLength={5}
            maxLength={500}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
        </label>
        {error && (
          <p className={s.notice + " " + s.error} role="alert">
            {error}
          </p>
        )}
        <div className={s.formActions}>
          <button disabled={busy} type="button" onClick={close}>
            Bekor qilish
          </button>
          <button className={s.primary} disabled={busy}>
            Tasdiqlash
          </button>
        </div>
      </form>
    </DisciplineDialog>
  );
}
export function DisciplineConfigDialog({
  meta,
  close,
  saved,
}: {
  meta: DisciplineMeta;
  close: () => void;
  saved: () => void;
}) {
  const [config, setConfig] = useState<DisciplineConfig>(
      structuredClone(meta.config),
    ),
    [reason, setReason] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const change = (
    key: "actions" | "awards",
    i: number,
    part: Partial<DisciplineStep>,
  ) =>
    setConfig((v) => ({
      ...v,
      [key]: v[key].map((s, n) => (n === i ? { ...s, ...part } : s)),
    }));
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    try {
      await api("/discipline/settings", {
        method: "POST",
        body: JSON.stringify({
          ...config,
          version: meta.configVersion,
          reason,
        }),
      });
      saved();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Saqlanmadi.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <DisciplineDialog
      title="Choralar va taqdirlash sozlamasi"
      subtitle="Amaldagi chorakning saqlangan chegaralari o‘zgarmaydi. Yangi sozlama keyingi ochiladigan chorakka qo‘llanadi."
      close={() => !busy && close()}
    >
      <form className={s.form} onSubmit={submit}>
        {(["actions", "awards"] as const).map((key) => (
          <div key={key}>
            <h3>{key === "actions" ? "Choralar" : "Taqdirlash darajalari"}</h3>
            {config[key].map((step, i) => (
              <div className={s.details} key={step.key}>
                <div className={s.formGrid}>
                  <label>
                    Nomi
                    <input
                      required
                      value={step.name}
                      maxLength={120}
                      onChange={(e) => change(key, i, { name: e.target.value })}
                    />
                  </label>
                  <label>
                    Ball chegarasi
                    <input
                      required
                      type="number"
                      min={1}
                      max={10000}
                      value={step.threshold}
                      onChange={(e) =>
                        change(key, i, { threshold: Number(e.target.value) })
                      }
                    />
                  </label>
                  <label>
                    Chora yoki taqdir
                    <input
                      value={step.reward}
                      maxLength={250}
                      onChange={(e) =>
                        change(key, i, { reward: e.target.value })
                      }
                    />
                  </label>
                  <label className={s.check}>
                    <input
                      type="checkbox"
                      checked={step.director}
                      onChange={(e) =>
                        change(key, i, { director: e.target.checked })
                      }
                    />
                    Direktor tasdig‘i
                  </label>
                </div>
                <button
                  type="button"
                  className={s.textButton}
                  disabled={config[key].length <= 1}
                  onClick={() =>
                    setConfig((v) => ({
                      ...v,
                      [key]: v[key].filter((_, n) => n !== i),
                    }))
                  }
                >
                  Qatorni olib tashlash
                </button>
              </div>
            ))}
            <button
              type="button"
              disabled={config[key].length >= 10}
              onClick={() =>
                setConfig((v) => ({
                  ...v,
                  [key]: [
                    ...v[key],
                    {
                      key: "step_" + crypto.randomUUID().slice(0, 8),
                      name: "Yangi chegara",
                      threshold:
                        Math.max(...v[key].map((s) => s.threshold)) + 10,
                      reward: "",
                      director: false,
                    },
                  ],
                }))
              }
            >
              + {key === "actions" ? "Chora" : "Daraja"} qo‘shish
            </button>
          </div>
        ))}
        <label>
          Sabab
          <input
            required
            minLength={5}
            maxLength={500}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
        </label>
        {error && (
          <p role="alert" className={s.notice + " " + s.error}>
            {error}
          </p>
        )}
        <div className={s.formActions}>
          <button type="button" disabled={busy} onClick={close}>
            Bekor qilish
          </button>
          <button className={s.primary} disabled={busy}>
            Saqlash
          </button>
        </div>
      </form>
    </DisciplineDialog>
  );
}
export function DisciplineImportPanel({
  kind,
  mode,
  close,
  saved,
}: {
  kind: string;
  mode: string;
  close: () => void;
  saved: (result: { imported: number; skipped: number }) => void;
}) {
  type Preview = {
    id: string;
    rows: { row: number; cells: string[]; state: string; message: string }[];
  };
  const [step, setStep] = useState(1),
    [preview, setPreview] = useState<Preview | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [update, setUpdate] = useState(false),
    [filter, setFilter] = useState("ALL");
  const panel = useRef<HTMLElement>(null),
    heading = useId();
  useEffect(() => {
    panel.current?.scrollIntoView({
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
        ? "instant"
        : "smooth",
      block: "start",
    });
    panel.current
      ?.querySelector<HTMLElement>("h2")
      ?.focus({ preventScroll: true });
  }, []);
  const query = new URLSearchParams({ kind, mode }).toString();
  async function upload(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    setError("");
    try {
      const body = new FormData();
      body.set("file", file);
      const d = await api<Preview>("/discipline/import?" + query, {
        method: "POST",
        body,
      });
      setPreview(d);
      setStep(3);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Fayl tekshirilmadi.");
    } finally {
      setBusy(false);
    }
  }
  async function confirm() {
    if (!preview || busy) return;
    setBusy(true);
    try {
      const d = await api<{ imported: number; skipped: number }>(
        "/discipline/import/" + preview.id + "/confirm",
        {
          method: "POST",
          body: JSON.stringify({
            updateExisting: update,
            reason: "Tekshirilgan Excel qatorlari tasdiqlandi.",
          }),
        },
      );
      setError("");
      saved(d);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Import saqlanmadi.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <section
      ref={panel}
      id="discipline-import"
      aria-labelledby={heading}
      className={s.card + " " + s.importPanel}
    >
      <div className={s.dialogHeader}>
        <div>
          <h2 id={heading} tabIndex={-1}>
            {(kind === "REWARD" ? "Rag‘bat" : "Jarima") +
              (mode === "CRITERIA" ? " mezonlarini" : " yozuvlarini") +
              " Excel’dan import qilish"}
          </h2>
          <p className={s.muted}>
            O‘zbekcha shablon · faylni tekshirish · tasdiqlab saqlash
          </p>
        </div>
        <button
          type="button"
          disabled={busy}
          onClick={close}
          aria-label="Import bo‘limini yopish"
          className={s.icon}
        >
          <X size={16} />
        </button>
      </div>
      <div className={s.stepsNav}>
        {["Shablon", "Fayl yuklash", "Tekshirish va import"].map((name, i) => (
          <span key={name} aria-current={step === i + 1 ? "step" : undefined}>
            <b>{step > i + 1 ? "✓" : i + 1}</b>
            {name}
          </span>
        ))}
      </div>
      {step === 1 ? (
        <div className={s.form}>
          <p>
            Ilova shablonini yuklab oling va “Malumotlar” varag‘ini to‘ldiring.
            Ball musbat yoziladi.{" "}
            {mode === "CRITERIA"
              ? "Mezon kodini tizim beradi. Tanlovlar: Qat’iy yoki Oraliq, Yengil / O‘rta / Og‘ir, Ha / Yo‘q, Faol / Arxivlangan."
              : "O‘quvchi va mezon kodlarini ro‘yxatdan oling. Sana yil-oy-kun shaklida, masalan 2026-11-07 yoziladi; 7 kungacha o‘tgan sana mumkin."}{" "}
            “Namuna” varag‘idagi misolni o‘zingizga moslab ko‘chiring.
            “Yoriqnoma”da har bir ustun tushuntirilgan.
          </p>
          <div className={s.actions}>
            <button
              type="button"
              onClick={() =>
                disciplineDownload(
                  "/discipline/import/template?" + query,
                  (kind === "REWARD" ? "ragbat" : "jarima") +
                    (mode === "CRITERIA" ? "-mezonlari" : "-yozuvlari") +
                    "-shablon.xlsx",
                ).catch((e) => setError(e.message))
              }
            >
              ↓ Shablonni yuklab olish (.xlsx)
            </button>
            <button className={s.primary} onClick={() => setStep(2)}>
              Fayl yuklash →
            </button>
          </div>
        </div>
      ) : step === 2 ? (
        <label className={s.check}>
          <Upload size={20} />
          <span>
            Haqiqiy .xlsx, 2 MiBgacha, 500 qatorgacha
            <input
              type="file"
              accept=".xlsx"
              disabled={busy}
              onChange={(e) => upload(e.target.files?.[0])}
            />
          </span>
        </label>
      ) : (
        preview && (
          <>
            <div className={s.filters}>
              {[
                ["ALL", "Hammasi"],
                ["NEW", "Yangi"],
                ["EXISTING", "Mavjud"],
                ["ERROR", "Xato"],
              ].map(([id, name]) => (
                <button
                  key={id}
                  className={filter === id ? s.selected : ""}
                  onClick={() => setFilter(id)}
                >
                  {name}{" "}
                  {
                    preview.rows.filter((r) => id === "ALL" || r.state === id)
                      .length
                  }
                </button>
              ))}
              {mode === "CRITERIA" && (
                <label className={s.check}>
                  <input
                    type="checkbox"
                    checked={update}
                    onChange={(e) => setUpdate(e.target.checked)}
                  />
                  Mavjudlarni yangilash
                </label>
              )}
            </div>
            <div className={s.tableWrap}>
              <table className={s.table + " " + s.importTable}>
                <thead>
                  <tr>
                    <th>№</th>
                    {(mode === "CRITERIA"
                      ? [
                          "Nomi",
                          "Toifa",
                          "Ball",
                          "Ball turi",
                          "Og‘irlik",
                          "Kimga",
                          "Kim beradi",
                          "Izoh majburiy",
                          "Holat",
                        ]
                      : ["O‘quvchi kodi", "Mezon kodi", "Ball", "Sana", "Izoh"]
                    ).map((label) => (
                      <th key={label}>{label}</th>
                    ))}
                    <th>Tekshiruv</th>
                  </tr>
                </thead>
                <tbody>
                  {preview.rows
                    .filter((r) => filter === "ALL" || r.state === filter)
                    .map((r) => (
                      <tr key={r.row} data-state={r.state}>
                        <td>{r.row}</td>
                        {r.cells.map((value, i) => (
                          <td key={i}>
                            {mode === "CRITERIA" && i >= 3
                              ? value
                                  .split(";")
                                  .map(
                                    (v) =>
                                      (
                                        ({
                                          FIXED: "Qat’iy",
                                          RANGE: "Oraliq",
                                          LIGHT: "Yengil",
                                          MEDIUM: "O‘rta",
                                          HEAVY: "Og‘ir",
                                          ALL: "Hamma",
                                          TEACHER: "O‘qituvchi",
                                          HOMEROOM: "Sinf rahbari",
                                          DEPUTY: "Zavuch",
                                          DIRECTOR: "Direktor",
                                          YES: "Ha",
                                          NO: "Yo‘q",
                                          ACTIVE: "Faol",
                                          ARCHIVED: "Arxivlangan",
                                        }) as Record<string, string>
                                      )[v] ?? v,
                                  )
                                  .join("; ")
                              : value}
                          </td>
                        ))}
                        <td>{r.message}</td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
            <div className={s.footer}>
              <span>
                Xato qatorlar import qilinmaydi. Saqlashda qoidalar qayta
                tekshiriladi.
              </span>
              <button
                onClick={() =>
                  disciplineDownload(
                    "/discipline/import/" + preview.id + "/errors",
                    "intizom-xatolar.xlsx",
                  ).catch((e) => setError(e.message))
                }
              >
                Xatolarni yuklab olish
              </button>
            </div>
            <div className={s.formActions}>
              <button
                disabled={busy}
                onClick={() => {
                  setStep(2);
                  setPreview(null);
                }}
              >
                Boshqa fayl
              </button>
              <button
                className={s.primary}
                disabled={
                  busy || !preview.rows.some((r) => r.state !== "ERROR")
                }
                onClick={confirm}
              >
                Import qilish
              </button>
            </div>
          </>
        )
      )}
      {error && (
        <p role="alert" className={s.notice + " " + s.error}>
          {error}
        </p>
      )}
      {busy && <p className={s.muted}>Qayta ishlanmoqda…</p>}
    </section>
  );
}
