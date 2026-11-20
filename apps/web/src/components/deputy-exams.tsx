"use client";
import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import { DeputyMeta, query } from "@/lib/deputy";
import { ExamCatalog, examIso } from "@/lib/exams";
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
  useLoad,
  s,
  fmt,
  date,
  post,
  message,
  download,
} from "./deputy-ui";
type ExamSchedule = {
  items: {
    id: string;
    name: string;
    startsAt: string;
    endsAt: string;
    subject: string;
    classes: string[];
    room: string | null;
    status: string;
    graded: number;
    participants: number;
    gradingDeadline: string | null;
    version: number;
  }[];
  summary: { week: number; noRoom: number; missingResults: number };
  date: string;
};
const shift = (d: string, n: number) =>
  new Date(Date.parse(d + "T12:00:00Z") + n * 86400000)
    .toISOString()
    .slice(0, 10);
export function DeputyExamsPage({ meta }: { meta: DeputyMeta }) {
  const [tab, setTab] = useState("schedule"),
    [week, setWeek] = useState(() => {
      const day = new Date(meta.today + "T12:00:00Z").getUTCDay() || 7;
      return shift(meta.today, 1 - day);
    }),
    [create, setCreate] = useState(false),
    [rev, refresh] = useState(0),
    [error, setError] = useState(""),
    d = useLoad<ExamSchedule>("/deputy/exams" + query({ date: week }), rev),
    catalog = useLoad<ExamCatalog>("/exams/catalog");
  async function exportFile() {
    try {
      await download("/deputy/exams/export", { date: week }, "imtihonlar.pdf");
    } catch (e) {
      setError(message(e));
    }
  }
  return (
    <>
      <Heading
        title="Imtihonlar"
        subtitle="Imtihon jadvalini tuzasiz, natijani o‘qituvchi kiritadi"
        actions={
          <>
            <ExportButton
              label="PDF"
              disabled={!meta.permissions.reports?.export}
              onClick={() => void exportFile()}
            />
            <Button
              primary
              disabled={!catalog.data || !meta.permissions.exams?.create}
              onClick={() => setCreate(true)}
            >
              + Imtihon yaratish
            </Button>
          </>
        }
      />
      <Tabs
        value={tab}
        onChange={setTab}
        items={[
          ["schedule", "Jadval"],
          ["results", "Natijalar nazorati"],
        ]}
      />
      <div className={s.filters}>
        <Button onClick={() => setWeek(shift(week, -7))}>
          ‹ Oldingi hafta
        </Button>
        <input
          type="date"
          aria-label="Imtihon haftasi"
          value={week}
          onChange={(e) => setWeek(e.target.value)}
        />
        <Button onClick={() => setWeek(shift(week, 7))}>Keyingi hafta ›</Button>
      </div>
      {error && (
        <p role="alert" className={s.error}>
          {error}
        </p>
      )}
      {!d.data ? (
        <Loading error={d.error} />
      ) : (
        <>
          <Stats
            items={[
              { label: "Shu hafta", value: d.data.summary.week },
              {
                label: "Xona tayinlanmagan",
                value: d.data.summary.noRoom,
                tone: "amber",
              },
              {
                label: "Natija kiritilmagan",
                value: d.data.summary.missingResults,
                tone: "red",
              },
            ]}
          />
          {tab === "schedule" ? (
            <>
              <Card
                title={
                  "Haftalik imtihonlar: " +
                  date(week) +
                  " – " +
                  date(shift(week, 5))
                }
              >
                <div className={s.weekCards}>
                  {["Dush", "Sesh", "Chor", "Pay", "Juma", "Shan"].map(
                    (day, n) => (
                      <section className={s.weekDay} key={day}>
                        <strong>
                          {day} {Number(shift(week, n).slice(8))}
                        </strong>
                        {d
                          .data!.items.filter(
                            (e) =>
                              new Intl.DateTimeFormat("sv-SE", {
                                timeZone: "Asia/Tashkent",
                              }).format(new Date(e.startsAt)) ===
                              shift(week, n),
                          )
                          .map((e) => (
                            <div className={s.examEvent} key={e.id}>
                              <strong>{e.name}</strong>
                              <small>
                                {e.subject} · {e.classes.join(", ")}
                              </small>
                              <small>
                                {new Intl.DateTimeFormat("uz-UZ", {
                                  timeZone: "Asia/Tashkent",
                                  hour: "2-digit",
                                  minute: "2-digit",
                                }).format(new Date(e.startsAt))}{" "}
                                · {e.room ?? "Xona tayinlanmagan"}
                              </small>
                            </div>
                          ))}
                      </section>
                    ),
                  )}
                </div>
              </Card>
              <div style={{ height: 16 }} />
            </>
          ) : null}
          <Card
            title={
              tab === "results"
                ? "Imtihon natijalari nazorati"
                : "Imtihonlar jadvali"
            }
          >
            <Table
              columns={
                tab === "results"
                  ? [
                      "Sana",
                      "Imtihon",
                      "Sinflar",
                      "Baholangan",
                      "Muddat",
                      "Holat",
                    ]
                  : ["Sana", "Fan / imtihon", "Sinflar", "Xona", "Holat"]
              }
            >
              {d.data.items.map((e) => (
                <tr key={e.id}>
                  <td>{date(e.startsAt)}</td>
                  <td>
                    <strong>{e.subject}</strong>
                    <small>{e.name}</small>
                  </td>
                  <td>{e.classes.join(", ") || "—"}</td>
                  {tab === "results" ? (
                    <>
                      <td>
                        {e.graded} / {e.participants}
                      </td>
                      <td>
                        {e.gradingDeadline
                          ? date(e.gradingDeadline)
                          : "Belgilanmagan"}
                      </td>
                    </>
                  ) : (
                    <td>{e.room ?? "Xona tayinlanmagan"}</td>
                  )}
                  <td>
                    <Tag
                      tone={
                        ["PUBLISHED", "APPROVED"].includes(e.status)
                          ? "green"
                          : e.status === "DRAFT"
                            ? "amber"
                            : "blue"
                      }
                    >
                      {e.status === "DRAFT"
                        ? "Qoralama"
                        : e.status === "PLANNED"
                          ? "Tayyor"
                          : e.status === "GRADING"
                            ? "Baholashda"
                            : e.status === "PUBLISHED"
                              ? "E’lon qilingan"
                              : e.status === "APPROVED"
                                ? "Tasdiqlangan"
                                : e.status}
                    </Tag>
                  </td>
                </tr>
              ))}
            </Table>
            {!d.data.items.length && (
              <Empty>Tanlangan haftada imtihon yo‘q.</Empty>
            )}
          </Card>
        </>
      )}
      {create && catalog.data && (
        <CreateExam
          catalog={catalog.data}
          meta={meta}
          close={() => setCreate(false)}
          saved={() => {
            setCreate(false);
            refresh((n) => n + 1);
          }}
        />
      )}
    </>
  );
}
function CreateExam({
  catalog,
  meta,
  close,
  saved,
}: {
  catalog: ExamCatalog;
  meta: DeputyMeta;
  close: () => void;
  saved: () => void;
}) {
  const key = useRef(crypto.randomUUID()),
    [name, setName] = useState(""),
    [purpose, setPurpose] = useState("CONTROL"),
    [subject, setSubject] = useState(""),
    [selected, setSelected] = useState<string[]>([]),
    [day, setDay] = useState(meta.today),
    [start, setStart] = useState("09:00"),
    [duration, setDuration] = useState(45),
    [room, setRoom] = useState(""),
    [invigilator, setInvigilator] = useState(""),
    [deadline, setDeadline] = useState(meta.today),
    [reason, setReason] = useState(""),
    [publish, setPublish] = useState(true),
    [preview, setPreview] = useState<{
      warnings: string[];
      students: number;
    } | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const year = meta.year?.id ?? catalog.years[0]?.id,
    terms = catalog.terms.filter(
      (t) =>
        t.academicYearId === year &&
        t.status !== "CLOSED" &&
        t.startDate.slice(0, 10) <= day &&
        t.endDate.slice(0, 10) >= day,
    ),
    courses = catalog.courses.filter(
      (c) => c.academicYearId === year && c.subjectId === subject,
    );
  useEffect(() => {
    setPreview(null);
  }, [
    name,
    purpose,
    subject,
    selected,
    day,
    start,
    duration,
    room,
    invigilator,
    deadline,
    reason,
    publish,
  ]);
  function input() {
    const startsAt = examIso(day + "T" + start),
      endsAt = new Date(Date.parse(startsAt) + duration * 60000).toISOString();
    return {
      requestKey: key.current,
      name,
      kind:
        purpose === "QUARTER"
          ? "QUARTER"
          : purpose === "FINAL"
            ? "ANNUAL"
            : "INTERIM",
      purpose,
      mode: "PAPER",
      academicYearId: year,
      termId: terms[0]?.id,
      subjectId: subject,
      startsAt,
      endsAt,
      duration,
      ...(room ? { roomId: room } : {}),
      ...(invigilator ? { invigilatorId: invigilator } : {}),
      maximumAttempts: 1,
      retakeRule: "BEST",
      countInJournal: false,
      assessmentKind: "CONTROL",
      conflictReason: "",
      scopes: selected.map((sourceId) => ({ sourceId })),
      reason,
      selection: "NONE",
      publishNow: publish,
      visibility: "PUBLISHED",
      gradingDeadline: examIso(deadline + "T23:59"),
    };
  }
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const body = input();
      if (!preview) setPreview(await api("/exam-studio/preview", post(body)));
      else {
        await api("/exam-studio/create", post(body));
        saved();
      }
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal
      title="Imtihon yaratish"
      subtitle="Sinf, xona va nazoratchining vaqti tekshiriladi"
      close={close}
      busy={busy}
    >
      <form onSubmit={submit}>
        <div className={s.fields}>
          <label className={s.field}>
            Nomi *
            <input
              value={name}
              required
              maxLength={160}
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          <label className={s.field}>
            Turi
            <select
              value={purpose}
              onChange={(e) => setPurpose(e.target.value)}
            >
              <option value="CONTROL">Nazorat ishi</option>
              <option value="QUARTER">Chorak yakuniy</option>
              <option value="FINAL">Yillik yakuniy</option>
            </select>
          </label>
          <label className={s.field}>
            Fan *
            <select
              required
              value={subject}
              onChange={(e) => {
                setSubject(e.target.value);
                setSelected([]);
              }}
            >
              <option value="">Fanni tanlang</option>
              {catalog.subjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
          <label className={s.field}>
            Sana *
            <input
              type="date"
              required
              min={meta.today}
              value={day}
              onChange={(e) => setDay(e.target.value)}
            />
          </label>
        </div>
        <label className={s.field}>
          Sinf / guruh(lar) *
          <select
            multiple
            required
            value={selected}
            size={Math.min(4, Math.max(2, courses.length))}
            onChange={(e) =>
              setSelected(Array.from(e.target.selectedOptions, (o) => o.value))
            }
          >
            {courses.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        <div className={s.fields}>
          <label className={s.field}>
            Boshlanish vaqti
            <input
              type="time"
              required
              value={start}
              onChange={(e) => setStart(e.target.value)}
            />
          </label>
          <label className={s.field}>
            Davomiyligi (daqiqa)
            <input
              type="number"
              required
              min={5}
              max={360}
              value={duration}
              onChange={(e) => setDuration(Number(e.target.value))}
            />
          </label>
          <label className={s.field}>
            Xona
            <select value={room} onChange={(e) => setRoom(e.target.value)}>
              <option value="">Tayinlanmagan</option>
              {catalog.rooms.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </select>
          </label>
          <label className={s.field}>
            Nazoratchi
            <select
              value={invigilator}
              onChange={(e) => setInvigilator(e.target.value)}
            >
              <option value="">Tayinlanmagan</option>
              {catalog.teachers.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </select>
          </label>
          <label className={s.field}>
            Maksimal ball
            <input
              value="100"
              readOnly
              title="Qog‘ozdagi imtihon: 100 ballik shkala"
            />
          </label>
          <label className={s.field}>
            Natija kiritish muddati
            <input
              type="date"
              required
              min={day}
              value={deadline}
              onChange={(e) => setDeadline(e.target.value)}
            />
          </label>
        </div>
        <label className={s.field}>
          Yaratish sababi *
          <input
            required
            minLength={5}
            maxLength={300}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
        </label>
        <label className={s.choice}>
          <input
            type="checkbox"
            checked={publish}
            onChange={(e) => setPublish(e.target.checked)}
          />
          Jadvalga e’lon qilish
        </label>
        {preview && (
          <Notice tone={preview.warnings.length ? "amber" : "green"}>
            {preview.warnings.length
              ? preview.warnings.join(" ")
              : "To‘qnashuv yo‘q. Qamrov va vaqtlar tekshirildi."}{" "}
            {preview.students} nafar o‘quvchi.
          </Notice>
        )}
        {!terms.length && (
          <Notice tone="amber">
            Tanlangan sana uchun ochiq chorak topilmadi.
          </Notice>
        )}
        {error && (
          <p className={s.error} role="alert">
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
              busy ||
              !terms.length ||
              !selected.length ||
              !!preview?.warnings.length
            }
          >
            {preview ? "Imtihonni yaratish" : "Tekshirish"}
          </Button>
        </footer>
      </form>
    </Modal>
  );
}
