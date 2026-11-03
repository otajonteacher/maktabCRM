"use client";
import { Button as UiButton, Input as UiInput, Select as UiSelect, Textarea as UiTextarea } from "./compact-ui";

import { NumberInput } from './number-input';
import { FormEvent, useEffect, useState } from "react";
import { Plus, Trash2, Clock3, ArrowRight } from "lucide-react";
import { api } from "@/lib/api";
import { AcademicRecord, civilDate, shiftNames } from "@/lib/academic";
import {
  Bell,
  Quarter,
  Choices,
  Lesson,
  dayNames,
  minuteText,
  parseMinute,
  lastDate,
  nameText,
  modes,
  changeBellTime,
  copyBellDay,
  bellDaysDiffer,
  occupiedBellClasses,
} from "@/lib/schedule";
import { today } from "@/lib/students";
import { Button } from "./button";
import { Dialog } from "./student-controls";

type DraftSlot = {
  weekday: number;
  ordinal: number;
  startMinute: number;
  endMinute: number;
};
const defaultSlots = (
  days: number,
  count: number,
  start: number,
  duration: number,
  gap: number,
) =>
  Array.from({ length: days }, (_, d) =>
    Array.from({ length: count }, (_, i) => ({
      weekday: d + 1,
      ordinal: i + 1,
      startMinute: start + i * (duration + gap),
      endMinute: start + i * (duration + gap) + duration,
    })),
  ).flat();
