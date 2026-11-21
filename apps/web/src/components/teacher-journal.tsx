"use client";
import { useEffect, useState } from "react";
import { staffDownload } from "@/lib/staff-directory";
import { api } from "@/lib/api";
import type { JournalResults } from "@/lib/journal";
import { journalName } from "@/lib/journal";
import { teacherNumber } from "@/lib/teacher";
import {JournalCorrectionRequestButton} from "./journal-correction-request";
import { JournalManager } from "./journal-manager";
import { TeacherCard, TeacherStats } from "./teacher-parts";
import s from "./teacher.module.css";
export function TeacherJournal() {
  return (
    <div className="teacher-embedded teacher-journal">
      <div style={{display:"flex",justifyContent:"flex-end",marginBottom:8}}><JournalCorrectionRequestButton/></div>
      <JournalManager teacher />
    </div>
  );
}
export function TeacherQuarters({
  scope,
  term,
}: {
  scope: string;
  term: string;
}) {
  const [data, setData] = useState<JournalResults | null>(null),
    [error, setError] = useState(""),
    [exporting, setExporting] = useState(false);
  useEffect(() => {
    const c = new AbortController();
    setData(null);
    setError("");
    void (async () => {
      try {
        let all: JournalResults | undefined;
        const seen = new Set<string>();
        for (let page = 1; page <= 200; page++) {
          const part = await api<JournalResults>(
            "/journal/results?" +
              new URLSearchParams({
                scopeId: scope,
                termId: term,
                page: String(page),
              }),
            { signal: c.signal },
          );
          c.signal.throwIfAborted();
          if (
            part.page !== page ||
            part.total > 10000 ||
            part.students.some((p) => seen.has(p.id)) ||
            (all &&
              (all.total !== part.total ||
                JSON.stringify(all.terms) !== JSON.stringify(part.terms)))
          )
            throw Error(
              "Chorak natijalari yuklash paytida o‘zgardi. Yangilang.",
            );
          part.students.forEach((p) => seen.add(p.id));
          all = all
            ? { ...all, students: [...all.students, ...part.students] }
            : part;
          if (!part.hasNext) {
            if (all.students.length !== part.total)
              throw Error("O‘quvchilar ro‘yxati to‘liq yuklanmadi.");
            setData(all);
            return;
          }
        }
        throw Error("Natijalar hajmi oshdi.");
      } catch (e) {
        if (!c.signal.aborted)
          setError(e instanceof Error ? e.message : "Natijalar ochilmadi.");
      }
    })();
    return () => c.abort();
  }, [scope, term]);
  return (
    <>
      {error && (
        <p role="alert" className={s.error}>
          {error}
        </p>
      )}
      {data ? (
        <>
          <TeacherStats
            items={[
              ...data.terms.map((t) => {
                const values = data.students
                  .map(
                    (p) =>
                      p.terms.find((v) => v.termId === t.id)?.result?.value,
                  )
                  .filter((n): n is number => typeof n === "number");
                return {
                  label: t.name + " o‘rtacha",
                  value: teacherNumber(
                    values.length
                      ? values.reduce((n, v) => n + v, 0) / values.length
                      : null,
                  ),
                  note: data.students.some(
                    (p) => p.terms.find((v) => v.termId === t.id)?.final,
                  )
                    ? "yopilgan"
                    : "joriy, avtomatik",
                };
              }),
              {
                label: "Yillik",
                value: teacherNumber(
                  data.students.every((p) => p.annual !== null) &&
                    data.students.length
                    ? data.students.reduce((n, p) => n + (p.annual ?? 0), 0) /
                        data.students.length
                    : null,
                ),
                note: "barcha choraklar yakunlangach",
              },
            ]}
          />
          <TeacherCard title="Choraklik baholar">
            <div className={s.actions} style={{ justifyContent: "flex-end" }}>
              <button
                className={s.secondary}
                disabled={exporting}
                onClick={() => {
                  setExporting(true);
                  void staffDownload(
                    "/teacher/quarters/export",
                    "choraklik-baholar.xlsx",
                    { scopeId: scope, termId: term },
                  )
                    .catch((e) => setError(e.message))
                    .finally(() => setExporting(false));
                }}
              >
                ↓ Excel
              </button>
            </div>
            <div className={s.tableScroll}>
              <table className={s.table}>
                <thead>
                  <tr>
                    <th>O‘quvchi</th>
                    {data.terms.map((t) => (
                      <th key={t.id}>{t.name}</th>
                    ))}
                    <th>Yillik</th>
                  </tr>
                </thead>
                <tbody>
                  {data.students.map((p) => (
                    <tr key={p.id}>
                      <td>
                        <strong>{journalName(p)}</strong>
                      </td>
                      {data.terms.map((t) => {
                        const value = p.terms.find((v) => v.termId === t.id);
                        return (
                          <td
                            key={t.id}
                            title={value?.final ? "Yakuniy" : "Joriy hisob"}
                            className={s.green}
                          >
                            {teacherNumber(value?.result?.value)}
                          </td>
                        );
                      })}
                      <td>
                        <strong>{teacherNumber(p.annual)}</strong>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {!data.students.length && (
              <p className={s.empty}>Bu guruhda o‘quvchi yo‘q.</p>
            )}
            <p className={s.small}>
              Ballar serverda avtomatik hisoblanadi. Yopiq chorak natijasi
              saqlanadi; o‘zgartirish uchun zavuchga murojaat qiling.
            </p>
          </TeacherCard>
        </>
      ) : (
        !error && (
          <p role="status" className={s.empty}>
            Chorak natijalari yuklanmoqda…
          </p>
        )
      )}
    </>
  );
}
