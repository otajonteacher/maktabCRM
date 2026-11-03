"use client";
import { Input as UiInput, Select as UiSelect } from "./compact-ui";

import { FormEvent, useEffect, useRef, useState } from "react";
import {
  Download,
  FileSpreadsheet,
  Upload,
  CheckCircle2,
  ArrowRight,
} from "lucide-react";
import { api } from "@/lib/api";
import { AcademicRecord, civilDate } from "@/lib/academic";
import { Quarter, dayNames, minuteText } from "@/lib/schedule";
import { today } from "@/lib/students";
import { Button } from "./button";
import { Dialog } from "./student-controls";
type Choice = {
  cell: string;
  sources: string[];
  rooms: { sourceKey: string; roomId: string }[];
};
type Job = {
  id: string;
  status: string;
  total: number;
  errors: number;
  accepted: number;
  unchanged: number;
  count: number;
  expiresAt: string;
  scope: {
    classId: string;
    termId: string;
    startDate: string;
    endDate: string;
    roomId?: string;
  };
  cells: {
    key: string;
    row: number;
    weekday: number;
    ordinal: number;
    subjectName: string;
    selected: string[];
    options: {
      key: string;
      label: string;
      teacher: string;
      mode: string;
      schemeId?: string;
    }[];
  }[];
  items: {
    cell: string;
    sourceKey: string;
    subjectName: string;
    teacher: string;
    group: string | null;
    roomId: string;
    room: string;
    weekday: number;
    ordinal: number;
    startMinute: number;
    endMinute: number;
    startDate: string;
    endDate: string;
    unchanged: boolean;
  }[];
  rooms: { id: string; code: string; name: string }[];
  issues: { row: number; column: string; cell: string; message: string }[];
};
export function ScheduleImportForm({
  term,
  classes,
  rooms,
  initialClassId,
  onClose,
  onSaved,
}: {
  term: Quarter;
  classes: AcademicRecord[];
  rooms: AcademicRecord[];
  initialClassId?: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [classId, setClassId] = useState(
      initialClassId || classes.find((c) => c.active !== false)?.id || "",
    ),
    [start, setStart] = useState(
      [today(), term.startDate.slice(0, 10)].sort().at(-1)!,
    ),
    [end, setEnd] = useState(term.endDate.slice(0, 10)),
    [roomId, setRoomId] = useState(""),
    [file, setFile] = useState<File | null>(null),
    [job, setJob] = useState<Job | null>(null),
    [choices, setChoices] = useState<Choice[]>([]),
    [busy, setBusy] = useState(false),
    [dirty, setDirty] = useState(false),
    [error, setError] = useState(""),
    [visible, setVisible] = useState(30);
  const [loadingCurrent, setLoadingCurrent] = useState(true);
  const input = useRef<HTMLInputElement>(null);
  const query = new URLSearchParams({
    termId: term.id,
    classId,
    startDate: start,
    endDate: end,
    ...(roomId ? { roomId } : {}),
  });
  const valid = classId && start && end && start <= end;
  async function run(work: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await work();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Amal bajarilmadi.");
    } finally {
      setBusy(false);
    }
  }
  function loaded(result: Job) {
    setJob(result);
    setDirty(false);
    setVisible(30);
    setChoices(
      result.cells.map((c) => ({
        cell: c.key,
        sources: c.selected,
        rooms: c.selected
          .map((sourceKey) => ({
            sourceKey,
            roomId:
              result.items.find(
                (i) => i.cell === c.key && i.sourceKey === sourceKey,
              )?.roomId || "",
          }))
          .filter((x) => x.roomId),
      })),
    );
  }
  useEffect(() => {
    if (!classId) {
      setLoadingCurrent(false);
      return;
    }
    setLoadingCurrent(true);
    const controller = new AbortController();
    api<{ job: Job | null }>(
      "/imports/schedule/current?" +
        new URLSearchParams({ termId: term.id, classId }),
      { signal: controller.signal },
    )
      .then((result) => {
        if (!controller.signal.aborted && result.job) {
          const current = result.job;
          if (current.status === "COMPLETED") setJob(current);
          else {
            loaded(current);
            setStart(current.scope.startDate);
            setEnd(current.scope.endDate);
            setRoomId(current.scope.roomId || "");
          }
        }
      })
      .catch((e) => {
        if (!controller.signal.aborted)
          setError(e instanceof Error ? e.message : "Import yuklanmadi.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoadingCurrent(false);
      });
    return () => controller.abort();
  }, [classId, term.id]);
  async function template(exportExisting = false) {
    await run(async () => {
      const response = await fetch(
        "/api/imports/schedule/" +
          (exportExisting ? "export" : "template") +
          "?" +
          query,
        {
          credentials: "same-origin",
          cache: "no-store",
        },
      );
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw Error(data.message || "Namuna olinmadi.");
      }
      const blob = await response.blob(),
        url = URL.createObjectURL(blob),
        a = document.createElement("a");
      a.href = url;
      a.download = "dars-jadvali-v1.xlsx";
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    });
  }
  async function upload(e: FormEvent) {
    e.preventDefault();
    if (!file || !valid) return;
    await run(async () => {
      const f = new FormData();
      f.append("file", file);
      loaded(
        await api<Job>("/imports/schedule?" + query, {
          method: "POST",
          body: f,
        }),
      );
      setFile(null);
      if (input.current) input.current.value = "";
    });
  }
  function choose(cell: string, sources: string[]) {
    setDirty(true);
    setChoices((p) =>
      p.map((c) =>
        c.cell === cell
          ? {
              ...c,
              sources,
              rooms: c.rooms.filter((r) => sources.includes(r.sourceKey)),
            }
          : c,
      ),
    );
  }
  function chooseRoom(cell: string, sourceKey: string, value: string) {
    setDirty(true);
    setChoices((p) =>
      p.map((c) =>
        c.cell === cell
          ? {
              ...c,
              rooms: [
                ...c.rooms.filter((r) => r.sourceKey !== sourceKey),
                ...(value ? [{ sourceKey, roomId: value }] : []),
              ],
            }
          : c,
      ),
    );
  }
  async function review() {
    await run(async () =>
      loaded(
        await api<Job>("/imports/schedule/" + job!.id + "/review", {
          method: "POST",
          body: JSON.stringify({ version: 1, choices }),
        }),
      ),
    );
  }
  async function confirm() {
    await run(async () => {
      const result = await api<{ accepted: number; unchanged: number }>(
        "/imports/schedule/" + job!.id + "/confirm",
        { method: "POST", body: JSON.stringify({ version: 1 }) },
      );
      setJob((p) =>
        p
          ? {
              ...p,
              status: "COMPLETED",
              accepted: result.accepted,
              unchanged: result.unchanged,
            }
          : null,
      );
      onSaved();
    });
  }
  async function cancel() {
    await run(async () => {
      await api("/imports/schedule/" + job!.id + "/cancel", {
        method: "POST",
        body: JSON.stringify({ version: 1 }),
      });
      setJob(null);
      setChoices([]);
      setDirty(false);
    });
  }
  return (
    <Dialog
      className="schedule-dialog"
      title="Dars jadvalini Excel orqali yuklash"
      onClose={() => {
        if (!busy) onClose();
      }}
    >
      <div className="schedule-import" aria-busy={busy}>
        <div className="schedule-import-intro">
          <FileSpreadsheet size={24} />
          <div>
            <strong>Kataklarga faqat fan nomlarini yozing</strong>
            <p>
              {term.name} · Kun va dars raqami jadvaldan, vaqt va o‘qituvchi
              biriktiruvlardan olinadi.
            </p>
          </div>
        </div>
        {error && (
          <p className="alert error" role="alert">
            {error}
          </p>
        )}
        {!job ? (
          <form onSubmit={upload}>
            <fieldset
              className="student-fields"
              disabled={busy || loadingCurrent}
            >
              <div className="form-grid">
                <label>
                  Sinf
                  <UiSelect
                    aria-label="Import sinfi"
                    required
                    value={classId}
                    onChange={(e) => setClassId(e.target.value)}
                  >
                    <option value="">Sinf tanlang</option>
                    {classes
                      .filter((c) => c.active !== false)
                      .map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.code}
                        </option>
                      ))}
                  </UiSelect>
                </label>
                <label>
                  Umumiy xona (ixtiyoriy)
                  <UiSelect
                    aria-label="Import umumiy xonasi"
                    value={roomId}
                    onChange={(e) => setRoomId(e.target.value)}
                  >
                    <option value="">
                      Sinfning asosiy xonasi / keyin tanlash
                    </option>
                    {rooms
                      .filter((r) => r.active !== false)
                      .map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.code} · {r.name}
                        </option>
                      ))}
                  </UiSelect>
                </label>
                <label>
                  Boshlanish sanasi
                  <UiInput
                    aria-label="Import boshlanish sanasi"
                    type="date"
                    required
                    min={[today(), term.startDate.slice(0, 10)].sort().at(-1)}
                    max={term.endDate.slice(0, 10)}
                    value={start}
                    onChange={(e) => setStart(e.target.value)}
                  />
                </label>
                <label>
                  Tugash sanasi
                  <UiInput
                    aria-label="Import tugash sanasi"
                    type="date"
                    required
                    min={start}
                    max={term.endDate.slice(0, 10)}
                    value={end}
                    onChange={(e) => setEnd(e.target.value)}
                  />
                </label>
              </div>
              <div className="schedule-import-steps">
                <span>1. Namuna oling</span>
                <ArrowRight size={14} />
                <span>2. Fanlarni yozing</span>
                <ArrowRight size={14} />
                <span>3. Tekshirib saqlang</span>
              </div>
              <Button
                secondary
                type="button"
                disabled={!valid || busy}
                onClick={() => template()}
              >
                <Download size={16} />
                Excel namunasini olish
              </Button>
              <Button
                secondary
                type="button"
                disabled={!valid || busy}
                onClick={() => template(true)}
              >
                <Download size={16} />
                Mavjud jadvalni Excelga olish
              </Button>
              <p className="muted">
                Eksport boshlanish sanasidagi haftalik rejaning fan nomlarini
                chiqaradi. Qayta yuklashda guruh va xona tanlovlarini
                tekshiring.
              </p>
              <label className="schedule-import-file">
                To‘ldirilgan Excel (.xlsx, 5 MiBgacha)
                <UiInput
                  ref={input}
                  type="file"
                  accept=".xlsx"
                  required
                  onChange={(e) => setFile(e.target.files?.[0] || null)}
                />
              </label>
              <p className="muted">
                Bo‘sh kataklarda dars bo‘lmaydi. Mavjud darslar
                almashtirilmaydi. Parallel guruhlarning xonalarini keyingi
                bosqichda alohida tanlang.
              </p>
              <Button
                disabled={
                  busy ||
                  !valid ||
                  !file ||
                  file.size > 5 * 1024 * 1024 ||
                  !/\.xlsx$/i.test(file.name)
                }
              >
                <Upload size={16} />
                {busy ? "Tekshirilmoqda…" : "Yuklash va tekshirish"}
              </Button>
            </fieldset>
          </form>
        ) : job.status === "COMPLETED" ? (
          <div className="schedule-import-success" role="status">
            <CheckCircle2 size={30} />
            <h3>Jadval saqlandi</h3>
            <p>
              {job.accepted} ta dars qo‘shildi · {job.unchanged} ta avvaldan
              mavjud.
            </p>
            <div className="schedule-form-actions">
              <Button secondary onClick={() => setJob(null)}>
                Boshqa fayl yuklash
              </Button>
              <Button onClick={onClose}>Jadvalga qaytish</Button>
            </div>
          </div>
        ) : (
          <>
            <div className="schedule-import-summary">
              <strong>
                {classes.find((c) => c.id === job.scope.classId)?.code} ·{" "}
                {civilDate(job.scope.startDate)} —{" "}
                {civilDate(job.scope.endDate)}
              </strong>
              <p>
                {job.total} ta to‘ldirilgan katak · {job.count} ta yangi dars ·{" "}
                {job.unchanged} ta mavjud · {job.errors} ta xato
              </p>
              <small>
                Oldindan ko‘rish 30 daqiqa amal qiladi. Tasdiqlashda barcha
                tekshiruvlar qayta bajariladi.
              </small>
            </div>
            {job.issues.length > 0 && (
              <div className="import-issues" role="status">
                {job.issues.map((i, n) => (
                  <p key={n}>
                    {i.row}-satr · {i.column}: {i.message}
                  </p>
                ))}
              </div>
            )}
            <p className="muted">
              Guruhlar bir vaqtda o‘qisa barchasini, turli vaqtda o‘qisa kerakli
              guruhni tanlang. Xonalarni tekshiring.
            </p>
            <div className="schedule-import-cells">
              {job.cells.slice(0, visible).map((cell) => {
                const choice = choices.find((c) => c.cell === cell.key)!;
                return (
                  <article key={cell.key}>
                    <div className="schedule-import-cell-heading">
                      <strong>
                        {dayNames[cell.weekday - 1]} · {cell.ordinal}-dars
                      </strong>
                      <span>{cell.subjectName}</span>
                    </div>
                    {cell.options.length > 0 && (
                      <label>
                        O‘qitish tartibi / guruh
                        <UiSelect
                          aria-label={`${dayNames[cell.weekday - 1]} ${cell.ordinal}-dars guruhi`}
                          disabled={busy}
                          value={
                            choice.sources.length > 1
                              ? "ALL"
                              : choice.sources[0] || ""
                          }
                          onChange={(e) =>
                            choose(
                              cell.key,
                              e.target.value === "ALL"
                                ? cell.options.map((o) => o.key)
                                : e.target.value
                                  ? [e.target.value]
                                  : [],
                            )
                          }
                        >
                          <option value="">Tanlang</option>
                          {cell.options.length > 1 &&
                            cell.options.every(
                              (o) =>
                                o.schemeId &&
                                o.schemeId === cell.options[0].schemeId,
                            ) && (
                              <option value="ALL">
                                Barcha guruhlar · parallel dars
                              </option>
                            )}
                          {cell.options.map((o) => (
                            <option key={o.key} value={o.key}>
                              {o.mode === "WHOLE_CLASS"
                                ? "Butun sinf"
                                : o.label}{" "}
                              · {o.teacher}
                            </option>
                          ))}
                        </UiSelect>
                      </label>
                    )}
                    {choice.sources.map((sourceKey) => {
                      const option = cell.options.find(
                          (o) => o.key === sourceKey,
                        ),
                        item = job.items.find(
                          (i) =>
                            i.cell === cell.key && i.sourceKey === sourceKey,
                        );
                      return (
                        <div className="schedule-import-source" key={sourceKey}>
                          <div>
                            <strong>
                              {option?.mode === "WHOLE_CLASS"
                                ? "Butun sinf"
                                : option?.label}
                            </strong>
                            <small>{option?.teacher}</small>
                            {item && (
                              <small>
                                {minuteText(item.startMinute)}–
                                {minuteText(item.endMinute)}
                                {item.unchanged ? " · Avvaldan mavjud" : ""}
                              </small>
                            )}
                          </div>
                          <label>
                            Xona
                            <UiSelect
                              aria-label={`${dayNames[cell.weekday - 1]} ${cell.ordinal}-dars ${option?.label || "guruh"} xonasi`}
                              disabled={busy}
                              value={
                                choice.rooms.find(
                                  (r) => r.sourceKey === sourceKey,
                                )?.roomId || ""
                              }
                              onChange={(e) =>
                                chooseRoom(cell.key, sourceKey, e.target.value)
                              }
                            >
                              <option value="">Xona tanlang</option>
                              {job.rooms.map((r) => (
                                <option key={r.id} value={r.id}>
                                  {r.code} · {r.name}
                                </option>
                              ))}
                            </UiSelect>
                          </label>
                        </div>
                      );
                    })}
                  </article>
                );
              })}
            </div>
            {job.cells.length > visible && (
              <Button
                secondary
                disabled={busy}
                onClick={() => setVisible((p) => p + 30)}
              >
                Yana 30 ta katakni ko‘rish
              </Button>
            )}
            {dirty && (
              <p role="status" className="muted">
                Tanlovlar o‘zgardi. Saqlashdan oldin qayta tekshiring.
              </p>
            )}
            <div className="schedule-form-actions">
              <Button secondary disabled={busy} onClick={cancel}>
                Bekor qilish
              </Button>
              <Button secondary disabled={busy} onClick={review}>
                {busy ? "Tekshirilmoqda…" : "Qayta tekshirish"}
              </Button>
              <Button
                disabled={
                  busy || dirty || job.status !== "READY" || job.errors > 0
                }
                onClick={confirm}
              >
                Tasdiqlab saqlash
              </Button>
            </div>
          </>
        )}
      </div>
    </Dialog>
  );
}
