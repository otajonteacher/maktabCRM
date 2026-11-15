"use client";
import { FormEvent, useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import { Substitution, subReasons, subStatuses } from "@/lib/substitutions";
import {
  teacherDate,
  teacherNumber,
  teacherPost,
  teacherToday,
} from "@/lib/teacher";
import { ttTime } from "@/lib/timetable";
import { TeacherTimetable } from "./teacher-schedule";
import { TeacherCard, TeacherHeading, TeacherStats } from "./teacher-parts";
import { Dialog } from "./student-controls";
import s from "./teacher.module.css";
type Mine = {
  teacherId: string;
  items: Substitution[];
  absences: {
    id: string;
    startDate: string;
    endDate: string;
    reason: string;
    status: string;
    version: number;
  }[];
};
export function TeacherSubstitutions() {
  const [date, setDate] = useState(teacherToday),
    [tab, setTab] = useState("assigned"),
    [data, setData] = useState<Mine | null>(null),
    [revision, setRevision] = useState(0),
    [form, setForm] = useState(false),
    [reject, setReject] = useState<Substitution | null>(null),
    [reason, setReason] = useState(""),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [busy, setBusy] = useState(false);
  useEffect(() => {
    const c = new AbortController();
    setData(null);
    setError("");
    api<Mine>("/substitutions/mine", {
      ...teacherPost({ date, window: "month" }),
      signal: c.signal,
    })
      .then((d) => {
        if (!c.signal.aborted) setData(d);
      })
      .catch((e) => {
        if (!c.signal.aborted) setError(e.message);
      });
    return () => c.abort();
  }, [date, revision]);
  async function respond(row: Substitution, decision: string) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await api(
        "/substitutions/" + row.id + "/respond",
        teacherPost({
          version: row.version,
          decision,
          reason: decision === "DECLINED" ? reason : "",
        }),
      );
      setReject(null);
      setReason("");
      setNotice(
        decision === "ACCEPTED"
          ? "Zamena qabul qilindi. Dars jurnal va davomatda ochiladi."
          : "Javob zavuchga yuborildi. Qayta tayinlash kutiladi.",
      );
      setRevision((n) => n + 1);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Javob saqlanmadi.");
    } finally {
      setBusy(false);
    }
  }
  const pending =
      data?.items.filter(
        (s) => s.status === "CONFIRMED" && s.teacherResponse === "PENDING",
      ) || [],
    completed = data?.items.filter((s) => s.status === "COMPLETED") || [],
    rows =
      data?.items.filter((s) =>
        tab === "history"
          ? s.status !== "CONFIRMED" || s.teacherResponse !== "PENDING"
          : s.status === "CONFIRMED",
      ) || [];
  return (
    <>
      <TeacherHeading
        title="Dars almashtirish (Zamena)"
        description="Sizga tayinlangan va siz so‘ragan almashtirishlar"
        actions={
          <button
            className={s.primary}
            disabled={!data}
            onClick={() => setForm(true)}
          >
            + Almashtirish so‘rash
          </button>
        }
      />
      <nav className={s.tabs} aria-label="Zamena bo‘limlari">
        {[
          ["assigned", "Menga tayinlangan"],
          ["requests", "Mening so‘rovlarim"],
          ["history", "Tarix"],
        ].map(([id, label]) => (
          <button
            key={id}
            aria-current={tab === id ? "page" : undefined}
            onClick={() => setTab(id)}
          >
            {label}
            {id === "assigned" && pending.length ? " " + pending.length : ""}
          </button>
        ))}
      </nav>
      <div className={s.filters}>
        <input
          type="month"
          aria-label="Zamena oyi"
          value={date.slice(0, 7)}
          onChange={(e) => e.target.value && setDate(e.target.value + "-01")}
        />
      </div>
      {error && (
        <p role="alert" className={s.error}>
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className={s.notice}>
          {notice}
        </p>
      )}
      <TeacherStats
        items={[
          {
            label: "Yangi tayinlash",
            value: data ? pending.length : "—",
            note: "javob kutilmoqda",
            tone: "amber",
          },
          {
            label: "Shu oy o‘tilgan zamena",
            value: data ? completed.length : "—",
          },
          {
            label: "Soatlar",
            value: data
              ? teacherNumber(
                  completed.reduce(
                    (n, s) => n + s.endMinute - s.startMinute,
                    0,
                  ) / 60,
                )
              : "—",
            note: "o‘tilgan qo‘shimcha soat",
          },
        ]}
      />
      <TeacherCard
        title={
          tab === "requests"
            ? "Mening almashtirish so‘rovlarim"
            : tab === "history"
              ? "Zamena tarixi"
              : "Menga tayinlangan almashtirishlar"
        }
      >
        <div className={s.tableScroll}>
          <table className={s.table}>
            <thead>
              {tab === "requests" ? (
                <tr>
                  <th>Sana</th>
                  <th>Sabab</th>
                  <th>Holat</th>
                </tr>
              ) : (
                <tr>
                  <th>Sana</th>
                  <th>Dars</th>
                  <th>Sinf / guruh</th>
                  <th>Fan</th>
                  <th>Kimning o‘rniga</th>
                  <th>Holat</th>
                  <th>Amal</th>
                </tr>
              )}
            </thead>
            <tbody>
              {tab === "requests"
                ? data?.absences.map((a) => (
                    <tr key={a.id}>
                      <td>
                        {teacherDate(a.startDate)}–{teacherDate(a.endDate)}
                      </td>
                      <td>{subReasons[a.reason] || a.reason}</td>
                      <td>
                        <span className={s.pill}>
                          {subStatuses[a.status] || a.status}
                        </span>
                      </td>
                    </tr>
                  ))
                : rows.map((row) => (
                    <tr key={row.id}>
                      <td>{teacherDate(row.targetDate)}</td>
                      <td>
                        {row.ordinal}-dars
                        <small className={s.muted} style={{ display: "block" }}>
                          {ttTime(row.startMinute)}–{ttTime(row.endMinute)}
                        </small>
                      </td>
                      <td>{row.scopeName}</td>
                      <td>{row.subject}</td>
                      <td>{row.originalTeacher || "—"}</td>
                      <td>
                        <span
                          className={
                            s.pill +
                            " " +
                            (row.teacherResponse === "PENDING"
                              ? s.pillAmber
                              : row.teacherResponse === "DECLINED"
                                ? s.pillRed
                                : s.pillGreen)
                          }
                        >
                          {row.teacherResponse === "PENDING"
                            ? "Javob kutilmoqda"
                            : row.teacherResponse === "DECLINED"
                              ? "Rad etilgan"
                              : subStatuses[row.status] || row.status}
                        </span>
                      </td>
                      <td>
                        {row.status === "CONFIRMED" &&
                        row.teacherResponse === "PENDING" ? (
                          <div className={s.actions}>
                            <button
                              className={s.secondary}
                              disabled={busy}
                              onClick={() => void respond(row, "ACCEPTED")}
                            >
                              Qabul qilaman
                            </button>
                            <button
                              className={s.secondary}
                              disabled={busy}
                              onClick={() => {
                                setReject(row);
                                setReason("");
                              }}
                            >
                              Rad etaman
                            </button>
                          </div>
                        ) : (
                          "—"
                        )}
                      </td>
                    </tr>
                  ))}
            </tbody>
          </table>
        </div>
        {!data && !error && <p className={s.empty}>Zamenalar yuklanmoqda…</p>}
        {data && !(tab === "requests" ? data.absences.length : rows.length) && (
          <p className={s.empty}>Bu bo‘limda yozuv yo‘q.</p>
        )}
        <p className={s.small}>
          Zamenani zavuch tayinlaydi, siz javob berasiz. Rozilik so‘ralgan dars
          qabul qilingach jadval, jurnal va davomatga ulanadi.
        </p>
      </TeacherCard>
      {form && data && (
        <TeacherSubstitutionRequest
          teacherId={data.teacherId}
          initialDate={teacherToday()}
          close={() => setForm(false)}
          saved={() => {
            setForm(false);
            setTab("requests");
            setRevision((n) => n + 1);
            setNotice("So‘rov zavuchga yuborildi.");
          }}
        />
      )}
      {reject && (
        <Dialog
          title="Zamenani rad etish"
          className={s.dialog}
          onClose={() => !busy && setReject(null)}
        >
          <form
            aria-busy={busy}
            onSubmit={(e) => {
              e.preventDefault();
              void respond(reject, "DECLINED");
            }}
          >
            <p>
              {teacherDate(reject.targetDate)} · {reject.ordinal}-dars ·{" "}
              {reject.scopeName}
            </p>
            <label>
              Sabab *
              <textarea
                required
                minLength={5}
                maxLength={500}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                rows={3}
              />
            </label>
            {error && (
              <p role="alert" className={s.error}>
                {error}
              </p>
            )}
            <footer className={s.actions}>
              <button
                className={s.secondary}
                type="button"
                disabled={busy}
                onClick={() => setReject(null)}
              >
                Bekor qilish
              </button>
              <button
                className={s.primary}
                disabled={busy || reason.trim().length < 5}
              >
                Javobni yuborish
              </button>
            </footer>
          </form>
        </Dialog>
      )}
    </>
  );
}
function TeacherSubstitutionRequest({
  teacherId,
  initialDate,
  close,
  saved,
}: {
  teacherId: string;
  initialDate: string;
  close: () => void;
  saved: () => void;
}) {
  const [date, setDate] = useState(initialDate),
    [lessons, setLessons] = useState<TeacherTimetable | null>(null),
    [ordinal, setOrdinal] = useState(""),
    [reason, setReason] = useState("SICK"),
    [note, setNote] = useState(""),
    [suggestion, setSuggestion] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    requestKey = useRef(crypto.randomUUID());
  useEffect(() => {
    const c = new AbortController();
    setLessons(null);
    setOrdinal("");
    api<TeacherTimetable>("/timetable/mine", {
      ...teacherPost({ date }),
      signal: c.signal,
    })
      .then((d) => {
        if (c.signal.aborted) return;
        setLessons(d);
        const weekday = new Date(date + "T12:00:00Z").getUTCDay() || 7;
        setOrdinal(
          String(
            d.items.find((l) => l.slot.weekday === weekday && !l.cancelled)
              ?.slot.ordinal || "",
          ),
        );
      })
      .catch((e) => {
        if (!c.signal.aborted) setError(e.message);
      });
    return () => c.abort();
  }, [date]);
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await api(
        "/substitutions/absence",
        teacherPost({
          teacherId,
          reason,
          startDate: date,
          endDate: date,
          ordinals: [Number(ordinal)],
          note: [
            suggestion ? "Almashtiruvchi tavsiyasi: " + suggestion : "",
            note,
          ]
            .filter(Boolean)
            .join("\n"),
          requestKey: requestKey.current,
        }),
      );
      saved();
    } catch (e) {
      setError(e instanceof Error ? e.message : "So‘rov yuborilmadi.");
    } finally {
      setBusy(false);
    }
  }
  const weekday = new Date(date + "T12:00:00Z").getUTCDay() || 7;
  return (
    <Dialog
      title="Dars almashtirish so‘rovi"
      className={s.dialog}
      onClose={() => !busy && close()}
    >
      <form onSubmit={submit} aria-busy={busy}>
        <p className={s.small}>Zavuchga yuboriladi</p>
        <div className={s.profileGrid}>
          <label>
            Dars
            <select
              aria-label="Dars"
              required
              value={ordinal}
              onChange={(e) => setOrdinal(e.target.value)}
              disabled={busy || !lessons}
            >
              <option value="">Darsni tanlang</option>
              {lessons?.items
                .filter((l) => l.slot.weekday === weekday && !l.cancelled)
                .map((l) => (
                  <option key={l.id} value={l.slot.ordinal}>
                    {l.slot.ordinal}-dars ·{" "}
                    {l.group || l.classes.map((c) => c.code).join(", ")} ·{" "}
                    {l.subject}
                  </option>
                ))}
            </select>
          </label>
          <label>
            Sana
            <input
              required
              min={teacherToday()}
              type="date"
              value={date}
              disabled={busy}
              onChange={(e) => setDate(e.target.value)}
            />
          </label>
        </div>
        <label>Sabab *</label>
        <div className={s.filters}>
          {[
            ["SICK", "Kasallik"],
            ["TRIP", "Seminar yoki kurs"],
            ["PERSONAL", "Oilaviy"],
            ["OTHER", "Boshqa"],
          ].map(([id, label]) => (
            <button
              className={reason === id ? s.primary : s.secondary}
              type="button"
              key={id}
              disabled={busy}
              aria-pressed={reason === id}
              onClick={() => setReason(id)}
            >
              {label}
            </button>
          ))}
        </div>
        <label>
          Almashtiruvchi tavsiyasi <small>ixtiyoriy</small>
          <input
            value={suggestion}
            maxLength={100}
            disabled={busy}
            placeholder="O‘qituvchi ismi"
            onChange={(e) => setSuggestion(e.target.value)}
          />
        </label>
        <label>
          Izoh
          <textarea
            value={note}
            maxLength={350}
            rows={3}
            disabled={busy}
            placeholder="Qo‘shimcha ma’lumot…"
            onChange={(e) => setNote(e.target.value)}
          />
        </label>
        <p className={s.notice}>
          Tavsiyangiz tayinlash hisoblanmaydi. Zavuch o‘qituvchining bo‘sh
          vaqtini tekshirib, almashtirishni tasdiqlaydi.
        </p>
        {error && (
          <p role="alert" className={s.error}>
            {error}
          </p>
        )}
        <footer className={s.actions}>
          <button
            type="button"
            className={s.secondary}
            disabled={busy}
            onClick={close}
          >
            Bekor qilish
          </button>
          <button className={s.primary} disabled={busy || !ordinal}>
            So‘rovni yuborish
          </button>
        </footer>
      </form>
    </Dialog>
  );
}
