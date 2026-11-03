"use client";
import { Table as UiTable, TableCell as UiTableCell, TableHeadCell as UiTableHeadCell, TableRow as UiTableRow } from "./compact-ui";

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
          <div data-ui="table-scroll" className={s.tableScroll}>
            <UiTable kind="default" scroll={false} className={s.table}>
              <thead>
                <UiTableRow>
                  <UiTableHeadCell>Sinf / guruh</UiTableHeadCell>
                  <UiTableHeadCell>Fan</UiTableHeadCell>
                  <UiTableHeadCell>Soat</UiTableHeadCell>
                </UiTableRow>
              </thead>
              <tbody>
                {data.assignments.map((a) => (
                  <UiTableRow key={a.id}>
                    <UiTableCell>
                      {a.classes.join(", ")}
                      {a.group ? " · guruh" : ""}
                    </UiTableCell>
                    <UiTableCell>{a.subject}</UiTableCell>
                    <UiTableCell>{a.hours}</UiTableCell>
                  </UiTableRow>
                ))}
              </tbody>
            </UiTable>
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
