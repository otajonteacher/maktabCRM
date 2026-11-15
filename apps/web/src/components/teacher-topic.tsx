"use client";
import { FormEvent, useEffect, useState } from "react";
import { api } from "@/lib/api";
import type { JournalDetail } from "@/lib/journal";
import { teacherDate, teacherPost } from "@/lib/teacher";
import { Dialog } from "./student-controls";
import s from "./teacher.module.css";
export function TeacherTopic({
  id,
  close,
  saved,
}: {
  id: string;
  close: () => void;
  saved: () => void;
}) {
  const [data, setData] = useState<JournalDetail | null>(null),
    [topic, setTopic] = useState(""),
    [homework, setHomework] = useState(""),
    [reason, setReason] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const dirty =
    !!data &&
    (topic !== data.lesson.topic || homework !== (data.lesson.homework || ""));
  useEffect(() => {
    const c = new AbortController();
    api<JournalDetail>("/journal/lessons/" + id, { signal: c.signal })
      .then((d) => {
        if (c.signal.aborted) return;
        setData(d);
        setTopic(d.lesson.topic);
        setHomework(d.lesson.homework || "");
      })
      .catch((e) => {
        if (!c.signal.aborted) setError(e.message);
      });
    return () => c.abort();
  }, [id]);
  useEffect(() => {
    if (!dirty) return;
    const leave = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", leave);
    return () => window.removeEventListener("beforeunload", leave);
  }, [dirty]);
  function leave() {
    if (
      !busy &&
      (!dirty ||
        window.confirm(
          "Saqlanmagan mavzu va uy vazifasi bor. O‘zgarishlarni bekor qilasizmi?",
        ))
    )
      close();
  }
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!data || busy) return;
    setBusy(true);
    setError("");
    try {
      await api(
        "/journal/lessons/" + id + "/save",
        teacherPost({
          version: data.lesson.version,
          assessmentId: data.assessments[0]?.id,
          topic,
          homework,
          privateNote: data.lesson.privateNote,
          marks: [],
          attendance: [],
          ...(reason.trim() ? { reason: reason.trim() } : {}),
        }),
      );
      saved();
      close();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Mavzu saqlanmadi.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog title="Mavzu va uy vazifasi" className={s.dialog} onClose={leave}>
      {data ? (
        <form aria-busy={busy} onSubmit={submit}>
          <p className={s.small}>
            {teacherDate(data.lesson.date)} · {data.lesson.ordinal}-dars ·{" "}
            {data.lesson.scopeName} · {data.lesson.subjectName}
          </p>
          {!data.editable && (
            <p className={s.notice}>
              {data.lockMessage || "Bu darsni tahrirlash yopiq."}
            </p>
          )}
          <label>
            Dars mavzusi *
            <input
              aria-label="Dars mavzusi"
              required
              maxLength={500}
              value={topic}
              disabled={!data.editable || busy}
              onChange={(e) => setTopic(e.target.value)}
              placeholder="Dars mavzusini yozing"
            />
          </label>
          <label>
            Uy vazifasi
            <textarea
              aria-label="Uy vazifasi"
              maxLength={1000}
              rows={3}
              value={homework}
              disabled={!data.editable || busy}
              onChange={(e) => setHomework(e.target.value)}
              placeholder="Uyga berilgan topshiriq"
            />
          </label>
          <details>
            <summary className={s.small}>
              Tuzatish sababi · zarur bo‘lsa
            </summary>
            <label>
              Sabab
              <textarea
                aria-label="Sabab"
                minLength={5}
                maxLength={300}
                rows={2}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                disabled={busy}
              />
            </label>
          </details>
          {error && (
            <p className={s.error} role="alert">
              {error}
            </p>
          )}
          <footer className={s.actions}>
            <button
              className={s.secondary}
              type="button"
              disabled={busy}
              onClick={leave}
            >
              Bekor qilish
            </button>
            <button
              className={s.primary}
              disabled={busy || !dirty || !data.editable}
            >
              Saqlash
            </button>
          </footer>
        </form>
      ) : error ? (
        <p className={s.error} role="alert">
          {error}
        </p>
      ) : (
        <p className={s.empty}>Dars yuklanmoqda…</p>
      )}
    </Dialog>
  );
}
