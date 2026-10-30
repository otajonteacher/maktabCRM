"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { api, ApiError } from "@/lib/api";
import { TTMeta, ttPost } from "@/lib/timetable";
import s from "./teaching-assignments.module.css";
type Summary = {
  year: string;
  load: number;
  limit: number;
  assignments: {
    id: string;
    classes: string[];
    subject: string;
    hours: number;
    group: boolean;
  }[];
};
export function StaffTeachingSummary({ teacherId }: { teacherId: string }) {
  const [data, setData] = useState<Summary | null>(null),
    [error, setError] = useState("");
  useEffect(() => {
    const c = new AbortController();
    (async () => {
      const meta = await api<TTMeta>("/timetable/meta", {
          ...ttPost({}),
          signal: c.signal,
        }),
        year = meta.years.find((y) => y.status === "ACTIVE");
      if (!year) {
        setError("Faol o‘quv yili yo‘q.");
        return;
      }
      setData(
        await api<Summary>("/teaching-assignments/staff", {
          ...ttPost({ yearId: year.id, teacherId }),
          signal: c.signal,
        }),
      );
    })().catch((e) => {
      if (!c.signal.aborted)
        setError(
          e instanceof ApiError && e.status === 404
            ? "Faol biriktirish topilmadi."
            : e instanceof Error
              ? e.message
              : "Yuklama olinmadi.",
        );
    });
    return () => c.abort();
  }, [teacherId]);
  return (
    <section className={s.staffSummary}>
      <h3>Sinflar va haftalik yuklama</h3>
      {data ? (
        <>
          <p>
            {data.year} ·{" "}
            <strong className={data.load > data.limit ? s.red : s.green}>
              {data.load} / {data.limit} soat
            </strong>
          </p>
          <div className={s.tableScroll}>
            <table className={s.table}>
              <thead>
                <tr>
                  <th>Sinf / guruh</th>
                  <th>Fan</th>
                  <th>Soat</th>
                </tr>
              </thead>
              <tbody>
                {data.assignments.map((a) => (
                  <tr key={a.id}>
                    <td>
                      {a.classes.join(", ")}
                      {a.group ? " · guruh" : ""}
                    </td>
                    <td>{a.subject}</td>
                    <td>{a.hours}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!data.assignments.length && <p>Amaldagi biriktirish yo‘q.</p>}
        </>
      ) : (
        <p role={error ? "alert" : "status"}>{error || "Yuklama olinmoqda…"}</p>
      )}
      <Link href={"/dashboard/schedule/assignments?teacher=" + teacherId}>
        Biriktirishlarda boshqarish →
      </Link>
    </section>
  );
}
