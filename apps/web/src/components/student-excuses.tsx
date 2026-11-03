"use client";
import { StatCard as UiStatCard, Button as UiButton, Card as UiCard, Input as UiInput, PageHeader as UiPageHeader, Select as UiSelect, Table as UiTable, TableCell as UiTableCell, TableHeadCell as UiTableHeadCell, TableRow as UiTableRow, Tag as UiTag, Textarea as UiTextarea } from "./compact-ui";

import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import { staffDownload } from "@/lib/staff-directory";
import { Dialog } from "./student-controls";
import {
  excuseReasons as reasons,
  excuseStatuses as statuses,
  excuseName as name,
  shortDate as date,
  ExcusePage,
  ExcuseRow,
  ExcuseDetail,
  ExcuseImpact,
  ExcuseStudent,
} from "@/lib/student-excuses";
import s from "./student-excuses.module.css";
const post = (body: unknown): RequestInit => ({
  method: "POST",
  body: JSON.stringify(body),
});
const errorText = (e: unknown) =>
  e instanceof Error ? e.message : "So‘rov bajarilmadi.";
const historyLabels: Record<string, string> = {
  CREATED: "Ariza kiritildi",
  APPROVED: "Tasdiqlandi",
  REJECTED: "Rad etildi",
  CANCELLED: "Bekor qilindi",
  ENDED: "Muddatidan oldin yakunlandi",
  MERGED: "Kesishgan sanalar birlashtirildi",
  DOCUMENT_SAVED: "Hujjat yuklandi",
  DOCUMENT_REQUESTED: "Hujjat so‘raldi",
};
function Pill({
  children,
  tone = "",
}: {
  children: React.ReactNode;
  tone?: string;
}) {
  return <UiTag className={`${s.pill} ${s[tone] || ""}`}>{children}</UiTag>;
}
export function StudentExcuses({
  addRequest = 0,
  exportRequest = 0,
}: {
  addRequest?: number;
  exportRequest?: number;
}) {
  const [data, setData] = useState<ExcusePage | null>(null),
    [tab, setTab] = useState("PENDING"),
    [q, setQ] = useState(""),
    [classId, setClass] = useState(""),
    [reason, setReason] = useState(""),
    [page, setPage] = useState(1),
    [revision, revise] = useState(0),
    [selected, setSelected] = useState<string | null>(null),
    [detail, setDetail] = useState<ExcuseDetail | null>(null),
    [adding, setAdding] = useState(false),
    [decision, setDecision] = useState<{
      id: string;
      version: number;
      action: string;
    } | null>(null),
    [decisionReason, setDecisionReason] = useState(""),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [busy, setBusy] = useState(false),
    [loading, setLoading] = useState(true);
  const lastAdd = useRef(addRequest),
    lastExport = useRef(exportRequest);
  const query = {
    tab,
    q,
    ...(classId ? { classId } : {}),
    ...(reason ? { reason } : {}),
    page,
  };
  useEffect(() => {
    const c = new AbortController();
    setLoading(true);
    const timer = setTimeout(() => {
      api<ExcusePage>("/student-excuses/list", {
        ...post({
          tab,
          q,
          ...(classId ? { classId } : {}),
          ...(reason ? { reason } : {}),
          page,
        }),
        signal: c.signal,
      })
        .then((d) => {
          setData(d);
          setError("");
        })
        .catch((e) => {
          if (!c.signal.aborted) setError(errorText(e));
        })
        .finally(() => {
          if (!c.signal.aborted) setLoading(false);
        });
    }, 200);
    return () => {
      clearTimeout(timer);
      c.abort();
    };
  }, [tab, q, classId, reason, page, revision]);
  useEffect(() => {
    if (lastAdd.current !== addRequest) {
      lastAdd.current = addRequest;
      setAdding(true);
    }
  }, [addRequest]);
  useEffect(() => {
    if (lastExport.current === exportRequest) return;
    lastExport.current = exportRequest;
    staffDownload("/student-excuses/export", "sababli-yoqliklar.xlsx", {
      tab,
      q,
      ...(classId ? { classId } : {}),
      ...(reason ? { reason } : {}),
      page: 1,
    }).catch((e) => setError(errorText(e)));
  }, [exportRequest, tab, q, classId, reason]);
  useEffect(() => {
    if (!selected) {
      setDetail(null);
      return;
    }
    const c = new AbortController();
    setDetail(null);
    api<ExcuseDetail>("/student-excuses/" + selected, { signal: c.signal })
      .then(setDetail)
      .catch((e) => {
        if (!c.signal.aborted) setError(errorText(e));
      });
    return () => c.abort();
  }, [selected, revision]);
  async function act(id: string, version: number, action: string, why = "") {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await api(
        "/student-excuses/" + id + "/" + action,
        post({ version, reason: why }),
      );
      setDecision(null);
      setDecisionReason("");
      setNotice(
        action === "approve"
          ? "Yo‘qlik tasdiqlandi. Davomat avtomatik “Sababli” bo‘ladi."
          : action === "request-document"
            ? "Hujjat so‘rovi yuborildi."
            : "Yo‘qlik holati yangilandi.",
      );
      revise((n) => n + 1);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  const selectedRow = data?.items.find((e) => e.id === selected);
  const classes = [
    ...new Map(
      data?.students.map((p) => [
        p.classId,
        { id: p.classId, code: p.classCode },
      ]) || [],
    ).values(),
  ];
  return (
    <div className={s.scope} aria-busy={busy}>
      {data?.access.parent && (
        <div className={s.parentHeading}>
          <div>
            <p>Ota-ona kabineti › Davomat</p>
            <h1>Yo‘qlik haqida xabar</h1>
            <p>Farzandingizning yo‘qligini bir marta rasmiylashtiring</p>
          </div>
          <UiButton className={s.primary} onClick={() => setAdding(true)}>
            + Yo‘qlik haqida xabar berish
          </UiButton>
        </div>
      )}
      {error && (
        <p role="alert" className={s.error}>
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className={s.success}>
          {notice}
        </p>
      )}
      <div className={s.stats}>
        {[
          ["Tasdiq kutayotganlar", data?.stats.pending, s.amber],
          ["Faol yo‘qliklar", data?.stats.active, ""],
          ["Hujjat kerak (yetishmayapti)", data?.stats.missing, s.red],
          ["Shu oy sababli kunlar", data?.stats.monthDays, ""],
        ].map(([label, value, tone]) => (
          <UiStatCard as="article" className={`${s.card} ${tone}`} key={String(label)}>
            <p>{label}</p>
            <strong>{value ?? "—"}</strong>
          </UiStatCard>
        ))}
      </div>
      <div className={`${s.columns} ${selected ? s.withDetail : ""}`}>
        <UiCard as="section" className={s.card}>
          <div data-ui="filters" className={s.filters}>
            <div className={s.pills}>
              {[
                ["PENDING", "Kutilmoqda", data?.stats.pending],
                ["ACTIVE", "Faol", data?.stats.active],
                ["HISTORY", "Tarix", ""],
              ].map(([id, label, count]) => (
                <UiButton
                  key={id}
                  aria-pressed={tab === id}
                  onClick={() => {
                    setTab(String(id));
                    setPage(1);
                    setSelected(null);
                  }}
                >
                  {label} {count}
                </UiButton>
              ))}
            </div>
            <UiInput
              aria-label="Yo‘qlik qidiruvi"
              placeholder="O‘quvchi ismi yoki kodi…"
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                setPage(1);
              }}
            />
            {!data?.access.parent && (
              <UiSelect
                aria-label="Yo‘qlik sinfi"
                value={classId}
                onChange={(e) => {
                  setClass(e.target.value);
                  setPage(1);
                }}
              >
                <option value="">Sinf</option>
                {classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.code}
                  </option>
                ))}
              </UiSelect>
            )}
            <UiSelect
              aria-label="Yo‘qlik sababi"
              value={reason}
              onChange={(e) => {
                setReason(e.target.value);
                setPage(1);
              }}
            >
              <option value="">Sabab</option>
              {Object.entries(reasons).map(([id, n]) => (
                <option key={id} value={id}>
                  {n}
                </option>
              ))}
            </UiSelect>
          </div>
          <div data-ui="table-scroll" className={s.tableScroll}>
            <UiTable kind="default" scroll={false}>
              <thead>
                <UiTableRow>
                  <UiTableHeadCell>O‘quvchi</UiTableHeadCell>
                  <UiTableHeadCell>Sinf</UiTableHeadCell>
                  <UiTableHeadCell>Sabab</UiTableHeadCell>
                  <UiTableHeadCell>Sana</UiTableHeadCell>
                  <UiTableHeadCell>Kun</UiTableHeadCell>
                  <UiTableHeadCell>Hujjat</UiTableHeadCell>
                  <UiTableHeadCell>Holat / Amal</UiTableHeadCell>
                </UiTableRow>
              </thead>
              <tbody>
                {!loading &&
                  data?.items.map((e) => (
                    <UiTableRow
                      key={e.id}
                      className={selected === e.id ? s.selected : ""}
                    >
                      <UiTableCell>
                        <UiButton
                          className={s.studentButton}
                          onClick={() => setSelected(e.id)}
                        >
                          <strong>{name(e.student)}</strong>
                          <small>{e.student.studentNo}</small>
                          <span>
                            {e.createdRole === "PARENT"
                              ? "Ota-ona kabineti"
                              : e.createdBy}
                          </span>
                        </UiButton>
                        {e.reviewRequired && (
                          <Pill tone="amber">
                            Chorakda {e.termDays} kun · ko‘rib chiqing
                          </Pill>
                        )}
                      </UiTableCell>
                      <UiTableCell>{e.student.classCode}</UiTableCell>
                      <UiTableCell>{reasons[e.reason]}</UiTableCell>
                      <UiTableCell className={s.dates}>
                        {date(e.startDate)}
                        {e.endDate !== e.startDate
                          ? " – " + date(e.endDate)
                          : ""}
                        {e.ordinals.length > 0 && (
                          <small>{e.ordinals.join(", ")}-dars</small>
                        )}
                      </UiTableCell>
                      <UiTableCell>{e.days}</UiTableCell>
                      <UiTableCell>
                        <Pill
                          tone={
                            e.hasDocument
                              ? "green"
                              : e.documentRequired
                                ? "red"
                                : ""
                          }
                        >
                          {e.hasDocument
                            ? "✓ bor"
                            : e.documentRequired
                              ? "Kerak"
                              : "ixtiyoriy"}
                        </Pill>
                      </UiTableCell>
                      <UiTableCell>
                        <div className={s.rowActions}>
                          {e.status === "PENDING" &&
                          e.canDecide &&
                          !data.access.parent ? (
                            <>
                              <UiButton
                                disabled={
                                  busy || (e.documentRequired && !e.hasDocument)
                                }
                                className={s.approve}
                                onClick={() =>
                                  void act(e.id, e.version, "approve")
                                }
                              >
                                Tasdiqlash
                              </UiButton>
                              <UiButton
                                disabled={busy}
                                className={s.secondary}
                                onClick={() => {
                                  setDecision({
                                    id: e.id,
                                    version: e.version,
                                    action: "reject",
                                  });
                                  setDecisionReason("");
                                }}
                              >
                                Rad
                              </UiButton>
                            </>
                          ) : (
                            <Pill
                              tone={
                                e.status === "PENDING"
                                  ? "amber"
                                  : e.status === "APPROVED"
                                    ? "green"
                                    : e.status === "REJECTED"
                                      ? "red"
                                      : ""
                              }
                            >
                              {e.status === "PENDING" &&
                              e.requiresDeputy &&
                              !data.access.parent
                                ? "Zavuch tasdig‘i kerak"
                                : statuses[e.status]}
                            </Pill>
                          )}
                          <UiButton
                            className={s.openButton}
                            onClick={() => setSelected(e.id)}
                          >
                            Ochish
                          </UiButton>
                        </div>
                      </UiTableCell>
                    </UiTableRow>
                  ))}
              </tbody>
            </UiTable>
          </div>
          {loading ? (
            <p role="status" className={s.empty}>
              Yozuvlar yuklanmoqda…
            </p>
          ) : (
            !data?.items.length && (
              <p className={s.empty}>Bu bo‘limda yo‘qlik arizalari yo‘q.</p>
            )
          )}
          <footer className={s.tableFooter}>
            <span>
              {data?.total
                ? `${(page - 1) * 25 + 1}–${Math.min(page * 25, data.total)} / ${data.total} yozuv`
                : "0 yozuv"}
            </span>
            {page > 1 && (
              <UiButton className={s.secondary} onClick={() => setPage(page - 1)}>
                Oldingi
              </UiButton>
            )}
            {data?.hasNext && (
              <UiButton className={s.secondary} onClick={() => setPage(page + 1)}>
                Keyingi
              </UiButton>
            )}
            <span>3 kundan ko‘pi zavuch tasdig‘i bilan</span>
          </footer>
        </UiCard>
        {selected && (
          <aside className={`${s.card} ${s.detail}`}>
            <UiPageHeader level="card" as="div" className={s.cardHeading}>
              <h2>Yo‘qlik yozuvi</h2>
              <UiButton
                className={s.iconButton}
                aria-label="Yozuvni yopish"
                onClick={() => setSelected(null)}
              >
                ×
              </UiButton>
            </UiPageHeader>
            {!detail ? (
              <p role="status">Yozuv yuklanmoqda…</p>
            ) : (
              <>
                <Pill tone={detail.status === "PENDING" ? "amber" : "green"}>
                  {selectedRow?.requiresDeputy && detail.status === "PENDING"
                    ? "Zavuch tasdig‘i kerak"
                    : statuses[detail.status]}
                </Pill>
                <div className={s.summary}>
                  <h3>
                    {name(detail.student)}{" "}
                    <small>{detail.student.studentNo}</small>
                  </h3>
                  <p>
                    {detail.student.classCode} · {reasons[detail.reason]} ·{" "}
                    {date(detail.startDate)} – {date(detail.endDate)}
                  </p>
                  <p>Kiritgan: {detail.createdBy}</p>
                  {detail.note && <p>{detail.note}</p>}
                </div>
                {detail.status === "PENDING" && detail.impact && (
                  <>
                    <h3 className={s.sectionLabel}>Tasdiqlansa nima bo‘ladi</h3>
                    <Impact data={detail.impact} />
                  </>
                )}
                {detail.status === "PENDING" &&
                  selectedRow?.documentRequired &&
                  !detail.hasDocument && (
                    <p className={s.error}>
                      Hujjat yo‘q. Kasallik 3 kundan ko‘p bo‘lsa, ma’lumotnoma
                      majburiy.
                    </p>
                  )}
                {detail.approvedBy && (
                  <p className={s.success}>
                    Tasdiqladi: {detail.approvedBy} ·{" "}
                    {new Date(detail.approvedAt!).toLocaleString("uz-UZ", {
                      timeZone: "Asia/Tashkent",
                    })}
                  </p>
                )}
                {detail.decisionReason && <p>{detail.decisionReason}</p>}
                {detail.hasDocument && (
                  <DocumentPreview id={detail.id} revision={revision} />
                )}
                {detail.canUpload && (
                  <label className={s.uploadLabel}>
                    Hujjat yuklash (surat yoki PDF)
                    <UiInput
                      type="file"
                      accept="image/png,image/jpeg,image/webp,application/pdf"
                      disabled={busy}
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        if (!file) return;
                        setBusy(true);
                        try {
                          const form = new FormData();
                          form.append("file", file);
                          await api(
                            "/student-excuses/" + detail.id + "/document",
                            { method: "POST", body: form },
                          );
                          revise((n) => n + 1);
                        } catch (e) {
                          setError(errorText(e));
                        } finally {
                          setBusy(false);
                        }
                      }}
                    />
                  </label>
                )}
                <h3 className={`${s.sectionLabel} ${s.purple}`}>Tarix</h3>
                <ol className={s.timeline}>
                  {detail.history.map((h) => (
                    <li key={h.id}>
                      <strong>
                        {new Date(h.createdAt).toLocaleString("uz-UZ", {
                          timeZone: "Asia/Tashkent",
                          day: "2-digit",
                          month: "2-digit",
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </strong>{" "}
                      {h.actorName} · {historyLabels[h.action] || h.action}
                      {h.reason && <span> · {h.reason}</span>}
                    </li>
                  ))}
                </ol>
                <div className={s.detailActions}>
                  {detail.status === "PENDING" &&
                    !data?.access.parent &&
                    selectedRow?.canDecide && (
                      <>
                        <UiButton
                          disabled={busy}
                          className={s.secondary}
                          onClick={() =>
                            void act(
                              detail.id,
                              detail.version,
                              "request-document",
                            )
                          }
                        >
                          Hujjat so‘rash
                        </UiButton>
                        <UiButton
                          disabled={busy}
                          className={s.reject}
                          onClick={() =>
                            setDecision({
                              id: detail.id,
                              version: detail.version,
                              action: "reject",
                            })
                          }
                        >
                          Rad etish
                        </UiButton>
                        <UiButton
                          disabled={
                            busy ||
                            (!!selectedRow?.documentRequired &&
                              !detail.hasDocument)
                          }
                          className={s.primary}
                          onClick={() =>
                            void act(detail.id, detail.version, "approve")
                          }
                        >
                          Tasdiqlash
                        </UiButton>
                      </>
                    )}
                  {["PENDING", "APPROVED"].includes(detail.status) &&
                    selectedRow?.canCancel &&
                    (!data?.access.parent || detail.status === "PENDING") && (
                      <UiButton
                        disabled={busy}
                        className={s.secondary}
                        onClick={() =>
                          setDecision({
                            id: detail.id,
                            version: detail.version,
                            action: "cancel",
                          })
                        }
                      >
                        Bekor qilish
                      </UiButton>
                    )}
                  {detail.status === "APPROVED" &&
                    !data?.access.parent &&
                    selectedRow?.canDecide &&
                    detail.startDate <= (data?.today || "") &&
                    detail.endDate >= (data?.today || "") && (
                      <UiButton
                        disabled={busy}
                        className={s.secondary}
                        onClick={() =>
                          setDecision({
                            id: detail.id,
                            version: detail.version,
                            action: "end",
                          })
                        }
                      >
                        Muddatidan oldin yakunlash
                      </UiButton>
                    )}
                </div>
              </>
            )}
          </aside>
        )}
      </div>
      <p className={s.footnote}>
        Tasdiqlangan yo‘qlik “Faol” bo‘lib, kunlari tugagach avtomatik
        “Yakunlangan” bo‘ladi. Rad etilsa, kunlar sababsiz “Kelmadi” bo‘lib
        qoladi va ota-onaga sababi bilan xabar ketadi. Hamma amal “O‘zgarishlar
        jurnali”ga yoziladi.
      </p>
      {adding && data && (
        <ExcuseForm
          students={data.students}
          today={data.today}
          parent={data.access.parent}
          close={() => setAdding(false)}
          saved={(id) => {
            setAdding(false);
            revise((n) => n + 1);
            setSelected(id);
            setNotice("Ariza saqlandi. Tasdiqlashni kutmoqda.");
          }}
        />
      )}
      {decision && (
        <Dialog
          title={
            decision.action === "reject"
              ? "Yo‘qlikni rad etish"
              : decision.action === "end"
                ? "Yo‘qlikni yakunlash"
                : "Yo‘qlikni bekor qilish"
          }
          className={`${s.scope} ${s.reasonDialog}`}
          onClose={() => {
            if (!busy) {
              setDecision(null);
              setDecisionReason("");
            }
          }}
        >
          <form
            aria-busy={busy}
            onSubmit={(e) => {
              e.preventDefault();
              void act(
                decision.id,
                decision.version,
                decision.action,
                decisionReason,
              );
            }}
          >
            <label>
              Sabab
              <UiTextarea
                required
                minLength={3}
                maxLength={500}
                value={decisionReason}
                onChange={(e) => setDecisionReason(e.target.value)}
              />
            </label>
            <p>O‘zgarish tarixga yoziladi va ota-onaga xabar beriladi.</p>
            {error && (
              <p role="alert" className={s.error}>
                {error}
              </p>
            )}
            <div className={s.detailActions}>
              <UiButton
                type="button"
                disabled={busy}
                className={s.secondary}
                onClick={() => setDecision(null)}
              >
                Orqaga
              </UiButton>
              <UiButton
                disabled={busy || decisionReason.trim().length < 3}
                className={s.primary}
              >
                Tasdiqlash
              </UiButton>
            </div>
          </form>
        </Dialog>
      )}
    </div>
  );
}
function Impact({ data }: { data: ExcuseImpact }) {
  return (
    <div className={s.impact}>
      <strong>
        {data.days} kun · {data.lessons} ta dars “Sababli” bo‘ladi
      </strong>
      <p>
        {data.byDay
          .filter((d) => d.lessons)
          .map((d) => `${date(d.date)}: ${d.lessons} dars`)
          .join(" · ") || "Bu davrga dars jadvali hali biriktirilmagan."}
      </p>
      {data.absent > 0 && (
        <p>
          {data.absent} ta “Kelmadi” yozuvi “Sababli”ga o‘zgaradi (tarixga
          yoziladi)
        </p>
      )}
      <p>“Kelmadi” xabarlarini yuborish to‘xtaydi</p>
      {data.controls.map((c) => (
        <p key={c.id}>
          {date(c.date)} dagi {c.name}: “qatnashmadi, qayta topshiradi”
        </p>
      ))}
      {data.schoolDuty && (
        <p>Maktab topshirig‘i: davomat foiziga salbiy ta’sir qilmaydi.</p>
      )}
    </div>
  );
}
function ExcuseForm({
  students,
  today,
  parent,
  close,
  saved,
}: {
  students: ExcuseStudent[];
  today: string;
  parent: boolean;
  close: () => void;
  saved: (id: string) => void;
}) {
  const [studentId, setStudent] = useState(
      students.length === 1 ? students[0].id : "",
    ),
    [reason, setReason] = useState("ILLNESS"),
    [from, setFrom] = useState(today),
    [to, setTo] = useState(today),
    [partial, setPartial] = useState(false),
    [ordinals, setOrdinals] = useState<number[]>([]),
    [file, setFile] = useState<File | null>(null),
    [note, setNote] = useState(""),
    [notify, setNotify] = useState(true),
    [impact, setImpact] = useState<ExcuseImpact | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [previewError, setPreviewError] = useState(""),
    [createdId, setCreatedId] = useState<string | null>(null);
  const key = useRef<string | null>(null);
  const input = {
    studentId,
    date: from,
    endDate: to,
    reason,
    ordinals: partial ? ordinals : [],
    note,
    notifyParents: notify,
  };
  useEffect(() => {
    setImpact(null);
    setPreviewError("");
    if (!studentId || !from || !to || (partial && !ordinals.length)) return;
    const c = new AbortController();
    const timer = setTimeout(() => {
      api<ExcuseImpact>("/student-excuses/preview", {
        ...post({
          studentId,
          date: from,
          endDate: to,
          reason,
          ordinals: partial ? ordinals : [],
          note: "",
          notifyParents: true,
        }),
        signal: c.signal,
      })
        .then(setImpact)
        .catch((e) => {
          if (!c.signal.aborted) setPreviewError(errorText(e));
        });
    }, 350);
    return () => {
      clearTimeout(timer);
      c.abort();
    };
  }, [studentId, from, to, reason, partial, ordinals]);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy || !impact) return;
    setBusy(true);
    setError("");
    try {
      if (file && file.size > 2 * 1024 * 1024)
        throw Error("Fayl 2 MiBdan oshmasin.");
      key.current ??= crypto.randomUUID();
      let id = createdId;
      if (!id) {
        const result = await api<{ id: string }>(
          "/student-excuses/create",
          post({ ...input, requestKey: key.current }),
        );
        id = result.id;
        setCreatedId(id);
      }
      if (file) {
        const f = new FormData();
        f.append("file", file);
        await api("/student-excuses/" + id + "/document", {
          method: "POST",
          body: f,
        });
      }
      saved(id);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog
      title={
        parent ? "Yo‘qlik haqida xabar berish" : "Sababli yo‘qlik qo‘shish"
      }
      className={`${s.scope} ${s.formDialog}`}
      onClose={() => {
        if (!busy) close();
      }}
    >
      <p className={s.subtitle}>
        {parent
          ? "Ariza sinf rahbari yoki zavuchga tasdiqlash uchun yuboriladi"
          : "Sinf rahbari yoki zavuch ota-ona xabari bo‘yicha kiritadi"}
      </p>
      <form aria-busy={busy} onSubmit={submit}>
        <fieldset disabled={busy || !!createdId}>
          <h3 className={s.sectionLabel}>O‘quvchi va sabab</h3>
          <label>
            O‘quvchi
            <UiSelect
              aria-label="O‘quvchi"
              required
              value={studentId}
              onChange={(e) => setStudent(e.target.value)}
            >
              <option value="">O‘quvchini tanlang</option>
              {students.map((p) => (
                <option key={p.id} value={p.id}>
                  {name(p)} · {p.studentNo} · {p.classCode}
                </option>
              ))}
            </UiSelect>
          </label>
          <label>Sabab</label>
          <div className={s.pills}>
            {Object.entries(reasons).map(([id, n]) => (
              <UiButton
                type="button"
                key={id}
                aria-pressed={reason === id}
                onClick={() => setReason(id)}
              >
                {n}
              </UiButton>
            ))}
          </div>
          <p className={s.hint}>
            “Musobaqa / olimpiada” maktab nomidan ketganda tanlanadi, davomat
            foiziga salbiy ta’sir qilmaydi.
          </p>
          <h3 className={`${s.sectionLabel} ${s.green}`}>Sana</h3>
          <div className={s.twoFields}>
            <label>
              Boshlanish sanasi
              <UiInput
                required
                type="date"
                value={from}
                onChange={(e) => setFrom(e.target.value)}
              />
            </label>
            <label>
              Tugash sanasi <small>shu kun ham kiradi</small>
              <UiInput
                required
                type="date"
                min={from}
                value={to}
                onChange={(e) => setTo(e.target.value)}
              />
            </label>
          </div>
          <div className={s.segment}>
            <UiButton
              type="button"
              aria-pressed={!partial}
              onClick={() => setPartial(false)}
            >
              Butun kun
            </UiButton>
            <UiButton
              type="button"
              aria-pressed={partial}
              onClick={() => setPartial(true)}
            >
              Ma’lum darslar
            </UiButton>
          </div>
          {partial && (
            <div className={s.pills} aria-label="Dars raqamlari">
              {Array.from({ length: 12 }, (_, i) => i + 1).map((n) => (
                <UiButton
                  key={n}
                  type="button"
                  aria-pressed={ordinals.includes(n)}
                  onClick={() =>
                    setOrdinals(
                      ordinals.includes(n)
                        ? ordinals.filter((x) => x !== n)
                        : [...ordinals, n].sort((a, b) => a - b),
                    )
                  }
                >
                  {n}-dars
                </UiButton>
              ))}
            </div>
          )}
        </fieldset>
        <h3 className={`${s.sectionLabel} ${s.purple}`}>Hujjat va izoh</h3>
        <div className={s.twoFields}>
          <label>
            Hujjat (surat yoki PDF){" "}
            <Pill tone={impact?.documentRequired ? "red" : ""}>
              {impact?.documentRequired
                ? "3 kundan ko‘p: majburiy"
                : "ixtiyoriy"}
            </Pill>
            <span className={s.filePicker}>
              <span>{file?.name || "Fayl yuklash"}</span>
              <span aria-hidden="true">↑</span>
              <UiInput
                disabled={busy}
                type="file"
                accept="image/png,image/jpeg,image/webp,application/pdf"
                onChange={(e) => setFile(e.target.files?.[0] || null)}
              />
            </span>
            <small>PNG, JPEG, WebP yoki PDF · 2 MiBgacha</small>
          </label>
          <label>
            Izoh
            <UiTextarea
              maxLength={300}
              disabled={busy || !!createdId}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Masalan: gripp, uyda davolanmoqda"
            />
          </label>
        </div>
        {previewError && (
          <p role="alert" className={s.error}>
            {previewError}
          </p>
        )}
        {impact && (
          <>
            <h3 className={s.sectionLabel}>Natija (saqlashdan oldin)</h3>
            <Impact data={impact} />
            {impact.documentRequired && !file && (
              <p className={s.warning}>
                Hujjat yo‘q va 3 kundan ko‘p. Yozuv saqlanadi, zavuch tasdig‘ini
                kutadi va ota-onaga hujjat so‘rovi yuboriladi.
              </p>
            )}
          </>
        )}
        {!parent && (
          <label className={s.check}>
            <UiInput
              type="checkbox"
              disabled={busy || !!createdId}
              checked={notify}
              onChange={(e) => setNotify(e.target.checked)}
            />
            Ota-onaga xabar yuborilsin (SMS / kabinet)
          </label>
        )}
        {error && (
          <p role="alert" className={s.error}>
            {error}
            {createdId &&
              " Ariza saqlangan; hujjatni qayta yuklang yoki keyinroq yozuvdan biriktiring."}
          </p>
        )}
        <footer className={s.formFooter}>
          <UiButton
            type="button"
            disabled={busy}
            className={s.secondary}
            onClick={() => (createdId ? saved(createdId) : close())}
          >
            {createdId ? "Yozuvni ochish" : "Bekor qilish"}
          </UiButton>
          <UiButton
            className={s.primary}
            disabled={busy || !impact || (partial && !ordinals.length)}
          >
            {busy
              ? "Saqlanmoqda…"
              : createdId
                ? "Hujjatni qayta yuklash"
                : impact?.requiresDeputy
                  ? "Saqlash va zavuchga yuborish"
                  : parent
                    ? "Xabarni yuborish"
                    : "Saqlash va tasdiqqa yuborish"}
          </UiButton>
        </footer>
      </form>
    </Dialog>
  );
}
function DocumentPreview({ id, revision }: { id: string; revision: number }) {
  const [doc, setDoc] = useState<{ url: string; mime: string } | null>(null),
    [error, setError] = useState("");
  useEffect(() => {
    const c = new AbortController();
    let url: string | undefined;
    setDoc(null);
    fetch("/api/student-excuses/" + id + "/document", {
      credentials: "same-origin",
      cache: "no-store",
      signal: c.signal,
    })
      .then(async (r) => {
        if (!r.ok) throw Error("Hujjat ochilmadi.");
        const b = await r.blob();
        url = URL.createObjectURL(b);
        if (!c.signal.aborted) setDoc({ url, mime: b.type });
        else URL.revokeObjectURL(url);
      })
      .catch((e) => {
        if (!c.signal.aborted) setError(errorText(e));
      });
    return () => {
      c.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [id, revision]);
  return (
    <div className={s.document}>
      {error && <p role="alert">{error}</p>}
      {doc && (
        <>
          {doc.mime.startsWith("image/") ? (
            <img src={doc.url} alt="Yo‘qlik hujjati" />
          ) : (
            <iframe title="Yo‘qlik hujjati PDF" sandbox="" src={doc.url} />
          )}
          <a
            className={s.secondary}
            href={doc.url}
            download={
              "yoqlik-hujjati." +
              (doc.mime === "application/pdf" ? "pdf" : "png")
            }
          >
            Hujjatni yuklab olish
          </a>
        </>
      )}
    </div>
  );
}
