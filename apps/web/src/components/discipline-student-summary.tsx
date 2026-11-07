"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { api } from "@/lib/api";
import {
  DisciplineMeta,
  DisciplinePage,
  disciplineStatus,
} from "@/lib/discipline";
import s from "./discipline.module.css";
export function DisciplineStudentSummary({ studentId }: { studentId: string }) {
  const [term, setTerm] = useState(""),
    [meta, setMeta] = useState<DisciplineMeta | null>(null),
    [data, setData] = useState<DisciplinePage | null>(null),
    [error, setError] = useState("");
  useEffect(() => {
    const c = new AbortController();
    api<DisciplineMeta>("/discipline/meta", { signal: c.signal })
      .then((d) => {
        setMeta(d);
        setTerm(d.termId);
      })
      .catch((e) => {
        if (!c.signal.aborted) setError(e.message);
      });
    return () => c.abort();
  }, []);
  useEffect(() => {
    if (!term) return;
    const c = new AbortController();
    setData(null);
    api<DisciplinePage>(
      "/discipline/records?" +
        new URLSearchParams({ termId: term, studentId, kind: "ALL" }),
      { signal: c.signal },
    )
      .then(setData)
      .catch((e) => {
        if (!c.signal.aborted) setError(e.message);
      });
    return () => c.abort();
  }, [term, studentId]);
  return (
    <div className={s.root}>
      <div className={s.titleRow}>
        <h2>Intizom ballari</h2>
        <select
          aria-label="Intizom choragi"
          value={term}
          onChange={(e) => setTerm(e.target.value)}
        >
          {meta?.terms.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name} · {t.yearName}
            </option>
          ))}
        </select>
      </div>
      {error && <p className={s.notice + " " + s.error}>{error}</p>}
      {data && (
        <>
          <div className={s.stats}>
            {[
              ["Rag‘bat", "+" + data.summary.reward],
              ["Jarima", "−" + data.summary.penalty],
              ["Chorak balansi", data.summary.net],
              ["Yillik jami", data.summary.annual],
            ].map(([name, value]) => (
              <div className={s.card + " " + s.stat} key={name}>
                <small>{name}</small>
                <strong>{value}</strong>
              </div>
            ))}
          </div>
          <div className={s.history}>
            {data.items.map((row) => (
              <div className={s.historyRow} key={row.id}>
                <span className={s.pointIcon} data-kind={row.kind}>
                  {row.kind === "REWARD" ? "+" : "−"}
                  {row.points}
                </span>
                <div>
                  <strong>{row.criterionName}</strong>
                  <p>{row.note}</p>
                  <small>
                    {row.eventDate.slice(0, 10)} ·{" "}
                    {disciplineStatus[row.status]}
                  </small>
                </div>
              </div>
            ))}
          </div>
          {!data.items.length && (
            <p className={s.empty}>Bu chorakda yozuv yo‘q.</p>
          )}
          <Link
            className={s.button}
            href={
              "/dashboard/points/penalties?studentId=" +
              studentId +
              "&termId=" +
              term
            }
          >
            Barcha intizom yozuvlari →
          </Link>
        </>
      )}
    </div>
  );
}
