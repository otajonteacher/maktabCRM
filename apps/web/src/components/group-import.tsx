"use client";
import { Card as UiCard, Input as UiInput, PageHeader as UiPageHeader, Table as UiTable, TableCell as UiTableCell, TableHeadCell as UiTableHeadCell, TableRow as UiTableRow } from "./compact-ui";

import { FormEvent, useEffect, useRef, useState } from "react";
import { Download, Upload } from "lucide-react";
import { api } from "@/lib/api";
import { Scheme, downloadGroupTemplate, schemeHeading } from "@/lib/groups";
import { Button } from "./button";
import { Pagination, useAction } from "./student-controls";
type Job = {
  id: string;
  schemeId: string;
  status: string;
  total: number;
  errors: number;
  accepted: number;
  unchanged: number;
  expiresAt: string;
  items?: {
    row: number;
    studentNo: string;
    groupCode: string;
    lastName: string;
    firstName: string;
    middleName: string;
    startDate?: string;
    endDate?: string;
  }[];
  issues?: { row: number; column: string; message: string }[];
  page?: number;
  hasNext?: boolean;
};
export function GroupImport({
  scheme,
  onSaved,
}: {
  scheme: Scheme;
  onSaved: () => void;
}) {
  const [job, setJob] = useState<Job | null>(null),
    [file, setFile] = useState<File | null>(null),
    [page, setPage] = useState(1),
    [revision, setRevision] = useState(0),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [loading, setLoading] = useState(true);
  const action = useAction(),
    input = useRef<HTMLInputElement>(null),
    active = useRef(true);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);
  useEffect(() => {
    const c = new AbortController();
    api<{ job: Job | null }>(
      "/imports/groups/current?" + new URLSearchParams({ schemeId: scheme.id }),
      { signal: c.signal },
    )
      .then((v) => {
        if (!c.signal.aborted) {
          setJob(v.job);
          setLoading(false);
        }
      })
      .catch((e) => {
        if (!c.signal.aborted) {
          setError(e instanceof Error ? e.message : "Import yuklanmadi.");
          setLoading(false);
        }
      });
    return () => c.abort();
  }, [scheme.id]);
  const jobId = job?.id;
  useEffect(() => {
    if (!jobId) return;
    const c = new AbortController();
    setLoading(true);
    api<Job>("/imports/groups/" + jobId + "?page=" + page, { signal: c.signal })
      .then((v) => {
        if (!c.signal.aborted) setJob(v);
      })
      .catch((e) => {
        if (!c.signal.aborted)
          setError(
            e instanceof Error ? e.message : "Oldindan ko‘rish yuklanmadi.",
          );
      })
      .finally(() => {
        if (!c.signal.aborted) setLoading(false);
      });
    return () => c.abort();
  }, [jobId, page, revision]);
  const valid =
    file && /\.xlsx$/i.test(file.name) && file.size <= 5 * 1024 * 1024;
  async function upload(e: FormEvent) {
    e.preventDefault();
    if (!valid) return;
    await action.run(async () => {
      setError("");
      setNotice("");
      const f = new FormData();
      f.append("file", file);
      const result = await api<Job>(
        "/imports/groups?" + new URLSearchParams({ schemeId: scheme.id }),
        { method: "POST", body: f },
      );
      if (active.current) {
        setPage(1);
        setJob(result);
        setRevision((v) => v + 1);
        setFile(null);
        if (input.current) input.current.value = "";
      }
    });
  }
  async function finish(cancel = false) {
    await action.run(async () => {
      setError("");
      const result = await api<Job>(
        "/imports/groups/" + job!.id + (cancel ? "/cancel" : "/confirm"),
        { method: "POST", body: JSON.stringify({ version: 1 }) },
      );
      if (active.current) {
        if (cancel) setJob(null);
        else {
          setNotice(
            `${result.accepted} ta a’zolik qo‘shildi, ${result.unchanged} ta avvaldan mavjud.`,
          );
          setJob((v) => (v ? { ...v, ...result } : null));
          onSaved();
        }
        setRevision((v) => v + 1);
      }
    });
  }
  return (
    <UiCard as="section" className="card academic-card">
      <UiPageHeader level="card" as="div" className="card-heading">
        <div>
          <h2>O‘quvchilarni guruhlarga Excel orqali biriktirish</h2>
          <p className="muted">
            {schemeHeading(scheme)} · Namuna → tekshirish → oldindan ko‘rish → tasdiqlash
          </p>
        </div>
        <Button
          secondary
          disabled={action.busy}
          onClick={() => action.run(downloadGroupTemplate)}
        >
          <Download size={16} />
          Excel namunasini olish
        </Button>
      </UiPageHeader>
      <p className="muted">
        Faqat mavjud o‘quvchilarni shu sxemadagi guruhlarga biriktiradi. Asosiy
        sinf va ichki raqam o‘zgarmaydi. Ko‘chirish uchun yuqoridagi
        «Ko‘chirish» amalidan foydalaning. Besh ustun: oquvchi_raqami, familiya,
        ism, otasining_ismi, guruh_kodi. Barcha kataklar matn. Sanalar guruhdan
        olinadi; raqam va F.I.Sh. kartaga mos bo‘lsin.
      </p>
      {(error || action.error) && (
        <p className="alert error" role="alert">
          {error || action.error}
        </p>
      )}
      {notice && (
        <p className="alert success" role="status">
          {notice}
        </p>
      )}
      <form onSubmit={upload} aria-busy={action.busy}>
        <fieldset
          className="student-fields"
          disabled={action.busy || loading || !scheme.active}
        >
          <div className="import-upload">
            <label>
              Excel fayl (.xlsx, 5 MiBgacha)
              <UiInput
                ref={input}
                type="file"
                accept=".xlsx"
                onChange={(e) => {
                  setError("");
                  setFile(e.target.files?.[0] || null);
                }}
              />
            </label>
            <Button disabled={!valid}>
              <Upload size={16} />
              Tekshirish
            </Button>
          </div>
          {file && !valid && (
            <p className="alert error">
              Faqat .xlsx fayl yuklang; hajmi 5 MiBdan oshmasin.
            </p>
          )}
        </fieldset>
      </form>
      <p className="muted student-note">
        Fayl va kataklar serverda cheklangan ishchi jarayonda tekshiriladi.
        Makros, formula, tashqi bog‘lanish, yashirin yoki filtrlangan
        ma’lumotlar qabul qilinmaydi.
      </p>
      {loading && <p aria-live="polite">Yuklanmoqda…</p>}
      {job && (
        <section className="student-section">
          <UiPageHeader level="card" as="div" className="card-heading">
            <div>
              <h3>
                {job.status === "INVALID"
                  ? "Tuzatish kerak"
                  : job.status === "READY"
                    ? "Tasdiqlashga tayyor"
                    : job.status === "COMPLETED"
                      ? "Saqlandi"
                      : "Import holati"}
              </h3>
              <p className="muted">
                {job.total} ta qator · {job.errors} ta xato · {page}-sahifa
              </p>
            </div>
            {job.status !== "COMPLETED" && (
              <Button
                secondary
                disabled={action.busy || loading}
                onClick={() => finish(true)}
              >
                Bekor qilish
              </Button>
            )}
          </UiPageHeader>
          {["READY", "INVALID"].includes(job.status) && (
            <>
              <p className="muted">
                Oldindan ko‘rish 30 daqiqa amal qiladi. Ma’lumot o‘zgarsa,
                tasdiqlashda qayta tekshiriladi. Bitta xato bo‘lsa ham hech bir
                a’zolik saqlanmaydi.
              </p>
              {!!job.issues?.length && (
                <div className="import-issues" role="alert">
                  {job.issues.map((r, i) => (
                    <p key={i}>
                      <strong>
                        {r.row}-satr · {r.column}:
                      </strong>{" "}
                      {r.message}
                    </p>
                  ))}
                </div>
              )}
              <div data-ui="table-scroll" className="table-scroll">
                <UiTable kind="default" scroll={false} className="data-table">
                  <thead>
                    <UiTableRow>
                      <UiTableHeadCell>Satr</UiTableHeadCell>
                      <UiTableHeadCell>Ichki raqam</UiTableHeadCell>
                      <UiTableHeadCell>F.I.Sh.</UiTableHeadCell>
                      <UiTableHeadCell>Guruh kodi</UiTableHeadCell>
                      <UiTableHeadCell>Guruh davri</UiTableHeadCell>
                    </UiTableRow>
                  </thead>
                  <tbody>
                    {job.items?.map((r) => (
                      <UiTableRow key={r.row}>
                        <UiTableCell>{r.row}</UiTableCell>
                        <UiTableCell>{r.studentNo}</UiTableCell>
                        <UiTableCell>
                          {[r.lastName, r.firstName, r.middleName]
                            .filter(Boolean)
                            .join(" ")}
                        </UiTableCell>
                        <UiTableCell>{r.groupCode}</UiTableCell>
                        <UiTableCell>
                          {r.startDate && r.endDate
                            ? r.startDate +
                              " — " +
                              new Date(new Date(r.endDate).getTime() - 86400000)
                                .toISOString()
                                .slice(0, 10)
                            : "—"}
                        </UiTableCell>
                      </UiTableRow>
                    ))}
                  </tbody>
                </UiTable>
              </div>
              <Pagination
                total={job.total}
                count={job.items?.length || 0}
                index={page}
                busy={action.busy || loading}
                previous={page > 1 ? () => setPage((v) => v - 1) : undefined}
                next={job.hasNext ? () => setPage((v) => v + 1) : undefined}
              />
              {job.status === "READY" && (
                <Button
                  disabled={action.busy || loading}
                  onClick={() => finish()}
                >
                  Taqsimlashni tasdiqlash
                </Button>
              )}
            </>
          )}
        </section>
      )}
    </UiCard>
  );
}
