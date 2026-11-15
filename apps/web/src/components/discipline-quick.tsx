"use client";
import { useState } from "react";
import { createPortal } from "react-dom";
import { api } from "@/lib/api";
import { DisciplineMeta } from "@/lib/discipline";
import { DisciplineGiveDialog } from "./discipline-dialogs";
import s from "./discipline.module.css";
export function DisciplineQuick({
  studentId,
  classId = "",
  lessonId = "",
  classCode = "",
  sourceId = "",
  date,
  compact = false,
}: {
  studentId: string;
  classId?: string;
  classCode?: string;
  lessonId?: string;
  sourceId?: string;
  date?: string;
  compact?: boolean;
}) {
  const [kind, setKind] = useState(""),
    [openedLesson, setOpenedLesson] = useState(lessonId),
    [meta, setMeta] = useState<DisciplineMeta | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  async function open(kind: string) {
    if (busy) return;
    setBusy(true);
    try {
      if (!openedLesson && sourceId && date) {
        const l = await api<{ id: string }>("/journal/lessons/open", {
          method: "POST",
          body: JSON.stringify({ sourceId, date }),
        });
        setOpenedLesson(l.id);
      }
      const d = await api<DisciplineMeta>("/discipline/meta");
      if (!d.access.canGive) throw Error("Ball berish vakolati yo‘q.");
      setMeta(d);
      setKind(kind);
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Ochilmadi.");
    } finally {
      setBusy(false);
    }
  }
  const chosen =
    meta?.classes.find((c) => c.id === classId || c.code === classCode)?.id ||
    meta?.pupils
      .find((p) => p.id === studentId)
      ?.enrollments.find(
        (e) =>
          e.startDate.slice(0, 10) <= (date || meta.today) &&
          e.endDate.slice(0, 10) > (date || meta.today),
      )?.classId ||
    "";
  return (
    <span className={s.root}>
      <span className={s.quick}>
        <button
          type="button"
          className={s.green}
          disabled={busy}
          onClick={() => open("REWARD")}
        >
          + Rag‘bat
        </button>
        <button
          type="button"
          className={s.red}
          disabled={busy}
          onClick={() => open("PENALTY")}
        >
          − Jarima
        </button>
      </span>
      {error && <small role="alert">{error}</small>}
      {kind &&
        meta &&
        createPortal(
          <div className={s.root}>
            <DisciplineGiveDialog
              compact={compact}
              kind={kind}
              meta={meta}
              initialStudent={studentId}
              initialClass={chosen}
              initialLesson={openedLesson}
              initialDate={date}
              close={() => setKind("")}
              saved={() => {
                setKind("");
                setError("Ball saqlandi.");
              }}
            />
          </div>,
          document.body,
        )}
    </span>
  );
}
