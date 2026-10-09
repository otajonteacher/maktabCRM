"use client";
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
  rows: { row: number; values: string[] }[];
  issues: { row: number; column: string; message: string }[];
};
export function TeacherImport({ onSaved }: { onSaved: () => void }) {
  const [job, setJob] = useState<Job | null>(null),
    [preview, setPreview] = useState<Preview | null>(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [selected, setSelected] = useState<File | null>(null),
    [notice, setNotice] = useState("");
  const held = useRef(false),
    file = useRef<HTMLInputElement>(null);
  async function view(id: string, page = 1) {
    const result = await api<Preview>(`/imports/teachers/${id}?page=${page}`);
    setJob(result);
    setPreview(result);
  }
  useEffect(() => {
    const controller = new AbortController();
    api<{ job: Job | null }>("/imports/teachers/current", {
      signal: controller.signal,
    })
      .then((result) => {
        if (result.job && !controller.signal.aborted)
          void view(result.job.id).catch(() => {});
      })
      .catch(() => {});
    return () => controller.abort();
  }, []);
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
    const result = await api<Job>("/imports/teachers", {
      method: "POST",
      body: form,
    });
    setSelected(null);
    if (file.current) file.current.value = "";
    setJob(result);
    await view(result.id);
  }
  async function download() {
    const response = await fetch("/api/imports/teachers/template", {
      credentials: "same-origin",
      cache: "no-store",
    });
    if (!response.ok) throw Error("Shablon olinmadi. Sessiyani tekshiring.");
    const url = URL.createObjectURL(await response.blob()),
      a = document.createElement("a");
    a.href = url;
    a.download = "oqituvchilar-v1.xlsx";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  async function confirm() {
    if (!job) return;
    const result = await api<{ accepted: number }>(
      `/imports/teachers/${job.id}/confirm`,
      { method: "POST", body: JSON.stringify({ version: job.version }) },
    );
    await view(job.id);
    setNotice(
      `${result.accepted} ta o‘qituvchi profili saqlandi. Login akkauntlari yaratilmagan.`,
    );
    onSaved();
  }
  async function cancel() {
    if (!job) return;
    await api(`/imports/teachers/${job.id}/cancel`, {
      method: "POST",
      body: JSON.stringify({ version: job.version }),
    });
    setJob(null);
    setPreview(null);
  }
  return (
    <section className="card teacher-import">
      <div className="card-heading">
        <div>
          <h2>O‘qituvchilarni Excel orqali qo‘shish</h2>
          <p className="muted">
            Namuna → tekshirish → oldindan ko‘rish → tasdiqlash
          </p>
        </div>
        <Button secondary disabled={busy} onClick={() => void run(download)}>
          <Download size={16} />
          Excel namunasini olish
        </Button>
      </div>
      <p className="muted">
        Faqat yangi o‘qituvchi kartalari. Faylni «Malumotlar» varag‘ida
        to‘ldiring. Fan kodlarini O‘quv tuzilmasidan oling. Barcha kataklar
        matn, sanalar YYYY-MM-DD. Makros, formula va tashqi bog‘lanishlar qabul
        qilinmaydi.
      </p>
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
          <input
            ref={file}
            type="file"
            accept=".xlsx"
            disabled={busy}
            onChange={(e) => select(e.target.files?.[0])}
          />
        </label>
        <Button disabled={busy || !selected} onClick={() => void run(upload)}>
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
          <div className="card-heading">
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
          </div>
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
              <div className="table-scroll">
                <table className="academic-table">
                  <thead>
                    <tr>
                      <th>Satr</th>
                      <th>Ichki raqam</th>
                      <th>F.I.Sh.</th>
                      <th>Telefon</th>
                      <th>Ish boshlash</th>
                      <th>Fan kodlari</th>
                    </tr>
                  </thead>
                  <tbody>
                    {preview.rows.map((row) => (
                      <tr key={row.row}>
                        <td>{row.row}</td>
                        <td>{row.values[0]}</td>
                        <td>
                          {row.values.slice(1, 4).filter(Boolean).join(" ")}
                        </td>
                        <td>{row.values[4] || "—"}</td>
                        <td>{row.values[5]}</td>
                        <td>{row.values[6] || "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="pagination">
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
              </div>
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
    </section>
  );
}
