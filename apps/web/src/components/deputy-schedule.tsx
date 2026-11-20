"use client";
import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { api } from "@/lib/api";
import { DeputyMeta } from "@/lib/deputy";
import {
  TTBoard,
  TTEntry,
  TTSource,
  TTMeta,
  TTPeriod,
  ttTime,
  ttDays,
  ttConflicts,
} from "@/lib/timetable";
import {
  SubDay,
  SubLesson,
  SubGroup,
  SubMeta,
  SubCandidate,
  Substitution,
  Absence,
  subReasons,
} from "@/lib/substitutions";
import { AbsenceForm } from "./substitutions";
import {
  Heading,
  Stats,
  Card,
  Tabs,
  Table,
  Button,
  ExportButton,
  Notice,
  Modal,
  Empty,
  Loading,
  Tag,
  usePostLoad,
  useLoad,
  s,
  fmt,
  date,
  post,
  message,
  download,
} from "./deputy-ui";
export function DeputyTimetablePage({ meta }: { meta: DeputyMeta }) {
  const search = useSearchParams(),
    [mode, setMode] = useState(search.get("teacherId") ? "TEACHER" : "CLASS"),
    [classId, setClass] = useState(meta.classes[0]?.id ?? ""),
    [target, setTarget] = useState(search.get("teacherId") ?? ""),
    [yearId, setYear] = useState(meta.year?.id ?? ""),
    [termId, setTerm] = useState<string | null>(null),
    [board, setBoard] = useState<TTBoard | null>(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [notice, setNotice] = useState(""),
    [edit, setEdit] = useState<{
      weekday: number;
      ordinal: number;
      entry?: TTEntry;
    } | null>(null),
    [publish, setPublish] = useState(false),
    m = usePostLoad<TTMeta>("/timetable/meta", { yearId: yearId || undefined }),
    period = { yearId, ...(termId ? { termId } : {}) };
  const loaded = usePostLoad<TTBoard>(
    yearId && termId !== null ? "/timetable/board" : null,
    period,
  );
  useEffect(() => {
    setBoard(loaded.data);
    setError(loaded.error);
  }, [loaded.data, loaded.error]);
  useEffect(() => {
    if (!yearId && m.data?.year) setYear(m.data.year.id);
  }, [m.data, yearId]);
  useEffect(() => {
    if (termId === null && m.data?.year?.id === yearId) {
      const current = m.data.terms.find(
        (t) =>
          t.startDate.slice(0, 10) <= meta.today &&
          t.endDate.slice(0, 10) >= meta.today,
      );
      setTerm(current?.id ?? "");
    }
  }, [termId, m.data, yearId, meta.today]);
  async function save(entries: TTEntry[]) {
    if (!board) return;
    setBusy(true);
    setError("");
    try {
      const b = await api<TTBoard>(
        "/timetable/save",
        post({
          ...period,
          version: board.version,
          baseHash: board.baseHash,
          entries,
        }),
      );
      setBoard(b);
      setEdit(null);
      setNotice(
        "Jadval qoralamasi saqlandi. Nashr qilingach kabinetlarda ko‘rinadi.",
      );
    } catch (e) {
      setError(message(e));
      throw e;
    } finally {
      setBusy(false);
    }
  }
  async function exportFile() {
    try {
      if (!board) return;
      await download(
        "/deputy/timetable/pdf",
        { ...period, classId: mode === "CLASS" ? classId : undefined },
        "dars-jadvali.pdf",
      );
    } catch (e) {
      setError(message(e));
    }
  }
  if (!board)
    return (
      <>
        <Heading
          title="Asosiy dars jadvali"
          subtitle="Sinf, o‘qituvchi va xona to‘qnashuvlari avtomatik tekshiriladi"
        />
        <Loading error={error || m.error} />
        {!yearId && !m.error && (
          <Notice>Avval maktabning faol o‘quv yilini belgilang.</Notice>
        )}
      </>
    );
  const sources = board.sources.filter((s) => s.classIds.includes(classId)),
    cl = board.classes.find((c) => c.id === classId),
    profile = board.profiles.find((p) => p.classId === classId)?.bell,
    conflicts = ttConflicts(board, board.entries),
    visible = board.entries.filter((e) => {
      const src = board.sources.find((s) => s.id === e.sourceId);
      return (
        src &&
        (mode === "TEACHER"
          ? src.members.some(
              (m) => m.teacherId === (target || board.teachers[0]?.id),
            )
          : mode === "ROOM"
            ? e.rooms.some((r) => r.roomId === (target || board.rooms[0]?.id))
            : src.classIds.includes(classId))
      );
    }),
    slots =
      mode === "CLASS"
        ? (profile?.slots ?? [])
        : board.profiles.flatMap((p) => p.bell?.slots ?? []),
    ordinals = [...new Set(slots.map((s) => s.ordinal))].sort((a, b) => a - b),
    issues = board.issues;
  return (
    <>
      <Heading
        title="Asosiy dars jadvali"
        breadcrumb="Dars jadvali › Asosiy dars jadvali"
        subtitle="Jadvalni tuzasiz: sinf, o‘qituvchi va xona to‘qnashuvlari tekshiriladi"
        actions={
          <>
            <ExportButton
              label="PDF"
              disabled={!meta.permissions.reports?.export}
              onClick={() => void exportFile()}
            />
            <Button
              primary
              disabled={!board.editable || busy}
              onClick={() => setPublish(true)}
            >
              Jadvalni e’lon qilish
            </Button>
          </>
        }
      />
      <Tabs
        items={[
          ["CLASS", "Sinf bo‘yicha"],
          ["TEACHER", "O‘qituvchi bo‘yicha"],
          ["ROOM", "Xona bo‘yicha"],
          [
            "ISSUES",
            "To‘qnashuvlar " + issues.filter((i) => i.kind === "ERROR").length,
          ],
        ]}
        value={mode}
        onChange={(v) => {
          setMode(v);
          setTarget("");
        }}
      />
      <div className={s.filters}>
        <select
          value={yearId}
          aria-label="Jadval o‘quv yili"
          onChange={(e) => {
            setYear(e.target.value);
            setTerm(null);
          }}
        >
          {m.data?.years.map((y) => (
            <option key={y.id} value={y.id}>
              {y.name}
            </option>
          ))}
        </select>
        <select
          value={termId ?? ""}
          aria-label="Jadval davri"
          onChange={(e) => setTerm(e.target.value)}
        >
          <option value="">Butun o‘quv yili</option>
          {m.data?.terms.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </select>
        {mode === "TEACHER" && (
          <select
            aria-label="O‘qituvchini tanlang"
            value={target || board.teachers[0]?.id}
            onChange={(e) => setTarget(e.target.value)}
          >
            {board.teachers.map((t) => (
              <option key={t.id} value={t.id}>
                {t.lastName} {t.firstName}
              </option>
            ))}
          </select>
        )}
        {mode === "ROOM" && (
          <select
            aria-label="Xonani tanlang"
            value={target || board.rooms[0]?.id}
            onChange={(e) => setTarget(e.target.value)}
          >
            {board.rooms.map((t) => (
              <option key={t.id} value={t.id}>
                {t.code} · {t.name}
              </option>
            ))}
          </select>
        )}
      </div>
      {mode === "CLASS" && (
        <div className={s.pills}>
          {board.classes.map((c) => (
            <button
              key={c.id}
              aria-pressed={c.id === classId}
              onClick={() => setClass(c.id)}
            >
              {c.code}
            </button>
          ))}
        </div>
      )}
      {error && (
        <p role="alert" className={s.error}>
          {error}
        </p>
      )}
      {notice && <Notice tone="green">{notice}</Notice>}
      {board.stale && (
        <Notice tone="amber">
          Asosiy jadval o‘zgargan. Yangi holatni olib, qoralamani qayta
          tekshiring.
        </Notice>
      )}
      {mode === "ISSUES" ? (
        <>
          <Stats
            items={[
              {
                label: "To‘qnashuvlar",
                value: issues.filter((i) => i.kind === "ERROR").length,
                tone: "red",
              },
              {
                label: "Ogohlantirishlar",
                value: issues.filter((i) => i.kind === "WARNING").length,
                tone: "amber",
              },
              {
                label: "Joylanmagan soatlar",
                value: board.sources.reduce(
                  (n, s) =>
                    n +
                    Math.max(
                      0,
                      s.hours -
                        board.entries.filter((e) => e.sourceId === s.id).length,
                    ),
                  0,
                ),
                tone: "amber",
              },
              {
                label: "Tayinlanmagan xonalar",
                value: board.entries.filter(
                  (e) =>
                    e.rooms.length <
                    (board.sources.find((s) => s.id === e.sourceId)?.members
                      .length ?? 0),
                ).length,
              },
            ]}
          />
          <Card title="Aniqlangan muammolar">
            <Table columns={["Turi", "Tavsif", "Kim yoki qayerda", "Amal"]}>
              {issues.map((i, n) => {
                const e = board.entries.find((e) => e.id === i.entryId),
                  src = board.sources.find(
                    (s) => s.id === (i.sourceId ?? e?.sourceId),
                  );
                return (
                  <tr key={n}>
                    <td>
                      <Tag tone={i.kind === "ERROR" ? "red" : "amber"}>
                        {i.kind === "ERROR" ? "To‘qnashuv" : "Ogohlantirish"}
                      </Tag>
                    </td>
                    <td>{i.message}</td>
                    <td>{src?.subject.name ?? "Maktab jadvali"}</td>
                    <td>
                      <Button
                        onClick={() => {
                          if (src?.classIds[0]) setClass(src.classIds[0]);
                          setMode("CLASS");
                          if (e)
                            setEdit({
                              weekday: e.weekday,
                              ordinal: e.ordinal,
                              entry: e,
                            });
                        }}
                      >
                        Jadvalni ko‘rish
                      </Button>
                    </td>
                  </tr>
                );
              })}
            </Table>
            {!issues.length && <Empty>To‘qnashuvlar topilmadi.</Empty>}
          </Card>
        </>
      ) : (
        <div className={s.scheduleLayout}>
          <Card
            title={
              mode === "CLASS"
                ? (cl?.code ?? "Sinf") + " sinf jadvali"
                : mode === "TEACHER"
                  ? "O‘qituvchi jadvali"
                  : "Xona jadvali"
            }
            aside={
              mode === "CLASS" ? (
                <Button
                  disabled={!board.editable}
                  onClick={() =>
                    setEdit({ weekday: 1, ordinal: ordinals[0] ?? 1 })
                  }
                >
                  + Dars qo‘shish
                </Button>
              ) : undefined
            }
          >
            <div className={s.tableWrap}>
              <div className={s.gridWeek}>
                <span />
                {ttDays.map((d) => (
                  <div key={d} className={s.dayHead}>
                    {d.slice(0, 4)}
                  </div>
                ))}
                {ordinals.flatMap((ordinal) => [
                  <div key={"label" + ordinal} className={s.slotLabel}>
                    {ordinal}-dars
                    <small>
                      {slots.find((s) => s.ordinal === ordinal)
                        ? ttTime(
                            slots.find((s) => s.ordinal === ordinal)!
                              .startMinute,
                          )
                        : ""}
                    </small>
                  </div>,
                  ...ttDays.map((_, d) => {
                    const at = visible.filter(
                      (e) => e.weekday === d + 1 && e.ordinal === ordinal,
                    );
                    return (
                      <div key={d + ":" + ordinal} className={s.slot}>
                        {at.length
                          ? at.map((e) => {
                              const src = board.sources.find(
                                (s) => s.id === e.sourceId,
                              )!;
                              return (
                                <button
                                  key={e.id}
                                  data-color={
                                    board.subjects.findIndex(
                                      (s) => s.id === src.subject.id,
                                    ) % 4
                                  }
                                  data-conflict={conflicts.has(e.id)}
                                  onClick={() => {
                                    if (src.classIds[0])
                                      setClass(src.classIds[0]);
                                    setEdit({
                                      weekday: d + 1,
                                      ordinal,
                                      entry: e,
                                    });
                                  }}
                                >
                                  <strong>{src.subject.name}</strong>
                                  <small>
                                    {src.members
                                      .map((m) => m.teacher)
                                      .join(" · ")}
                                  </small>
                                  <small>
                                    {mode === "CLASS"
                                      ? e.rooms
                                          .map(
                                            (r) =>
                                              board.rooms.find(
                                                (x) => x.id === r.roomId,
                                              )?.code ?? "—",
                                          )
                                          .join(", ")
                                      : src.classIds
                                          .map(
                                            (id) =>
                                              board.classes.find(
                                                (c) => c.id === id,
                                              )?.code,
                                          )
                                          .join(", ")}
                                  </small>
                                </button>
                              );
                            })
                          : mode === "CLASS" && (
                              <button
                                disabled={
                                  !board.editable ||
                                  !slots.some(
                                    (s) =>
                                      s.weekday === d + 1 &&
                                      s.ordinal === ordinal,
                                  )
                                }
                                className={s.emptySlot}
                                aria-label={`${ttDays[d]} ${ordinal}-dars qo‘shish`}
                                onClick={() =>
                                  setEdit({ weekday: d + 1, ordinal })
                                }
                              >
                                +
                              </button>
                            )}
                      </div>
                    );
                  }),
                ])}
              </div>
            </div>
            {!ordinals.length && (
              <Empty>Bu sinf uchun dars vaqtlari belgilanmagan.</Empty>
            )}
            <p className={s.small}>
              Qizil ramka: o‘qituvchi, sinf yoki xona to‘qnashuvi.
            </p>
          </Card>
          <div className={s.stack}>
            <Card
              title="Haftalik soatlar"
              aside={
                <small>
                  jami{" "}
                  {sources.reduce(
                    (n, x) =>
                      n +
                      board.entries.filter((e) => e.sourceId === x.id).length,
                    0,
                  )}{" "}
                  / {sources.reduce((n, x) => n + x.hours, 0)}
                </small>
              }
            >
              {sources.map((src) => (
                <div key={src.id} className={s.listItem}>
                  <div>
                    <span>{src.subject.name}</span>
                    <span>
                      {
                        board.entries.filter((e) => e.sourceId === src.id)
                          .length
                      }{" "}
                      / {src.hours}{" "}
                      <Tag
                        tone={
                          board.entries.filter((e) => e.sourceId === src.id)
                            .length === src.hours
                            ? "green"
                            : "amber"
                        }
                      >
                        {board.entries.filter((e) => e.sourceId === src.id)
                          .length === src.hours
                          ? "✓"
                          : "yetishmaydi"}
                      </Tag>
                    </span>
                  </div>
                </div>
              ))}
              {!sources.length && <Empty>Fan biriktirishlari yo‘q.</Empty>}
            </Card>
            <Card>
              <Notice tone="green">
                Daraja va sinf guruhlari bir vaqtda joylashadi. Jadval nashr
                qilingach kabinetlarda ko‘rinadi.
              </Notice>
            </Card>
          </div>
        </div>
      )}
      {edit && (
        <LessonDialog
          board={board}
          classId={classId}
          period={period}
          {...edit}
          busy={busy}
          close={() => setEdit(null)}
          save={(entry) =>
            save(
              entry
                ? [
                    ...board.entries.filter((e) => e.id !== edit.entry?.id),
                    entry,
                  ]
                : board.entries.filter((e) => e.id !== edit.entry?.id),
            )
          }
        />
      )}{" "}
      {publish && (
        <PublishDialog
          board={board}
          period={period}
          classId={classId}
          close={() => setPublish(false)}
          saved={(b) => {
            setBoard(b);
            setPublish(false);
            setNotice("Jadval e’lon qilindi.");
          }}
        />
      )}
    </>
  );
}
function LessonDialog({
  board,
  classId,
  period,
  weekday,
  ordinal,
  entry,
  busy,
  close,
  save,
}: {
  board: TTBoard;
  classId: string;
  period: TTPeriod;
  weekday: number;
  ordinal: number;
  entry?: TTEntry;
  busy: boolean;
  close: () => void;
  save: (e: TTEntry | null) => Promise<void>;
}) {
  const [sourceId, setSource] = useState(entry?.sourceId ?? ""),
    [day, setDay] = useState(weekday),
    [slot, setSlot] = useState(ordinal),
    [rooms, setRooms] = useState<Record<string, string>>(
      Object.fromEntries(entry?.rooms.map((r) => [r.memberId, r.roomId]) ?? []),
    ),
    [error, setError] = useState(""),
    source = board.sources.find((s) => s.id === sourceId),
    id = entry?.id ?? "00000000-0000-4000-8000-000000000001",
    candidate = source
      ? {
          id,
          sourceId,
          weekday: day,
          ordinal: slot,
          rooms: source.members.map((m) => ({
            memberId: m.id,
            roomId: rooms[m.id] ?? m.roomId ?? "",
          })),
          manual: true,
        }
      : null,
    valid = !!candidate && candidate.rooms.every((r) => !!r.roomId),
    preview = usePostLoad<{ issues: TTBoard["issues"] }>(
      valid ? "/timetable/preview" : null,
      {
        ...period,
        version: board.version,
        baseHash: board.baseHash,
        entries: [
          ...board.entries.filter((e) => e.id !== entry?.id),
          candidate,
        ],
      },
    ),
    issues = preview.data?.issues.filter((i) => i.kind === "ERROR") ?? [];
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!candidate) return;
    setError("");
    try {
      await save({ ...candidate, id: entry?.id ?? crypto.randomUUID() });
    } catch (e) {
      setError(message(e));
    }
  }
  return (
    <Modal
      title={entry ? "Darsni tahrirlash" : "Dars qo‘shish"}
      subtitle={
        (board.classes.find((c) => c.id === classId)?.code ?? "") +
        " · " +
        ttDays[day - 1] +
        " · " +
        slot +
        "-dars"
      }
      close={close}
      busy={busy}
    >
      <form onSubmit={submit}>
        <div className={s.fields}>
          <label className={s.field}>
            Fan *
            <select
              required
              value={sourceId}
              onChange={(e) => {
                setSource(e.target.value);
                setRooms({});
              }}
            >
              <option value="">Fanni tanlang</option>
              {board.sources
                .filter((s) => s.classIds.includes(classId))
                .map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.subject.name} ·{" "}
                    {s.mode === "WHOLE_CLASS" ? "Butun sinf" : "Guruh bloki"}
                  </option>
                ))}
            </select>
          </label>
          <label className={s.field}>
            Hafta turi
            <select aria-label="Hafta turi">
              <option>Har hafta</option>
            </select>
          </label>
          <label className={s.field}>
            Kun
            <select
              value={day}
              onChange={(e) => setDay(Number(e.target.value))}
            >
              {ttDays.map((d, i) => (
                <option key={d} value={i + 1}>
                  {d}
                </option>
              ))}
            </select>
          </label>
          <label className={s.field}>
            Dars
            <input
              type="number"
              min={1}
              max={30}
              required
              value={slot}
              onChange={(e) => setSlot(Number(e.target.value))}
            />
          </label>
        </div>
        {source && (
          <>
            <p className={s.small}>O‘qituvchi * · amaldagi fan biriktirishi</p>
            {source.members.map((m) => (
              <div key={m.id}>
                <label className={s.choice}>
                  <input type="checkbox" checked readOnly />
                  <div>
                    <strong>{m.teacher || "O‘qituvchi biriktirilmagan"}</strong>
                    <small>
                      {m.name ?? source.subject.name} · {source.hours} soat /
                      hafta
                    </small>
                  </div>
                  <Tag
                    tone={
                      issues.some((i) => i.code === "TEACHER") ? "red" : "green"
                    }
                  >
                    {issues.some((i) => i.code === "TEACHER")
                      ? "Band"
                      : "Biriktirilgan"}
                  </Tag>
                </label>
                <label className={s.field}>
                  Xona · {m.name ?? "Butun sinf"}
                  <select
                    required
                    value={rooms[m.id] ?? m.roomId ?? ""}
                    onChange={(e) =>
                      setRooms((r) => ({ ...r, [m.id]: e.target.value }))
                    }
                  >
                    <option value="">Xonani tanlang</option>
                    {board.rooms
                      .filter(
                        (r) =>
                          r.capacity >= m.capacity &&
                          (!source.requiredRoomType ||
                            r.type === source.requiredRoomType),
                      )
                      .map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.code} · {r.name}
                        </option>
                      ))}
                  </select>
                </label>
              </div>
            ))}
          </>
        )}
        {valid && !preview.data ? (
          <Loading error={preview.error} />
        ) : issues.length ? (
          issues.map((i, n) => (
            <Notice key={n} tone="red">
              {i.message}
            </Notice>
          ))
        ) : valid ? (
          <Notice tone="green">
            To‘qnashuv yo‘q: tanlangan o‘qituvchi, sinf va xona vaqti
            tekshirildi.
          </Notice>
        ) : (
          <Notice>Fan va barcha guruhlar uchun xonani tanlang.</Notice>
        )}
        {error && (
          <p className={s.error} role="alert">
            {error}
          </p>
        )}
        <footer>
          {entry && (
            <Button
              disabled={busy || !board.editable}
              onClick={() => void save(null).catch((e) => setError(message(e)))}
            >
              Darsni olish
            </Button>
          )}
          <Button disabled={busy} onClick={close}>
            Bekor qilish
          </Button>
          <Button
            primary
            type="submit"
            disabled={
              busy ||
              !board.editable ||
              !valid ||
              !preview.data ||
              issues.length > 0
            }
          >
            {entry ? "Saqlash" : "Darsni qo‘shish"}
          </Button>
        </footer>
      </form>
    </Modal>
  );
}
function PublishDialog({
  board,
  period,
  classId,
  close,
  saved,
}: {
  board: TTBoard;
  period: TTPeriod;
  classId: string;
  close: () => void;
  saved: (b: TTBoard) => void;
}) {
  const [effectiveDate, setDate] = useState(board.startDate),
    [all, setAll] = useState(false),
    [reason, setReason] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const draft = await api<TTBoard>(
        "/timetable/save",
        post({
          ...period,
          version: board.version,
          baseHash: board.baseHash,
          entries: board.entries,
        }),
      );
      saved(
        await api<TTBoard>(
          "/timetable/publish",
          post({
            ...period,
            version: draft.version,
            effectiveDate,
            classIds: all ? [] : [classId],
            reason,
          }),
        ),
      );
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal title="Jadvalni e’lon qilish" close={close} busy={busy}>
      <form onSubmit={submit}>
        <label className={s.field}>
          Kuchga kirish sanasi
          <input
            type="date"
            required
            min={board.startDate}
            max={board.endDate}
            value={effectiveDate}
            onChange={(e) => setDate(e.target.value)}
          />
        </label>
        <label className={s.choice}>
          <input
            type="checkbox"
            checked={all}
            onChange={(e) => setAll(e.target.checked)}
          />
          Barcha sinflar uchun e’lon qilish
        </label>
        <label className={s.field}>
          O‘zgarish sababi *
          <textarea
            required
            minLength={5}
            maxLength={300}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
        </label>
        <Notice>
          To‘qnashuvlar va haftalik soatlar qayta tekshiriladi. Bog‘langan
          guruhlarning sinflari birga e’lon qilinadi.
        </Notice>
        {error && (
          <p className={s.error} role="alert">
            {error}
          </p>
        )}
        <footer>
          <Button disabled={busy} onClick={close}>
            Bekor qilish
          </Button>
          <Button primary disabled={busy} type="submit">
            Jadvalni e’lon qilish
          </Button>
        </footer>
      </form>
    </Modal>
  );
}
export function DeputySubstitutionsPage({ meta }: { meta: DeputyMeta }) {
  const [tab, setTab] = useState("needed"),
    [day, setDay] = useState(meta.today),
    [revision, refresh] = useState(0),
    [choice, setChoice] = useState<{
      lesson: SubLesson;
      group: SubGroup;
    } | null>(null),
    [absence, setAbsence] = useState(false),
    [error, setError] = useState(""),
    d = usePostLoad<SubDay>("/substitutions/day", { date: day }, revision),
    m = useLoad<SubMeta>("/substitutions/meta"),
    requests = usePostLoad<{
      items: Absence[];
      total: number;
      page: number;
      hasNext: boolean;
    }>(tab === "requests" ? "/substitutions/absences" : null, {
      date: day,
      status: "PENDING",
    }),
    report = usePostLoad<{
      stats: {
        total: number;
        completed: number;
        cancelled: number;
        top: { teacher: string; taken: number } | null;
      };
      items: Substitution[];
      total: number;
      page: number;
      hasNext: boolean;
    }>("/substitutions/report", { date: day }, revision);
  const lessons =
      d.data?.groups.flatMap((g) =>
        g.lessons.map((l) => ({ lesson: l, group: g })),
      ) ?? [],
    filtered = lessons.filter((x) =>
      tab === "assigned"
        ? x.lesson.substitution?.status === "CONFIRMED" ||
          x.lesson.substitution?.status === "COMPLETED"
        : !x.lesson.substitution ||
          x.lesson.substitution.status === "DRAFT" ||
          x.lesson.substitution.teacherResponse === "DECLINED",
    );
  async function exportFile() {
    try {
      await download(
        "/substitutions/export",
        { date: day },
        "dars-almashtirish.xlsx",
      );
    } catch (e) {
      setError(message(e));
    }
  }
  return (
    <>
      <Heading
        title="Dars almashtirish (Zamena)"
        breadcrumb="Dars jadvali › Dars almashtirish"
        subtitle="Yo‘q o‘qituvchi o‘rniga almashtiruvchini tayinlash"
        actions={
          <>
            <ExportButton
              onClick={() => void exportFile()}
              disabled={!meta.permissions.reports?.export}
            />
            <Button primary disabled={!m.data} onClick={() => setAbsence(true)}>
              + Zamena qo‘shish
            </Button>
          </>
        }
      />
      <Tabs
        items={[
          ["needed", "Bugun kerak " + (d.data?.stats.unresolved ?? "")],
          ["assigned", "Tayinlangan " + (d.data?.stats.resolved ?? "")],
          ["requests", "So‘rovlar"],
          ["history", "Tarix"],
        ]}
        value={tab}
        onChange={setTab}
      />
      <div className={s.filters}>
        <input
          type="date"
          aria-label="Zamena sanasi"
          value={day}
          onChange={(e) => setDay(e.target.value)}
        />
      </div>
      {error && (
        <p className={s.error} role="alert">
          {error}
        </p>
      )}
      <Stats
        items={[
          {
            label: "Bugun kerak",
            value: d.data?.stats.unresolved ?? "—",
            tone: "red",
            note: <Tag tone="red">tayinlanmagan</Tag>,
          },
          {
            label: "Tayinlangan",
            value: d.data?.stats.resolved ?? "—",
            tone: "green",
            note: <Tag tone="green">tanlangan kun</Tag>,
          },
          {
            label: "Shu oy zamena darslari",
            value: report.data?.stats.total ?? "—",
          },
          {
            label: "Eng ko‘p almashtirgan",
            value: report.data?.stats.top?.teacher ?? "—",
            note: report.data?.stats.top ? (
              <Tag>{report.data.stats.top.taken} dars</Tag>
            ) : undefined,
          },
        ]}
      />
      {tab === "requests" ? (
        <Card title="Tasdiq kutilayotgan yo‘qliklar">
          {requests.data ? (
            <>
              <Table columns={["O‘qituvchi", "Sabab", "Dan", "Gacha", "Amal"]}>
                {requests.data.items.map((a) => (
                  <tr key={a.id}>
                    <td>{a.teacher}</td>
                    <td>{subReasons[a.reason] ?? a.reason}</td>
                    <td>{date(a.startDate)}</td>
                    <td>{date(a.endDate)}</td>
                    <td>
                      <Link
                        className={s.button}
                        href={"/dashboard/approvals?item=" + a.id}
                      >
                        Ko‘rib chiqish
                      </Link>
                    </td>
                  </tr>
                ))}
              </Table>
              {!requests.data.items.length && <Empty />}
            </>
          ) : (
            <Loading error={requests.error} />
          )}
        </Card>
      ) : tab === "history" ? (
        <Card title="Dars almashtirish tarixi">
          {report.data ? (
            <>
              <Table
                columns={["Sana", "Dars", "Sinf", "Fan", "O‘qituvchi", "Holat"]}
              >
                {report.data.items.map((a) => (
                  <tr key={a.id}>
                    <td>{date(a.targetDate)}</td>
                    <td>{a.ordinal}</td>
                    <td>{a.scopeName}</td>
                    <td>{a.subject}</td>
                    <td>{a.teacher}</td>
                    <td>
                      <Tag>{a.status}</Tag>
                    </td>
                  </tr>
                ))}
              </Table>
              {!report.data.items.length && <Empty />}
            </>
          ) : (
            <Loading error={report.error} />
          )}
        </Card>
      ) : (
        <Card
          title={
            tab === "needed"
              ? "Bugun almashtirish kerak"
              : "Tayinlangan zamenalar"
          }
        >
          {!d.data ? (
            <Loading error={d.error} />
          ) : (
            <>
              <Table
                columns={[
                  "Dars",
                  "Sinf",
                  "Fan",
                  "Yo‘q o‘qituvchi",
                  "Almashtiruvchi",
                  "Holat",
                  "Amal",
                ]}
              >
                {filtered.map(({ lesson: l, group: g }) => (
                  <tr key={l.sourceId}>
                    <td>
                      {l.ordinal}-dars<small>{ttTime(l.startMinute)}</small>
                    </td>
                    <td>
                      <Tag>{l.scopeName}</Tag>
                    </td>
                    <td>{l.subject}</td>
                    <td>
                      <strong>{g.teacher}</strong>
                      <small>{subReasons[g.reason] ?? g.reason}</small>
                    </td>
                    <td>{l.substitution?.teacher || "—"}</td>
                    <td>
                      <Tag
                        tone={
                          l.substitution?.teacherResponse === "PENDING"
                            ? "amber"
                            : tab === "assigned"
                              ? "green"
                              : "red"
                        }
                      >
                        {l.substitution?.teacherResponse === "PENDING"
                          ? "O‘qituvchi javobi kutilmoqda"
                          : tab === "assigned"
                            ? "Tayinlangan"
                            : "Tayinlanmagan"}
                      </Tag>
                    </td>
                    <td>
                      {tab === "needed" && (
                        <Button
                          primary
                          onClick={() => setChoice({ lesson: l, group: g })}
                        >
                          Tayinlash
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </Table>
              {!filtered.length && (
                <Empty>Tanlangan kunda bunday darslar yo‘q.</Empty>
              )}
              <p className={s.small}>
                Tayinlangach o‘qituvchiga so‘rov ketadi. Qabul qilinsa, tegishli
                jurnal va davomat unga ochiladi.
              </p>
            </>
          )}
        </Card>
      )}
      {choice && (
        <SubstituteDialog
          {...choice}
          close={() => setChoice(null)}
          saved={() => {
            setChoice(null);
            refresh((n) => n + 1);
          }}
        />
      )}
      {absence && m.data && (
        <AbsenceForm
          meta={m.data}
          date={day}
          close={() => setAbsence(false)}
          saved={(v) => {
            setDay(v.startDate);
            setAbsence(false);
            refresh((n) => n + 1);
          }}
        />
      )}
    </>
  );
}
function SubstituteDialog({
  lesson: l,
  group: g,
  close,
  saved,
}: {
  lesson: SubLesson;
  group: SubGroup;
  close: () => void;
  saved: () => void;
}) {
  const [teacherId, setTeacher] = useState(l.substitution?.teacherId ?? ""),
    [ack, setAck] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [draft, setDraft] = useState<Substitution | null>(
      l.substitution?.status === "DRAFT" ? l.substitution : null,
    ),
    base = {
      date: l.date,
      sourceId: l.sourceId,
      absenceId: l.absenceId,
      version: draft?.version ?? 0,
      decision: "TEACHER",
      roomId: l.roomId,
      notifyParents: true,
      note: "",
      acknowledgeLimit: ack,
    },
    candidates = usePostLoad<{ items: SubCandidate[] }>(
      "/substitutions/candidates",
      base,
    );
  useEffect(() => {
    if (!teacherId && candidates.data)
      setTeacher(
        candidates.data.items.find((t) => !t.blocked && t.qualified)?.id ?? "",
      );
  }, [teacherId, candidates.data]);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const row =
        draft?.teacherId === teacherId
          ? draft
          : await api<Substitution>(
              "/substitutions/choose",
              post({ ...base, teacherId }),
            );
      setDraft(row);
      await api(
        "/substitutions/" + row.id + "/confirm",
        post({
          version: row.version,
          teacherAcceptance: true,
          acknowledgeLimit: ack,
        }),
      );
      saved();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }
  const chosen = candidates.data?.items.find((t) => t.id === teacherId);
  return (
    <Modal
      title="Zamena tayinlash"
      subtitle={`${date(l.date)} · ${l.ordinal}-dars · ${l.scopeName} · ${l.subject}`}
      close={close}
      busy={busy}
    >
      <form onSubmit={submit}>
        <Notice tone="amber">
          {g.teacher} · {subReasons[g.reason] ?? g.reason} sababli yo‘q.
        </Notice>
        <p className={s.small}>
          Almashtiruvchi * · yuklama va oldingi zamenalar hisobga olingan
        </p>
        {!candidates.data ? (
          <Loading error={candidates.error} />
        ) : (
          <>
            {candidates.data.items.map((t) => (
              <label className={s.choice} key={t.id}>
                <input
                  type="radio"
                  name="substitute"
                  value={t.id}
                  disabled={!!t.blocked || !t.qualified}
                  checked={teacherId === t.id}
                  onChange={() => setTeacher(t.id)}
                />
                <div>
                  <strong>{t.name}</strong>
                  <small>
                    {t.subjects} · {t.monthCount} zamena · {t.todayCount} bugun
                  </small>
                  {t.warnings.length > 0 && (
                    <small>{t.warnings.join(" · ")}</small>
                  )}
                </div>
                <Tag
                  tone={
                    t.blocked || !t.qualified
                      ? "red"
                      : t.familiar
                        ? "green"
                        : "blue"
                  }
                >
                  {t.blocked ||
                    (!t.qualified
                      ? "Fan mos emas"
                      : t.familiar
                        ? "Tavsiya"
                        : "Bo‘sh")}
                </Tag>
              </label>
            ))}
            {!candidates.data.items.length && (
              <Empty>Almashtirishga mos o‘qituvchi topilmadi.</Empty>
            )}
          </>
        )}
        {chosen?.warnings.length ? (
          <label className={s.choice}>
            <input
              type="checkbox"
              checked={ack}
              onChange={(e) => setAck(e.target.checked)}
            />
            Yuklama haqidagi ogohlantirishlarni ko‘rdim
          </label>
        ) : null}
        <Notice>
          Tasdiqlansa, o‘qituvchiga so‘rov ketadi. Qabul qilgach, tegishli
          kabinetlarda jadval o‘zgarishi ko‘rinadi.
        </Notice>
        {error && (
          <p role="alert" className={s.error}>
            {error}
          </p>
        )}
        <footer>
          <Button disabled={busy} onClick={close}>
            Bekor qilish
          </Button>
          <Button
            primary
            type="submit"
            disabled={
              busy || !teacherId || !!chosen?.blocked || !chosen?.qualified
            }
          >
            Tayinlash
          </Button>
        </footer>
      </form>
    </Modal>
  );
}
