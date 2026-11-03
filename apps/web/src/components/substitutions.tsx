"use client";
import { StatCard as UiStatCard, Button as UiButton, Card as UiCard, Input as UiInput, PageHeader as UiPageHeader, Pagination as UiPagination, Select as UiSelect, Table as UiTable, TableCell as UiTableCell, TableHeadCell as UiTableHeadCell, TableRow as UiTableRow, Tabs as UiTabs, Tag as UiTag, Textarea as UiTextarea } from "./compact-ui";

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
      <UiPageHeader level="topbar" className="topbar">
        <strong>MaktabCRM</strong>
        <span>{name}</span>
        <Link href="/dashboard">Kabinet</Link>
        <Link href="/dashboard/inbox">Xabarlar</Link>
        <UiButton
          aria-label="Tizimdan chiqish"
          onClick={() =>
            void api("/auth/logout", ttPost({})).then(() =>
              window.location.assign("/login"),
            )
          }
        >
          <LogOut size={18} />
        </UiButton>
      </UiPageHeader>
      <main>
        <Substitutions />
      </main>
    </div>
  );
}
export function Substitutions() {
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
        if (!a.manage && a.report) setTab("REPORT");
      })
      .catch((e) => {
        if (!c.signal.aborted) setError(message(e));
      });
    return () => c.abort();
  }, []);
  useEffect(() => {
    if (!access?.manage) return;
    const c = new AbortController();
    api<SubMeta>("/substitutions/meta", { signal: c.signal })
      .then(setMeta)
      .catch((e) => {
        if (!c.signal.aborted) setError(message(e));
      });
    return () => c.abort();
  }, [access]);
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
        if (tab === "DAY" && access.manage) {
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
          ttPost({ version: sub.version, acknowledgeLimit }),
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
      <UiPagination as="footer" className={s.pagination}>
        <span>
          {total ? (page - 1) * 25 + 1 : 0}–{Math.min(page * 25, total)} /{" "}
          {total} {tab === "ABSENCES" ? "yo‘qlik" : "zamena"}
        </span>
        <div>
          {page > 1 && (
            <UiButton
              className={s.secondary}
              disabled={busy}
              onClick={() => setPage((p) => p - 1)}
            >
              Oldingi
            </UiButton>
          )}
          <UiButton
            className={s.secondary}
            disabled={!hasNext || busy}
            onClick={() => setPage((p) => p + 1)}
          >
            Keyingi 25 ta <ChevronRight size={15} />
          </UiButton>
        </div>
      </UiPagination>
    );
  }
  if (!access)
    return (
      <section data-ui="workspace" className={s.workspace}>
        <p role={error ? "alert" : "status"} className={error ? s.error : ""}>
          {error || "Zamena bo‘limi yuklanmoqda…"}
        </p>
      </section>
    );
  if (!access.manage && !access.report)
    return access.personal ? (
      <MySubstitutions />
    ) : (
      <section data-ui="workspace" className={s.workspace}>
        <p className={s.error}>Bu bo‘lim uchun ruxsat yo‘q.</p>
      </section>
    );
  const selectedGroup = day?.groups.find((g) => g.id === selected?.absenceId);
  return (
    <section data-ui="workspace" className={s.workspace} aria-busy={busy}>
      <p className={s.breadcrumb}>
        <Link href="/dashboard/schedule" aria-label="Ortga: dars jadvali">
          <ArrowLeft size={15} />
          Dars jadvali
        </Link>
        <span>›</span>Dars almashtirish
      </p>
      <UiPageHeader className={s.heading}>
        <h1>Dars almashtirish</h1>
        <div className={s.actions}>
          {tab === "DAY" && access.manage && (
            <>
              <UiButton
                className={s.secondary}
                disabled={busy || !day}
                onClick={() => window.print()}
              >
                Zamena varag‘ini chop etish
              </UiButton>
              <UiButton
                className={s.secondary}
                disabled={busy || !day?.stats.unresolved}
                onClick={() => void automatic()}
              >
                Hammasiga avtomatik tanlash
              </UiButton>
            </>
          )}
          {tab === "REPORT" ? (
            <UiButton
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
            </UiButton>
          ) : (
            access.manage && (
              <UiButton
                className={s.primary}
                disabled={busy || !meta}
                onClick={() => setForm("NEW")}
              >
                + Yo‘qlik qo‘shish
              </UiButton>
            )
          )}
        </div>
      </UiPageHeader>
      <p className={s.printDate}>
        {date.split("-").reverse().join(".")} · Bir kunlik zamena varag‘i
      </p>
      <div className={s.tabbar}>
        <UiTabs as="div" className={s.tabs} role="tablist" aria-label="Zamena bo‘limlari">
          {(access.manage
            ? [
                ["DAY", "Kun bo‘yicha"],
                ["ABSENCES", "Yo‘qliklar"],
                ["REPORT", "Tarix va hisobot"],
              ]
            : [["REPORT", "Hisobot"]]
          ).map(([id, label]) => (
            <UiButton plain
              key={id}
              role="tab"
              aria-selected={tab === id}
              onClick={() => changeTab(id)}
            >
              {label}
            </UiButton>
          ))}
        </UiTabs>
        {tab === "DAY" ? (
          <div className={s.datebar}>
            <UiButton
              aria-label="Oldingi kun"
              className={s.secondary}
              onClick={() => {
                setDate((d) => shiftSubDate(d, -1));
                setSelected(null);
              }}
            >
              <ChevronLeft size={18} />
            </UiButton>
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
                <UiInput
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
              <UiButton
                className={s.secondary}
                onClick={() => {
                  setDate(subToday());
                  setSelected(null);
                }}
              >
                Bugun
              </UiButton>
            </FilterPopover>
            <UiButton
              aria-label="Keyingi kun"
              className={s.secondary}
              onClick={() => {
                setDate((d) => shiftSubDate(d, 1));
                setSelected(null);
              }}
            >
              <ChevronRight size={18} />
            </UiButton>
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
              <UiInput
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
                <UiSelect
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
                </UiSelect>
              </>
            )}
            {access.manage && (
              <UiSelect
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
              </UiSelect>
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
                  <UiStatCard as="article"
                    className={`${s.card} ${tone === s.red ? s.redCard : ""}`}
                    key={String(label)}
                  >
                    <span>{label}</span>
                    <strong className={String(tone)}>{value}</strong>
                  </UiStatCard>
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
                <UiCard as="div" className={`${s.card} ${s.dailyList}`}>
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
                          <UiPageHeader className={s.groupHeading}>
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
                          </UiPageHeader>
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
                                {l.substitution &&
                                l.substitution.status !== "DRAFT" ? (
                                  <UiButton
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
                                  </UiButton>
                                ) : l.substitution ? (
                                  <UiButton
                                    className={s.confirm}
                                    disabled={busy}
                                    onClick={() => setSelected(l)}
                                  >
                                    Tasdiqlash
                                  </UiButton>
                                ) : (
                                  <UiButton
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
                                  </UiButton>
                                )}
                              </div>
                            </div>
                          ))}
                        </article>
                      ))
                  )}
                </UiCard>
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
          <UiCard as="div" className={s.card}>
            <div data-ui="filters" className={s.filters}>
              <UiInput
                aria-label="Xodim ismi bo‘yicha qidirish"
                placeholder="Xodim ismi bo‘yicha qidirish…"
                value={q}
                onChange={(e) => {
                  setQ(e.target.value);
                  setPage(1);
                }}
              />
              <UiSelect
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
              </UiSelect>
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
                    <UiInput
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
                    <UiInput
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
                <UiButton
                  className={s.secondary}
                  onClick={() => {
                    setFrom("");
                    setTo("");
                    setPage(1);
                  }}
                >
                  Sanalarni tozalash
                </UiButton>
              </FilterPopover>
              <UiSelect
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
              </UiSelect>
            </div>
            <div data-ui="table-scroll" className={s.tableScroll}>
              <UiTable kind="default" scroll={false} className={s.table}>
                <thead>
                  <UiTableRow>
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
                      <UiTableHeadCell key={h}>{h}</UiTableHeadCell>
                    ))}
                  </UiTableRow>
                </thead>
                <tbody>
                  {absences?.items.map((a) => (
                    <UiTableRow
                      key={a.id}
                      className={
                        ["COMPLETED", "CANCELLED"].includes(a.status)
                          ? s.dim
                          : ""
                      }
                    >
                      <UiTableCell>
                        <strong>{a.teacher}</strong>
                        <small>{a.subjects}</small>
                      </UiTableCell>
                      <UiTableCell>
                        <Badge>{subReasons[a.reason]}</Badge>
                      </UiTableCell>
                      <UiTableCell>
                        {subDate(a.startDate)}
                        {a.startDate !== a.endDate
                          ? " – " + subDate(a.endDate)
                          : ""}
                        {!!a.ordinals.length && (
                          <small>{a.ordinals.join(", ")}-darslar</small>
                        )}
                      </UiTableCell>
                      <UiTableCell>{a.days}</UiTableCell>
                      <UiTableCell>{a.count} ta</UiTableCell>
                      <UiTableCell className={s.progressCell}>
                        <Progress value={a.resolved} total={a.count} />
                        <small>
                          {a.status === "PENDING"
                            ? "Zavuch tasdig‘i kutilmoqda"
                            : a.status === "CANCELLED"
                              ? "Bekor qilingan"
                              : `${a.resolved} / ${a.count} ${a.status === "COMPLETED" ? "· yakunlangan" : "hal qilingan"}`}
                        </small>
                      </UiTableCell>
                      <UiTableCell>
                        {a.hasDocument ? (
                          <UiButton
                            className={s.linkButton}
                            onClick={() => void openDocument(a.id, setError)}
                          >
                            Hujjat ↗
                          </UiButton>
                        ) : (
                          "—"
                        )}
                      </UiTableCell>
                      <UiTableCell>
                        <FilterPopover
                          label={a.teacher + ": amallar"}
                          menu
                          disabled={["CANCELLED", "COMPLETED"].includes(
                            a.status,
                          )}
                        >
                          {a.status === "PENDING" && (
                            <UiButton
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
                            </UiButton>
                          )}
                          {!["CANCELLED", "COMPLETED"].includes(a.status) && (
                            <>
                              <UiButton
                                className={s.mini}
                                disabled={busy}
                                onClick={() => setForm(a)}
                              >
                                Tahrirlash
                              </UiButton>
                              <UiButton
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
                              </UiButton>
                            </>
                          )}
                        </FilterPopover>
                      </UiTableCell>
                    </UiTableRow>
                  ))}
                </tbody>
              </UiTable>
            </div>
            {!absences ? (
              <p role="status">Yo‘qliklar yuklanmoqda…</p>
            ) : !absences.items.length ? (
              <p className={s.empty}>Tanlangan shartlarga mos yo‘qlik yo‘q.</p>
            ) : (
              pager(absences.total, absences.hasNext)
            )}
          </UiCard>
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
                  <UiStatCard as="article" key={String(label)} className={s.card}>
                    <span>{label}</span>
                    <strong
                      className={`${tone} ${typeof value === "string" ? s.smallStat : ""}`}
                    >
                      {value}
                    </strong>
                  </UiStatCard>
                ))}
              </div>
              <UiCard as="div" className={s.card}>
                <UiPageHeader level="card" as="div" className={s.cardHeading}>
                  <h2>O‘qituvchilar bo‘yicha hisobot</h2>
                  <div className={s.reportTools}>
                    {meta && (
                      <UiSelect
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
                      </UiSelect>
                    )}
                    <span>Ish haqi va KPI uchun asos</span>
                  </div>
                </UiPageHeader>
                <div data-ui="table-scroll" className={s.tableScroll}>
                  <UiTable kind="default" scroll={false} className={`${s.table} ${s.teacherReport}`}>
                    <thead>
                      <UiTableRow>
                        {[
                          "O‘qituvchi",
                          "Taqsimot",
                          "Oldi",
                          "Berdi",
                          "Jami soat",
                          "Qo‘shimcha to‘lov",
                        ].map((h) => (
                          <UiTableHeadCell key={h}>{h}</UiTableHeadCell>
                        ))}
                      </UiTableRow>
                    </thead>
                    <tbody>
                      {report.teachers.map((t) => (
                        <UiTableRow key={t.id}>
                          <UiTableCell>
                            <strong>{t.teacher}</strong>
                          </UiTableCell>
                          <UiTableCell className={s.progressCell}>
                            <Progress
                              value={t.taken}
                              total={Math.max(
                                1,
                                ...report.teachers.map((x) => x.taken),
                              )}
                              blue
                            />
                          </UiTableCell>
                          <UiTableCell>{t.taken}</UiTableCell>
                          <UiTableCell>{t.given}</UiTableCell>
                          <UiTableCell>
                            <span title={t.minutes + " daqiqa"}>{t.hours}</span>
                          </UiTableCell>
                          <UiTableCell>
                            <Badge tone={t.hours ? "green" : ""}>
                              {t.hours} soat
                            </Badge>
                          </UiTableCell>
                        </UiTableRow>
                      ))}
                    </tbody>
                  </UiTable>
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
              </UiCard>
              {!report.accountant && (
                <UiCard as="div" className={s.card}>
                  <UiPageHeader level="card" as="div" className={s.cardHeading}>
                    <h2>Zamenalar tarixi</h2>
                    <span>
                      Hamma o‘zgarish “O‘zgarishlar jurnali”ga yoziladi
                    </span>
                  </UiPageHeader>
                  <div data-ui="table-scroll" className={s.tableScroll}>
                    <UiTable kind="default" scroll={false} className={s.table}>
                      <thead>
                        <UiTableRow>
                          {[
                            "Sana · dars",
                            "Fan",
                            "Sinf",
                            "Asl → yangi o‘qituvchi",
                            "Qaror",
                            "Holat",
                            "",
                          ].map((h, i) => (
                            <UiTableHeadCell key={i}>{h}</UiTableHeadCell>
                          ))}
                        </UiTableRow>
                      </thead>
                      <tbody>
                        {report.items.map((sub) => (
                          <UiTableRow key={sub.id}>
                            <UiTableCell>
                              {subDate(sub.targetDate)} · {sub.ordinal}
                            </UiTableCell>
                            <UiTableCell>{sub.subject}</UiTableCell>
                            <UiTableCell>{sub.scopeName}</UiTableCell>
                            <UiTableCell>
                              {sub.originalTeacher} → {sub.teacher || "—"}
                            </UiTableCell>
                            <UiTableCell>{subDecisions[sub.decision]}</UiTableCell>
                            <UiTableCell>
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
                                {subStatuses[sub.status]}
                              </Badge>
                            </UiTableCell>
                            <UiTableCell>
                              {sub.status !== "CANCELLED" && (
                                <FilterPopover
                                  label={sub.code + ": amallar"}
                                  menu
                                >
                                  <UiButton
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
                                  </UiButton>
                                </FilterPopover>
                              )}
                            </UiTableCell>
                          </UiTableRow>
                        ))}
                      </tbody>
                    </UiTable>
                  </div>
                  {!report.items.length && (
                    <p className={s.empty}>
                      Tanlangan shartlarga mos yozuv yo‘q.
                    </p>
                  )}
                  {pager(report.total, report.hasNext)}
                </UiCard>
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
      <UiButton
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
      </UiButton>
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
      <UiInput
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
    <UiTag
      className={`${s.badge} ${tone === "green" ? s.greenBadge : tone === "red" ? s.redBadge : tone === "yellow" ? s.yellowBadge : tone === "blue" ? s.blueBadge : ""}`}
    >
      {children}
    </UiTag>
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
      <UiPageHeader level="card" as="div" className={s.cardHeading}>
        <h2>Zamena tanlash</h2>
        <UiButton
          className={s.iconButton}
          aria-label="Zamena panelini yopish"
          disabled={saving}
          onClick={close}
        >
          <X size={18} />
        </UiButton>
      </UiPageHeader>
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
          <UiButton className={s.secondary} onClick={() => cancel(sub!)}>
            Zamenani bekor qilish
          </UiButton>
        </>
      ) : (
        <>
          <UiTabs as="div"
            className={s.segmented}
            role="tablist"
            aria-label="Zamena qarori"
          >
            {Object.entries(subDecisions).map(([id, label]) => (
              <UiButton plain
                key={id}
                role="tab"
                aria-selected={decision === id}
                onClick={() => {
                  setDecision(id);
                  setAck(false);
                }}
              >
                {label === "Dars bekor" ? "Bekor" : label}
              </UiButton>
            ))}
          </UiTabs>
          {decision === "SUBJECT" && (
            <label className={s.field}>
              Boshqa fan
              <UiSelect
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
              </UiSelect>
            </label>
          )}
          {decision === "MOVE" && (
            <div className={s.twoFields}>
              <label className={s.field}>
                Yangi sana
                <UiInput
                  type="date"
                  value={targetDate}
                  min={subToday()}
                  onChange={(e) => setTargetDate(e.target.value)}
                />
              </label>
              <label className={s.field}>
                Dars raqami
                <UiInput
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
                    <UiButton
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
                    </UiButton>
                  ))}
                  {!candidates.length && !error && (
                    <p className={s.empty}>Mos nomzod yo‘q.</p>
                  )}
                </div>
              )}
              <label className={s.field}>
                Xona
                <UiSelect value={room} onChange={(e) => setRoom(e.target.value)}>
                  {meta.rooms.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.code}
                      {r.id === l.roomId ? " (asl xona)" : ""}
                    </option>
                  ))}
                </UiSelect>
              </label>
              {!!chosen?.warnings.length && (
                <label className={s.check}>
                  <UiInput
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
              <UiTextarea
                maxLength={500}
                rows={2}
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
            </label>
          </details>
          {["CANCEL", "SUBJECT", "MOVE"].includes(decision) && (
            <label className={s.check}>
              <UiInput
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
            <UiButton className={s.secondary} disabled={saving} onClick={close}>
              Bekor qilish
            </UiButton>
            <UiButton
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
            </UiButton>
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
function AbsenceForm({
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
            <UiSelect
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
            </UiSelect>
          </label>
          <p className={s.label}>Sabab</p>
          <div className={s.pills}>
            {Object.entries(subReasons).map(([id, label]) => (
              <UiButton
                key={id}
                type="button"
                aria-pressed={reason === id}
                onClick={() => setReason(id)}
              >
                {label}
              </UiButton>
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
              <UiButton
                type="button"
                aria-pressed={!partial}
                onClick={() => setPartial(false)}
              >
                Butun kun
              </UiButton>
              <UiButton
                type="button"
                aria-pressed={partial}
                onClick={() => setPartial(true)}
              >
                Ma’lum darslar
              </UiButton>
            </div>
            <span className={`${s.sectionLabel} ${s.purpleLabel}`}>
              Qo‘shimcha
            </span>
          </div>
          {partial && (
            <div className={s.pills} aria-label="Yo‘q bo‘ladigan darslar">
              {Array.from({ length: 12 }, (_, i) => i + 1).map((n) => (
                <UiButton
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
                </UiButton>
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
                <UiInput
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
            <UiInput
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
            <UiInput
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
          <UiButton
            type="button"
            className={s.secondary}
            disabled={busy}
            onClick={() => saved({ startDate }, choose)}
          >
            {row?.hasDocument
              ? "Hujjatni o‘zgartirmay yakunlash"
              : "Hujjatsiz yakunlash"}
          </UiButton>
        )}
        <footer className={s.formActions}>
          <UiButton
            type="button"
            className={s.secondary}
            disabled={busy}
            onClick={leave}
          >
            Bekor qilish
          </UiButton>
          <UiButton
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
          </UiButton>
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
          <UiTextarea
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
          <UiButton
            className={s.secondary}
            type="button"
            disabled={busy}
            onClick={close}
          >
            Ortga
          </UiButton>
          <UiButton
            className={s.primary}
            disabled={busy || reason.trim().length < 5}
          >
            Bekor qilish
          </UiButton>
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
    <section data-ui="workspace" className={s.workspace}>
      <Link className={s.back} href="/dashboard/schedule">
        <ArrowLeft size={15} />
        Ortga qaytish
      </Link>
      <UiPageHeader className={s.heading}>
        <h1>Menga berilgan zamenalar</h1>
        <div className={s.actions}>
          <UiInput
            type="date"
            aria-label="Mening zamenalarim sanasi"
            value={date}
            onChange={(e) => {
              if (e.target.value) setDate(e.target.value);
            }}
          />
          <UiButton
            className={s.primary}
            disabled={!data}
            onClick={() => setForm(true)}
          >
            Yo‘qlikni bildirish
          </UiButton>
        </div>
      </UiPageHeader>
      {error && (
        <p role="alert" className={s.error}>
          {error}
        </p>
      )}
      <UiCard as="div" className={s.card}>
        {data?.items.map((sub) => (
          <article className={s.personalLesson} key={sub.id}>
            <strong>
              {sub.ordinal}-dars · {ttTime(sub.startMinute)}–
              {ttTime(sub.endMinute)}
            </strong>
            <span>
              {sub.scopeName} · {sub.subject} · {sub.room}
            </span>
            <Badge tone="green">{subStatuses[sub.status]}</Badge>
            <Link href="/dashboard/journal">Jurnal →</Link>
          </article>
        ))}
        {!data?.items.length && (
          <p className={s.empty}>
            {data ? "Bu kun uchun tasdiqlangan zamena yo‘q." : "Yuklanmoqda…"}
          </p>
        )}
      </UiCard>
      <UiCard as="div" className={s.card}>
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
      </UiCard>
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
    <UiCard as="section" className="dh-card">
      <UiPageHeader level="card" as="div" className="dh-card-heading">
        <h2>Bugungi zamenalar</h2>
        <Link href="/dashboard/schedule/substitutions">Barchasi →</Link>
      </UiPageHeader>
      <p>
        {data.stats.total} ta dars · {data.stats.resolved} ta hal qilingan ·{" "}
        <strong>{data.stats.unresolved} ta hal qilinmagan</strong>
      </p>
      {data.reminder.count > 0 && (
        <p>
          Ertangi kun uchun {data.reminder.count} ta dars tasdiqlanishi kerak.
        </p>
      )}
    </UiCard>
  );
}