export function BellForm({
  year,
  classes,
  row,
  initialShift,
  initialAllClasses,
  initialName,
  profiles = [],
  onClose,
  onSaved,
}: {
  year: AcademicRecord;
  classes: AcademicRecord[];
  row?: Bell;
  initialShift?: string;
  initialAllClasses?: boolean;
  initialName?: string;
  profiles?: Bell[];
  onClose: () => void;
  onSaved: (bell: Bell) => void;
}) {
  const [name, setName] = useState(
      row?.name || initialName || "Asosiy dars vaqtlari",
    ),
    [shift, setShift] = useState(row?.shift || initialShift || "MORNING"),
    [days, setDays] = useState(row?.weekDays || 5),
    [start, setStart] = useState(
      [today(), year.startDate!.slice(0, 10), row?.startDate.slice(0, 10) || ""]
        .sort()
        .at(-1)!,
    ),
    [end, setEnd] = useState(
      row ? lastDate(row.endDate) : year.endDate!.slice(0, 10),
    );
  const [allClasses, setAllClasses] = useState(
      row ? row.allClasses : initialAllClasses !== false,
    ),
    [classIds, setClassIds] = useState(
      row?.classes?.map((c) => c.classId) || [],
    );
  const firstDay = row?.slots
    .filter((s) => s.weekday === 1)
    .sort((a, b) => a.ordinal - b.ordinal);
  const [count, setCount] = useState(firstDay?.length || 6),
    [first, setFirst] = useState(minuteText(firstDay?.[0]?.startMinute ?? 510)),
    [duration, setDuration] = useState(
      firstDay?.[0] ? firstDay[0].endMinute - firstDay[0].startMinute : 45,
    ),
    [gap, setGap] = useState(
      firstDay?.[1] ? firstDay[1].startMinute - firstDay[0].endMinute : 10,
    ),
    [slots, setSlots] = useState<DraftSlot[]>(
      row?.slots.map(({ weekday, ordinal, startMinute, endMinute }) => ({
        weekday,
        ordinal,
        startMinute,
        endMinute,
      })) || defaultSlots(5, 6, 510, 45, 10),
    ),
    [day, setDay] = useState(1),
    [reason, setReason] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const [linkedDays, setLinkedDays] = useState(false);
  const [confirmLink, setConfirmLink] = useState(false);
  const shiftClasses = classes.filter(
    (c) => c.shift === shift && c.active !== false,
  );
  const occupied = occupiedBellClasses(profiles, shift, start, end, row?.id);
  const availableClasses = shiftClasses.filter((c) => !occupied.has(c.id));
  useEffect(() => {
    setClassIds((previous) => {
      const next = previous.filter((id) =>
        availableClasses.some((c) => c.id === id),
      );
      return next.length === previous.length ? previous : next;
    });
  }, [profiles, shift, start, end, row?.id, classes]);
  function updateSlots(next: DraftSlot[]) {
    setSlots(linkedDays ? copyBellDay(next, day, days) : next);
  }
  function linkDays() {
    setSlots(copyBellDay(slots, day, days));
    setLinkedDays(true);
    setConfirmLink(false);
  }
  function changeDays(value: number) {
    setDays(value);
    setDay(1);
    setSlots((previous) =>
      value === 6
        ? [
            ...previous,
            ...(previous.some((s) => s.weekday === 6)
              ? []
              : previous
                  .filter((s) => s.weekday === 1)
                  .map((s) => ({ ...s, weekday: 6 }))),
          ]
        : previous.filter((s) => s.weekday <= 5),
    );
  }
  function patch(
    ordinal: number,
    key: "startMinute" | "endMinute" | "break",
    value: string,
  ) {
    try {
      updateSlots(
        changeBellTime(
          slots,
          day,
          ordinal,
          key,
          key === "break"
            ? value === ""
              ? NaN
              : Number(value)
            : value === ""
              ? NaN
              : parseMinute(value),
        ),
      );
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Vaqt noto‘g‘ri.");
    }
  }
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const bell = await api<Bell>(
        "/schedule/times" + (row ? "/" + row.id + "/revise" : ""),
        {
          method: "POST",
          body: JSON.stringify({
            academicYearId: year.id,
            name,
            shift,
            weekDays: days,
            startDate: start,
            endDate: end,
            slots,
            classIds: allClasses ? [] : classIds,
            ...(row ? { version: row.version, reason } : {}),
          }),
        },
      );
      onSaved(bell);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Saqlash bajarilmadi.");
      setBusy(false);
    }
  }
  return (
    <Dialog
      className="schedule-dialog"
      title={
        row
          ? "Vaqt tartibini yangi davrdan o‘zgartirish"
          : "Dars vaqtlarini sozlash"
      }
      onClose={onClose}
    >
      <form className="schedule-form" onSubmit={submit} aria-busy={busy}>
        <p className="muted">
          {row
            ? "Oldingi tarix saqlanadi. Kelgusi darslar shu kun va tartib raqamidagi yangi vaqtlarga ko‘chadi. To‘qnashuv bo‘lsa, barcha o‘zgarish bekor qilinadi."
            : "Avval hafta va vaqtlarni belgilang. Bo‘sh vaqtlarning hammasiga dars qo‘yish shart emas."}
        </p>
        <div className="form-grid">
          <label>
            Tartib nomi
            <UiInput
              required
              maxLength={100}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          <label>
            Dars smenasi
            <UiSelect
              disabled={!!row}
              aria-label="Smena"
              value={shift}
              onChange={(e) => {
                setShift(e.target.value);
                setClassIds([]);
              }}
            >
              {Object.entries(shiftNames).map(([v, t]) => (
                <option key={v} value={v}>
                  {t}
                </option>
              ))}
            </UiSelect>
          </label>
          <label>
            O‘qish haftasi
            <UiSelect
              value={days}
              aria-label="O‘qish haftasi"
              onChange={(e) => changeDays(Number(e.target.value))}
            >
              <option value={5}>5 kunlik</option>
              <option value={6}>6 kunlik</option>
            </UiSelect>
          </label>
          <label>
            Boshlanish sanasi
            <UiInput
              type="date"
              required
              min={
                today() > year.startDate!.slice(0, 10)
                  ? today()
                  : year.startDate!.slice(0, 10)
              }
              max={year.endDate!.slice(0, 10)}
              value={start}
              onChange={(e) => setStart(e.target.value)}
            />
          </label>
          <label>
            Tugash sanasi (shu kun ham kiradi)
            <UiInput
              type="date"
              required
              min={start}
              max={year.endDate!.slice(0, 10)}
              value={end}
              onChange={(e) => setEnd(e.target.value)}
            />
          </label>
        </div>
        <fieldset className="schedule-profile-scope" disabled={busy}>
          <legend>Vaqt tartibi qaysi sinflarga tegishli?</legend>
          <label className="schedule-scope-choice">
            <UiInput
              type="checkbox"
              checked={allClasses}
              onChange={(e) => setAllClasses(e.target.checked)}
            />
            Smenadagi barcha sinflar uchun asosiy tartib
          </label>
          <p className="muted">
            2-navbat tanaffus/ovqatlanish uchun dars smenasini o‘zgartirmang.
            Shu smenadagi qolgan sinflarni tanlang. Alohida tartibi yo‘q sinflar
            asosiy tartibdan foydalanadi.
          </p>
          {!allClasses && (
            <>
              <p className="schedule-available-count">
                Tanlash mumkin: {availableClasses.length} ta sinf
              </p>
              <div className="schedule-class-choices">
                {availableClasses.map((c) => (
                  <label key={c.id}>
                    <UiInput
                      type="checkbox"
                      checked={classIds.includes(c.id)}
                      onChange={(e) =>
                        setClassIds((p) =>
                          e.target.checked
                            ? [...p, c.id]
                            : p.filter((id) => id !== c.id),
                        )
                      }
                    />
                    {c.code}
                  </label>
                ))}
              </div>
              {!!occupied.size && (
                <p className="muted">
                  Boshqa navbatga biriktirilgan:{" "}
                  {shiftClasses
                    .filter((c) => occupied.has(c.id))
                    .map((c) => c.code)
                    .join(", ")}
                  . Ularni almashtirish uchun o‘sha tartibni yangi davrdan
                  tahrirlang.
                </p>
              )}
              {!shiftClasses.length && (
                <p role="status" className="muted">
                  Bu dars smenasiga sinf biriktirilmagan. Tanaffusning 2-navbati
                  uchun sinflaringizning amaldagi dars smenasini tanlang.
                </p>
              )}
              {!!shiftClasses.length && !availableClasses.length && (
                <p role="status" className="muted">
                  Barcha sinflar shu davrda boshqa navbatga biriktirilgan. Avval
                  o‘sha tartibdagi sinflarni kamaytiring yoki boshqa davr
                  tanlang.
                </p>
              )}
            </>
          )}
          {!allClasses && !!availableClasses.length && !classIds.length && (
            <p role="status" className="muted">
              Kamida bitta sinfni tanlang.
            </p>
          )}
        </fieldset>
        <section className="schedule-generator">
          <strong>
            <Clock3 size={17} /> Vaqtlarni tez tayyorlash
          </strong>
          <div className="schedule-generator-fields">
            <label>
              Darslar soni
              <NumberInput
                min={1}
                max={30}
                value={count}
                onChange={(e) => setCount(Number(e.target.value))}
              />
            </label>
            <label>
              Birinchi dars
              <UiInput
                type="time"
                value={first}
                onChange={(e) => setFirst(e.target.value)}
              />
            </label>
            <label>
              Dars (daqiqa)
              <NumberInput
                min={1}
                max={180}
                value={duration}
                onChange={(e) => setDuration(Number(e.target.value))}
              />
            </label>
            <label>
              Tanaffus (daqiqa)
              <NumberInput
                min={0}
                max={120}
                value={gap}
                onChange={(e) => setGap(Number(e.target.value))}
              />
            </label>
          </div>
          <Button
            secondary
            type="button"
            disabled={
              busy ||
              count < 1 ||
              count > 30 ||
              duration < 1 ||
              gap < 0 ||
              parseMinute(first) + (count - 1) * (duration + gap) + duration >
                1439
            }
            onClick={() =>
              setSlots(
                defaultSlots(days, count, parseMinute(first), duration, gap),
              )
            }
          >
            Boshlang‘ich vaqtlarni tayyorlash
            <ArrowRight size={15} />
          </Button>
        </section>
        <div className="schedule-day-tabs">
          {dayNames.slice(0, days).map((d, i) => (
            <UiButton
              type="button"
              key={d}
              aria-pressed={day === i + 1}
              className={day === i + 1 ? "active" : ""}
              onClick={() => setDay(i + 1)}
            >
              {d}
            </UiButton>
          ))}
        </div>
        <p className="muted">
          Boshlanish, tugash yoki tanaffusni qo‘lda tahrirlang. Shu kundagi
          keyingi darslar davomiyligini saqlagan holda avtomatik suriladi.
        </p>
        <div className="schedule-slot-editor schedule-slot-breaks">
          <div className="schedule-slot-labels">
            <strong>Dars</strong>
            <span>Boshlanish</span>
            <span>Tugash</span>
            <span>Tanaffus · daqiqa</span>
            <span />
          </div>
          {slots
            .filter((s) => s.weekday === day)
            .map((s) => (
              <div key={s.ordinal}>
                <strong>{s.ordinal}-dars</strong>
                <label>
                  <span className="sr-only">
                    {dayNames[day - 1]} {s.ordinal}-dars boshlanishi
                  </span>
                  <UiInput
                    type="time"
                    required
                    value={minuteText(s.startMinute)}
                    onChange={(e) =>
                      patch(s.ordinal, "startMinute", e.target.value)
                    }
                  />
                </label>
                <label>
                  <span className="sr-only">
                    {dayNames[day - 1]} {s.ordinal}-dars tugashi
                  </span>
                  <UiInput
                    type="time"
                    required
                    value={minuteText(s.endMinute)}
                    onChange={(e) =>
                      patch(s.ordinal, "endMinute", e.target.value)
                    }
                  />
                </label>
                <label>
                  <span className="sr-only">
                    {dayNames[day - 1]} {s.ordinal}-darsdan keyingi tanaffus
                  </span>
                  {slots.some(
                    (x) => x.weekday === day && x.ordinal === s.ordinal + 1,
                  ) ? (
                    <UiInput
                      type="number"
                      min={0}
                      max={1439}
                      value={
                        slots.find(
                          (x) =>
                            x.weekday === day && x.ordinal === s.ordinal + 1,
                        )!.startMinute - s.endMinute
                      }
                      onChange={(e) =>
                        patch(s.ordinal, "break", e.target.value)
                      }
                    />
                  ) : (
                    <span className="schedule-last-break">—</span>
                  )}
                </label>
                <UiButton
                  type="button"
                  className="schedule-icon"
                  aria-label={s.ordinal + "-dars vaqtini olib tashlash"}
                  disabled={
                    busy || slots.filter((x) => x.weekday === day).length === 1
                  }
                  onClick={() =>
                    updateSlots(
                      slots
                        .filter((x) => x !== s)
                        .map((x) => ({
                          ...x,
                          ordinal:
                            x.weekday === day
                              ? slots
                                  .filter((y) => y.weekday === day && y !== s)
                                  .indexOf(x) + 1
                              : x.ordinal,
                        })),
                    )
                  }
                >
                  <Trash2 size={16} />
                </UiButton>
              </div>
            ))}
        </div>
        <Button
          secondary
          type="button"
          disabled={
            busy ||
            slots.filter((s) => s.weekday === day).length >= 30 ||
            Math.max(
              ...slots.filter((s) => s.weekday === day).map((s) => s.endMinute),
            ) +
              55 >
              1440
          }
          onClick={() => {
            const current = slots.filter((s) => s.weekday === day);
            const end = Math.max(...current.map((s) => s.endMinute));
            updateSlots([
              ...slots,
              {
                weekday: day,
                ordinal: current.length + 1,
                startMinute: end + 10,
                endMinute: end + 55,
              },
            ]);
          }}
        >
          <Plus size={16} />
          Shu kunga vaqt qo‘shish
        </Button>
        <section className="schedule-day-link">
          <label
            className={
              linkedDays
                ? "schedule-scope-choice selected"
                : "schedule-scope-choice"
            }
          >
            <UiInput
              type="checkbox"
              checked={linkedDays}
              disabled={busy}
              onChange={(e) => {
                if (!e.target.checked) {
                  setLinkedDays(false);
                  setConfirmLink(false);
                } else if (bellDaysDiffer(slots, day, days))
                  setConfirmLink(true);
                else linkDays();
              }}
            />
            Barcha o‘qish kunlari uchun bir xil vaqtlar
          </label>
          <p className="muted">
            {linkedDays
              ? "Belgi yoqilgan: vaqt, tanaffus va darslar soni barcha o‘qish kunlarida birga o‘zgaradi."
              : "Belgi o‘chirilgan: har bir kunni alohida tahrirlashingiz mumkin."}
          </p>
          {confirmLink && (
            <div role="status" className="schedule-link-confirm">
              <p>
                Boshqa kunlarning vaqtlari farq qiladi. Ularni{" "}
                {dayNames[day - 1]} vaqtlariga almashtirasizmi?
              </p>
              <div className="schedule-form-actions">
                <Button
                  type="button"
                  secondary
                  onClick={() => setConfirmLink(false)}
                >
                  Ortga
                </Button>
                <Button type="button" onClick={linkDays}>
                  Almashtirish
                </Button>
              </div>
            </div>
          )}
        </section>
        {row && (
          <label>
            O‘zgartirish sababi
            <UiTextarea
              placeholder="Masalan: dars vaqti o‘zgargani sababli"
              required
              minLength={5}
              maxLength={300}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </label>
        )}
        {error && (
          <p className="alert error" role="alert">
            {error}
          </p>
        )}
        <div className="schedule-form-actions">
          <Button secondary type="button" disabled={busy} onClick={onClose}>
            Bekor qilish
          </Button>
          <Button disabled={busy || (!allClasses && !classIds.length)}>
            {busy ? "Saqlanmoqda…" : "Saqlash"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
export function RemoveBellForm({
  row,
  onClose,
  onSaved,
}: {
  row: Bell;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await api("/schedule/times/" + row.id + "/remove", {
        method: "POST",
        body: JSON.stringify({ version: row.version, reason }),
      });
      onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Amal bajarilmadi.");
      setBusy(false);
    }
  }
  return (
    <Dialog
      className="schedule-dialog"
      title="Vaqt tartibini olib tashlash"
      onClose={onClose}
    >
      <form className="schedule-form" onSubmit={submit} aria-busy={busy}>
        <strong>{row.name}</strong>
        <p className="muted">
          Karta ro‘yxatdan olinadi va uning kelgusi davri yakunlanadi. Avvalgi
          darslar, vaqtlar va audit tarixi saqlanadi. Kelgusi darslar bog‘langan
          bo‘lsa, avval ularni yangi tartibga o‘tkazing yoki yakunlang.
        </p>
        <label>
          Sabab
          <UiTextarea
            required
            minLength={5}
            maxLength={300}
            placeholder="Masalan: ortiqcha vaqt tartibi yaratilgan"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
        </label>
        {error && (
          <p className="notice error" role="alert">
            {error}
          </p>
        )}
        <div className="schedule-form-actions">
          <Button secondary type="button" onClick={onClose} disabled={busy}>
            Bekor qilish
          </Button>
          <Button disabled={busy || reason.trim().length < 5}>
            <Trash2 size={16} />
            Olib tashlashni tasdiqlash
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
export function LessonForm({
  bell,
  term,
  slotId,
  initialDate,
  row,
  onClose,
  onSaved,
}: {
  bell: Bell;
  term: Quarter;
  slotId?: string;
  initialDate?: string;
  row?: Lesson;
  onClose: () => void;
  onSaved: () => void;
}) {
  const minimumStart = [
    today(),
    bell.startDate.slice(0, 10),
    term.startDate.slice(0, 10),
    row?.startDate.slice(0, 10) || "",
  ]
    .sort()
    .at(-1)!;
  const maximumEnd = [
    lastDate(bell.endDate),
    term.endDate.slice(0, 10),
  ].sort()[0];
  const initialStart = [minimumStart, initialDate || ""].sort().at(-1)!;
  const [slot, setSlot] = useState(
      slotId || row?.slot.id || bell.slots[0]?.id || "",
    ),
    [start, setStart] = useState(initialStart),
    [end, setEnd] = useState(
      [row ? lastDate(row.endDate) : maximumEnd, maximumEnd].sort()[0],
    ),
    [source, setSource] = useState(
      row ? (row.planId ? "P:" + row.planId : "G:" + row.groupId) : "",
    ),
    [room, setRoom] = useState(row?.room.id || ""),
    [reason, setReason] = useState(""),
    [choices, setChoices] = useState<Choices | null>(null),
    [busy, setBusy] = useState(false),
    [loading, setLoading] = useState(true),
    [error, setError] = useState("");
  useEffect(() => {
    const c = new AbortController();
    setLoading(true);
    setChoices(null);
    setError("");
    api<Choices>(
      "/schedule/choices?" +
        new URLSearchParams({
          scheduleId: bell.id,
          termId: term.id,
          startDate: start,
          endDate: end,
        }),
      { signal: c.signal },
    )
      .then((x) => {
        if (!c.signal.aborted) setChoices(x);
      })
      .catch((e) => {
        if (!c.signal.aborted) setError(e.message);
      })
      .finally(() => {
        if (!c.signal.aborted) setLoading(false);
      });
    return () => c.abort();
  }, [bell.id, term.id, start, end]);
  const person = source.startsWith("P:")
    ? choices?.plans.find((p) => p.id === source.slice(2))?.teacher
    : choices?.groups.find((g) => g.id === source.slice(2))?.teachers[0]
        ?.teacher;
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy || loading) return;
    setBusy(true);
    setError("");
    try {
      await api("/schedule/lessons" + (row ? "/" + row.id + "/revise" : ""), {
        method: "POST",
        body: JSON.stringify({
          slotId: slot,
          termId: term.id,
          startDate: start,
          endDate: end,
          ...(source.startsWith("P:")
            ? { planId: source.slice(2) }
            : { groupId: source.slice(2) }),
          roomId: room,
          ...(row ? { version: row.version, reason } : {}),
        }),
      });
      onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Saqlash bajarilmadi.");
      setBusy(false);
    }
  }
  return (
    <Dialog
      className="schedule-dialog"
      title={row ? "Darsni yangi davrdan tahrirlash" : "Dars qo‘shish"}
      onClose={onClose}
    >
      <form className="schedule-form" onSubmit={submit} aria-busy={busy}>
        <p className="muted">
          {term.name} · {bell.name} · {shiftNames[bell.shift]} · Chorak davomida
          har hafta tanlangan kunda takrorlanadi.
        </p>
        <div className="form-grid">
          <label>
            Boshlanish sanasi
            <UiInput
              type="date"
              required
              min={minimumStart}
              max={maximumEnd}
              value={start}
              onChange={(e) => setStart(e.target.value)}
            />
          </label>
          <label>
            Tugash sanasi (shu kun ham kiradi)
            <UiInput
              type="date"
              required
              min={start}
              max={maximumEnd}
              value={end}
              onChange={(e) => setEnd(e.target.value)}
            />
          </label>
          <label>
            Kun va dars
            <UiSelect
              required
              value={slot}
              aria-label="Kun va dars"
              onChange={(e) => setSlot(e.target.value)}
            >
              {bell.slots.map((s) => (
                <option key={s.id} value={s.id}>
                  {dayNames[s.weekday - 1]} · {s.ordinal}-dars ·{" "}
                  {minuteText(s.startMinute)}–{minuteText(s.endMinute)}
                </option>
              ))}
            </UiSelect>
          </label>
          <label>
            Fan rejasi yoki guruh
            <UiSelect
              required
              disabled={loading}
              value={source}
              aria-label="Fan rejasi yoki guruh"
              onChange={(e) => setSource(e.target.value)}
            >
              <option value="">
                {loading ? "Tekshirilmoqda…" : "Tanlang"}
              </option>
              <optgroup label="Butun sinf">
                {choices?.plans.map((p) => (
                  <option key={p.id} value={"P:" + p.id}>
                    {p.schoolClass.code} · {p.subject.name}
                  </option>
                ))}
              </optgroup>
              <optgroup label="Sinf va daraja guruhlari">
                {choices?.groups.map((g) => (
                  <option key={g.id} value={"G:" + g.id}>
                    {g.scheme.subject.name} · {g.name} · {modes[g.scheme.mode]}
                  </option>
                ))}
              </optgroup>
            </UiSelect>
          </label>
          <label>
            Xona
            <UiSelect
              required
              disabled={loading}
              value={room}
              aria-label="Xona"
              onChange={(e) => setRoom(e.target.value)}
            >
              <option value="">Xonani tanlang</option>
              {choices?.rooms.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.code} · {r.name}
                </option>
              ))}
            </UiSelect>
          </label>
          <div className="schedule-teacher">
            <span>Biriktirilgan o‘qituvchi</span>
            <strong>
              {person ? nameText(person) : "Fan rejasi yoki guruhni tanlang"}
            </strong>
          </div>
        </div>
        {!loading &&
          choices &&
          !choices.plans.length &&
          !choices.groups.length && (
            <p className="alert">
              Bu davr va smena uchun mos fan rejasi/guruh yo‘q. Avval fan
              rejasini va o‘qituvchini tayyorlang.
            </p>
          )}
        {row && (
          <label>
            O‘zgartirish sababi
            <UiTextarea
              placeholder="Masalan: dars vaqti o‘zgargani sababli"
              required
              minLength={5}
              maxLength={300}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </label>
        )}
        {error && (
          <p className="alert error" role="alert">
            {error}
          </p>
        )}
        <div className="schedule-form-actions">
          <Button secondary type="button" disabled={busy} onClick={onClose}>
            Bekor qilish
          </Button>
          <Button disabled={busy || loading || !person || !source || !room}>
            {busy ? "Saqlanmoqda…" : "Saqlash"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
export function EndLessonForm({
  row,
  onClose,
  onSaved,
}: {
  row: Lesson;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [date, setDate] = useState(
      [today(), row.startDate.slice(0, 10)].sort().at(-1)!,
    ),
    [reason, setReason] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    try {
      await api("/schedule/lessons/" + row.id + "/end", {
        method: "POST",
        body: JSON.stringify({ date, version: row.version, reason }),
      });
      onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Amal bajarilmadi.");
      setBusy(false);
    }
  }
  return (
    <Dialog
      className="schedule-dialog"
      title="Darsni bekor qilish / yakunlash"
      onClose={onClose}
    >
      <form className="schedule-form" onSubmit={submit} aria-busy={busy}>
        <p>
          {row.subject.name} ·{" "}
          {row.group?.name || row.classes.map((c) => c.code).join(", ")}
        </p>
        <p className="muted">
          Tanlangan sanadan boshlab shu haftalik dars yakunlanadi. Oldingi
          darslar tarixi saqlanadi.
        </p>
        <label>
          Amal sanasi
          <UiInput
            type="date"
            required
            min={[today(), row.startDate.slice(0, 10)].sort().at(-1)}
            max={lastDate(row.endDate)}
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
        </label>
        <label>
          Sabab
          <UiTextarea
            placeholder="Masalan: dars vaqti o‘zgargani sababli"
            required
            minLength={5}
            maxLength={300}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
        </label>
        {error && (
          <p role="alert" className="alert error">
            {error}
          </p>
        )}
        <div className="schedule-form-actions">
          <Button secondary type="button" disabled={busy} onClick={onClose}>
            Orqaga
          </Button>
          <Button disabled={busy}>Yakunlashni tasdiqlash</Button>
        </div>
      </form>
    </Dialog>
  );
}
