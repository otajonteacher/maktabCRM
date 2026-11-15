"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { api } from "@/lib/api";
import type { Detail } from "@/lib/attendance";
import type { JournalColumn, JournalPerson } from "@/lib/journal";
import s from "./electronic-journal.module.css";
export function useJournalAttendance(
  column: JournalColumn | null,
  saved: () => void,
) {
  const [detail, setDetail] = useState<Detail | null>(null),
    [pending, setPending] = useState(false),
    [error, setError] = useState(""),
    [reason, setReason] = useState(""),
    [revision, setRevision] = useState(0);
  const key = column ? column.sourceId + ":" + column.date : "",
    active = useRef(key),
    saving = useRef(false);
  active.current = key;
  useEffect(() => {
    setDetail(null);
    setError("");
    setReason("");
    if (!column) return;
    const c = new AbortController();
    api<Detail>("/attendance/lesson", {
      method: "POST",
      body: JSON.stringify({ sourceId: column.sourceId, date: column.date }),
      signal: c.signal,
    })
      .then((d) => {
        if (!c.signal.aborted) setDetail(d);
      })
      .catch((e) => {
        if (!c.signal.aborted) setError(e.message);
      });
    return () => c.abort();
  }, [key, revision]);
  useEffect(() => {
    if (!pending) return;
    const guard = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", guard);
    return () => window.removeEventListener("beforeunload", guard);
  }, [pending]);
  const past =
    !!detail &&
    detail.date <
      new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Tashkent" }).format(
        new Date(detail.serverNow),
      );
  async function mark(studentId: string, status: "PRESENT" | "ABSENT") {
    if (
      !detail ||
      key !== detail.sourceId + ":" + detail.date ||
      saving.current
    )
      return;
    if (past && reason.trim().length < 3) {
      setError(
        "O‘tgan kun davomati uchun tuzatish sababini kiriting (kamida 3 belgi).",
      );
      document.getElementById("journal-attendance-reason")?.focus();
      return;
    }
    const snapshot = detail,
      requestKey = key;
    saving.current = true;
    setPending(true);
    setError("");
    try {
      // A grade save can increment the shared lesson version. Refresh it, but
      // never silently overwrite a concurrently changed attendance status.
      const current = await api<Detail>("/attendance/lesson", {
        method: "POST",
        body: JSON.stringify({
          sourceId: snapshot.sourceId,
          date: snapshot.date,
        }),
      });
      const before = snapshot.rows.find((p) => p.id === studentId),
        target = current.rows.find((p) => p.id === studentId);
      if (
        !target ||
        target.status !== before?.status ||
        target.excuse?.id !== before?.excuse?.id
      )
        throw Error("Bu o‘quvchi davomati boshqa oynada o‘zgargan. Yangilang.");
      const result = await api<{ version: number }>("/attendance/quick", {
        method: "POST",
        body: JSON.stringify({
          sourceId: snapshot.sourceId,
          date: snapshot.date,
          version: current.version,
          studentId,
          status,
          reason,
        }),
      });
      if (active.current === requestKey)
        setDetail((d) =>
          d
            ? {
                ...d,
                version: result.version,
                rows: d.rows.map((p) =>
                  p.id === studentId ? { ...p, status, note: "" } : p,
                ),
              }
            : d,
        );
      saved();
    } catch (e) {
      if (active.current === requestKey)
        setError(e instanceof Error ? e.message : "Davomat saqlanmadi.");
    } finally {
      saving.current = false;
      setPending(false);
    }
  }
  return {
    pending,
    detail,
    toolbar: (
      <>
        {column && (
          <span className={s.muted}>
            {column.date.slice(8, 10)}.{column.date.slice(5, 7)} ·{" "}
            {column.ordinal}-dars{pending ? " · Saqlanmoqda…" : ""}
          </span>
        )}
        {past && detail?.editable && (
          <label className={s.attendanceReason}>
            Tuzatish sababi
            <input
              id="journal-attendance-reason"
              value={reason}
              maxLength={500}
              onChange={(e) => setReason(e.target.value)}
              placeholder="O‘tgan kun uchun"
              disabled={pending}
            />
          </label>
        )}
        {detail && !detail.editable && (
          <span className={s.muted}>{detail.lock}</span>
        )}
        {error && (
          <p role="alert" className={s.notice}>
            {error}{" "}
            <button
              onClick={() => setRevision((n) => n + 1)}
              disabled={pending}
            >
              Yangilash
            </button>
          </p>
        )}
      </>
    ),
    cell: (p: JournalPerson) => {
      const row =
        detail && key === detail.sourceId + ":" + detail.date
          ? detail.rows.find((x) => x.id === p.id)
          : undefined;
      return (
        <td className={s.attendanceCell}>
          {row ? (
            row.excuse ? (
              <Link
                title="Tasdiqlangan sababli yo‘qlik. Davomat bo‘limida boshqariladi."
                href={
                  "/dashboard/attendance?" +
                  new URLSearchParams({
                    source: detail!.sourceId,
                    date: detail!.date,
                  })
                }
              >
                Sababli
              </Link>
            ) : (
              <div
                role="group"
                aria-label={p.lastName + " " + p.firstName + " davomati"}
              >
                {(["PRESENT", "ABSENT"] as const).map((status) => (
                  <button
                    key={status}
                    type="button"
                    aria-pressed={row.status === status}
                    aria-label={
                      p.lastName +
                      " " +
                      p.firstName +
                      ": " +
                      (status === "PRESENT" ? "Keldi" : "Kelmadi")
                    }
                    title={
                      detail?.editable
                        ? status === "PRESENT"
                          ? "Keldi"
                          : "Kelmadi"
                        : detail?.lock
                    }
                    disabled={!detail?.editable || pending}
                    className={
                      row.status === status
                        ? status === "PRESENT"
                          ? s.attendancePresent
                          : s.attendanceAbsent
                        : ""
                    }
                    onClick={() => void mark(p.id, status)}
                  >
                    {status === "PRESENT" ? "K" : "A"}
                  </button>
                ))}
                {row.status === "LATE" && <small title="Kechikdi">L</small>}
              </div>
            )
          ) : (
            <span className={s.muted}>{column && !detail ? "…" : "—"}</span>
          )}
        </td>
      );
    },
  };
}
