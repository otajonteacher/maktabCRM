"use client";
import { Input as UiInput, Modal as UiModal, PageHeader as UiPageHeader, Pagination as UiPagination, Select as UiSelect, Textarea as UiTextarea } from "./compact-ui";

import { FormEvent, ReactNode, useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { api } from "@/lib/api";
import { Button } from "./button";
import { blankGuardian, GuardianFields } from "./guardian-fields";
import {
  Page,
  SchoolClass,
  SchoolYear,
  StudentDetail,
  StudentGender,
  genderNames,
  today,
} from "@/lib/students";
type Draft = {
  lastName: string;
  firstName: string;
  middleName: string;
  birthDate: string;
  gender: StudentGender;
};
const blank: Draft = {
  lastName: "",
  firstName: "",
  middleName: "",
  birthDate: "",
  gender: "UNKNOWN",
};
const noYears: SchoolYear[] = [];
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
    <UiPagination as="div" className="pagination">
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
    </UiPagination>
  );
}
export function Dialog({
  title,
  onClose,
  children,
  className = "",
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  className?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  function close() {
    if (!ref.current?.querySelector('[aria-busy="true"]')) onClose();
  }
  return (
    <UiModal
      ref={ref}
      className={"academic-dialog student-dialog " + className}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
    >
      <UiPageHeader level="card" as="div" className="card-heading">
        <h2 data-ui-title="dialog">{title}</h2>
        <Button secondary onClick={close} aria-label="Yopish">
          <X size={18} />
        </Button>
      </UiPageHeader>
      {children}
    </UiModal>
  );
}
export function ProfileForm({
  row,
  years = noYears,
  initialYearId,
  onSaved,
  onCancel,
}: {
  row?: StudentDetail;
  years?: SchoolYear[];
  initialYearId?: string;
  onSaved: (row: StudentDetail) => void;
  onCancel?: () => void;
}) {
  const [draft, setDraft] = useState<Draft>(
      row
        ? {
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
  const [admission, setAdmission] = useState({
    yearId: "",
    classId: "",
    startDate: "",
  });
  const [classCatalog, setClassCatalog] = useState<{
    yearId: string;
    items: SchoolClass[];
    error: string;
  }>({ yearId: "", items: [], error: "" });
  const [retry, setRetry] = useState(0);
  const openYears = years.filter((y) => ["ACTIVE", "DRAFT"].includes(y.status));
  const year = openYears.find((y) => y.id === admission.yearId);
  const classesLoading = !!year && classCatalog.yearId !== year.id;
  const classes = classCatalog.yearId === year?.id ? classCatalog.items : [];
  const classError = classCatalog.yearId === year?.id ? classCatalog.error : "";
  const firstDate = year?.startDate.slice(0, 10) || "";
  const lastDate = year
    ? [year.endDate.slice(0, 10), today()].sort()[0]
    : today();
  useEffect(() => {
    if (row) return;
    setAdmission((current) => {
      const available = years.filter((y) =>
        ["ACTIVE", "DRAFT"].includes(y.status),
      );
      if (available.some((y) => y.id === current.yearId)) return current;
      const preferred =
        available.find((y) => y.id === initialYearId) ||
        available.find((y) => y.status === "ACTIVE") ||
        available[0];
      return { yearId: preferred?.id || "", classId: "", startDate: "" };
    });
  }, [row, years, initialYearId]);
  useEffect(() => {
    if (row || !admission.yearId) return;
    const controller = new AbortController();
    catalog<SchoolClass>(
      "/academic/classes?active=true&yearId=" + admission.yearId,
      controller.signal,
    )
      .then((items) => {
        if (!controller.signal.aborted)
          setClassCatalog({
            yearId: admission.yearId,
            items: items.sort(
              (a, b) =>
                a.grade - b.grade ||
                a.label.localeCompare(b.label, "uz", { numeric: true }) ||
                a.shift.localeCompare(b.shift) ||
                a.code.localeCompare(b.code, "uz", { numeric: true }),
            ),
            error: "",
          });
      })
      .catch((e) => {
        if (!controller.signal.aborted)
          setClassCatalog({
            yearId: admission.yearId,
            items: [],
            error: e instanceof Error ? e.message : "Sinflar yuklanmadi.",
          });
      });
    return () => controller.abort();
  }, [row, admission.yearId, retry]);
  async function save(e: FormEvent) {
    e.preventDefault();
    if (held.current || (!row && classesLoading)) return;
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
            ...(!row && admission.classId
              ? {
                  enrollment: {
                    classId: admission.classId,
                    startDate: admission.startDate,
                  },
                }
              : {}),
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
          <div>
            <span>Ichki o‘quvchi raqami</span>
            <p>{row ? row.studentNo : "Saqlashda avtomatik beriladi"}</p>
            <p className="muted student-note">
              Raqam doimiy saqlanadi va boshqa o‘quvchiga berilmaydi.
            </p>
          </div>
          <label>
            Jins
            <UiSelect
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
            </UiSelect>
          </label>
          {(["lastName", "firstName", "middleName"] as const).map((key, i) => (
            <label key={key}>
              {["Familiya", "Ism", "Otasining ismi"][i]}
              <UiInput
                required={i < 2}
                maxLength={100}
                value={draft[key]}
                onChange={(e) => setDraft({ ...draft, [key]: e.target.value })}
              />
            </label>
          ))}
          <label>
            Tug‘ilgan sana
            <UiInput
              type="date"
              required={!row && !!admission.classId}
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
            <h3>Sinfga qabul</h3>
            <p className="muted">
              Sinfni tanlang va qabul sanasini tekshiring. Sinf belgilanmasa,
              karta qabulga tayyor holatda saqlanadi.
            </p>
            <div className="staff-form-grid">
              <label>
                O‘quv yili
                <UiSelect
                  aria-label="O‘quv yili"
                  value={admission.yearId}
                  disabled={!openYears.length}
                  onChange={(e) => {
                    setClassCatalog({ yearId: "", items: [], error: "" });
                    setAdmission({
                      yearId: e.target.value,
                      classId: "",
                      startDate: "",
                    });
                  }}
                >
                  {!openYears.length && (
                    <option value="">Ochiq o‘quv yili yo‘q</option>
                  )}
                  {openYears.map((y) => (
                    <option key={y.id} value={y.id}>
                      {y.name} · {y.status === "ACTIVE" ? "Faol" : "Qoralama"}
                    </option>
                  ))}
                </UiSelect>
              </label>
              <label>
                Sinf
                <UiSelect
                  aria-label="Sinf"
                  value={admission.classId}
                  disabled={
                    !year ||
                    classesLoading ||
                    !!classError ||
                    firstDate > lastDate
                  }
                  onChange={(e) => {
                    const classId = e.target.value;
                    setAdmission({
                      ...admission,
                      classId,
                      startDate: classId
                        ? admission.startDate ||
                          (firstDate <= lastDate ? lastDate : "")
                        : "",
                    });
                  }}
                >
                  <option value="">
                    {classesLoading
                      ? "Sinflar yuklanmoqda…"
                      : "Sinf belgilanmagan — qabulga tayyor"}
                  </option>
                  {classes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.code}
                    </option>
                  ))}
                </UiSelect>
              </label>
              <label>
                Qabul sanasi
                <UiInput
                  type="date"
                  required={!!admission.classId}
                  disabled={!admission.classId}
                  min={[firstDate, draft.birthDate].sort().at(-1)}
                  max={lastDate}
                  value={admission.startDate}
                  onChange={(e) =>
                    setAdmission({ ...admission, startDate: e.target.value })
                  }
                />
              </label>
            </div>
            {classError && (
              <div role="alert" className="alert error">
                <p>{classError}</p>
                <Button
                  secondary
                  type="button"
                  onClick={() => {
                    setClassCatalog({ yearId: "", items: [], error: "" });
                    setRetry((value) => value + 1);
                  }}
                >
                  Qayta yuklash
                </Button>
              </div>
            )}
            {year && !classesLoading && !classError && !classes.length && (
              <p className="muted">
                Bu o‘quv yilida faol sinf yo‘q. Avval Sinflar bo‘limida sinf
                yarating.
              </p>
            )}
            {year && firstDate > lastDate && (
              <p className="muted">
                Bu o‘quv yili hali boshlanmagan. Hozir kartani qabulga tayyor
                holatda saqlash mumkin.
              </p>
            )}
          </section>
        )}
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
        {row
          ? "Sinfni o‘zgartirish uchun «Sinf va tarix» bo‘limidan foydalaning."
          : admission.classId
            ? "O‘quvchi, vasiy va sinfga qabul birga saqlanadi. Tug‘ilgan sana majburiy."
            : "Tug‘ilgan sana sinfga qabul qilishda talab qilinadi."}
      </p>
      <div className="form-actions">
        {onCancel && (
          <Button secondary type="button" disabled={busy} onClick={onCancel}>
            Bekor qilish
          </Button>
        )}
        <Button disabled={busy || (!row && classesLoading)}>
          {busy ? "Saqlanmoqda…" : "Saqlash"}
        </Button>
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
      <UiTextarea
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
