"use client";
import { FormEvent, ReactNode, useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { api } from "@/lib/api";
import { Button } from "./button";
import { blankGuardian, GuardianFields } from "./guardian-fields";
import {
  Page,
  StudentDetail,
  StudentGender,
  genderNames,
  today,
} from "@/lib/students";
type Draft = {
  studentNo: string;
  lastName: string;
  firstName: string;
  middleName: string;
  birthDate: string;
  gender: StudentGender;
};
const blank: Draft = {
  studentNo: "",
  lastName: "",
  firstName: "",
  middleName: "",
  birthDate: "",
  gender: "UNKNOWN",
};
export async function catalog<T>(path: string, signal?: AbortSignal) {
  let items: T[] = [],
    cursor: string | null = null;
  do {
    const result: Page<T> = await api(
      path +
        (path.includes("?") ? "&" : "?") +
        "limit=100" +
        (cursor ? "&cursor=" + cursor : ""),
      { signal },
    );
    items = items.concat(result.items);
    cursor = result.nextCursor;
    if (items.length >= 1000 && cursor)
      throw Error(
        "Tanlov ro‘yxati juda katta. Qidirish orqali toraytirish kerak.",
      );
  } while (cursor);
  return items;
}
export function Pagination({
  total,
  count,
  index,
  busy,
  previous,
  next,
}: {
  total: number;
  count: number;
  index: number;
  busy: boolean;
  previous?: () => void;
  next?: () => void;
}) {
  return (
    <div className="pagination">
      <span className="muted" aria-live="polite">
        {total} ta yozuv · {index}-sahifa · sahifada {count} ta
      </span>
      <div>
        <Button secondary disabled={busy || !previous} onClick={previous}>
          <ChevronLeft size={16} />
          Oldingi
        </Button>
        <Button secondary disabled={busy || !next} onClick={next}>
          Keyingi
          <ChevronRight size={16} />
        </Button>
      </div>
    </div>
  );
}
export function Dialog({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  function close() {
    if (!ref.current?.querySelector('[aria-busy="true"]')) onClose();
  }
  return (
    <dialog
      ref={ref}
      className="academic-dialog student-dialog"
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
    >
      <div className="card-heading">
        <h2>{title}</h2>
        <Button secondary onClick={close} aria-label="Yopish">
          <X size={18} />
        </Button>
      </div>
      {children}
    </dialog>
  );
}
export function ProfileForm({
  row,
  onSaved,
  onCancel,
}: {
  row?: StudentDetail;
  onSaved: (row: StudentDetail) => void;
  onCancel?: () => void;
}) {
  const [draft, setDraft] = useState<Draft>(
      row
        ? {
            studentNo: row.studentNo,
            lastName: row.lastName,
            firstName: row.firstName,
            middleName: row.middleName,
            birthDate: row.birthDate?.slice(0, 10) || "",
            gender: row.gender,
          }
        : blank,
    ),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const held = useRef(false);
  const [guardian, setGuardian] = useState(blankGuardian);
  async function save(e: FormEvent) {
    e.preventDefault();
    if (held.current) return;
    held.current = true;
    setBusy(true);
    setError("");
    try {
      const result = await api<StudentDetail>(
        "/students" + (row ? "/" + row.id : ""),
        {
          method: row ? "PATCH" : "POST",
          body: JSON.stringify({
            ...draft,
            birthDate: draft.birthDate || null,
            ...(row ? { version: row.version } : {}),
            ...(!row ? { guardian } : {}),
          }),
        },
      );
      onSaved(result);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Saqlanmadi.");
    } finally {
      held.current = false;
      setBusy(false);
    }
  }
  return (
    <form aria-busy={busy} onSubmit={save}>
      {error && (
        <p role="alert" className="alert error">
          {error}
        </p>
      )}
      <fieldset disabled={busy} className="student-fields">
        <div className="staff-form-grid">
          <label>
            Ichki o‘quvchi raqami
            <input
              required
              maxLength={40}
              pattern="[A-Za-z0-9][A-Za-z0-9_-]{0,39}"
              value={draft.studentNo}
              onChange={(e) =>
                setDraft({ ...draft, studentNo: e.target.value })
              }
            />
          </label>
          <label>
            Jins
            <select
              aria-label="Jins"
              value={draft.gender}
              onChange={(e) =>
                setDraft({ ...draft, gender: e.target.value as StudentGender })
              }
            >
              {Object.entries(genderNames).map(([key, name]) => (
                <option key={key} value={key}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          {(["lastName", "firstName", "middleName"] as const).map((key, i) => (
            <label key={key}>
              {["Familiya", "Ism", "Otasining ismi"][i]}
              <input
                required={i < 2}
                maxLength={100}
                value={draft[key]}
                onChange={(e) => setDraft({ ...draft, [key]: e.target.value })}
              />
            </label>
          ))}
          <label>
            Tug‘ilgan sana
            <input
              type="date"
              min="1900-01-01"
              max={today()}
              value={draft.birthDate}
              onChange={(e) =>
                setDraft({ ...draft, birthDate: e.target.value })
              }
            />
          </label>
        </div>
        {!row && (
          <section className="student-section">
            <h3>Ota-ona / vasiy</h3>
            <p className="muted">
              Bitta asosiy aloqa shaxsini kiriting. Ism, familiya va telefon
              majburiy. Kontakt kiritilishi kabinet yoki moliyaviy kirish
              huquqini bermaydi.
            </p>
            <GuardianFields value={guardian} onChange={setGuardian} />
            <p className="muted student-note">
              Telegram manzili kontakt sifatida saqlanadi; botga ulanish hali
              tasdiqlanmagan.
            </p>
          </section>
        )}
      </fieldset>
      <p className="muted student-note">
        Tug‘ilgan sana sinfga qabul qilishda talab qilinadi. Yangi karta qabulga
        tayyor holatda ochiladi.
      </p>
      <div className="form-actions">
        {onCancel && (
          <Button secondary type="button" disabled={busy} onClick={onCancel}>
            Bekor qilish
          </Button>
        )}
        <Button disabled={busy}>{busy ? "Saqlanmoqda…" : "Saqlash"}</Button>
      </div>
    </form>
  );
}
export function Reason({
  value,
  onChange,
}: {
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <label className="student-reason">
      Sabab
      <textarea
        required
        minLength={5}
        maxLength={300}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="Sababni yozing; maxfiy rekvizitlarni kiritmang"
      />
    </label>
  );
}
export function useAction() {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const held = useRef(false);
  async function run(work: () => Promise<void>) {
    if (held.current) return;
    held.current = true;
    setBusy(true);
    setError("");
    try {
      await work();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Amal bajarilmadi.");
    } finally {
      held.current = false;
      setBusy(false);
    }
  }
  return { busy, error, run };
}
