"use client";
import { useRef, useState } from "react";
import { api } from "@/lib/api";
import {
  Button,
  Modal,
  Notice,
  Loading,
  useLoad,
  s,
  date,
  post,
  message,
} from "./deputy-ui";
export function JournalCorrectionRequestButton() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button onClick={() => setOpen(true)}>Tuzatish ruxsati so‘rash</Button>
      {open && <RequestDialog close={() => setOpen(false)} />}
    </>
  );
}
function RequestDialog({ close }: { close: () => void }) {
  const key = useRef(crypto.randomUUID()),
    [lessonId, setLesson] = useState(""),
    [reason, setReason] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [sent, setSent] = useState(false),
    data = useLoad<{
      items: {
        id: string;
        date: string;
        ordinal: number;
        subjectName: string;
        scopeName: string;
      }[];
    }>("/journal/correction-requests/options");
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await api(
        "/journal/correction-requests",
        post({ requestKey: key.current, lessonId, reason }),
      );
      setSent(true);
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal title="Jurnalni tuzatish ruxsati" close={close} busy={busy}>
      {sent ? (
        <>
          <Notice tone="green">
            So‘rov O‘IBDO‘ning Tasdiqlash markaziga yuborildi.
          </Notice>
          <footer>
            <Button onClick={close}>Yopish</Button>
          </footer>
        </>
      ) : (
        <form onSubmit={submit}>
          {!data.data ? (
            <Loading error={data.error} />
          ) : (
            <label className={s.field}>
              Dars *
              <select
                required
                value={lessonId}
                onChange={(e) => setLesson(e.target.value)}
              >
                <option value="">Darsni tanlang</option>
                {data.data.items.map((l) => (
                  <option key={l.id} value={l.id}>
                    {date(l.date)} · {l.ordinal}-dars · {l.scopeName} ·{" "}
                    {l.subjectName}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label className={s.field}>
            Tuzatish sababi *
            <textarea
              required
              minLength={5}
              maxLength={300}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </label>
          <Notice>
            Tasdiqlansa, faqat tanlangan dars uchun vaqtli tuzatish ruxsati
            beriladi. Baholar avtomatik o‘zgartirilmaydi.
          </Notice>
          {error && (
            <p className={s.error} role="alert">
              {error}
            </p>
          )}
          <footer>
            <Button onClick={close} disabled={busy}>
              Bekor qilish
            </Button>
            <Button primary type="submit" disabled={busy || !lessonId}>
              So‘rov yuborish
            </Button>
          </footer>
        </form>
      )}
    </Modal>
  );
}
