"use client";
import { FormEvent, useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import {
  ChevronLeft,
  ChevronRight,
  X,
  ArrowLeft,
  LogOut,
  CalendarDays,
} from "lucide-react";
import { api } from "@/lib/api";
import { ttPost, ttTime } from "@/lib/timetable";
import { staffDownload } from "@/lib/staff-directory";
import {
  Absence,
  SubCandidate,
  SubDay,
  SubGroup,
  SubLesson,
  SubMeta,
  SubReport,
  Substitution,
  shiftSubDate,
  subDate,
  subDecisions,
  subReasons,
  subStatuses,
  subToday,
} from "@/lib/substitutions";
import { Dialog } from "./student-controls";
import s from "./substitutions.module.css";
type Access = {
  manage: boolean;
  report: boolean;
  personal: boolean;
  smsReady: boolean;
};
type AbsencePage = {
  items: Absence[];
  total: number;
  page: number;
  hasNext: boolean;
};
const message = (e: unknown) =>
  e instanceof Error ? e.message : "Amal bajarilmadi. Qayta urinib ko‘ring.";
export function SubstitutionWorkspace({ name }: { name: string }) {
  return (
    <div className="journal-personal">
      <header className="topbar">
        <strong>MaktabCRM</strong>
        <span>{name}</span>
        <Link href="/dashboard">Kabinet</Link>
        <Link href="/dashboard/inbox">Xabarlar</Link>
        <button
          aria-label="Tizimdan chiqish"
          onClick={() =>
            void api("/auth/logout", ttPost({})).then(() =>
              window.location.assign("/login"),
            )
          }
        >
          <LogOut size={18} />
        </button>
      </header>
      <main>
        <Substitutions />
      </main>
    </div>
  );
}
export function Substitutions({readOnly=false}:{readOnly?:boolean}={}) {
  const [access, setAccess] = useState<Access | null>(null),
    [meta, setMeta] = useState<SubMeta | null>(null),
    [tab, setTab] = useState("DAY"),
    [date, setDate] = useState(subToday),
    [day, setDay] = useState<SubDay | null>(null),
    [absences, setAbsences] = useState<AbsencePage | null>(null),
    [report, setReport] = useState<SubReport | null>(null),
    [q, setQ] = useState(""),
    [from, setFrom] = useState(""),
    [to, setTo] = useState(""),
    [reason, setReason] = useState(""),
    [status, setStatus] = useState("ALL"),
    [teacher, setTeacher] = useState(""),
    [classId, setClass] = useState(""),
    [page, setPage] = useState(1),
    [selected, setSelected] = useState<SubLesson | null>(null),
    [form, setForm] = useState<Absence | "NEW" | null>(null),
    [rev, setRev] = useState(0),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [cancelling, setCancelling] = useState<{
      id: string;
      version: number;
      absence: boolean;
      name: string;
    } | null>(null);
  useEffect(() => {
    const c = new AbortController();
    api<Access>("/substitutions/access", { signal: c.signal })
      .then((a) => {
        setAccess(a);
        if (!a.manage && a.report && !readOnly) setTab("REPORT");
      })
      .catch((e) => {
        if (!c.signal.aborted) setError(message(e));
      });
    return () => c.abort();
  }, [readOnly]);
  useEffect(() => {
    if (!readOnly && !access?.manage) return;
    const c = new AbortController();
    api<SubMeta>("/substitutions/meta", { signal: c.signal })
      .then(setMeta)
      .catch((e) => {
        if (!c.signal.aborted) setError(message(e));
      });
    return () => c.abort();
  }, [access, readOnly]);
  useEffect(() => {
    if (!access?.manage && !access?.report) return;
    const c = new AbortController(),
      timer = setTimeout(() => {
        const body = {
          date,
          page,
          ...(from ? { from } : {}),
          ...(to ? { to } : {}),
          ...(q ? { q } : {}),
          ...(reason ? { reason } : {}),
          status,
          ...(teacher ? { teacherId: teacher } : {}),
          ...(classId ? { classId } : {}),
        };
        if (tab === "DAY" && (access.manage || readOnly)) {
          setDay(null);
          api<SubDay>("/substitutions/day", {
            ...ttPost({ date }),
            signal: c.signal,
          })
            .then((data) => {
              setDay(data);
              setSelected((old) =>
                old
                  ? (data.groups
                      .flatMap((g) => g.lessons)
                      .find(
                        (l) =>
                          l.sourceId === old.sourceId && l.date === old.date,
                      ) ?? null)
                  : null,
              );
            })
            .catch((e) => {
              if (!c.signal.aborted) setError(message(e));
            });
        } else if (tab === "ABSENCES" && access.manage) {
          setAbsences(null);
          api<AbsencePage>("/substitutions/absences", {
            ...ttPost(body),
            signal: c.signal,
          })
            .then(setAbsences)
            .catch((e) => {
              if (!c.signal.aborted) setError(message(e));
            });
        } else if (tab === "REPORT") {
          setReport(null);
          api<SubReport>("/substitutions/report", {
            ...ttPost(body),
            signal: c.signal,
          })
            .then(setReport)
            .catch((e) => {
              if (!c.signal.aborted) setError(message(e));
            });
        }
      }, 180);
    return () => {
      clearTimeout(timer);
      c.abort();
    };
  }, [
    access,
    tab,
    date,
    page,
    q,
    reason,
    status,
    teacher,
    classId,
    from,
    to,
    rev,
  ]);
  function refresh(text: string) {
    setNotice(text);
    setError("");
    setRev((v) => v + 1);
  }
  function changeTab(v: string) {
    setTab(v);
    setPage(1);
    setStatus("ALL");
    setQ("");
    setReason("");
    setFrom("");
    setTo("");
    setSelected(null);
    setNotice("");
    setError("");
  }
  async function act(work: () => Promise<unknown>, text: string) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await work();
      refresh(text);
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }
  async function confirm(sub: Substitution, acknowledgeLimit = false) {
    await act(
      () =>
        api(
          "/substitutions/" + sub.id + "/confirm",
          ttPost({ version: sub.version, acknowledgeLimit, teacherAcceptance:true }),
        ),
      "Zamena tasdiqlandi. Tegishli kabinetlarga xabar yozildi.",
    );
  }
  async function automatic() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const result = await api<{
        created: number;
        unresolved: { scopeName: string; ordinal: number; reason: string }[];
      }>("/substitutions/auto", ttPost({ date }));
      refresh(
        `${result.created} ta qoralama tayyorlandi. ${result.unresolved.length} ta darsga mos, bo‘sh va me’yordan oshmagan nomzod topilmadi. Qoralamalarni ko‘rib tasdiqlang.`,
      );
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }
  function pager(total: number, hasNext: boolean) {
    return (
      <footer className={s.pagination}>
        <span>
          {total ? (page - 1) * 25 + 1 : 0}–{Math.min(page * 25, total)} /{" "}
          {total} {tab === "ABSENCES" ? "yo‘qlik" : "zamena"}
        </span>
        <div>
          {page > 1 && (
            <button
              className={s.secondary}
              disabled={busy}
              onClick={() => setPage((p) => p - 1)}
            >
              Oldingi
            </button>
          )}
          <button
            className={s.secondary}
            disabled={!hasNext || busy}
            onClick={() => setPage((p) => p + 1)}
          >
            Keyingi 25 ta <ChevronRight size={15} />
          </button>
        </div>
      </footer>
    );
  }
  if (!access)
    return (
      <section className={s.workspace}>
        <p role={error ? "alert" : "status"} className={error ? s.error : ""}>
          {error || "Zamena bo‘limi yuklanmoqda…"}
        </p>
      </section>
    );
  if (!access.manage && !access.report)
    return access.personal ? (
      <MySubstitutions />
    ) : (
      <section className={s.workspace}>
        <p className={s.error}>Bu bo‘lim uchun ruxsat yo‘q.</p>
      </section>
    );
  const selectedGroup = day?.groups.find((g) => g.id === selected?.absenceId);
  return (
    <section className={s.workspace} aria-busy={busy}>
      <p className={s.breadcrumb}>
        <Link href="/dashboard/schedule" aria-label="Ortga: dars jadvali">
          <ArrowLeft size={15} />
          Dars jadvali
        </Link>
        <span>›</span>Dars almashtirish
      </p>
      <header className={s.heading}>
        <h1>Dars almashtirish</h1>
        <div className={s.actions}>
          {tab === "DAY" && access.manage && (
            <>
              <button
                className={s.secondary}
                disabled={busy || !day}
                onClick={() => window.print()}
              >
                Zamena varag‘ini chop etish
              </button>
              <button
                className={s.secondary}
                disabled={busy || !day?.stats.unresolved}
                onClick={() => void automatic()}
              >
                Hammasiga avtomatik tanlash
              </button>
            </>
          )}
          {tab === "REPORT" ? (!readOnly &&
            <button
              className={s.secondary}
              disabled={busy || !report}
              onClick={() =>
                void act(
                  () =>
                    staffDownload("/substitutions/export", "zamenalar.xlsx", {
                      date,
                      page,
                      status,
                      ...(classId ? { classId } : {}),
                      ...(teacher ? { teacherId: teacher } : {}),
                    }),
                  "Hisobot eksport qilindi.",
                )
              }
            >
              Eksport
            </button>
          ) : (
            access.manage && (
              <button
                className={s.primary}
                disabled={busy || !meta}
                onClick={() => setForm("NEW")}
              >
                + Yo‘qlik qo‘shish
              </button>
            )
          )}
        </div>
      </header>
      <p className={s.printDate}>
        {date.split("-").reverse().join(".")} · Bir kunlik zamena varag‘i
      </p>
      <div className={s.tabbar}>
        <div className={s.tabs} role="tablist" aria-label="Zamena bo‘limlari">
          {(access.manage
            ? [
                ["DAY", "Kun bo‘yicha"],
                ["ABSENCES", "Yo‘qliklar"],
                ["REPORT", "Tarix va hisobot"],
              ]
            : readOnly ? [["DAY", "Kun bo‘yicha"],["REPORT", "Tarix va hisobot"]] : [["REPORT", "Hisobot"]]
          ).map(([id, label]) => (
            <button
              key={id}
              role="tab"
              aria-selected={tab === id}
              onClick={() => changeTab(id)}
            >
              {label}
            </button>
          ))}
        </div>
        {tab === "DAY" ? (
          <div className={s.datebar}>
            <button
              aria-label="Oldingi kun"
              className={s.secondary}
              onClick={() => {
                setDate((d) => shiftSubDate(d, -1));
                setSelected(null);
              }}
            >
              <ChevronLeft size={18} />
            </button>
            <FilterPopover
              label={
                (date === subToday() ? "Bugun · " : "") +
                [
                  "Yakshanba",
                  "Dushanba",
                  "Seshanba",
                  "Chorshanba",
                  "Payshanba",
                  "Juma",
                  "Shanba",
                ][new Date(date + "T00:00:00Z").getUTCDay()] +
                ", " +
                date.split("-").reverse().join(".")
              }
              plain
            >
              <label className={s.field}>
                Sana
                <input
                  type="date"
                  aria-label="Zamena sanasi"
                  value={date}
                  onChange={(e) => {
                    if (e.target.value) {
                      setDate(e.target.value);
                      setSelected(null);
                    }
                  }}
                />
              </label>
              <button
                className={s.secondary}
                onClick={() => {
                  setDate(subToday());
                  setSelected(null);
                }}
              >
                Bugun
              </button>
            </FilterPopover>
            <button
              aria-label="Keyingi kun"
              className={s.secondary}
              onClick={() => {
                setDate((d) => shiftSubDate(d, 1));
                setSelected(null);
              }}
            >
              <ChevronRight size={18} />
            </button>
          </div>
        ) : tab === "REPORT" ? (
          <div className={s.actions}>
            <label className={s.monthPicker}>
              <span>
                {
                  [
                    "Yanvar",
                    "Fevral",
                    "Mart",
                    "Aprel",
                    "May",
                    "Iyun",
                    "Iyul",
                    "Avgust",
                    "Sentabr",
                    "Oktabr",
                    "Noyabr",
                    "Dekabr",
                  ][Number(date.slice(5, 7)) - 1]
                }{" "}
                {date.slice(0, 4)} <span aria-hidden="true">⌄</span>
              </span>
              <input
                type="month"
                aria-label="Hisobot oyi"
                value={date.slice(0, 7)}
                onChange={(e) => {
                  if (e.target.value) {
                    setDate(e.target.value + "-01");
                    setPage(1);
                  }
                }}
              />
            </label>
            {meta && (
              <>
                <select
                  aria-label="Hisobot sinfi"
                  value={classId}
                  onChange={(e) => {
                    setClass(e.target.value);
                    setPage(1);
                  }}
                >
                  <option value="">Sinf</option>
                  {meta.classes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.code}
                    </option>
                  ))}
                </select>
              </>
            )}
            {access.manage && (
              <select
                aria-label="Zamena holati"
                value={status}
                onChange={(e) => {
                  setStatus(e.target.value);
                  setPage(1);
                }}
              >
                <option value="ALL">Holat</option>
                {["DRAFT", "CONFIRMED", "COMPLETED", "CANCELLED"].map((k) => (
                  <option key={k} value={k}>
                    {subStatuses[k]}
                  </option>
                ))}
              </select>
            )}
          </div>
        ) : null}
      </div>
      {error && (
        <p className={s.error} role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p className={s.info} role="status">
          {notice}
        </p>
      )}
      {tab === "DAY" && (
        <>
          {day ? (
            <>
              <div className={s.stats}>
                {[
                  ["Yo‘q o‘qituvchilar", day.stats.absent, ""],
                  ["Zamena kerak darslar", day.stats.total, ""],
                  ["Hal qilingan", day.stats.resolved, s.green],
                  ["Hal qilinmagan", day.stats.unresolved, s.red],
                ].map(([label, value, tone]) => (
                  <article
                    className={`${s.card} ${tone === s.red ? s.redCard : ""}`}
                    key={String(label)}
                  >
                    <span>{label}</span>
                    <strong className={String(tone)}>{value}</strong>
                  </article>
                ))}
              </div>
              {day.reminder.count > 0 && (
                <p className={s.warning}>
                  Ertangi kun ({subDate(day.reminder.date)}) uchun{" "}
                  {day.reminder.count} ta dars hal qilinmagan. Zamenalarni
                  tasdiqlang.
                </p>
              )}
              <div
                className={`${s.dailyLayout} ${selected ? s.withPanel : ""}`}
              >
                <div className={`${s.card} ${s.dailyList}`}>
                  {!day.groups.some((g) => g.lessons.length) ? (
                    <div className={s.empty}>
                      Bu sana uchun zamena kerak bo‘lgan dars yo‘q. Yo‘qlik
                      yozilganda tizim ta’sirlangan darslarni shu yerga
                      chiqaradi.
                    </div>
                  ) : (
                    day.groups
                      .filter((g) => g.lessons.length)
                      .map((g) => (
                        <article key={g.id} className={s.teacherGroup}>
                          <header className={s.groupHeading}>
                            <span className={s.avatar}>
                              {g.teacher
                                .split(" ")
                                .map((x) => x[0])
                                .slice(0, 2)
                                .join("")}
                            </span>
                            <div>
                              <strong>{g.teacher}</strong>
                              <span> · {g.subjects}</span>
                            </div>
                            <div className={s.groupBadges}>
                              <Badge>
                                {subReasons[g.reason]} · {subDate(g.startDate)}
                                {g.startDate !== g.endDate
                                  ? "–" + subDate(g.endDate)
                                  : ""}
                              </Badge>
                              {g.lessons.some(
                                (l) =>
                                  !l.substitution ||
                                  l.substitution.status === "DRAFT",
                              ) && (
                                <Badge tone="red">
                                  {
                                    g.lessons.filter(
                                      (l) =>
                                        !l.substitution ||
                                        l.substitution.status === "DRAFT",
                                    ).length
                                  }{" "}
                                  ta hal qilinmagan
                                </Badge>
                              )}
                            </div>
                          </header>
                          {g.lessons.map((l) => (
                            <div
                              key={l.sourceId}
                              className={`${s.lessonRow} ${selected?.sourceId === l.sourceId ? s.selected : ""}`}
                            >
                              <div>
                                <strong>{l.ordinal}-dars</strong>
                                <small>{ttTime(l.startMinute)}</small>
                              </div>
                              <div>{l.scopeName}</div>
                              <div>
                                {l.subject}
                                <small className={s.inlineRoom}>{l.room}</small>
                              </div>
                              <code>{l.room}</code>
                              <div>
                                {l.substitution ? (
                                  <>
                                    <strong>
                                      {l.substitution.decision === "CANCEL"
                                        ? "Dars bekor"
                                        : l.substitution.teacher}
                                    </strong>
                                    <small>
                                      {subDecisions[l.substitution.decision]} ·{" "}
                                      {subStatuses[l.substitution.status]}
                                    </small>
                                  </>
                                ) : (
                                  <strong className={s.red}>
                                    Zamena kerak
                                  </strong>
                                )}
                              </div>
                              <div className={s.rowActions}>
                                {!readOnly && (l.substitution &&
                                l.substitution.status !== "DRAFT" ? (
                                  <button
                                    className={s.statusButton}
                                    aria-label={
                                      l.scopeName +
                                      " · " +
                                      l.ordinal +
                                      "-dars: tafsilotlarni ko‘rish"
                                    }
                                    onClick={() => setSelected(l)}
                                  >
                                    <Badge tone="green">✓ Hal</Badge>
                                  </button>
                                ) : l.substitution ? (
                                  <button
                                    className={s.confirm}
                                    disabled={busy}
                                    onClick={() => setSelected(l)}
                                  >
                                    Tasdiqlash
                                  </button>
                                ) : (
                                  <button
                                    className={
                                      selected?.sourceId === l.sourceId
                                        ? s.dark
                                        : s.primary
                                    }
                                    disabled={busy || !meta}
                                    onClick={() => setSelected(l)}
                                  >
                                    {selected?.sourceId === l.sourceId
                                      ? "Tanlanmoqda…"
                                      : "Zamena tanlash"}
                                  </button>
                                ))}
                              </div>
                            </div>
                          ))}
                        </article>
                      ))
                  )}
                </div>
                {selected && meta && (
                  <SelectionPanel
                    key={
                      selected.sourceId +
                      ":" +
                      selected.date +
                      ":" +
                      (selected.substitution?.version ?? 0)
                    }
                    lesson={selected}
                    group={selectedGroup}
                    meta={meta}
                    busy={busy}
                    close={() => setSelected(null)}
                    saved={() =>
                      refresh(
                        "Zamena qoralamasi saqlandi. Endi tasdiqlashingiz mumkin.",
                      )
                    }
                    confirm={confirm}
                    cancel={(sub) =>
                      setCancelling({
                        id: sub.id,
                        version: sub.version,
                        absence: false,
                        name: sub.scopeName,
                      })
                    }
                  />
                )}
              </div>
            </>
          ) : (
            <p role="status">Kunlik darslar yuklanmoqda…</p>
          )}
        </>
      )}
      {tab === "ABSENCES" && (
        <>
          <div className={s.card}>
            <div className={s.filters}>
              <input
                aria-label="Xodim ismi bo‘yicha qidirish"
                placeholder="Xodim ismi bo‘yicha qidirish…"
                value={q}
                onChange={(e) => {
                  setQ(e.target.value);
                  setPage(1);
                }}
              />
              <select
                aria-label="Yo‘qlik sababi"
                value={reason}
                onChange={(e) => {
                  setReason(e.target.value);
                  setPage(1);
                }}
              >
                <option value="">Sabab</option>
                {Object.entries(subReasons).map(([id, label]) => (
                  <option key={id} value={id}>
                    {label}
                  </option>
                ))}
              </select>
              <FilterPopover
                label={
                  from || to
                    ? `${from ? subDate(from) : "…"} – ${to ? subDate(to) : "…"}`
                    : "Sana"
                }
              >
                <div className={s.twoFields}>
                  <label className={s.field}>
                    Sanadan{" "}
                    <input
                      type="date"
                      aria-label="Yo‘qlik sanadan"
                      value={from}
                      onChange={(e) => {
                        setFrom(e.target.value);
                        setPage(1);
                      }}
                    />
                  </label>
                  <label className={s.field}>
                    Sanagacha{" "}
                    <input
                      type="date"
                      aria-label="Yo‘qlik sanagacha"
                      min={from || undefined}
                      value={to}
                      onChange={(e) => {
                        setTo(e.target.value);
                        setPage(1);
                      }}
                    />
                  </label>
                </div>
                <button
                  className={s.secondary}
                  onClick={() => {
                    setFrom("");
                    setTo("");
                    setPage(1);
                  }}
                >
                  Sanalarni tozalash
                </button>
              </FilterPopover>
              <select
                aria-label="Yo‘qlik holati"
                value={status}
                onChange={(e) => {
                  setStatus(e.target.value);
                  setPage(1);
                }}
              >
                <option value="ALL">Holat</option>
                {["ACTIVE", "PENDING", "COMPLETED", "CANCELLED"].map((k) => (
                  <option key={k} value={k}>
                    {k === "ACTIVE"
                      ? "Holat: faol"
                      : (subStatuses[k] ?? "Yakunlangan")}
                  </option>
                ))}
              </select>
            </div>
            <div className={s.tableScroll}>
              <table className={s.table}>
                <thead>
                  <tr>
                    {[
                      "Xodim",
                      "Sabab",
                      "Sana",
                      "Kun",
                      "Darslar",
                      "Zamena holati",
                      "Hujjat",
                      "",
                    ].map((h) => (
                      <th key={h}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {absences?.items.map((a) => (
                    <tr
                      key={a.id}
                      className={
                        ["COMPLETED", "CANCELLED"].includes(a.status)
                          ? s.dim
                          : ""
                      }
                    >
                      <td>
                        <strong>{a.teacher}</strong>
                        <small>{a.subjects}</small>
                      </td>
                      <td>
                        <Badge>{subReasons[a.reason]}</Badge>
                      </td>
                      <td>
                        {subDate(a.startDate)}
                        {a.startDate !== a.endDate
                          ? " – " + subDate(a.endDate)
                          : ""}
                        {!!a.ordinals.length && (
                          <small>{a.ordinals.join(", ")}-darslar</small>
                        )}
                      </td>
                      <td>{a.days}</td>
                      <td>{a.count} ta</td>
                      <td className={s.progressCell}>
                        <Progress value={a.resolved} total={a.count} />
                        <small>
                          {a.status === "PENDING"
                            ? "Zavuch tasdig‘i kutilmoqda"
                            : a.status === "CANCELLED"
                              ? "Bekor qilingan"
                              : `${a.resolved} / ${a.count} ${a.status === "COMPLETED" ? "· yakunlangan" : "hal qilingan"}`}
                        </small>
                      </td>
                      <td>
                        {a.hasDocument ? (
                          <button
                            className={s.linkButton}
                            onClick={() => void openDocument(a.id, setError)}
                          >
                            Hujjat ↗
                          </button>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td>
                        <FilterPopover
                          label={a.teacher + ": amallar"}
                          menu
                          disabled={["CANCELLED", "COMPLETED"].includes(
                            a.status,
                          )}
                        >
                          {a.status === "PENDING" && (
                            <button
                              className={s.mini}
                              disabled={busy}
                              onClick={() =>
                                void act(
                                  () =>
                                    api(
                                      "/substitutions/absence/" +
                                        a.id +
                                        "/approve",
                                      ttPost({ version: a.version }),
                                    ),
                                  "Yo‘qlik tasdiqlandi.",
                                )
                              }
                            >
                              Tasdiqlash
                            </button>
                          )}
                          {!["CANCELLED", "COMPLETED"].includes(a.status) && (
                            <>
                              <button
                                className={s.mini}
                                disabled={busy}
                                onClick={() => setForm(a)}
                              >
                                Tahrirlash
                              </button>
                              <button
                                className={s.mini}
                                disabled={busy}
                                onClick={() =>
                                  setCancelling({
                                    id: a.id,
                                    version: a.version,
                                    absence: true,
                                    name: a.teacher,
                                  })
                                }
                              >
                                Bekor qilish
                              </button>
                            </>
                          )}
                        </FilterPopover>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {!absences ? (
              <p role="status">Yo‘qliklar yuklanmoqda…</p>
            ) : !absences.items.length ? (
              <p className={s.empty}>Tanlangan shartlarga mos yo‘qlik yo‘q.</p>
            ) : (
              pager(absences.total, absences.hasNext)
            )}
          </div>
          <p className={s.footnote}>
            Yo‘qlik qisqartirilsa yoki bekor qilinsa, qaytishdan keyingi
            zamenalar bekor qilinadi va tegishli kabinetlarga xabar yoziladi.
            Oldingi darslar tarixi saqlanadi.
          </p>
        </>
      )}
      {tab === "REPORT" && (
        <>
          {report ? (
            <>
              <div className={s.stats}>
                {[
                  ["Jami zamena", report.stats.total, ""],
                  ["O‘tkazilgan", report.stats.completed, s.green],
                  ["Dars bekor (oyna)", report.stats.cancelled, ""],
                  [
                    "Eng ko‘p zamena olgan",
                    report.stats.top
                      ? `${report.stats.top.teacher} · ${report.stats.top.taken}`
                      : "—",
                    "",
                  ],
                ].map(([label, value, tone]) => (
                  <article key={String(label)} className={s.card}>
                    <span>{label}</span>
                    <strong
                      className={`${tone} ${typeof value === "string" ? s.smallStat : ""}`}
                    >
                      {value}
                    </strong>
                  </article>
                ))}
              </div>
              <div className={s.card}>
                <div className={s.cardHeading}>
                  <h2>O‘qituvchilar bo‘yicha hisobot</h2>
                  <div className={s.reportTools}>
                    {meta && (
                      <select
                        aria-label="Hisobot o‘qituvchisi"
                        value={teacher}
                        onChange={(e) => {
                          setTeacher(e.target.value);
                          setPage(1);
                        }}
                      >
                        <option value="">Barcha o‘qituvchilar</option>
                        {meta.teachers.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.name}
                          </option>
                        ))}
                      </select>
                    )}
                    <span>Ish haqi va KPI uchun asos</span>
                  </div>
                </div>
                <div className={s.tableScroll}>
                  <table className={`${s.table} ${s.teacherReport}`}>
                    <thead>
                      <tr>
                        {[
                          "O‘qituvchi",
                          "Taqsimot",
                          "Oldi",
                          "Berdi",
                          "Jami soat",
                          "Qo‘shimcha to‘lov",
                        ].map((h) => (
                          <th key={h}>{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {report.teachers.map((t) => (
                        <tr key={t.id}>
                          <td>
                            <strong>{t.teacher}</strong>
                          </td>
                          <td className={s.progressCell}>
                            <Progress
                              value={t.taken}
                              total={Math.max(
                                1,
                                ...report.teachers.map((x) => x.taken),
                              )}
                              blue
                            />
                          </td>
                          <td>{t.taken}</td>
                          <td>{t.given}</td>
                          <td>
                            <span title={t.minutes + " daqiqa"}>{t.hours}</span>
                          </td>
                          <td>
                            <Badge tone={t.hours ? "green" : ""}>
                              {t.hours} soat
                            </Badge>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {!report.teachers.length && (
                  <p className={s.empty}>
                    Bu oy uchun tasdiqlangan zamenalar yo‘q.
                  </p>
                )}
                <p className={s.footnote}>
                  “Berdi” = o‘z darsi boshqaga o‘tgan (yo‘qlik sababli). Jami
                  soat faqat o‘tkazilgan zamenalar.
                </p>
              </div>
              {!report.accountant && (
                <div className={s.card}>
                  <div className={s.cardHeading}>
                    <h2>Zamenalar tarixi</h2>
                    <span>
                      Hamma o‘zgarish “O‘zgarishlar jurnali”ga yoziladi
                    </span>
                  </div>
                  <div className={s.tableScroll}>
                    <table className={s.table}>
                      <thead>
                        <tr>
                          {[
                            "Sana · dars",
                            "Fan",
                            "Sinf",
                            "Asl → yangi o‘qituvchi",
                            "Qaror",
                            "Holat",
                            "",
                          ].map((h, i) => (
                            <th key={i}>{h}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {report.items.map((sub) => (
                          <tr key={sub.id}>
                            <td>
                              {subDate(sub.targetDate)} · {sub.ordinal}
                            </td>
                            <td>{sub.subject}</td>
                            <td>{sub.scopeName}</td>
                            <td>
                              {sub.originalTeacher} → {sub.teacher || "—"}
                            </td>
                            <td>{subDecisions[sub.decision]}</td>
                            <td>
                              <Badge
                                tone={
                                  sub.status === "CONFIRMED"
                                    ? "green"
                                    : sub.status === "DRAFT"
                                      ? "yellow"
                                      : sub.status === "COMPLETED"
                                        ? "blue"
                                        : ""
                                }
                              >
                                {sub.teacherResponse==='PENDING'?'O‘qituvchi javobi kutilmoqda':subStatuses[sub.status]}
                              </Badge>
                            </td>
                            <td>
                              {sub.status !== "CANCELLED" && (
                                <FilterPopover
                                  label={sub.code + ": amallar"}
                                  menu
                                >
                                  <button
                                    className={s.mini}
                                    disabled={busy}
                                    onClick={() =>
                                      setCancelling({
                                        id: sub.id,
                                        version: sub.version,
                                        absence: false,
                                        name: sub.scopeName,
                                      })
                                    }
                                  >
                                    Bekor qilish
                                  </button>
                                </FilterPopover>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {!report.items.length && (
                    <p className={s.empty}>
                      Tanlangan shartlarga mos yozuv yo‘q.
                    </p>
                  )}
                  {pager(report.total, report.hasNext)}
                </div>
              )}
            </>
          ) : (
            <p role="status">Oylik hisobot yuklanmoqda…</p>
          )}
        </>
      )}
      {form && meta && (
        <AbsenceForm
          meta={meta}
          date={date}
          row={form === "NEW" ? undefined : form}
          close={() => setForm(null)}
          saved={(a, choose) => {
            setForm(null);
            setDate(a.startDate);
            if (choose) {
              setTab("DAY");
              setPage(1);
              setSelected(null);
            }
            refresh(
              "Yo‘qlik saqlandi. Ta’sirlangan darslar asosiy jadvaldan olindi.",
            );
          }}
        />
      )}
      {cancelling && (
        <CancelDialog
          target={cancelling}
          close={() => setCancelling(null)}
          saved={() => {
            setCancelling(null);
            refresh("Bekor qilindi. Tarix saqlandi.");
          }}
        />
      )}
    </section>
  );
}
/** Native popovers support Escape, light dismissal and keyboard focus without table clipping. */
function FilterPopover({
  label,
  children,
  plain = false,
  menu = false,
  disabled = false,
}: {
  label: string;
  children: React.ReactNode;
  plain?: boolean;
  menu?: boolean;
  disabled?: boolean;
}) {
  const id = useId(),
    popup = useRef<HTMLDivElement>(null);
  return (
    <>
      <button
        type="button"
        className={menu ? s.menuButton : plain ? s.today : s.secondary}
        popoverTarget={id}
        disabled={disabled}
        aria-label={label}
        onClick={(e) => {
          const rect = e.currentTarget.getBoundingClientRect(),
            width = menu ? 230 : Math.min(360, window.innerWidth - 32);
          if (popup.current) {
            popup.current.style.left =
              Math.max(
                16,
                Math.min(rect.right - width, window.innerWidth - width - 16),
              ) + "px";
            popup.current.style.top =
              Math.min(
                rect.bottom + 8,
                Math.max(16, window.innerHeight - (menu ? 180 : 250)),
              ) + "px";
          }
        }}
      >
        {menu ? (
          "⋯"
        ) : (
          <>
            {label}
            {!plain && <span aria-hidden="true">⌄</span>}
          </>
        )}
      </button>
      <div
        id={id}
        ref={popup}
        popover="auto"
        className={`${s.popover} ${menu ? s.menuPopover : ""}`}
        onClick={(e) => {
          if (menu && (e.target as HTMLElement).closest("button"))
            popup.current?.hidePopover();
        }}
      >
        {children}
      </div>
    </>
  );
}
function DateInput(props: React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <span className={s.dateInput}>
      <span>
        {typeof props.value === "string" && props.value
          ? props.value.split("-").reverse().join(".")
          : "kk.oo.yyyy"}
      </span>
      <CalendarDays size={16} aria-hidden="true" />
      <input
        {...props}
        type="date"
        onClick={(e) => e.currentTarget.showPicker?.()}
      />
    </span>
  );
}
function Badge({
  children,
  tone = "",
}: {
  children: React.ReactNode;
  tone?: string;
}) {
  return (
    <span
      className={`${s.badge} ${tone === "green" ? s.greenBadge : tone === "red" ? s.redBadge : tone === "yellow" ? s.yellowBadge : tone === "blue" ? s.blueBadge : ""}`}
    >
      {children}
    </span>
  );
}
function Progress({
  value,
  total,
  blue = false,
}: {
  value: number;
  total: number;
  blue?: boolean;
}) {
  return (
    <div
      className={`${s.progress} ${blue ? s.blueProgress : ""}`}
      role="meter"
      aria-valuemin={0}
      aria-valuemax={Math.max(1, total)}
      aria-valuenow={Math.min(value, Math.max(1, total))}
    >
      <i
        style={{
          width: Math.min(100, total ? (value / total) * 100 : 0) + "%",
        }}
      />
    </div>
  );
}
function SelectionPanel({
  lesson: l,
  group,
  meta,
  close,
  saved,
  confirm,
  cancel,
  busy,
}: {
  lesson: SubLesson;
  group?: SubGroup;
  meta: SubMeta;
  close: () => void;
  saved: () => void;
  confirm: (s: Substitution, ack?: boolean) => Promise<void>;
  cancel: (s: Substitution) => void;
  busy: boolean;
}) {
  const sub = l.substitution,
    [decision, setDecision] = useState(sub?.decision ?? "TEACHER"),
    [teacher, setTeacher] = useState(sub?.teacherId ?? ""),
    [subject, setSubject] = useState(sub?.subjectId ?? l.subjectId),
    [room, setRoom] = useState(sub?.roomId ?? l.roomId),
    [targetDate, setTargetDate] = useState(
      sub?.targetDate ?? shiftSubDate(l.date, 1),
    ),
    [ordinal, setOrdinal] = useState(String(sub?.ordinal ?? l.ordinal)),
    [candidates, setCandidates] = useState<SubCandidate[]>([]),
    [loading, setLoading] = useState(false),
    [error, setError] = useState(""),
    [saving, setSaving] = useState(false),
    [ack, setAck] = useState(false),
    [notify, setNotify] = useState(sub?.notifyParents ?? false),
    [note, setNote] = useState(sub?.note ?? "");
  const readonly = !!sub && sub.status !== "DRAFT",
    panel = useRef<HTMLElement>(null);
  const payload = {
    date: l.date,
    sourceId: l.sourceId,
    absenceId: l.absenceId,
    version: sub?.version ?? 0,
    decision,
    teacherId: teacher || undefined,
    subjectId: subject,
    roomId: room,
    ...(decision === "MOVE"
      ? { targetDate, ordinal: Number(ordinal) || undefined }
      : {}),
    acknowledgeLimit: ack,
    notifyParents: notify,
    note,
  };
  useEffect(() => {
    panel.current?.focus({ preventScroll: true });
  }, []);
  useEffect(() => {
    if (decision === "CANCEL" || readonly) return;
    const c = new AbortController();
    setLoading(true);
    setError("");
    api<{ items: SubCandidate[] }>("/substitutions/candidates", {
      ...ttPost({
        date: l.date,
        sourceId: l.sourceId,
        absenceId: l.absenceId,
        decision,
        subjectId: subject,
        ...(decision === "MOVE"
          ? { targetDate, ordinal: Number(ordinal) || undefined }
          : {}),
      }),
      signal: c.signal,
    })
      .then((r) => {
        setCandidates(r.items);
        setTeacher((old) =>
          r.items.some((t) => t.id === old && !t.blocked)
            ? old
            : (r.items.find((t) => !t.blocked)?.id ?? ""),
        );
      })
      .catch((e) => {
        if (!c.signal.aborted) {
          setCandidates([]);
          setError(message(e));
        }
      })
      .finally(() => {
        if (!c.signal.aborted) setLoading(false);
      });
    return () => c.abort();
  }, [
    l.date,
    l.sourceId,
    l.absenceId,
    decision,
    subject,
    targetDate,
    ordinal,
    readonly,
  ]);
  async function save() {
    setSaving(true);
    setError("");
    try {
      await api("/substitutions/choose", ttPost(payload));
      saved();
    } catch (e) {
      setError(message(e));
    } finally {
      setSaving(false);
    }
  }
  const chosen = candidates.find((t) => t.id === teacher);
  const unchanged =
    !!sub &&
    decision === sub.decision &&
    (decision === "CANCEL" ||
      (teacher === sub.teacherId &&
        room === sub.roomId &&
        subject === sub.subjectId)) &&
    (decision !== "MOVE" ||
      (targetDate === sub.targetDate && Number(ordinal) === sub.ordinal)) &&
    note === sub.note &&
    notify === sub.notifyParents;
  return (
    <aside
      className={s.selection}
      tabIndex={-1}
      ref={panel}
      aria-label="Zamena tanlash"
    >
      <div className={s.cardHeading}>
        <h2>Zamena tanlash</h2>
        <button
          className={s.iconButton}
          aria-label="Zamena panelini yopish"
          disabled={saving}
          onClick={close}
        >
          <X size={18} />
        </button>
      </div>
      <div className={s.lessonInfo}>
        <strong>
          {l.ordinal}-dars · {ttTime(l.startMinute)}–{ttTime(l.endMinute)}
        </strong>
        <p>
          {l.scopeName} · {l.subject} · {l.room}
        </p>
        <span>
          Asl o‘qituvchi: {group?.teacher ?? sub?.originalTeacher}{" "}
          {group ? "(" + subReasons[group.reason] + ")" : ""}
        </span>
      </div>
      {readonly ? (
        <>
          <p>
            <Badge tone="green">{subStatuses[sub!.status]}</Badge>
          </p>
          <h3>{subDecisions[sub!.decision]}</h3>
          <p>
            {sub!.teacher || "Dars bekor"} · {sub!.room}
          </p>
          <p>
            {subDate(sub!.targetDate)} · {sub!.ordinal}-dars
          </p>
          <p>{sub!.note}</p>
          <button className={s.secondary} onClick={() => cancel(sub!)}>
            Zamenani bekor qilish
          </button>
        </>
      ) : (
        <>
          <div
            className={s.segmented}
            role="tablist"
            aria-label="Zamena qarori"
          >
            {Object.entries(subDecisions).map(([id, label]) => (
              <button
                key={id}
                role="tab"
                aria-selected={decision === id}
                onClick={() => {
                  setDecision(id);
                  setAck(false);
                }}
              >
                {label === "Dars bekor" ? "Bekor" : label}
              </button>
            ))}
          </div>
          {decision === "SUBJECT" && (
            <label className={s.field}>
              Boshqa fan
              <select
                value={subject}
                onChange={(e) => {
                  setSubject(e.target.value);
                  setAck(false);
                }}
              >
                {meta.subjects.map((sub) => (
                  <option key={sub.id} value={sub.id}>
                    {sub.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          {decision === "MOVE" && (
            <div className={s.twoFields}>
              <label className={s.field}>
                Yangi sana
                <input
                  type="date"
                  value={targetDate}
                  min={subToday()}
                  onChange={(e) => setTargetDate(e.target.value)}
                />
              </label>
              <label className={s.field}>
                Dars raqami
                <input
                  type="number"
                  min="1"
                  max="30"
                  value={ordinal}
                  onChange={(e) => setOrdinal(e.target.value)}
                />
              </label>
            </div>
          )}
          {decision !== "CANCEL" ? (
            <>
              <p className={s.label}>Nomzodlar (eng mosi yuqorida)</p>
              {loading ? (
                <p role="status">Bandlik tekshirilmoqda…</p>
              ) : (
                <div className={s.candidates}>
                  {candidates.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      disabled={
                        !!t.blocked ||
                        saving ||
                        (decision === "SUBJECT" && !t.qualified)
                      }
                      aria-pressed={teacher === t.id}
                      onClick={() => {
                        setTeacher(t.id);
                        setAck(false);
                      }}
                      className={`${s.candidate} ${teacher === t.id ? s.chosen : ""}`}
                    >
                      <div>
                        <strong>{t.name}</strong>
                        <small>
                          {t.blocked ||
                            `${t.qualified ? "Shu fanni o‘qitadi" : "Shu fan emas"}${t.familiar ? " · shu sinfda dars beradi" : ""} · bu oy ${t.monthCount} zamena`}
                        </small>
                        {!!t.warnings.length && (
                          <small className={s.amber}>
                            {t.warnings.join(" ")}
                          </small>
                        )}
                      </div>
                      <Badge
                        tone={
                          t.blocked
                            ? ""
                            : t.warnings.length
                              ? "yellow"
                              : t.qualified && t.familiar
                                ? "green"
                                : "blue"
                        }
                      >
                        {t.blocked
                          ? "Band"
                          : t.warnings.length
                            ? "Chegarada"
                            : t.qualified && t.familiar
                              ? "Eng mos"
                              : "Bo‘sh"}
                      </Badge>
                    </button>
                  ))}
                  {!candidates.length && !error && (
                    <p className={s.empty}>Mos nomzod yo‘q.</p>
                  )}
                </div>
              )}
              <label className={s.field}>
                Xona
                <select value={room} onChange={(e) => setRoom(e.target.value)}>
                  {meta.rooms.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.code}
                      {r.id === l.roomId ? " (asl xona)" : ""}
                    </option>
                  ))}
                </select>
              </label>
              {!!chosen?.warnings.length && (
                <label className={s.check}>
                  <input
                    type="checkbox"
                    checked={ack}
                    onChange={(e) => setAck(e.target.checked)}
                  />
                  Dars me’yori oshishini ko‘rib chiqdim
                </label>
              )}
            </>
          ) : (
            <p className={s.warning}>
              Faqat shu kundagi dars bekor bo‘ladi. Asosiy haftalik jadval
              saqlanadi.
            </p>
          )}
          <details className={s.optionalNote}>
            <summary>Izoh qo‘shish</summary>{" "}
            <label className={s.field}>
              Izoh <small>ixtiyoriy</small>
              <textarea
                maxLength={500}
                rows={2}
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
            </label>
          </details>
          {["CANCEL", "SUBJECT", "MOVE"].includes(decision) && (
            <label className={s.check}>
              <input
                type="checkbox"
                checked={notify}
                onChange={(e) => setNotify(e.target.checked)}
              />
              Ota-onalarga ham xabar yuborish
            </label>
          )}
          <p className={s.footnote}>
            Tasdiqlangach o‘qituvchi, sinf rahbari va jurnal yangilanadi.
          </p>
          {error && (
            <p className={s.error} role="alert">
              {error}
            </p>
          )}
          <div className={s.panelActions}>
            <button className={s.secondary} disabled={saving} onClick={close}>
              Bekor qilish
            </button>
            <button
              className={s.primary}
              disabled={
                saving ||
                busy ||
                loading ||
                (decision !== "CANCEL" &&
                  (!teacher ||
                    !!chosen?.blocked ||
                    (!!chosen?.warnings.length && !ack)))
              }
              onClick={() =>
                void (sub && unchanged ? confirm(sub, ack) : save())
              }
            >
              {saving || busy
                ? "Saqlanmoqda…"
                : sub && unchanged
                  ? "Tasdiqlash"
                  : decision === "CANCEL"
                    ? "Darsni bekor qilish"
                    : decision === "MOVE"
                      ? "Ko‘chirishni saqlash"
                      : chosen
                        ? chosen.name + " ni tayinlash"
                        : "Nomzod tanlang"}
            </button>
          </div>
        </>
      )}
    </aside>
  );
}
type AbsenceImpact = {
  count: number;
  days: { date: string; count: number }[];
  lessons: {
    sourceId: string;
    date: string;
    ordinal: number;
    scopeName: string;
    subject: string;
    room: string;
    group: boolean;
  }[];
};
export function AbsenceForm({
  meta,
  date,
  row,
  close,
  saved,
  own = false,
}: {
  meta: SubMeta;
  date: string;
  row?: Absence;
  close: () => void;
  saved: (a: { startDate: string }, choose: boolean) => void;
  own?: boolean;
}) {
  const [teacherId, setTeacher] = useState(
      row?.teacherId ?? meta.teachers[0]?.id ?? "",
    ),
    [reason, setReason] = useState(row?.reason ?? "SICK"),
    [startDate, setStart] = useState(row?.startDate ?? date),
    [endDate, setEnd] = useState(row?.endDate ?? date),
    [partial, setPartial] = useState(!!row?.ordinals.length),
    [ordinals, setOrdinals] = useState<number[]>(row?.ordinals ?? []),
    [note, setNote] = useState(row?.note ?? ""),
    [file, setFile] = useState<File | null>(null),
    [impact, setImpact] = useState<AbsenceImpact | null>(null),
    [busy, setBusy] = useState(false),
    [previewBusy, setPreviewBusy] = useState(false),
    [choose, setChoose] = useState(!own),
    [error, setError] = useState(""),
    [uploadId, setUploadId] = useState<string | null>(null),
    key = useRef(crypto.randomUUID());
  useEffect(() => {
    if (!teacherId || !startDate || !endDate) return;
    const c = new AbortController();
    setImpact(null);
    setPreviewBusy(true);
    const timer = setTimeout(() => {
      api<AbsenceImpact>("/substitutions/preview", {
        ...ttPost({
          teacherId,
          reason,
          startDate,
          endDate,
          ordinals: partial ? ordinals : [],
          note,
        }),
        signal: c.signal,
      })
        .then((r) => {
          setImpact(r);
          setError("");
        })
        .catch((e) => {
          if (!c.signal.aborted) setError(message(e));
        })
        .finally(() => {
          if (!c.signal.aborted) setPreviewBusy(false);
        });
    }, 300);
    return () => {
      clearTimeout(timer);
      c.abort();
    };
  }, [teacherId, reason, startDate, endDate, partial, ordinals, note]);
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (partial && !ordinals.length) {
      setError("Kamida bitta dars raqamini tanlang.");
      return;
    }
    setBusy(true);
    setError("");
    let persisted = !!uploadId;
    try {
      let id = uploadId;
      if (!id) {
        const a = await api<{ id: string }>(
          row
            ? "/substitutions/absence/" + row.id + "/edit"
            : "/substitutions/absence",
          ttPost({
            teacherId,
            reason,
            startDate,
            endDate,
            ordinals: partial ? ordinals : [],
            note,
            ...(row ? { version: row.version } : { requestKey: key.current }),
          }),
        );
        id = a.id;
        persisted = true;
        setUploadId(id);
      }
      if (file) {
        const data = new FormData();
        data.set("file", file);
        await api("/substitutions/absence/" + id + "/document", {
          method: "POST",
          body: data,
        });
      }
      saved({ startDate }, choose);
    } catch (e) {
      setError(
        (persisted
          ? "Yo‘qlik saqlandi. Hujjatni qayta yuklang yoki faylsiz yakunlang. "
          : "") + message(e),
      );
    } finally {
      setBusy(false);
    }
  }
  function leave() {
    if (uploadId) saved({ startDate }, choose);
    else close();
  }
  return (
    <Dialog
      title={row ? "Yo‘qlikni tahrirlash" : "Yo‘qlik qo‘shish"}
      onClose={leave}
      className={s.modal}
    >
      <form onSubmit={submit} aria-busy={busy}>
        <p className={s.modalSubtitle}>
          {own
            ? "Yo‘qlikni zavuch tasdiqlaydi"
            : "Xodim ishda bo‘lmaydigan kunlar"}
        </p>
        <fieldset disabled={busy || !!uploadId}>
          <legend className={s.sectionLabel}>Xodim va sabab</legend>
          <label className={s.field}>
            Xodim
            <select
              autoFocus
              required
              disabled={own || !!row}
              value={teacherId}
              onChange={(e) => setTeacher(e.target.value)}
            >
              {meta.teachers.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name} · O‘qituvchi · {t.subjects}
                </option>
              ))}
            </select>
          </label>
          <p className={s.label}>Sabab</p>
          <div className={s.pills}>
            {Object.entries(subReasons).map(([id, label]) => (
              <button
                key={id}
                type="button"
                aria-pressed={reason === id}
                onClick={() => setReason(id)}
              >
                {label}
              </button>
            ))}
          </div>
        </fieldset>
        <fieldset disabled={busy || !!uploadId}>
          <legend className={`${s.sectionLabel} ${s.greenLabel}`}>
            Sana va vaqt
          </legend>
          <div className={s.twoFields}>
            <label className={s.field}>
              Boshlanish sanasi
              <DateInput
                required
                value={startDate}
                onChange={(e) => {
                  setStart(e.target.value);
                  if (e.target.value > endDate) setEnd(e.target.value);
                }}
              />
            </label>
            <label className={s.field}>
              Tugash sanasi <small>shu kun ham kiradi</small>
              <DateInput
                required
                min={startDate}
                value={endDate}
                onChange={(e) => setEnd(e.target.value)}
              />
            </label>
          </div>
          <div className={s.formMode}>
            <div className={s.segmented}>
              <button
                type="button"
                aria-pressed={!partial}
                onClick={() => setPartial(false)}
              >
                Butun kun
              </button>
              <button
                type="button"
                aria-pressed={partial}
                onClick={() => setPartial(true)}
              >
                Ma’lum darslar
              </button>
            </div>
            <span className={`${s.sectionLabel} ${s.purpleLabel}`}>
              Qo‘shimcha
            </span>
          </div>
          {partial && (
            <div className={s.pills} aria-label="Yo‘q bo‘ladigan darslar">
              {Array.from({ length: 12 }, (_, i) => i + 1).map((n) => (
                <button
                  type="button"
                  key={n}
                  aria-pressed={ordinals.includes(n)}
                  onClick={() =>
                    setOrdinals((v) =>
                      v.includes(n)
                        ? v.filter((x) => x !== n)
                        : [...v, n].sort((a, b) => a - b),
                    )
                  }
                >
                  {n}-dars
                </button>
              ))}
            </div>
          )}
        </fieldset>
        <div className={s.twoFields}>
          {!own && (
            <label className={s.field}>
              Hujjat <small>ixtiyoriy</small>
              <span className={s.filePicker}>
                <span>
                  {file?.name ??
                    (row?.hasDocument
                      ? "Hujjat biriktirilgan"
                      : "Hujjatni yuklash")}
                </span>
                <span aria-hidden="true">↑</span>{" "}
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  disabled={busy}
                  onChange={(e) => {
                    const f = e.target.files?.[0] ?? null;
                    if (f && f.size > 1048576) {
                      setError("Hujjat rasmi 1 MiBgacha bo‘lsin.");
                      e.target.value = "";
                      return;
                    }
                    setFile(f);
                  }}
                />
              </span>
              <small>PNG, JPEG yoki WebP · 1 MiBgacha</small>
            </label>
          )}
          <label className={s.field}>
            Izoh <small>ixtiyoriy</small>
            <input
              maxLength={500}
              disabled={busy || !!uploadId}
              placeholder="Masalan: gripp"
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </label>
        </div>
        <div className={s.impact}>
          <span className={s.sectionTitle}>Ta’sir (saqlashdan oldin)</span>
          {previewBusy ? (
            <p role="status">Asosiy jadval tekshirilmoqda…</p>
          ) : impact ? (
            <>
              <strong>
                {impact.count} ta dars ta’sirlanadi
                {impact.days.length
                  ? " · " +
                    impact.days
                      .slice(0, 5)
                      .map((d) => subDate(d.date) + ": " + d.count + " ta")
                      .join(", ")
                  : ""}
              </strong>
              {impact.lessons.slice(0, 3).map((l) => (
                <div className={s.impactRow} key={l.sourceId + l.date}>
                  <span>
                    {subDate(l.date)} · {l.ordinal}-dars
                  </span>
                  <span>
                    {l.scopeName} · {l.subject} · {l.room}
                  </span>
                </div>
              ))}
              <div className={s.impactFooter}>
                {impact.count > 3 && (
                  <span>⋮ yana {impact.count - 3} ta dars</span>
                )}
                {impact.lessons.some((l) => l.group) && (
                  <Badge tone="yellow">
                    {impact.lessons.filter((l) => l.group).length} ta guruh
                    darsi
                  </Badge>
                )}
              </div>
            </>
          ) : (
            <p>Ma’lumotlarni tanlang.</p>
          )}
        </div>
        {!own && (
          <label className={s.check}>
            <input
              type="checkbox"
              checked={choose}
              onChange={(e) => setChoose(e.target.checked)}
            />
            Saqlagach zamena tanlashga o‘tish
          </label>
        )}
        {error && (
          <p className={s.error} role="alert">
            {error}
          </p>
        )}
        {uploadId && error && (
          <button
            type="button"
            className={s.secondary}
            disabled={busy}
            onClick={() => saved({ startDate }, choose)}
          >
            {row?.hasDocument
              ? "Hujjatni o‘zgartirmay yakunlash"
              : "Hujjatsiz yakunlash"}
          </button>
        )}
        <footer className={s.formActions}>
          <button
            type="button"
            className={s.secondary}
            disabled={busy}
            onClick={leave}
          >
            Bekor qilish
          </button>
          <button
            className={s.primary}
            disabled={
              busy || previewBusy || !impact || (partial && !ordinals.length)
            }
          >
            {busy
              ? "Saqlanmoqda…"
              : own
                ? "Zavuchga yuborish"
                : choose
                  ? "Saqlash va zamena tanlash"
                  : "Saqlash"}
          </button>
        </footer>
      </form>
    </Dialog>
  );
}
function CancelDialog({
  target,
  close,
  saved,
}: {
  target: { id: string; version: number; absence: boolean; name: string };
  close: () => void;
  saved: () => void;
}) {
  const [reason, setReason] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  return (
    <Dialog
      title={
        target.absence ? "Yo‘qlikni bekor qilish" : "Zamenani bekor qilish"
      }
      onClose={close}
      className={s.modal}
    >
      <form
        aria-busy={busy}
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          try {
            await api(
              target.absence
                ? "/substitutions/absence/" + target.id + "/cancel"
                : "/substitutions/" + target.id + "/cancel",
              ttPost({ version: target.version, reason }),
            );
            saved();
          } catch (e) {
            setError(message(e));
          } finally {
            setBusy(false);
          }
        }}
      >
        <p>{target.name}</p>
        <p className={s.warning}>
          {target.absence
            ? "Kelgusi zamenalar ham bekor qilinadi. O‘tkazilgan darslar tarixi saqlanadi."
            : "Asosiy jadval o‘zgarmaydi. Tasdiqlangan yozuv tarixda saqlanadi."}
        </p>
        <label className={s.field}>
          Bekor qilish sababi
          <textarea
            required
            minLength={5}
            maxLength={500}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
        </label>
        {error && (
          <p role="alert" className={s.error}>
            {error}
          </p>
        )}
        <footer className={s.formActions}>
          <button
            className={s.secondary}
            type="button"
            disabled={busy}
            onClick={close}
          >
            Ortga
          </button>
          <button
            className={s.primary}
            disabled={busy || reason.trim().length < 5}
          >
            Bekor qilish
          </button>
        </footer>
      </form>
    </Dialog>
  );
}
async function openDocument(id: string, error: (s: string) => void) {
  try {
    const response = await fetch(
      "/api/substitutions/absence/" + id + "/document",
      { credentials: "same-origin", cache: "no-store" },
    );
    if (!response.ok)
      throw Error("Hujjatni ochish uchun ruxsat yo‘q yoki hujjat topilmadi.");
    const blob = await response.blob(),
      url = URL.createObjectURL(blob),
      a = document.createElement("a");
    a.href = url;
    a.download = "yoqlik-hujjati.png";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  } catch (e) {
    error(message(e));
  }
}
function MySubstitutions() {
  const [date, setDate] = useState(subToday),
    [data, setData] = useState<{
      teacherId: string;
      items: Substitution[];
      absences: {
        id: string;
        startDate: string;
        endDate: string;
        reason: string;
        status: string;
      }[];
    } | null>(null),
    [error, setError] = useState(""),
    [form, setForm] = useState(false),
    [rev, setRev] = useState(0);
  useEffect(() => {
    const c = new AbortController();
    api<typeof data>("/substitutions/mine", {
      ...ttPost({ date }),
      signal: c.signal,
    })
      .then(setData)
      .catch((e) => {
        if (!c.signal.aborted) setError(message(e));
      });
    return () => c.abort();
  }, [date, rev]);
  return (
    <section className={s.workspace}>
      <Link className={s.back} href="/dashboard/schedule">
        <ArrowLeft size={15} />
        Ortga qaytish
      </Link>
      <header className={s.heading}>
        <h1>Menga berilgan zamenalar</h1>
        <div className={s.actions}>
          <input
            type="date"
            aria-label="Mening zamenalarim sanasi"
            value={date}
            onChange={(e) => {
              if (e.target.value) setDate(e.target.value);
            }}
          />
          <button
            className={s.primary}
            disabled={!data}
            onClick={() => setForm(true)}
          >
            Yo‘qlikni bildirish
          </button>
        </div>
      </header>
      {error && (
        <p role="alert" className={s.error}>
          {error}
        </p>
      )}
      <div className={s.card}>
        {data?.items.map((sub) => (
          <article className={s.personalLesson} key={sub.id}>
            <strong>
              {sub.ordinal}-dars · {ttTime(sub.startMinute)}–
              {ttTime(sub.endMinute)}
            </strong>
            <span>
              {sub.scopeName} · {sub.subject} · {sub.room}
            </span>
            <Badge tone="green">{sub.teacherResponse==='PENDING'?'O‘qituvchi javobi kutilmoqda':subStatuses[sub.status]}</Badge>
            <Link href="/dashboard/journal">Jurnal →</Link>
          </article>
        ))}
        {!data?.items.length && (
          <p className={s.empty}>
            {data ? "Bu kun uchun tasdiqlangan zamena yo‘q." : "Yuklanmoqda…"}
          </p>
        )}
      </div>
      <div className={s.card}>
        <h2>Mening yo‘qliklarim</h2>
        {data?.absences.map((a) => (
          <div className={s.impactRow} key={a.id}>
            <span>
              {subDate(a.startDate)}–{subDate(a.endDate)} ·{" "}
              {subReasons[a.reason]}
            </span>
            <Badge>{subStatuses[a.status]}</Badge>
          </div>
        ))}
      </div>
      {form && data && (
        <AbsenceForm
          meta={{
            teachers: [{ id: data.teacherId, name: "Men", subjects: "" }],
            subjects: [],
            rooms: [],
            classes: [],
          }}
          date={date}
          own
          close={() => setForm(false)}
          saved={() => {
            setForm(false);
            setRev((v) => v + 1);
          }}
        />
      )}
    </section>
  );
}
export function TodaySubstitutions() {
  const [data, setData] = useState<SubDay | null>(null);
  useEffect(() => {
    const c = new AbortController();
    api<SubDay>("/substitutions/day", {
      ...ttPost({ date: subToday() }),
      signal: c.signal,
    })
      .then(setData)
      .catch(() => {});
    return () => c.abort();
  }, []);
  if (!data) return null;
  return (
    <section className="dh-card">
      <div className="dh-card-heading">
        <h2>Bugungi zamenalar</h2>
        <Link href="/dashboard/schedule/substitutions">Barchasi →</Link>
      </div>
      <p>
        {data.stats.total} ta dars · {data.stats.resolved} ta hal qilingan ·{" "}
        <strong>{data.stats.unresolved} ta hal qilinmagan</strong>
      </p>
      {data.reminder.count > 0 && (
        <p>
          Ertangi kun uchun {data.reminder.count} ta dars tasdiqlanishi kerak.
        </p>
      )}
    </section>
  );
}
