"use client";
import { FormEvent, useRef, useState } from "react";
import { api } from "@/lib/api";
import { ParentDiscipline, parentPost } from "@/lib/parent-portal";
import {
  v,
  Modal,
  Button,
  Pills,
  Notice,
  names,
  shortDate,
} from "./parent-reference-ui";
export function ParentReasonDialog({
  childId,
  childName,
  today,
  onClose,
  onDone,
}: {
  childId: string;
  childName: string;
  today: string;
  onClose: () => void;
  onDone: () => void;
}) {
  const key = useRef(crypto.randomUUID()),
    created = useRef<string | null>(null),
    held = useRef(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [file, setFile] = useState<File | null>(null),
    [body, setBody] = useState({
      date: today,
      endDate: today,
      reason: "ILLNESS",
      note: "",
    });
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (held.current) return;
    held.current = true;
    setBusy(true);
    setError("");
    try {
      if (!created.current) {
        await api(
          "/student-excuses/preview",
          parentPost({
            studentId: childId,
            ...body,
            ordinals: [],
            notifyParents: true,
          }),
        );
        created.current = (
          await api<{ id: string }>(
            "/student-excuses/create",
            parentPost({
              studentId: childId,
              ...body,
              ordinals: [],
              notifyParents: true,
              requestKey: key.current,
            }),
          )
        ).id;
      }
      if (file) {
        const data = new FormData();
        data.set("file", file);
        await api("/student-excuses/" + created.current + "/document", {
          method: "POST",
          body: data,
        });
      }
      onDone();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Ariza yuborilmadi.");
    } finally {
      held.current = false;
      setBusy(false);
    }
  }
  return (
    <Modal
      title="Sabab bildirish"
      subtitle={childName + " · sinf rahbariga yuboriladi"}
      onClose={onClose}
      busy={busy}
    >
      <form className={v.form} onSubmit={submit}>
        <fieldset
          disabled={busy || !!created.current}
          style={{ border: 0, padding: 0, margin: 0, display: "grid", gap: 12 }}
        >
          <div className={v.two}>
            <label>
              Dan
              <input
                type="date"
                required
                value={body.date}
                onChange={(e) => setBody({ ...body, date: e.target.value })}
              />
            </label>
            <label>
              Gacha
              <input
                type="date"
                required
                min={body.date}
                value={body.endDate}
                onChange={(e) => setBody({ ...body, endDate: e.target.value })}
              />
            </label>
          </div>
          <div>
            <small>Sabab *</small>
            <Pills
              label="Sabab"
              items={["ILLNESS", "FAMILY", "OTHER"].map((id) => ({
                id,
                name: names[id],
              }))}
              value={body.reason}
              onChange={(reason) => setBody({ ...body, reason })}
            />
          </div>
        </fieldset>
        <label>
          Ma’lumotnoma <small>ixtiyoriy · PDF, JPG yoki PNG · 2 MB gacha</small>
          <div className={v.upload}>
            <input
              aria-label="Ma’lumotnoma fayli"
              type="file"
              accept="application/pdf,image/png,image/jpeg"
              disabled={busy}
              onChange={(e) => {
                const f = e.target.files?.[0] ?? null;
                if (f && f.size > 2097152) {
                  e.target.value = "";
                  setError("Fayl 2 MB dan oshmasin.");
                  setFile(null);
                } else {
                  setFile(f);
                  setError("");
                }
              }}
            />
          </div>
        </label>
        <label>
          Izoh
          <textarea
            maxLength={300}
            placeholder="Qo‘shimcha ma’lumot…"
            disabled={busy || !!created.current}
            value={body.note}
            onChange={(e) => setBody({ ...body, note: e.target.value })}
          />
        </label>
        <Notice>
          {created.current
            ? "Ariza yuborilgan. Hujjatni yuklashni qayta urinishingiz mumkin."
            : "Sinf rahbari tasdiqlasa, sababli deb belgilanadi. Natija kabinetingizda ko‘rinadi."}
        </Notice>
        {error && <Notice tone="red">{error}</Notice>}
        <footer>
          <Button disabled={busy} onClick={onClose}>
            Bekor qilish
          </Button>
          <Button type="submit" disabled={busy} primary>
            {busy ? "Yuborilmoqda…" : "Yuborish"}
          </Button>
        </footer>
      </form>
    </Modal>
  );
}
export function ParentAppealDialog({
  record,
  onClose,
  onDone,
}: {
  record: ParentDiscipline["records"][number];
  onClose: () => void;
  onDone: () => void;
}) {
  const [note, setNote] = useState(""),
    [file, setFile] = useState<File | null>(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    evidence = useRef<string | null>(null),
    held = useRef(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (held.current) return;
    held.current = true;
    setBusy(true);
    setError("");
    try {
      if (file && !evidence.current) {
        const data = new FormData();
        data.set("file", file);
        evidence.current = (
          await api<{ id: string }>(
            "/discipline/records/" + record.id + "/appeal/document",
            { method: "POST", body: data },
          )
        ).id;
      }
      await api(
        "/discipline/records/" + record.id + "/appeal",
        parentPost({
          version: record.version,
          reason: note,
          ...(evidence.current ? { evidenceId: evidence.current } : {}),
        }),
      );
      onDone();
    } catch (e) {
      setError(e instanceof Error ? e.message : "E’tiroz yuborilmadi.");
    } finally {
      held.current = false;
      setBusy(false);
    }
  }
  return (
    <Modal
      title="E’tiroz bildirish"
      subtitle="Zavuch ko‘rib chiqadi · 3 kun ichida"
      onClose={onClose}
      busy={busy}
    >
      <form className={v.form} onSubmit={submit}>
        <div className={v.card}>
          <div className={v.fact}>
            <strong>{record.criterionName}</strong>
            <strong data-tone="red">−{record.points}</strong>
          </div>
          <small>
            {shortDate(record.eventDate)} · {record.lesson?.subjectName ?? ""} ·{" "}
            {record.teacherName ?? ""}
          </small>
        </div>
        <label>
          Izoh *
          <textarea
            minLength={5}
            maxLength={500}
            required
            value={note}
            disabled={busy}
            onChange={(e) => setNote(e.target.value)}
          />
        </label>
        <label>
          Hujjat <small>ixtiyoriy · PDF, JPG yoki PNG · 2 MB gacha</small>
          <div className={v.upload}>
            <input
              aria-label="E’tiroz hujjati"
              type="file"
              accept="application/pdf,image/png,image/jpeg"
              disabled={busy}
              onChange={(e) => {
                const f = e.target.files?.[0] ?? null;
                evidence.current = null;
                if (f && f.size > 2097152) {
                  e.target.value = "";
                  setFile(null);
                  setError("Fayl 2 MB dan oshmasin.");
                } else {
                  setFile(f);
                  setError("");
                }
              }}
            />
          </div>
        </label>
        <Notice>
          E’tiroz 3 kun ichida bildiriladi. Qaror sizga kabinetda ko‘rinadi.
        </Notice>
        {error && <Notice tone="red">{error}</Notice>}
        <footer>
          <Button disabled={busy} onClick={onClose}>
            Bekor qilish
          </Button>
          <Button type="submit" primary disabled={busy}>
            {busy ? "Yuborilmoqda…" : "E’tirozni yuborish"}
          </Button>
        </footer>
      </form>
    </Modal>
  );
}
