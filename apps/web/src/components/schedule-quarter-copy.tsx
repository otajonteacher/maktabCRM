"use client";
import { Input as UiInput, Select as UiSelect, Textarea as UiTextarea } from "./compact-ui";

import { FormEvent, useState } from "react";
import { Copy, CheckCheck, CalendarDays } from "lucide-react";
import { api } from "@/lib/api";
import { civilDate } from "@/lib/academic";
import { Quarter, QuarterPreview, dayNames, nameText } from "@/lib/schedule";
import { Button } from "./button";
import { Dialog } from "./student-controls";

export function QuarterCopyForm({
  target,
  terms,
  onClose,
  onSaved,
}: {
  target: Quarter;
  terms: Quarter[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const sources = terms
    .filter((t) => t.order < target.order)
    .sort((a, b) => b.order - a.order);
  const [sourceId, setSourceId] = useState(sources[0]?.id || "");
  const [date, setDate] = useState(sources[0]?.endDate.slice(0, 10) || "");
  const [visible, setVisible] = useState(50);
  const [preview, setPreview] = useState<QuarterPreview | null>(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const source = sources.find((t) => t.id === sourceId);
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    if (!preview) setVisible(50);
    const body = {
      sourceTermId: sourceId,
      targetTermId: target.id,
      sourceDate: date,
    };
    try {
      if (preview) {
        await api("/schedule/quarters/copy", {
          method: "POST",
          body: JSON.stringify({
            ...body,
            fingerprint: preview.fingerprint,
            reason,
          }),
        });
        onSaved();
      } else {
        setPreview(
          await api<QuarterPreview>("/schedule/quarters/preview", {
            method: "POST",
            body: JSON.stringify(body),
          }),
        );
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Nusxalash bajarilmadi.");
      // Always review fresh server data after a stale/conflicting confirmation.
      setPreview(null);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog
      className="schedule-dialog"
      title="Oldingi chorakdan nusxalash"
      onClose={onClose}
    >
      <form className="schedule-form" onSubmit={submit} aria-busy={busy}>
        <div className="schedule-copy-destination">
          <CalendarDays size={20} />
          <div>
            <strong>{target.name}</strong>
            <span>
              {civilDate(target.startDate)} — {civilDate(target.endDate)}
            </span>
          </div>
        </div>
        <p className="muted">
          Nusxa olinadigan sanada amal qilgan odatiy hafta yangi chorakka
          qo‘llanadi. Sinf, o‘qituvchi, xona va guruhlar qayta tekshiriladi.
          Barcha sinf va smenalarning darslari olinadi.
        </p>
        <div className="form-grid">
          <label>
            Manba chorak
            <UiSelect
              aria-label="Manba chorak"
              required
              disabled={busy || !!preview}
              value={sourceId}
              onChange={(e) => {
                setSourceId(e.target.value);
                setDate(
                  sources
                    .find((t) => t.id === e.target.value)
                    ?.endDate.slice(0, 10) || "",
                );
                setPreview(null);
              }}
            >
              {sources.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                  {t.status === "CLOSED" ? " · Yopilgan" : ""}
                </option>
              ))}
            </UiSelect>
          </label>
          <label>
            Nusxa olinadigan sana
            <UiInput
              aria-label="Nusxa olinadigan sana"
              type="date"
              required
              disabled={busy || !!preview}
              value={date}
              min={source?.startDate.slice(0, 10)}
              max={source?.endDate.slice(0, 10)}
              onChange={(e) => {
                setDate(e.target.value);
                setPreview(null);
              }}
            />
          </label>
        </div>
        {preview && (
          <>
            <p className="alert success" role="status">
              {preview.items.length} ta dars yozuvi tekshirildi. Amal qilish
              davri: {civilDate(preview.startDate)} —{" "}
              {civilDate(preview.endDate)}. Hali saqlanmagan.
            </p>
            <div
              className="schedule-copy-list"
              tabIndex={0}
              aria-label="Nusxalanadigan darslar"
            >
              {preview.items.slice(0, visible).map((x, i) => (
                <article key={x.sourceId + ":" + i}>
                  <div>
                    <strong>{x.subject.name}</strong>
                    <span>
                      {x.classes.map((c) => c.code).join(", ")}
                      {x.group ? " · " + x.group.name : ""}
                    </span>
                  </div>
                  <div>
                    <span>
                      {dayNames[x.weekday - 1]} · {x.ordinal}-dars
                    </span>
                    <small>
                      {nameText(x.teacher)} · {x.room.code}
                    </small>
                    <small>
                      {civilDate(x.startDate)} — {civilDate(x.endDate)}
                    </small>
                  </div>
                </article>
              ))}
            </div>
            {preview.items.length > 50 && (
              <div className="schedule-form-actions">
                <span className="muted">
                  {Math.min(visible, preview.items.length)} /{" "}
                  {preview.items.length} ta yozuv ko‘rsatilmoqda
                </span>
                <Button
                  type="button"
                  secondary
                  disabled={busy || visible >= preview.items.length}
                  onClick={() => setVisible((n) => n + 50)}
                >
                  Yana 50 tasini ko‘rish
                </Button>
              </div>
            )}
            <label>
              Nusxalash sababi
              <UiTextarea
                aria-label="Nusxalash sababi"
                required
                minLength={5}
                maxLength={300}
                disabled={busy}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
            </label>
            <p className="muted">
              Tasdiqlashda ro‘yxat qayta tekshiriladi. Bitta dars mos kelmasa,
              hech biri saqlanmaydi.
            </p>
          </>
        )}
        {error && (
          <p className="alert error" role="alert">
            {error}
          </p>
        )}
        <div className="schedule-form-actions">
          <Button
            type="button"
            secondary
            disabled={busy}
            onClick={preview ? () => setPreview(null) : onClose}
          >
            {preview ? "Qayta tanlash" : "Bekor qilish"}
          </Button>
          <Button disabled={busy || !sourceId || !date}>
            {preview ? <CheckCheck size={16} /> : <Copy size={16} />}{" "}
            {busy
              ? "Tekshirilmoqda…"
              : preview
                ? "Nusxalashni tasdiqlash"
                : "Oldindan ko‘rish"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
