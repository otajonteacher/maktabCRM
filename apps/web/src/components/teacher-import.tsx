"use client";
import { Card as UiCard, Input as UiInput, PageHeader as UiPageHeader, Pagination as UiPagination, Select as UiSelect, Table as UiTable, TableCell as UiTableCell, TableHeadCell as UiTableHeadCell, TableRow as UiTableRow } from "./compact-ui";

import { useEffect, useRef, useState } from "react";
import {
  Download,
  Upload,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  X,
} from "lucide-react";
import { Button } from "./button";
import { api } from "@/lib/api";
type Job = {
  mode?: "CREATE" | "CONTACTS";
  unchanged?: number;
  academicYear?: { name: string };
  id: string;
  status: string;
  total: number;
  errors: number;
  accepted: number;
  expiresAt: string;
  version: number;
};
type Preview = Job & {
  page: number;
  rowPages: number;
  issuePages: number;
  rows: { row: number; values: string[]; hasGuardian?: boolean }[];
  issues: { row: number; column: string; message: string }[];
};
export function TeacherImport({
  onSaved,
  kind = "teachers",
  academicYearId,
}: {
  onSaved: () => void;
  kind?: "teachers" | "students";
  academicYearId?: string;
}) {
  const student = kind === "students",
    root = `/imports/${kind}`;
  const [job, setJob] = useState<Job | null>(null),
    [preview, setPreview] = useState<Preview | null>(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [selected, setSelected] = useState<File | null>(null),
    [notice, setNotice] = useState("");
  const [mode, setMode] = useState<"CREATE" | "CONTACTS">("CREATE");
  const held = useRef(false),
    file = useRef<HTMLInputElement>(null);
  async function view(id: string, page = 1) {
    const result = await api<Preview>(`${root}/${id}?page=${page}`);
    setJob(result);
    setPreview(result);
    if (result.mode) setMode(result.mode);
  }
  useEffect(() => {
    const controller = new AbortController();
    api<{ job: Job | null }>(root + "/current", {
      signal: controller.signal,
    })
      .then((result) => {
        if (result.job && !controller.signal.aborted)
          void view(result.job.id).catch(() => {});
      })
      .catch(() => {});
    return () => controller.abort();
  }, [root]);
  async function run(action: () => Promise<void>) {
    if (held.current) return;
    held.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await action();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Amal bajarilmadi.");
    } finally {
      held.current = false;
      setBusy(false);
    }
  }
  function select(value: File | undefined) {
    setError("");
    setSelected(null);
    setJob(null);
    setPreview(null);
    setNotice("");
    if (!value) return;
    if (!value.name.toLowerCase().endsWith(".xlsx")) {
      setError("Faqat .xlsx formatidagi Excel faylini yuklash mumkin.");
      if (file.current) file.current.value = "";
      return;
    }
    if (value.size > 5 * 1024 * 1024) {
      setError("Fayl hajmi 5 MiBdan oshmasin.");
      if (file.current) file.current.value = "";
      return;
    }
    setSelected(value);
  }
  async function upload() {
    if (!selected) return;
    const form = new FormData();
    form.set("file", selected);
    if (student && !academicYearId)
      throw Error("Import uchun o‘quv yilini tanlang.");
    const result = await api<Job>(
      root +
        (student
          ? "?academicYearId=" +
            encodeURIComponent(academicYearId!) +
            "&mode=" +
            mode
          : ""),
      {
        method: "POST",
        body: form,
      },
    );
    setSelected(null);
    if (file.current) file.current.value = "";
    setJob(result);
    await view(result.id);
  }
  async function download() {
    const response = await fetch("/api" + root + "/template", {
      credentials: "same-origin",
      cache: "no-store",
    });
    if (!response.ok) throw Error("Shablon olinmadi. Sessiyani tekshiring.");
    const url = URL.createObjectURL(await response.blob()),
      a = document.createElement("a");
    a.href = url;
    a.download = student ? "oquvchilar-v3.xlsx" : "oqituvchilar-v1.xlsx";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  async function confirm() {
    if (!job) return;
    const result = await api<{ accepted: number; unchanged?: number }>(
      `${root}/${job.id}/confirm`,
      { method: "POST", body: JSON.stringify({ version: job.version }) },
    );
    await view(job.id);
    setNotice(
      student && job.mode === "CONTACTS"
        ? `${result.accepted} ta mavjud kartaga vasiy qo‘shildi. ${result.unchanged || 0} ta kartada shu ma’lumot avvaldan mavjud; o‘zgartirilmadi.`
        : `${result.accepted} ta ${student ? "o‘quvchi kartasi vasiy ma’lumotlari bilan" : "o‘qituvchi profili"} saqlandi.`,
    );
    onSaved();
  }
  async function cancel() {
    if (!job) return;
    await api(`${root}/${job.id}/cancel`, {
      method: "POST",
      body: JSON.stringify({ version: job.version }),
    });
    setJob(null);
    setPreview(null);
  }
  return (
    <UiCard as="section" className="card teacher-import">
      <UiPageHeader level="card" as="div" className="card-heading">
        <div>
          <h2>
            {student ? "O‘quvchilarni" : "O‘qituvchilarni"} Excel orqali
            qo‘shish
          </h2>
          <p className="muted">
            Namuna → tekshirish → oldindan ko‘rish → tasdiqlash
          </p>
        </div>
        <Button secondary disabled={busy} onClick={() => void run(download)}>
          <Download size={16} />
          Excel namunasini olish
        </Button>
      </UiPageHeader>
      {student && (
        <label className="student-year">
          Import rejimi
          <UiSelect
            aria-label="Import rejimi"
            value={mode}
            disabled={busy}
            onChange={(e) => {
              setMode(e.target.value as "CREATE" | "CONTACTS");
              setJob(null);
              setPreview(null);
              setNotice("");
              setError("");
            }}
          >
            <option value="CREATE">Yangi o‘quvchilar va vasiylari</option>
            <option value="CONTACTS">
              Mavjud o‘quvchilarga vasiy qo‘shish
            </option>
          </UiSelect>
        </label>
      )}
      <p className="muted">
        {student
          ? mode === "CONTACTS"
            ? "Mavjud kartalar o‘quvchi raqami orqali topiladi. F.I.Sh., tug‘ilgan sana va jins kartaga mos bo‘lsin. Yangi o‘quvchi yaratilmaydi; sinf va qabul sanasi o‘zgarmaydi. Kartadagi vasiy almashtirilmaydi."
            : "Yangi o‘quvchi bilan bitta vasiy qo‘shiladi. oquvchi_raqami ustunini bo‘sh qoldiring: ichki raqam saqlashda avtomatik beriladi. Sinf kodi va qabul sanasini birga yozing yoki ikkalasini bo‘sh qoldiring. O‘quv yilini yuqorida tanlang. Jins: OGIL, QIZ yoki bo‘sh."
          : "Faqat yangi o‘qituvchi kartalari. Fan kodlarini O‘quv tuzilmasidan oling."}{" "}
        Faylni «Malumotlar» varag‘ida to‘ldiring. Barcha kataklar matn, sanalar
        YYYY-MM-DD. Makros, formula va tashqi bog‘lanishlar qabul qilinmaydi.
      </p>
      {student && (
        <p className="muted student-note">
          Yangi v3 namunadan foydalaning. Vasiy familiyasi, ismi, qarindoshligi
          (OTA / ONA / VASIY) va asosiy telefon majburiy. Qo‘shimcha telefon,
          email va Telegram ixtiyoriy. Vasiy kontaktlari tasdiqlashdan keyin
          faqat o‘quvchi kartasida ko‘rinadi; kirish huquqi berilmaydi.
        </p>
      )}
      {error && (
        <p role="alert" className="alert error">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="alert success">
          {notice}
        </p>
      )}
      <div className="import-upload">
        <label>
          Excel fayl (.xlsx, 5 MiBgacha)
          <UiInput
            ref={file}
            type="file"
            accept=".xlsx"
            disabled={busy}
            onChange={(e) => select(e.target.files?.[0])}
          />
        </label>
        <Button
          disabled={busy || !selected || (student && !academicYearId)}
          onClick={() => void run(upload)}
        >
          <Upload size={16} />
          {busy ? "Tekshirilmoqda…" : "Tekshirish"}
        </Button>
      </div>
      <small className="muted">
        Fayl tuzilishi va kataklar serverda tekshiriladi. Xatolar bo‘lmasa,
        ma’lumotlar tasdiqlashingizdan keyin saqlanadi.
      </small>
      {job && preview && (
        <div className="import-preview">
          <UiPageHeader level="card" as="div" className="card-heading">
            <div>
              <h3>
                {job.status === "COMPLETED"
                  ? "Import saqlandi"
                  : job.errors
                    ? "Tuzatish kerak"
                    : "Saqlashdan oldin tekshiring"}
              </h3>
              <p>
                {job.total} ta qator · {job.errors} ta xato
                {job.status === "COMPLETED"
                  ? ` · ${job.accepted} ta saqlandi`
                  : ""}
              </p>
              {student && job.academicYear && (
                <p className="muted">
                  Import o‘quv yili: {job.academicYear.name}
                </p>
              )}
              {student && (
                <p className="muted">
                  Rejim:{" "}
                  {job.mode === "CONTACTS"
                    ? "Mavjud o‘quvchilarga vasiy qo‘shish"
                    : "Yangi o‘quvchilar va vasiylari"}
                  {job.status === "COMPLETED" && job.unchanged
                    ? ` · ${job.unchanged} ta o‘zgarishsiz`
                    : ""}
                </p>
              )}
            </div>
            {job.status !== "COMPLETED" && (
              <Button
                secondary
                disabled={busy}
                onClick={() => void run(cancel)}
              >
                <X size={16} />
                Bekor qilish
              </Button>
            )}
          </UiPageHeader>
          {job.status !== "COMPLETED" && (
            <>
              <p className="muted">
                Oldindan ko‘rish 30 daqiqa amal qiladi. Bazada o‘zgarish bo‘lsa,
                tasdiqlash yana tekshiradi. Bir qator xato bo‘lsa ham hech bir
                karta saqlanmaydi.
              </p>
              {preview.issues.length > 0 && (
                <div className="import-issues" role="status">
                  {preview.issues.map((issue, i) => (
                    <p key={i}>
                      <strong>
                        {issue.row}-satr · {issue.column}
                      </strong>
                      : {issue.message}
                    </p>
                  ))}
                </div>
              )}
              <div data-ui="table-scroll" className="table-scroll">
                <UiTable kind="default" scroll={false} className="academic-table">
                  <thead>
                    <UiTableRow>
                      <UiTableHeadCell>Satr</UiTableHeadCell>
                      <UiTableHeadCell>Ichki raqam</UiTableHeadCell>
                      <UiTableHeadCell>F.I.Sh.</UiTableHeadCell>
                      <UiTableHeadCell>{student ? "Tug‘ilgan sana" : "Telefon"}</UiTableHeadCell>
                      <UiTableHeadCell>{student ? "Jins" : "Ish boshlash"}</UiTableHeadCell>
                      <UiTableHeadCell>{student ? "Sinf kodi" : "Fan kodlari"}</UiTableHeadCell>
                      {student && <UiTableHeadCell>Qabul sanasi</UiTableHeadCell>}
                      {student && <UiTableHeadCell>Vasiy</UiTableHeadCell>}
                    </UiTableRow>
                  </thead>
                  <tbody>
                    {preview.rows.map((row) => (
                      <UiTableRow key={row.row}>
                        <UiTableCell>{row.row}</UiTableCell>
                        <UiTableCell>
                          {row.values[0] ||
                            (student && job.mode === "CREATE"
                              ? "Avtomatik beriladi"
                              : "—")}
                        </UiTableCell>
                        <UiTableCell>
                          {row.values.slice(1, 4).filter(Boolean).join(" ")}
                        </UiTableCell>
                        <UiTableCell>{row.values[4] || "—"}</UiTableCell>
                        <UiTableCell>{row.values[5]}</UiTableCell>
                        <UiTableCell>{row.values[6] || "—"}</UiTableCell>
                        {student && <UiTableCell>{row.values[7] || "—"}</UiTableCell>}
                        {student && (
                          <UiTableCell>
                            {row.hasGuardian
                              ? "Ma’lumot kiritilgan"
                              : "Kiritilmagan"}
                          </UiTableCell>
                        )}
                      </UiTableRow>
                    ))}
                  </tbody>
                </UiTable>
              </div>
              <UiPagination as="div" className="pagination">
                <span>
                  {preview.page}/
                  {Math.max(preview.rowPages, preview.issuePages, 1)} sahifa
                </span>
                <div>
                  <Button
                    secondary
                    disabled={busy || preview.page <= 1}
                    onClick={() =>
                      void run(() => view(job.id, preview.page - 1))
                    }
                  >
                    <ChevronLeft size={16} />
                    Oldingi
                  </Button>
                  <Button
                    secondary
                    disabled={
                      busy ||
                      preview.page >=
                        Math.max(preview.rowPages, preview.issuePages)
                    }
                    onClick={() =>
                      void run(() => view(job.id, preview.page + 1))
                    }
                  >
                    Keyingi
                    <ChevronRight size={16} />
                  </Button>
                </div>
              </UiPagination>
              <Button
                disabled={busy || job.status !== "READY" || job.errors > 0}
                onClick={() => void run(confirm)}
              >
                <CheckCircle2 size={16} />
                {busy ? "Bajarilmoqda…" : "Tasdiqlab saqlash"}
              </Button>
            </>
          )}
        </div>
      )}
    </UiCard>
  );
}
