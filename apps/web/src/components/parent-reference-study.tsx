"use client";
import { useState } from "react";
import {
  ParentMeta,
  ParentAttendance,
  ParentSchedule,
  ParentExams,
  ParentDiscipline,
} from "@/lib/parent-portal";
import {
  v,
  Header,
  Button,
  Tabs,
  Card,
  Metrics,
  Badge,
  Status,
  Table,
  Empty,
  Notice,
  useData,
  Load,
  useAction,
  downloadPersonal,
  printSchedule,
  schoolDate,
  number,
  shortDate,
  fullDate,
  monthName,
  addDays,
  clock,
  names,
  Pager,
} from "./parent-reference-ui";
import {
  ParentReasonDialog,
  ParentAppealDialog,
} from "./parent-reference-forms";
export function ParentAttendancePage({ meta }: { meta: ParentMeta }) {
  const child = meta.children.find((c) => c.id === meta.childId)!,
    [month, setMonth] = useState(meta.today.slice(0, 7)),
    [tab, setTab] = useState("calendar"),
    [selected, setSelected] = useState(meta.today),
    [open, setOpen] = useState(false),
    [revision, refresh] = useState(0),
    d = useData<ParentAttendance>(
      "/parent-portal/attendance?studentId=" + child.id + "&month=" + month,
      revision,
    ),
    action = useAction();
  const dayCount = new Date(
      Number(month.slice(0, 4)),
      Number(month.slice(5, 7)),
      0,
    ).getDate(),
    offset = (new Date(month + "-01T12:00:00Z").getUTCDay() + 6) % 7,
    selectedDay = d.data?.days.find((day) => day.date === selected),
    recent =
      d.data?.days
        .filter((day) => day.eligible && day.status !== "UNKNOWN")
        .slice()
        .reverse() ?? [];
  function move(n: number) {
    const dt = new Date(month + "-01T12:00:00Z");
    dt.setUTCMonth(dt.getUTCMonth() + n);
    setMonth(dt.toISOString().slice(0, 7));
  }
  return (
    <div className={v.page}>
      <Header
        title="Davomat"
        subtitle={`${child.name} · ${child.class?.code ?? ""}`}
        actions={
          <>
            <Button
              disabled={action.busy}
              onClick={() =>
                void action.run(() =>
                  downloadPersonal("attendance", child.id, { month }),
                )
              }
            >
              ↓ Excel
            </Button>
            <Button primary onClick={() => setOpen(true)}>
              Sabab bildirish
            </Button>
          </>
        }
      />
      <Tabs
        items={[
          ["calendar", "Kalendar"],
          ["history", "Tarix"],
        ]}
        value={tab}
        onChange={setTab}
      />
      {action.error && <Notice tone="red">{action.error}</Notice>}
      <Load {...d} />
      {d.data && (
        <>
          <Metrics
            items={[
              {
                label: "Davomat",
                value: number(d.data.rate, "%"),
                tone: "green",
                note: <Badge tone="green">{monthName(month)}</Badge>,
              },
              {
                label: "Sababli",
                value: d.data.excused + " kun",
                tone: "blue",
              },
              {
                label: "Sababsiz",
                value: d.data.absent,
                tone: d.data.absent ? "red" : "green",
              },
              {
                label: "Kechikish",
                value: d.data.late,
                tone: d.data.late ? "amber" : "green",
              },
            ]}
          />
          {tab === "calendar" ? (
            <div className={`${v.two} ${v.wideLeft}`}>
              <Card>
                <div className={v.calendarNav}>
                  <h2>{monthName(month)}</h2>
                  <div className={v.actions}>
                    <Button onClick={() => move(-1)}>‹</Button>
                    <input
                      aria-label="Davomat oyi"
                      type="month"
                      min="2000-01"
                      max="2099-12"
                      value={month}
                      onChange={(e) =>
                        e.target.value && setMonth(e.target.value)
                      }
                    />
                    <Button onClick={() => move(1)}>›</Button>
                  </div>
                </div>
                <div className={v.calendar}>
                  {[
                    "Dushanba",
                    "Seshanba",
                    "Chorshanba",
                    "Payshanba",
                    "Juma",
                    "Shanba",
                    "Yakshanba",
                  ].map((day) => (
                    <span key={day} className={v.calendarHeader}>
                      {day}
                    </span>
                  ))}
                  {Array.from({ length: offset }, (_, i) => (
                    <span key={"blank" + i} />
                  ))}
                  {Array.from({ length: dayCount }, (_, i) => {
                    const date = month + "-" + String(i + 1).padStart(2, "0"),
                      row = d.data!.days.find((day) => day.date === date),
                      status = row?.eligible ? row.status : "UNKNOWN",
                      rest =
                        new Date(date + "T12:00:00Z").getUTCDay() === 0 &&
                        !row?.eligible;
                    return (
                      <button
                        key={date}
                        className={v.day}
                        data-status={status}
                        data-rest={rest}
                        aria-pressed={selected === date}
                        aria-label={
                          fullDate(date) +
                          " · " +
                          (row?.eligible
                            ? (names[status] ?? status)
                            : "Dars belgilanmagan")
                        }
                        onClick={() => setSelected(date)}
                      >
                        {i + 1}
                      </button>
                    );
                  })}
                </div>
                <p className={v.legend}>
                  <span>■ keldi</span>
                  <span>■ sababli</span>
                  <span>■ dam olish</span>
                </p>
              </Card>
              <div className={v.stack}>
                <Card
                  title={
                    selectedDay
                      ? "Tanlangan kun · " + shortDate(selected)
                      : "Oxirgi yozuvlar"
                  }
                >
                  <Table heads={["Sana", "Izoh", "Holat"]}>
                    {selectedDay
                      ? selectedDay.lessons.map((l, i) => (
                          <tr key={i}>
                            <td>{shortDate(selectedDay.date)}</td>
                            <td>
                              {l.ordinal}-dars · {l.subject}
                            </td>
                            <td>
                              <Status value={l.status} />
                            </td>
                          </tr>
                        ))
                      : recent.slice(0, 5).map((day) => (
                          <tr key={day.date}>
                            <td>{shortDate(day.date)}</td>
                            <td>Barcha darslar</td>
                            <td>
                              <Status value={day.status} />
                            </td>
                          </tr>
                        ))}
                  </Table>
                  {!selectedDay && !recent.length && <Empty />}
                </Card>
                <Card title="Eslatma">
                  <Notice tone="green">
                    Farzandingiz darsga kelolmasa, “Sabab bildirish” orqali sinf
                    rahbariga xabar bering. Sababli deb belgilanishi uchun sinf
                    rahbari tasdiqlaydi.
                  </Notice>
                </Card>
              </div>
            </div>
          ) : (
            <Card title="Davomat tarixi">
              <Table heads={["Sana", "Darslar", "Holat"]}>
                {recent.map((day) => (
                  <tr key={day.date}>
                    <td>{fullDate(day.date)}</td>
                    <td>{day.lessons.length} ta dars</td>
                    <td>
                      <Status value={day.status} />
                    </td>
                  </tr>
                ))}
              </Table>
              {d.data.excuses.length > 0 && (
                <>
                  <h2 style={{ marginTop: 18 }}>Yuborilgan sabablar</h2>
                  <Table heads={["Dan", "Gacha", "Sabab", "Holat"]}>
                    {d.data.excuses.map((e) => (
                      <tr key={e.id}>
                        <td>{fullDate(e.startDate)}</td>
                        <td>{fullDate(e.endDate)}</td>
                        <td>{names[e.reason] ?? e.reason}</td>
                        <td>
                          <Status value={e.status} />
                        </td>
                      </tr>
                    ))}
                  </Table>
                </>
              )}
              {!recent.length && !d.data.excuses.length && <Empty />}
            </Card>
          )}
        </>
      )}
      {open && (
        <ParentReasonDialog
          childId={child.id}
          childName={`${child.name} · ${child.class?.code ?? ""}`}
          today={meta.today}
          onClose={() => setOpen(false)}
          onDone={() => {
            setOpen(false);
            refresh((n) => n + 1);
          }}
        />
      )}
    </div>
  );
}
export function ParentDisciplinePage({ meta }: { meta: ParentMeta }) {
  const child = meta.children.find((c) => c.id === meta.childId)!,
    [tab, setTab] = useState("records"),
    [page, setPage] = useState(1),
    [rev, refresh] = useState(0),
    [appeal, setAppeal] = useState<ParentDiscipline["records"][number] | null>(
      null,
    ),
    d = useData<ParentDiscipline>(
      "/parent-portal/discipline?studentId=" + child.id + "&page=" + page,
      rev,
    ),
    awards = d.data?.config.awards ?? [],
    reward = d.data?.summary.reward ?? 0,
    achieved = [...awards]
      .sort((a, b) => b.threshold - a.threshold)
      .find((a) => reward >= a.threshold),
    next = [...awards]
      .sort((a, b) => a.threshold - b.threshold)
      .find((a) => reward < a.threshold);
  const award = (
    <>
      <div>
        {awards.map((a) => (
          <div key={a.key} className={v.row}>
            <div>
              <strong>{a.name}</strong>
              {reward < a.threshold && (
                <small>
                  {number(reward)} / {a.threshold} ball
                </small>
              )}
            </div>
            {reward >= a.threshold ? (
              <Badge tone="green">olindi ✓</Badge>
            ) : (
              <Badge tone="amber">{a.threshold - reward} ball qoldi</Badge>
            )}
          </div>
        ))}
      </div>
      {next && (
        <div
          className={v.progress}
          aria-label={next.name + " darajasi"}
          style={{ margin: "10px 0" }}
        >
          <i
            style={{
              width: Math.min(100, (reward / next.threshold) * 100) + "%",
            }}
          />
        </div>
      )}
      <Notice tone="green">
        Boshqa o‘quvchilarning balli va o‘rni ko‘rinmaydi.
      </Notice>
    </>
  );
  return (
    <div className={v.page}>
      <Header
        title="Intizom"
        subtitle={child.name + " · jarima va rag‘bat ballari"}
        actions={
          <Button onClick={() => setTab("awards")}>
            Taqdirlash darajalari
          </Button>
        }
      />
      <Tabs
        items={[
          ["records", "Yozuvlar"],
          ["awards", "Taqdirlash"],
        ]}
        value={tab}
        onChange={setTab}
      />
      <Load {...d} />
      {d.data && (
        <>
          <Metrics
            items={[
              {
                label: "Intizom balansi",
                value:
                  (d.data.summary.net > 0 ? "+" : "") +
                  number(d.data.summary.net),
                tone: d.data.summary.net < 0 ? "red" : "green",
              },
              {
                label: "Rag‘bat",
                value: "+" + number(d.data.summary.reward),
                tone: "green",
              },
              {
                label: "Jarima",
                value: "−" + number(d.data.summary.penalty),
                tone: "red",
              },
              {
                label: "Daraja",
                value: achieved?.name ?? "Boshlang‘ich",
                small: true,
                note: next ? (
                  <Badge>
                    {next.name}gacha {next.threshold - reward} ball
                  </Badge>
                ) : (
                  <Badge tone="green">Eng yuqori daraja</Badge>
                ),
              },
            ]}
          />
          {tab === "records" ? (
            <div className={`${v.two} ${v.wideLeft}`}>
              <Card title="Yozuvlar" hint="ota-ona va o‘quvchi ko‘radi">
                <Table
                  heads={[
                    "Sana",
                    "Mezon",
                    "Kim va qayerda",
                    "Ball",
                    "Holat",
                    "",
                  ]}
                >
                  {d.data.records.map((r) => (
                    <tr key={r.id}>
                      <td>{shortDate(r.eventDate)}</td>
                      <td>{r.criterionName}</td>
                      <td>
                        {r.teacherName ?? "—"}
                        {r.lesson && (
                          <small>
                            {r.lesson.subjectName} · {r.lesson.ordinal}-dars
                          </small>
                        )}
                      </td>
                      <td data-tone={r.kind === "PENALTY" ? "red" : "green"}>
                        {r.kind === "PENALTY" ? "−" : "+"}
                        {r.points}
                      </td>
                      <td>
                        {r.appeal ? (
                          <Badge tone="amber">E’tiroz ko‘rib chiqilmoqda</Badge>
                        ) : (
                          <Status value={r.voidedAt ? "VOID" : r.status} />
                        )}
                      </td>
                      <td>
                        {r.canAppeal && (
                          <Button onClick={() => setAppeal(r)}>
                            E’tiroz bildirish
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))}
                </Table>
                {!d.data.records.length && <Empty />}
                <Pager
                  page={page}
                  hasNext={page < d.data.pages}
                  setPage={setPage}
                />
              </Card>
              <Card title="Taqdirlash">{award}</Card>
            </div>
          ) : (
            <Card title="Taqdirlash darajalari">{award}</Card>
          )}
        </>
      )}
      {appeal && (
        <ParentAppealDialog
          record={appeal}
          onClose={() => setAppeal(null)}
          onDone={() => {
            setAppeal(null);
            refresh((n) => n + 1);
          }}
        />
      )}
    </div>
  );
}
export function ParentSchedulePage({ meta }: { meta: ParentMeta }) {
  const child = meta.children.find((c) => c.id === meta.childId)!,
    [day, setDay] = useState(meta.today),
    [tab, setTab] = useState("week"),
    d = useData<ParentSchedule>(
      "/parent-portal/schedule?studentId=" + child.id + "&date=" + day,
    ),
    action = useAction(),
    offset = (new Date(day + "T12:00:00Z").getUTCDay() + 6) % 7,
    monday = addDays(day, -offset),
    days = Array.from({ length: 6 }, (_, i) => addDays(monday, i)),
    items = d.data?.items ?? [],
    today = items.filter((i) => i.date === meta.today),
    homework = items.filter((i) => i.homework && !i.cancelled),
    ordinals = Array.from(
      { length: Math.max(6, ...items.map((i) => i.slot.ordinal)) },
      (_, i) => i + 1,
    ),
    color = (s: string) => [...s].reduce((n, c) => n + c.charCodeAt(0), 0) % 4;
  return (
    <div className={v.page}>
      <Header
        title="Dars jadvali"
        subtitle={
          tab === "week"
            ? `${child.name} · ${child.class?.code ?? ""} · ${shortDate(monday)}–${shortDate(addDays(monday, 5))}`
            : "Uy vazifalari va mavzular"
        }
        actions={
          <>
            <Button
              disabled={action.busy}
              onClick={() =>
                void action.run(() =>
                  downloadPersonal("schedule", child.id, { date: day }),
                )
              }
            >
              ↓ PDF
            </Button>
            <Button
              disabled={action.busy}
              onClick={() =>
                void action.run(() => printSchedule(child.id, day))
              }
            >
              Chop etish
            </Button>
          </>
        }
      />
      <Tabs
        items={[
          ["week", "Hafta"],
          ["homework", "Uy vazifalari"],
        ]}
        value={tab}
        onChange={setTab}
      />
      <div className={v.actions}>
        <Button onClick={() => setDay(addDays(day, -7))}>‹</Button>
        <input
          aria-label="Jadval sanasi"
          type="date"
          value={day}
          onChange={(e) => e.target.value && setDay(e.target.value)}
        />
        <Button onClick={() => setDay(addDays(day, 7))}>›</Button>
      </div>
      {action.error && <Notice tone="red">{action.error}</Notice>}
      <Load {...d} />
      {d.data &&
        (tab === "week" ? (
          <div className={v.scheduleGrid}>
            <Card
              title="Haftalik jadval"
              hint={
                days.includes(meta.today) ? "Bugungi kun ajratilgan" : undefined
              }
            >
              <div className={v.weekWrap}>
                <table className={v.weekTable}>
                  <thead>
                    <tr>
                      <th />
                      {[
                        "Dushanba",
                        "Seshanba",
                        "Chorshanba",
                        "Payshanba",
                        "Juma",
                        "Shanba",
                      ].map((name, i) => (
                        <th key={name} data-current={days[i] === meta.today}>
                          {name}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {ordinals.map((n) => (
                      <tr key={n}>
                        <td>
                          {n}-dars
                          <small>
                            {items.find((l) => l.slot.ordinal === n)
                              ? clock(
                                  items.find((l) => l.slot.ordinal === n)!.slot
                                    .startMinute,
                                )
                              : ""}
                          </small>
                        </td>
                        {days.map((date) => {
                          const lessons = items.filter(
                            (l) => l.date === date && l.slot.ordinal === n,
                          );
                          return (
                            <td
                              key={date}
                              data-color={
                                lessons.length
                                  ? color(lessons[0].subject)
                                  : undefined
                              }
                              data-cancelled={
                                lessons.length > 0 &&
                                lessons.every((l) => l.cancelled)
                              }
                            >
                              {lessons.map((l) => (
                                <div key={l.id}>
                                  <strong>{l.subject}</strong>
                                  <small>
                                    {l.room || "Xona belgilanmagan"}
                                  </small>
                                  {l.substitution && (
                                    <small>Almashtirilgan</small>
                                  )}
                                  {l.cancelled && <small>Bekor qilingan</small>}
                                </div>
                              ))}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {items.some((i) => i.substitution) && (
                <Notice tone="amber">
                  Jadvaldagi dars almashtirishlar ko‘rsatilgan. Eng so‘nggi
                  ma’lumotlar maktab jadvalidan olinadi.
                </Notice>
              )}
              {!items.length && (
                <Empty>Bu hafta uchun e’lon qilingan jadval yo‘q.</Empty>
              )}
            </Card>
            <div className={v.stack}>
              <Card title="Bugun">
                {today.map((l) => (
                  <div className={v.row} key={l.id}>
                    <strong>
                      {l.slot.ordinal}-dars {l.subject}
                    </strong>
                    <Status value={l.cancelled ? "CANCELLED" : l.attendance} />
                  </div>
                ))}
                {!today.length && <Empty>Bugun dars topilmadi.</Empty>}
              </Card>
              <Card title="Jadval haqida">
                <small>
                  Jadvalni maktab tuzadi. Dars va xona o‘zgarishlari shu yerda
                  ko‘rinadi.
                </small>
              </Card>
            </div>
          </div>
        ) : (
          <div className={v.two}>
            <Card title="Uy vazifalari">
              <Table heads={["Sana", "Fan", "Vazifa", "Holat"]}>
                {homework.map((l) => (
                  <tr key={l.id}>
                    <td>
                      <Badge>{shortDate(l.date)}</Badge>
                    </td>
                    <td>{l.subject}</td>
                    <td>{l.homework}</td>
                    <td>Berilgan</td>
                  </tr>
                ))}
              </Table>
              {!homework.length && (
                <Empty>Bu haftada uy vazifasi kiritilmagan.</Empty>
              )}
            </Card>
            <Card title="Bugungi mavzular">
              {today
                .filter((l) => l.topic && !l.cancelled)
                .map((l) => (
                  <div className={v.row} key={l.id}>
                    <div>
                      <strong>{l.subject}</strong>
                      <small>{l.topic}</small>
                    </div>
                  </div>
                ))}
              {!today.some((l) => l.topic && !l.cancelled) && (
                <Empty>Mavzu kiritilmagan.</Empty>
              )}
            </Card>
          </div>
        ))}
    </div>
  );
}
export function ParentExamPage({ meta }: { meta: ParentMeta }) {
  const child = meta.children.find((c) => c.id === meta.childId)!,
    [tab, setTab] = useState("upcoming"),
    [page, setPage] = useState(1),
    d = useData<ParentExams>(
      "/parent-portal/exams?studentId=" + child.id + "&page=" + page,
    ),
    action = useAction(),
    upcoming =
      d.data?.items.filter((e) => schoolDate(e.endsAt) >= meta.today) ?? [],
    results = d.data?.items.filter((e) => e.results.length) ?? [],
    next = [...upcoming].sort((a, b) =>
      a.startsAt.localeCompare(b.startsAt),
    )[0],
    days = (date: string) =>
      Math.max(
        0,
        Math.ceil(
          (Date.parse(schoolDate(date) + "T00:00:00Z") -
            Date.parse(meta.today + "T00:00:00Z")) /
            86400000,
        ),
      ),
    scores = results.flatMap((e) =>
      e.results.flatMap((r) => (r.percent === null ? [] : [r.percent])),
    );
  return (
    <div className={v.page}>
      <Header
        title="Imtihonlar"
        subtitle={child.name + " · yaqinlashayotgan va natijalar"}
        actions={
          <Button
            disabled={action.busy}
            onClick={() =>
              void action.run(() =>
                downloadPersonal("exams", child.id, { page }),
              )
            }
          >
            ↓ PDF
          </Button>
        }
      />
      <Tabs
        items={[
          ["upcoming", "Yaqinlashayotgan"],
          ["results", "Natijalar"],
        ]}
        value={tab}
        onChange={setTab}
      />
      {action.error && <Notice tone="red">{action.error}</Notice>}
      <Load {...d} />
      {d.data && (
        <>
          <Metrics
            items={[
              {
                label: "Yaqin imtihon",
                value: next ? days(next.startsAt) + " kun" : "—",
                tone: "amber",
                note: next ? (
                  <Badge tone="amber">{next.name}</Badge>
                ) : undefined,
              },
              {
                label: "Keyingi imtihon sanasi",
                value: next ? fullDate(next.startsAt) : "—",
                small: true,
              },
              {
                label: "E’lon qilingan natijalar",
                value: number(
                  scores.length
                    ? scores.reduce((a, b) => a + b, 0) / scores.length
                    : null,
                  "%",
                ),
                tone: "green",
              },
            ]}
          />
          {tab === "upcoming" ? (
            <div className={v.two}>
              <Card title="Imtihon jadvali">
                <Table heads={["Sana", "Imtihon", "Vaqt va xona", "Qoldi"]}>
                  {upcoming.map((e) => (
                    <tr key={e.id}>
                      <td>{shortDate(e.startsAt)}</td>
                      <td>{e.name}</td>
                      <td>
                        {new Date(e.startsAt).toLocaleTimeString("uz-UZ", {
                          timeZone: "Asia/Tashkent",
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                        {e.room && <small>{e.room}</small>}
                      </td>
                      <td>
                        <Badge tone={days(e.startsAt) <= 3 ? "amber" : "blue"}>
                          {days(e.startsAt)} kun
                        </Badge>
                      </td>
                    </tr>
                  ))}
                </Table>
                {!upcoming.length && <Empty>Yaqin imtihon topilmadi.</Empty>}
              </Card>
              <Card title="So‘nggi natijalar">
                {results.slice(0, 5).map((e) => (
                  <div className={v.row} key={e.id}>
                    <div>
                      <strong>{e.name}</strong>
                      <small>{shortDate(e.startsAt)}</small>
                    </div>
                    <strong data-tone="green">
                      {e.results.map((r) => number(r.percent)).join(", ")}
                    </strong>
                  </div>
                ))}
                {!results.length && (
                  <Empty>Natija hali e’lon qilinmagan.</Empty>
                )}
              </Card>
            </div>
          ) : (
            <Card title="Imtihon natijalari">
              <Table heads={["Sana", "Imtihon", "Natija"]}>
                {results.map((e) => (
                  <tr key={e.id}>
                    <td>{fullDate(e.startsAt)}</td>
                    <td>{e.name}</td>
                    <td data-tone="green">
                      {e.results.map((r) => number(r.percent, "%")).join(", ")}
                    </td>
                  </tr>
                ))}
              </Table>
              {!results.length && <Empty />}
            </Card>
          )}
          <Pager page={page} hasNext={d.data.hasNext} setPage={setPage} />
        </>
      )}
    </div>
  );
}
