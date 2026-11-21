"use client";
import { useState, useEffect, useDeferredValue } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { api } from "@/lib/api";
import {
  DeputyMeta,
  Approval,
  Approvals,
  DeputyAttendance,
  DeputyRisks,
  DeputyJournal,
  DeputyStudents,
  DeputyStudent,
  DeputyTeachers,
  DeputyTeacher,
  query,
} from "@/lib/deputy";
import { Preview, Write } from "@/lib/bulletin";
import { ApprovalDialog, AttendanceBars } from "./deputy-overview";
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
  Pager,
  Tag,
  Meter,
  useLoad,
  s,
  fmt,
  date,
  post,
  message,
  labels,
  download,
} from "./deputy-ui";
export function ReminderDialog({
  staffId,
  title,
  initial,
  category = "GRADES",
  close,
}: {
  staffId: string;
  title: string;
  initial: string;
  category?: string;
  close: () => void;
}) {
  const [body, setBody] = useState(initial),
    [preview, setPreview] = useState<Preview | null>(null),
    [write, setWrite] = useState<Write | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [sent, setSent] = useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      if (!preview) {
        const w: Write = {
          key: crypto.randomUUID(),
          kind: "MESSAGE",
          category,
          title,
          body,
          selector: {
            profileKind: "STAFF",
            ids: [staffId],
            classIds: [],
            groupIds: [],
          },
          sms: false,
          telegram: false,
          publishAt: new Date(
            Math.floor(Date.now() / 60000) * 60000,
          ).toISOString(),
          pinned: false,
          banner: false,
          requireAck: false,
          version: 0,
        };
        setPreview(await api<Preview>("/bulletin/preview", post(w)));
        setWrite(w);
      } else if (write) {
        const saved = await api<{ id: string; version: number }>(
            "/bulletin/posts",
            post({ ...write, fingerprint: preview.fingerprint }),
          ),
          ready = await api<Preview>(
            "/bulletin/posts/" + saved.id + "/ready",
            post({}),
          );
        await api(
          "/bulletin/posts/" + saved.id + "/submit",
          post({
            key: crypto.randomUUID(),
            version: saved.version,
            reason: "O‘quv jarayoni nazorati: eslatma yuborish",
            fingerprint: ready.fingerprint,
          }),
        );
        setSent(true);
      }
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal title="Eslatma yuborish" subtitle={title} close={close} busy={busy}>
      {sent ? (
        <>
          <Notice tone="green">
            Eslatma yuborildi yoki maktabning tasdiqlash navbatiga qo‘yildi.
          </Notice>
          <footer>
            <Button onClick={close}>Yopish</Button>
          </footer>
        </>
      ) : (
        <form onSubmit={submit}>
          <label className={s.field}>
            Xabar matni
            <textarea
              value={body}
              required
              minLength={5}
              maxLength={4000}
              onChange={(e) => {
                setBody(e.target.value);
                setPreview(null);
              }}
            />
          </label>
          {preview && (
            <Notice>
              Qabul qiluvchilar tekshirildi. Xabar faqat tanlangan xodimning
              kabinetiga yuboriladi.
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
            <Button primary type="submit" disabled={busy}>
              {preview ? "Yuborish" : "Oldindan ko‘rish"}
            </Button>
          </footer>
        </form>
      )}
    </Modal>
  );
}
export function DeputyAttendancePage({ meta }: { meta: DeputyMeta }) {
  const [tab, setTab] = useState("today"),
    [day, setDay] = useState(meta.today),
    [classId, setClass] = useState(""),
    [page, setPage] = useState(1),
    [notice, setNotice] = useState(""),
    [busy, setBusy] = useState(false),
    [reminder, setReminder] = useState<{
      staffId: string;
      title: string;
      initial: string;
    } | null>(null),
    a = useLoad<DeputyAttendance>(
      tab !== "risks"
        ? "/deputy/attendance" + query({ date: day, classId })
        : null,
    ),
    risks = useLoad<DeputyRisks>(
      tab === "risks" ? "/deputy/risks" + query({ classId, page }) : null,
    );
  async function remind(sources: string[]) {
    setBusy(true);
    try {
      let total = 0;
      for (const sourceId of sources) {
        const d = await api<{ count: number }>(
          "/attendance/remind",
          post({ date: day, sourceId }),
        );
        total += d.count;
      }
      setNotice(`${total} ta eslatma tayyorlandi.`);
    } catch (e) {
      setNotice(message(e));
    } finally {
      setBusy(false);
    }
  }
  async function exportFile() {
    try {
      await download(
        tab === "risks" ? "/deputy/risks/export" : "/deputy/attendance/export",
        { date: day, ...(classId ? { classId } : {}) },
        tab === "risks" ? "muammoli-davomat.xlsx" : "maktab-davomati.xlsx",
      );
    } catch (e) {
      setNotice(message(e));
    }
  }
  return (
    <>
      <Heading
        title="Davomat"
        subtitle="Maktab bo‘yicha: kim kelmayapti va qayerda muammo bor"
        actions={
          <ExportButton
            onClick={() => void exportFile()}
            disabled={!meta.permissions.reports?.export}
          />
        }
      />
      <Tabs
        items={[
          ["today", "Bugun"],
          ["classes", "Sinflar bo‘yicha"],
          ["risks", "Muammoli"],
        ]}
        value={tab}
        onChange={(v) => {
          setTab(v);
          setPage(1);
          setNotice("");
        }}
      />
      <div className={s.filters}>
        {tab !== "risks" && (
          <input
            aria-label="Davomat sanasi"
            type="date"
            value={day}
            max={meta.today}
            onChange={(e) => setDay(e.target.value)}
          />
        )}
        <select
          aria-label="Sinf bo‘yicha filtr"
          value={classId}
          onChange={(e) => {
            setClass(e.target.value);
            setPage(1);
          }}
        >
          <option value="">Barcha sinflar</option>
          {meta.classes.map((c) => (
            <option key={c.id} value={c.id}>
              {c.code}
            </option>
          ))}
        </select>
      </div>
      {notice && <Notice>{notice}</Notice>}
      {tab === "risks" ? (
        <>
          {!risks.data ? (
            <Loading error={risks.error} />
          ) : (
            <>
              <Stats
                items={[
                  { label: "Muammoli o‘quvchilar", value: risks.data.total },
                  {
                    label: "Ketma-ket 3+ o‘quv kuni",
                    value: risks.data.consecutive,
                    tone: "red",
                    note: <Tag tone="red">tezkor chora</Tag>,
                  },
                ]}
              />
              <Card title="Maktab bo‘yicha muammoli davomat">
                <Table
                  columns={[
                    "O‘quvchi",
                    "Sinf",
                    "Sinf rahbari",
                    "Ketma-ket",
                    "30 kunda sababsiz",
                    "Amal",
                  ]}
                >
                  {risks.data.items.map((p) => (
                    <tr key={p.studentId}>
                      <td>
                        <strong>{p.name}</strong>
                      </td>
                      <td>
                        <Tag>{p.classCode}</Tag>
                      </td>
                      <td>{p.homeroom}</td>
                      <td>
                        <Tag tone={p.consecutive >= 3 ? "red" : "amber"}>
                          {p.consecutive} kun
                        </Tag>
                      </td>
                      <td>{p.absent} kun</td>
                      <td>
                        <Button
                          disabled={
                            !meta.classes.find((c) => c.id === p.classId)
                              ?.homeroomTeacherId
                          }
                          onClick={() =>
                            setReminder({
                              staffId: meta.classes.find(
                                (c) => c.id === p.classId,
                              )!.homeroomTeacherId!,
                              title: "Davomat bo‘yicha eslatma",
                              initial: `${p.name} · ${p.classCode}: oxirgi 30 kunda ${p.absent} kun sababsiz yo‘qlik qayd etilgan. Holatni ko‘rib chiqing.`,
                            })
                          }
                        >
                          Sinf rahbariga eslatma
                        </Button>
                      </td>
                    </tr>
                  ))}
                </Table>
                {!risks.data.items.length && (
                  <Empty>Muammoli davomat qayd etilmagan.</Empty>
                )}
                <Pager {...risks.data} onChange={setPage} />
                <p className={s.small}>
                  Jurnalda qayd etilgan oxirgi 30 kun: birinchi dars holati, bir
                  kun bir marta hisoblanadi.
                </p>
              </Card>
            </>
          )}
        </>
      ) : !a.data ? (
        <Loading error={a.error} />
      ) : (
        <>
          <Stats
            items={[
              {
                label: "Bugungi davomat",
                value: fmt(a.data.summary.rate, "%"),
                tone: "green",
                note: (
                  <Tag tone="green">
                    {a.data.summary.present} / {a.data.summary.total}
                  </Tag>
                ),
              },
              {
                label: "Kelmadi",
                value: a.data.summary.absent + a.data.summary.excused,
                note: (
                  <Tag>
                    sababli {a.data.summary.excused} · sababsiz{" "}
                    {a.data.summary.absent}
                  </Tag>
                ),
              },
              { label: "Kechikdi", value: a.data.summary.late, tone: "amber" },
              {
                label: "Belgilanmagan sinf",
                value: a.data.summary.missingClasses,
                tone: "red",
                note: (
                  <Tag tone="red">
                    {a.data.classes
                      .filter((c) => c.missing > 0)
                      .map((c) => c.code)
                      .join(", ") || "yo‘q"}
                  </Tag>
                ),
              },
            ]}
          />
          {tab === "today" ? (
            <div className={s.two}>
              <Card
                title="Sinflar bo‘yicha bugungi holat"
                aside={<small>%</small>}
              >
                <AttendanceBars classes={a.data.classes} />
              </Card>
              <Card title="Davomat belgilanmagan">
                <Table columns={["Sinf", "Sinf rahbari", "Amal"]}>
                  {a.data.classes
                    .filter((c) => c.missing > 0)
                    .map((c) => (
                      <tr key={c.id}>
                        <td>{c.code}</td>
                        <td>{c.homeroom}</td>
                        <td>
                          <Button
                            disabled={busy}
                            onClick={() => void remind(c.sources)}
                          >
                            Eslatma
                          </Button>
                        </td>
                      </tr>
                    ))}
                </Table>
                {!a.data.summary.missingClasses && (
                  <Empty>Barcha boshlangan darslar belgilangan.</Empty>
                )}
                <Notice tone="amber">
                  Belgilanmagan darslar bo‘yicha mas’ul o‘qituvchiga eslatma
                  yuborishingiz mumkin.
                </Notice>
              </Card>
            </div>
          ) : (
            <Card title="Sinflar kesimida davomat">
              <Table
                columns={[
                  "Sinf",
                  "Keldi",
                  "Sababli",
                  "Sababsiz",
                  "Kechikdi",
                  "Belgilanmagan",
                  "Davomat",
                ]}
              >
                {a.data.classes.map((c) => (
                  <tr key={c.id}>
                    <td>
                      <strong>{c.code}</strong>
                    </td>
                    <td>{c.present}</td>
                    <td>{c.excused}</td>
                    <td>{c.absent}</td>
                    <td>{c.late}</td>
                    <td>{c.unknown}</td>
                    <td>{fmt(c.rate, "%")}</td>
                  </tr>
                ))}
              </Table>
            </Card>
          )}
        </>
      )}
      {reminder && (
        <ReminderDialog
          {...reminder}
          category="ATTENDANCE"
          close={() => setReminder(null)}
        />
      )}
    </>
  );
}
function JournalRequests() {
  const [revision, refresh] = useState(0),
    [selected, setSelected] = useState<Approval | null>(null),
    [history, setHistory] = useState(false),
    data = useLoad<Approvals>(
      history ? "/deputy/history" : "/deputy/approvals",
      revision,
    );
  const items = data.data?.items.filter((x) => x.kind === "journal") ?? [];
  return (
    <>
      <Card
        title={
          history
            ? "Jurnal bo‘yicha qarorlar"
            : "Kutayotgan tuzatish so‘rovlari"
        }
        aside={
          <Button onClick={() => setHistory(!history)}>
            {history ? "Kutilayotganlar" : "Qaror tarixi"}
          </Button>
        }
      >
        {!data.data && <Loading error={data.error} />}
        {data.data && !data.error && (
          <>
            <Table columns={["Dars", "O‘qituvchi", "Sana", "Holat", "Amal"]}>
              {items.map((x) => (
                <tr key={x.id}>
                  <td>
                    <strong>{x.description}</strong>
                    <small>{x.note}</small>
                  </td>
                  <td>{x.requester}</td>
                  <td>{date(x.date)}</td>
                  <td>
                    <Tag>{labels[x.state] ?? x.state}</Tag>
                  </td>
                  <td>
                    <Button primary={!history} onClick={() => setSelected(x)}>
                      {history ? "Ko‘rish" : "Ko‘rib chiqish"}
                    </Button>
                  </td>
                </tr>
              ))}
            </Table>
            {!items.length && <Empty>Jurnal bo‘yicha so‘rovlar yo‘q.</Empty>}
          </>
        )}
      </Card>
      {selected && (
        <ApprovalDialog
          row={selected}
          history={history}
          close={() => setSelected(null)}
          saved={() => {
            setSelected(null);
            refresh((n) => n + 1);
          }}
        />
      )}
    </>
  );
}
export function DeputyJournalPage({ meta }: { meta: DeputyMeta }) {
  const [tab, setTab] = useState("control"),
    [month, setMonth] = useState(meta.today.slice(0, 7)),
    [classId, setClass] = useState(""),
    [subjectId, setSubject] = useState(""),
    [teacherId, setTeacher] = useState(""),
    [notice, setNotice] = useState(""),
    [opened, setOpened] = useState<DeputyJournal["items"][number] | null>(null),
    [reminder, setReminder] = useState<DeputyJournal["items"][number] | null>(
      null,
    ),
    data = useLoad<DeputyJournal>(
      "/deputy/journal" + query({ month, classId, subjectId, teacherId }),
    ),
    teachers = useLoad<DeputyTeachers>("/deputy/teachers");
  async function exportFile() {
    try {
      await download(
        "/reports/export",
        {
          section: "lessons",
          from: month + "-01",
          to: meta.today,
          format: "xlsx",
          ...(classId ? { classId } : {}),
          ...(subjectId ? { subjectId } : {}),
          ...(teacherId ? { teacherId } : {}),
        },
        "jurnal-nazorati.xlsx",
      );
    } catch (e) {
      setNotice(message(e));
    }
  }
  return (
    <>
      <Heading
        title="Elektron jurnal"
        subtitle="Faqat ko‘rish: jurnalni o‘qituvchi to‘ldiradi, siz nazorat qilasiz"
        actions={
          <ExportButton
            onClick={() => void exportFile()}
            disabled={!meta.permissions.reports?.export}
          />
        }
      />
      <Tabs
        items={[
          ["control", "Jurnal nazorati"],
          ["requests", "Tuzatish so‘rovlari"],
        ]}
        value={tab}
        onChange={setTab}
      />
      {tab === "requests" ? (
        <JournalRequests />
      ) : (
        <>
          <div className={s.filters}>
            <input
              type="month"
              aria-label="Jurnal oyi"
              value={month}
              max={meta.today.slice(0, 7)}
              onChange={(e) => setMonth(e.target.value)}
            />
            <select
              value={classId}
              aria-label="Jurnal sinfi"
              onChange={(e) => setClass(e.target.value)}
            >
              <option value="">Sinf</option>
              {meta.classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.code}
                </option>
              ))}
            </select>
            <select
              value={subjectId}
              aria-label="Jurnal fani"
              onChange={(e) => setSubject(e.target.value)}
            >
              <option value="">Fan</option>
              {meta.subjects.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <select
              value={teacherId}
              aria-label="Jurnal o‘qituvchisi"
              onChange={(e) => setTeacher(e.target.value)}
            >
              <option value="">O‘qituvchi</option>
              {meta.teachers.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </div>
          {notice && <Notice>{notice}</Notice>}
          {!data.data ? (
            <Loading error={data.error} />
          ) : (
            <>
              <Stats
                items={[
                  {
                    label: "To‘ldirish",
                    value: fmt(data.data.summary.rate, "%"),
                    tone: "green",
                  },
                  {
                    label: "To‘ldirilmagan",
                    value: data.data.summary.missing,
                    tone: "red",
                    note: <Tag tone="red">dars</Tag>,
                  },
                  {
                    label: "Kechikib to‘ldirilgan",
                    value: data.data.summary.late,
                    tone: "amber",
                    note: <Tag tone="amber">24 soatdan keyin</Tag>,
                  },
                  {
                    label: "Eng past",
                    value: data.data.items.length
                      ? fmt(
                          Math.min(
                            ...data.data.items.map((x) => x.rate ?? 100),
                          ),
                          "%",
                        )
                      : "—",
                  },
                ]}
              />
              <div className={s.two}>
                <Card
                  title="O‘qituvchilar bo‘yicha to‘ldirish"
                  aside={<small>%</small>}
                >
                  {data.data.items.map((x) => (
                    <div className={s.barRow} key={x.teacherId + ":" + x.subjectId}>
                      <span title={x.teacher}>{x.teacher}</span>
                      <Meter
                        value={x.rate}
                        tone={(x.rate ?? 100) < 95 ? "blue" : "green"}
                      />
                      <b>{fmt(x.rate, "%")}</b>
                    </div>
                  ))}
                  {!data.data.items.length && (
                    <Empty>Tanlangan davrda darslar yo‘q.</Empty>
                  )}
                </Card>
                <Card title="Jurnal intizomi">
                  <Table
                    columns={[
                      "O‘qituvchi",
                      "Fan",
                      "Sinflar",
                      "Jami dars",
                      "To‘ldirilmagan",
                      "Kechikkan",
                      "Amal",
                    ]}
                  >
                    {data.data.items.map((x) => (
                      <tr key={x.teacherId + ":" + x.subjectId}>
                        <td>
                          <strong>{x.teacher}</strong>
                        </td>
                        <td>{x.subject}</td>
                        <td>{x.scope}</td>
                        <td>{x.total}</td>
                        <td>
                          <Tag tone={x.missing ? "red" : "green"}>
                            {x.missing}
                          </Tag>
                        </td>
                        <td>{x.late}</td>
                        <td>
                          <div className={s.actions}>
                            <Button onClick={() => setOpened(x)}>
                              Jurnalni ochish
                            </Button>
                            <Button onClick={() => setReminder(x)}>
                              Eslatma
                            </Button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </Table>
                  {!data.data.items.length && <Empty />}
                </Card>
              </div>
            </>
          )}
        </>
      )}
      {opened && (
        <JournalLessons
          row={opened}
          month={month}
          classId={classId}
          close={() => setOpened(null)}
        />
      )}{" "}
      {reminder && (
        <TeacherReminder row={reminder} close={() => setReminder(null)} />
      )}
    </>
  );
}
function TeacherReminder({
  row,
  close,
}: {
  row: DeputyJournal["items"][number];
  close: () => void;
}) {
  const data = useLoad<{
    items: { id: string; staffId: string; userId: string | null }[];
  }>("/deputy/teachers/recipients" + query({ teacherId: row.teacherId }));
  if (!data.data)
    return (
      <Modal title="Eslatma yuborish" close={close}>
        <Loading error={data.error} />
      </Modal>
    );
  const staff = data.data.items[0];
  return staff ? (
    <ReminderDialog
      staffId={staff.staffId}
      title="Jurnalni to‘ldirish bo‘yicha eslatma"
      initial={`${row.subject} · ${row.scope}: ${row.missing} ta dars jurnali to‘ldirilmagan. Jurnalni tekshirib, to‘ldirishingizni so‘raymiz.`}
      close={close}
    />
  ) : (
    <Modal title="Eslatma yuborish" close={close}>
      <Empty>O‘qituvchi kabineti ulanmagan.</Empty>
    </Modal>
  );
}
function JournalLessons({
  row,
  month,
  classId,
  close,
}: {
  row: DeputyJournal["items"][number];
  month: string;
  classId: string;
  close: () => void;
}) {
  const data = useLoad<{
    items: {
      id: string | null;
      date: string;
      ordinal: number;
      scope: string;
      subject: string;
      teacher: string;
      topic: string | null;
      completedAt: string | null;
    }[];
    total: number;
  }>(
    "/deputy/journal/lessons" +
      query({
        month,
        teacherId: row.teacherId,
        subjectId: row.subjectId,
        classId,
      }),
  );
  return (
    <Modal
      title="Jurnal nazorati"
      subtitle={row.teacher + " · " + row.subject}
      close={close}
      wide
    >
      {!data.data ? (
        <Loading error={data.error} />
      ) : (
        <>
          <Table columns={["Sana", "Dars", "Sinf", "Mavzu", "Holat"]}>
            {data.data.items.map((l, i) => (
              <tr key={l.id ?? i}>
                <td>{date(l.date)}</td>
                <td>{l.ordinal}</td>
                <td>{l.scope}</td>
                <td>{l.topic || "—"}</td>
                <td>
                  <Tag tone={l.topic ? "green" : "red"}>
                    {l.topic ? "To‘ldirilgan" : "To‘ldirilmagan"}
                  </Tag>
                </td>
              </tr>
            ))}
          </Table>
          {!data.data.items.length && <Empty />}
        </>
      )}
      <footer>
        <Button onClick={close}>Yopish</Button>
      </footer>
    </Modal>
  );
}
export function DeputyStudentsPage({ meta }: { meta: DeputyMeta }) {
  const search = useSearchParams(),
    [tab, setTab] = useState(search.get("tab") ?? "ALL"),
    [classId, setClass] = useState(""),
    [q, setQ] = useState(search.get("q") ?? ""),
    deferred = useDeferredValue(q),
    [page, setPage] = useState(1),
    [opened, setOpened] = useState<DeputyStudent | null>(null),
    [contact, setContact] = useState<DeputyStudent | null>(null),
    [notice, setNotice] = useState(""),
    data = useLoad<DeputyStudents>(
      "/deputy/students" + query({ classId, q: deferred, status: tab, page }),
    );
  useEffect(() => setPage(1), [classId, deferred, tab]);
  async function exportFile() {
    try {
      await download(
        "/reports/export",
        {
          section: "students",
          format: "xlsx",
          ...(classId ? { classId } : {}),
        },
        "oquvchilar.xlsx",
      );
    } catch (e) {
      setNotice(message(e));
    }
  }
  return (
    <>
      <Heading
        title="O‘quvchilar"
        subtitle="Maktabdagi o‘quvchilar · sinflar bo‘yicha saralangan"
        actions={
          <ExportButton
            onClick={() => void exportFile()}
            label="Excel (ruxsat bilan)"
            disabled={!meta.permissions.students?.export}
          />
        }
      />
      <Tabs
        value={tab}
        onChange={setTab}
        items={[
          ["ALL", "Hammasi " + (data.data?.summary.all ?? "")],
          ["RISK", "Xavf guruhi " + (data.data?.summary.risk ?? "")],
          ["TASK", "Choraga yetganlar " + (data.data?.summary.task ?? "")],
          ["LEFT", "Ketganlar"],
        ]}
      />
      <Notice>
        Ota-ona telefonlari niqoblangan. Moliya ma’lumotlari bu kabinetda
        ko‘rsatilmaydi.
      </Notice>
      <div className={s.filters}>
        <select
          value={classId}
          aria-label="O‘quvchilar sinfi"
          onChange={(e) => setClass(e.target.value)}
        >
          <option value="">Barcha sinflar</option>
          {meta.classes.map((c) => (
            <option key={c.id} value={c.id}>
              {c.code}
            </option>
          ))}
        </select>
        <input
          type="search"
          aria-label="O‘quvchi qidirish"
          placeholder="O‘quvchi ismi yoki kodi..."
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
      </div>
      {notice && <Notice>{notice}</Notice>}
      <Card
        title="O‘quvchilar"
        aside={<small>{data.data?.total ?? 0} ta</small>}
      >
        {!data.data ? (
          <Loading error={data.error} />
        ) : (
          <>
            <Table
              columns={[
                "O‘quvchi",
                "Sinf",
                "Joriy o‘rtacha ball",
                "Davomat",
                "Jarima / rag‘bat",
                "Holat",
                "Amal",
              ]}
            >
              {data.data.items.map((p) => (
                <tr key={p.id + p.classId}>
                  <td>
                    <strong>{p.name}</strong>
                    <small>{p.studentNo}</small>
                  </td>
                  <td>
                    <Tag>{p.classCode}</Tag>
                  </td>
                  <td>
                    <div className={s.barRow}>
                      <Meter value={p.average} />
                      <b>{fmt(p.average, "%")}</b>
                    </div>
                  </td>
                  <td>{fmt(p.attendance, "%")}</td>
                  <td>{fmt(p.balance)}</td>
                  <td>
                    <Tag
                      tone={p.task ? "amber" : p.absent >= 3 ? "red" : "green"}
                    >
                      {p.task
                        ? "Chora vazifasi"
                        : p.absent >= 3
                          ? "Davomat xavfi"
                          : (labels[p.status] ?? p.status)}
                    </Tag>
                  </td>
                  <td>
                    <div className={s.actions}>
                      <Button onClick={() => setOpened(p)}>Karta</Button>
                      <Button onClick={() => setContact(p)}>Ota-ona</Button>
                    </div>
                  </td>
                </tr>
              ))}
            </Table>
            {!data.data.items.length && <Empty />}
            <Pager {...data.data} onChange={setPage} />
            <p className={s.small}>
              O‘rtacha ball — joriy baholarning o‘rtachasi. Davomat — oxirgi 30
              kunda qayd etilgan kunlar.
            </p>
          </>
        )}
      </Card>
      {opened && (
        <Modal
          title={opened.name}
          subtitle={opened.studentNo + " · " + opened.classCode}
          close={() => setOpened(null)}
        >
          <div className={s.facts}>
            {[
              ["Sinf", opened.classCode],
              ["Sinf rahbari", opened.homeroom],
              ["Joriy o‘rtacha ball", fmt(opened.average, "%")],
              ["Davomat", fmt(opened.attendance, "%")],
              ["Intizom balansi", fmt(opened.balance)],
              ["Holat", labels[opened.status] ?? opened.status],
            ].map(([k, v]) => (
              <div key={k}>
                <span>{k}</span>
                <strong>{v}</strong>
              </div>
            ))}
          </div>
          <footer>
            <Button
              onClick={() => {
                setContact(opened);
                setOpened(null);
              }}
            >
              Ota-ona
            </Button>
            <Button onClick={() => setOpened(null)}>Yopish</Button>
          </footer>
        </Modal>
      )}
      {contact && <Contacts pupil={contact} close={() => setContact(null)} />}
    </>
  );
}
function Contacts({
  pupil,
  close,
}: {
  pupil: DeputyStudent;
  close: () => void;
}) {
  const d = useLoad<{
    items: { name: string; phone: string | null; relationship: string }[];
  }>("/deputy/students/" + pupil.id + "/contacts");
  return (
    <Modal
      title="Ota-ona / vasiy"
      subtitle={pupil.name + " · " + pupil.classCode}
      close={close}
    >
      {!d.data ? (
        <Loading error={d.error} />
      ) : d.data.items.length ? (
        d.data.items.map((g, i) => (
          <div className={s.listItem} key={i}>
            <strong>{g.name}</strong>
            <p>
              {labels[g.relationship] ?? g.relationship} ·{" "}
              {g.phone ?? "Ko‘rish huquqi yo‘q"}
            </p>
          </div>
        ))
      ) : (
        <Empty>Bog‘langan ota-ona topilmadi.</Empty>
      )}
      <footer>
        <Button onClick={close}>Yopish</Button>
      </footer>
    </Modal>
  );
}
export function DeputyTeachersPage({ meta }: { meta: DeputyMeta }) {
  const [q, setQ] = useState(""),
    [subjectId, setSubject] = useState(""),
    [status, setStatus] = useState("ALL"),
    [page, setPage] = useState(1),
    [opened, setOpened] = useState<DeputyTeacher | null>(null),
    [notice, setNotice] = useState(""),
    deferred = useDeferredValue(q),
    d = useLoad<DeputyTeachers>(
      "/deputy/teachers" + query({ q: deferred, subjectId, status, page }),
    );
  useEffect(() => setPage(1), [subjectId, status, deferred]);
  async function exportFile() {
    try {
      await download(
        "/deputy/teachers/export",
        { subjectId: subjectId || undefined, q: deferred, status },
        "oqituvchilar-nazorati.xlsx",
      );
    } catch (e) {
      setNotice(message(e));
    }
  }
  return (
    <>
      <Heading
        title="O‘qituvchilar"
        subtitle="O‘quv faoliyati bo‘yicha ko‘rinish. Maosh va shaxsiy hujjatlar ko‘rsatilmaydi"
        actions={
          <ExportButton
            onClick={() => void exportFile()}
            disabled={!meta.permissions.reports?.export}
          />
        }
      />
      {!d.data ? (
        <Loading error={d.error} />
      ) : (
        <Stats
          items={[
            {
              label: "O‘qituvchilar",
              value: d.data.summary.total,
              note: <Tag tone="green">faol {d.data.summary.active}</Tag>,
            },
            {
              label: "O‘rtacha yuklama",
              value: fmt(d.data.summary.averageLoad, " dars"),
              note: <Tag>shu hafta</Tag>,
            },
            {
              label: "Jurnal 95% dan past",
              value: d.data.summary.lowJournal,
              tone: "red",
            },
          ]}
        />
      )}
      <div className={s.filters}>
        <select
          value={subjectId}
          aria-label="O‘qituvchilar fani"
          onChange={(e) => setSubject(e.target.value)}
        >
          <option value="">Fan</option>
          {meta.subjects.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <select
          value={status}
          aria-label="O‘qituvchi holati"
          onChange={(e) => setStatus(e.target.value)}
        >
          {["ALL", "ACTIVE", "PROBATION", "ON_LEAVE", "LEFT"].map((v) => (
            <option key={v} value={v}>
              {v === "ALL" ? "Holat" : labels[v]}
            </option>
          ))}
        </select>
        <input
          type="search"
          placeholder="O‘qituvchi ismi..."
          aria-label="O‘qituvchi qidirish"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
      </div>
      {notice && <Notice>{notice}</Notice>}
      <Card title="O‘qituvchilar">
        {!d.data ? (
          <Loading error={d.error} />
        ) : (
          <>
            <Table
              columns={[
                "O‘qituvchi",
                "Fan",
                "Sinf rahbari",
                "Yuklama",
                "Jurnal to‘ldirish",
                "Holat",
                "Amal",
              ]}
            >
              {d.data.items.map((t) => (
                <tr key={t.id}>
                  <td>
                    <strong>{t.name}</strong>
                  </td>
                  <td>{t.subjects.map((s) => s.name).join(" · ") || "—"}</td>
                  <td>{t.homeroom.join(", ") || "—"}</td>
                  <td>{t.load} dars</td>
                  <td>
                    <div className={s.barRow}>
                      <Meter value={t.journal} />
                      <b>{fmt(t.journal, "%")}</b>
                    </div>
                  </td>
                  <td>
                    <Tag
                      tone={
                        t.status === "ACTIVE"
                          ? "green"
                          : t.status === "LEFT"
                            ? "muted"
                            : "amber"
                      }
                    >
                      {labels[t.status] ?? t.status}
                    </Tag>
                  </td>
                  <td>
                    <Button onClick={() => setOpened(t)}>Profil</Button>
                  </td>
                </tr>
              ))}
            </Table>
            {!d.data.items.length && <Empty />}
            <Pager {...d.data} onChange={setPage} />
            <p className={s.small}>
              Profil: fan, jadval va jurnal nazorati. Telefon, maosh va shaxsiy
              hujjatlar ko‘rsatilmaydi.
            </p>
          </>
        )}
      </Card>
      {opened && (
        <Modal
          title={opened.name}
          subtitle={opened.employeeNo}
          close={() => setOpened(null)}
        >
          <div className={s.facts}>
            {[
              ["Fanlar", opened.subjects.map((s) => s.name).join(", ") || "—"],
              ["Sinf rahbari", opened.homeroom.join(", ") || "—"],
              ["Shu haftadagi yuklama", opened.load + " dars"],
              ["Jurnal to‘ldirish", fmt(opened.journal, "%")],
              ["Holat", labels[opened.status] ?? opened.status],
            ].map(([k, v]) => (
              <div key={k}>
                <span>{k}</span>
                <strong>{v}</strong>
              </div>
            ))}
          </div>
          <footer>
            <Link
              className={s.button}
              href={"/dashboard/schedule?teacherId=" + opened.id}
            >
              Jadvalni ko‘rish
            </Link>
            <Button onClick={() => setOpened(null)}>Yopish</Button>
          </footer>
        </Modal>
      )}
    </>
  );
}
