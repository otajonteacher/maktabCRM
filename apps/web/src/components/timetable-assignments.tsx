"use client";
import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft, ChevronRight, Pencil, X, Upload } from "lucide-react";
import { api } from "@/lib/api";
import { ttPost, TTMeta } from "@/lib/timetable";
import { staffDownload } from "@/lib/staff-directory";
import {
  TeachingBoard,
  TeachingBody,
  TeachingJob,
  TeachingPlan,
  TeachingPreview,
  TeachingTeacher,
  teachingActive,
  teachingDate,
  teachingEnd,
  teachingShort,
} from "@/lib/teaching-assignments";
import { Dialog } from "./student-controls";
import s from "./teaching-assignments.module.css";
const errorMessage = (e: unknown) =>
  e instanceof Error ? e.message : "Amal bajarilmadi. Qayta urinib ko‘ring.";
type Edit = {
  classIds: string[];
  subjectId: string;
  teacherId?: string;
  from?: string;
  to?: string;
};
function Badge({
  children,
  tone = "",
}: {
  children: React.ReactNode;
  tone?: string;
}) {
  return (
    <span
      className={`${s.badge} ${tone === "red" ? s.redBadge : tone === "green" ? s.greenBadge : tone === "yellow" ? s.yellowBadge : ""}`}
    >
      {children}
    </span>
  );
}
function Bar({
  value,
  max = 18,
  tone = "",
}: {
  value: number;
  max?: number;
  tone?: string;
}) {
  return (
    <div
      className={`${s.bar} ${tone === "red" ? s.redBar : tone === "yellow" ? s.yellowBar : tone === "green" ? s.greenBar : ""}`}
      role="meter"
      aria-label="Haftalik yuklama"
      aria-valuenow={Math.min(value, max)}
      aria-valuemin={0}
      aria-valuemax={Math.max(1, max)}
    >
      <i
        style={{ width: Math.min(100, max ? (value / max) * 100 : 0) + "%" }}
      />
    </div>
  );
}
export function TimetableAssignments() {
  const [meta, setMeta] = useState<TTMeta | null>(null),
    [year, setYear] = useState(""),
    [data, setData] = useState<TeachingBoard | null>(null),
    [tab, setTab] = useState("MATRIX"),
    [revision, setRevision] = useState(0),
    [at, setAt] = useState(""),
    [quick, setQuick] = useState("ALL"),
    [grade, setGrade] = useState(""),
    [query, setQuery] = useState(""),
    [subjectFilter, setSubjectFilter] = useState(""),
    [loadFilter, setLoadFilter] = useState(""),
    [chosen, setChosen] = useState(""),
    [limit, setLimit] = useState(25),
    [teacherLimit, setTeacherLimit] = useState(11),
    [edit, setEdit] = useState<Edit | null>(null),
    [end, setEnd] = useState<TeachingPlan | null>(null),
    [importing, setImport] = useState(false),
    [copying, setCopy] = useState(false),
    [job, setJob] = useState<TeachingJob | null>(null),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [busy, setBusy] = useState(false);
  const importRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const c = new AbortController();
    api<TTMeta>("/timetable/meta", { ...ttPost({}), signal: c.signal })
      .then((v) => {
        setMeta(v);
        setYear(v.year?.id ?? "");
      })
      .catch((e) => {
        if (!c.signal.aborted) setError(errorMessage(e));
      });
    return () => c.abort();
  }, []);
  useEffect(() => {
    if (!year) return;
    const c = new AbortController();
    api<TeachingBoard>("/teaching-assignments/board", {
      ...ttPost({ yearId: year }),
      signal: c.signal,
    })
      .then((d) => {
        setData(d);
        setAt((old) =>
          old &&
          old >= d.year.startDate.slice(0, 10) &&
          old <= d.year.endDate.slice(0, 10)
            ? old
            : d.startDate,
        );
        setChosen((old) =>
          d.teachers.some((t) => t.id === old)
            ? old
            : (d.teachers.find((t) => t.load > t.limit)?.id ??
              d.teachers[0]?.id ??
              ""),
        );
      })
      .catch((e) => {
        if (!c.signal.aborted) setError(errorMessage(e));
      });
    return () => c.abort();
  }, [year, revision]);
  useEffect(() => {
    if (importing)
      importRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [importing]);
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("teacher");
    if (id && /^[a-f0-9-]{36}$/i.test(id)) {
      setChosen(id);
      setTab("TEACHER");
    }
  }, []);
  useEffect(() => {
    const update = () => setRevision((v) => v + 1);
    window.addEventListener("focus", update);
    return () => window.removeEventListener("focus", update);
  }, []);
  function refresh(text: string, date?: string) {
    setError("");
    setNotice(text);
    if (date) setAt(date);
    setRevision((v) => v + 1);
  }
  function changeTab(value: string) {
    setTab(value);
    setQuery("");
    setSubjectFilter("");
    setLoadFilter("");
    setLimit(25);
    setTeacherLimit(11);
  }
  if (!data)
    return (
      <section className={s.workspace}>
        <p role={error ? "alert" : "status"} className={error ? s.error : ""}>
          {error || "Biriktirishlar yuklanmoqda…"}
        </p>
      </section>
    );
  const current = data.plans.filter((p) => teachingActive(p, at)),
    teacherMap = new Map(data.teachers.map((t) => [t.id, t])),
    subjectMap = new Map(data.subjects.map((t) => [t.id, t]));
  const expected = new Map(
    data.requirements.map((q) => [
      q.classId + ":" + q.subjectId,
      q.weeklyHours,
    ]),
  );
  const cells = new Map<string, TeachingPlan[]>();
  for (const p of current) {
    const key = p.classId + ":" + p.subjectId;
    cells.set(key, [...(cells.get(key) ?? []), p]);
  }
  const subjectIds = new Set([
      ...data.requirements.map((q) => q.subjectId),
      ...current.map((p) => p.subjectId),
      ...data.selected.flatMap((c) => c.subjectIds),
    ]),
    subjects = data.subjects.filter(
      (sub) => !subjectIds.size || subjectIds.has(sub.id),
    );
  const needed = new Set([
    ...data.requirements
      .filter((q) => q.weeklyHours > 0)
      .map((q) => q.classId + ":" + q.subjectId),
    ...current.map((p) => p.classId + ":" + p.subjectId),
    ...data.selected.flatMap((c) =>
      c.subjectIds.map((s) => c.classId + ":" + s),
    ),
  ]);
  const assigned = (ps: TeachingPlan[]) => {
    return ps.some((p) =>
      p.mode === "WHOLE_CLASS"
        ? !!p.teacherId
        : data.groups.filter(
            (g) => g.schemeId === p.schemeId && teachingActive(g, at),
          ).length > 0 &&
          data.groups
            .filter((g) => g.schemeId === p.schemeId && teachingActive(g, at))
            .every((g) => g.teachers.some((t) => teachingActive(t, at))),
    );
  };
  const done = [...needed].filter((key) =>
      assigned(cells.get(key) ?? []),
    ).length,
    overloaded = data.teachers.filter((t) => t.load > t.limit),
    mismatches = [...needed].filter((key) => {
      const ps = cells.get(key) ?? [],
        n =
          ps[0]?.mode === "WHOLE_CLASS"
            ? ps.reduce((n, p) => n + p.weeklyHours, 0)
            : (ps[0]?.weeklyHours ?? 0);
      return ps.length && expected.has(key) && n !== expected.get(key);
    }).length;
  const classes = data.classes.filter(
    (c) =>
      (!grade || String(c.grade) === grade) &&
      (quick === "ALL" ||
        (quick === "MISSING" &&
          [...needed].some(
            (key) =>
              key.startsWith(c.id + ":") && !assigned(cells.get(key) ?? []),
          )) ||
        (quick === "OVER" &&
          current.some(
            (p) =>
              p.classId === c.id &&
              p.teacherId &&
              overloaded.some((t) => t.id === p.teacherId),
          ))),
  );
  const teacherRows = data.teachers
    .filter(
      (t) =>
        (!query ||
          (t.name + " " + t.employeeNo)
            .toLocaleLowerCase("uz")
            .includes(query.toLocaleLowerCase("uz"))) &&
        (!subjectFilter || t.subjects.includes(subjectFilter)) &&
        (!loadFilter ||
          (loadFilter === "OVER"
            ? t.load > t.limit
            : loadFilter === "LOW"
              ? t.load < 9
              : t.load <= t.limit && t.load >= 9)),
    )
    .sort((a, b) => b.load - a.load || a.name.localeCompare(b.name));
  const selectedTeacher = data.teachers.find((t) => t.id === chosen),
    selectedPlans = current.filter((p) => p.teacherId === chosen),
    recordRows = data.plans
      .filter(
        (p) =>
          (!query ||
            (
              data.classes.find((c) => c.id === p.classId)?.code +
              " " +
              subjectMap.get(p.subjectId)?.name +
              " " +
              (teacherMap.get(p.teacherId ?? "")?.name ?? p.teacherName ?? "")
            )
              .toLocaleLowerCase("uz")
              .includes(query.toLocaleLowerCase("uz"))) &&
          (!subjectFilter || p.subjectId === subjectFilter),
      )
      .sort(
        (a, b) =>
          b.startDate.localeCompare(a.startDate) ||
          a.classId.localeCompare(b.classId),
      );
  const groupCell = (ps: TeachingPlan[]) => {
    const groups = data.groups.filter(
      (g) => g.schemeId === ps[0]?.schemeId && teachingActive(g, at),
    );
    return groups.map((g, i) => {
      const t = teacherMap.get(
        g.teachers.find((t) => teachingActive(t, at))?.teacherId ?? "",
      );
      return (
        <strong key={g.id}>
          G{i + 1} {t ? teachingShort(t) : "Tanlanmagan"}
        </strong>
      );
    });
  };
  const recommendation =
    selectedTeacher && selectedTeacher.load > selectedTeacher.limit
      ? selectedPlans
          .flatMap((p) => {
            const t = data.teachers
              .filter(
                (t) =>
                  t.id !== chosen &&
                  t.subjects.includes(p.subjectId) &&
                  ["ACTIVE", "PROBATION"].includes(t.employmentStatus) &&
                  t.startDate.slice(0, 10) <= at &&
                  (!t.endDate ||
                    t.endDate.slice(0, 10) >= teachingEnd(p.endDate)) &&
                  t.load + p.weeklyHours <= t.limit,
              )
              .sort((a, b) => a.load - b.load)[0];
            return t ? [{ plan: p, teacher: t }] : [];
          })
          .sort((a, b) => a.teacher.load - b.teacher.load)[0]
      : null;
  return (
    <section className={s.workspace} aria-busy={busy}>
      <p className={s.breadcrumb}>
        <Link href="/dashboard/schedule" aria-label="Ortga: dars jadvali">
          <ArrowLeft size={15} />
          Dars jadvali
        </Link>{" "}
        › Fan va o‘qituvchi biriktirish
      </p>
      <header className={s.heading}>
        <div>
          <h1>Fan va o‘qituvchi biriktirish</h1>
          <p>
            Kim qaysi sinfda qaysi fandan haftasiga necha soat dars beradi ·{" "}
            <select
              aria-label="Biriktirish o‘quv yili"
              value={year}
              onChange={(e) => {
                setData(null);
                setYear(e.target.value);
                setAt("");
                setLimit(25);
              }}
            >
              {meta?.years.map((y) => (
                <option value={y.id} key={y.id}>
                  {y.name}
                </option>
              ))}
            </select>
          </p>
        </div>
        <div className={s.actions}>
          {tab === "MATRIX" ? (
            <>
              <button
                className={s.secondary}
                disabled={!data.editable}
                onClick={() => setCopy(true)}
              >
                O‘tgan yildan nusxa
              </button>
              <button
                className={s.secondary}
                disabled={!data.editable}
                onClick={() => setImport((v) => !v)}
              >
                Excel import
              </button>
            </>
          ) : (
            <button
              className={s.secondary}
              disabled={busy}
              onClick={() => {
                setBusy(true);
                void staffDownload(
                  "/teaching-assignments/export",
                  "biriktirishlar.xlsx",
                  { yearId: year },
                )
                  .catch((e) => setError(errorMessage(e)))
                  .finally(() => setBusy(false));
              }}
            >
              Eksport
            </button>
          )}
          <button
            className={s.primary}
            disabled={!data.editable}
            onClick={() => setEdit({ classIds: [], subjectId: "" })}
          >
            + Biriktirish
          </button>
        </div>
      </header>
      <div
        className={s.tabs}
        role="tablist"
        aria-label="Biriktirish ko‘rinishlari"
      >
        {[
          ["MATRIX", "Sinf bo‘yicha (matritsa)"],
          ["TEACHER", "O‘qituvchi bo‘yicha"],
          ["RECORDS", "Biriktirish yozuvlari"],
        ].map(([value, label]) => (
          <button
            key={value}
            role="tab"
            aria-selected={tab === value}
            onClick={() => changeTab(value)}
          >
            {label}
          </button>
        ))}
      </div>
      {error && (
        <p role="alert" className={s.error}>
          {error}
        </p>
      )}
      <p className={s.info}>
        Biriktirish haftalik yuklamani belgilaydi. Davomat va jurnalda dars
        ko‘rinishi uchun uni jadvaldagi kun va soatga joylashtirib, «Nashr
        etish»ni bosing.{" "}
        <Link href="/dashboard/schedule">Dars jadvaliga o‘tish →</Link>
      </p>
      {notice && (
        <p role="status" className={s.info}>
          {notice}
        </p>
      )}
      {tab === "MATRIX" && (
        <>
          <div className={s.stats}>
            <article className={s.card}>
              <span>Biriktirilgan</span>
              <strong className={s.green}>
                {done} <small>/ {needed.size}</small>
              </strong>
              <Bar value={done} max={needed.size} tone="green" />
            </article>
            <article className={`${s.card} ${s.redCard}`}>
              <span>Biriktirilmagan (fan va sinf)</span>
              <strong className={s.red}>{needed.size - done}</strong>
            </article>
            <article className={`${s.card} ${s.yellowCard}`}>
              <span>Yuklamasi oshgan o‘qituvchilar</span>
              <strong className={s.amber}>{overloaded.length}</strong>
            </article>
            <article className={s.card}>
              <span>Soat mos kelmaydi (reja ≠ biriktirish)</span>
              <strong>{mismatches}</strong>
            </article>
          </div>
          <div className={s.card}>
            <div className={s.matrixTools}>
              <div className={s.actions}>
                {[
                  ["ALL", "Hamma sinf"],
                  ["MISSING", "Biriktirilmagan bor"],
                  ["OVER", "Yuklama oshgan"],
                ].map(([id, label]) => (
                  <button
                    key={id}
                    className={s.pill}
                    aria-pressed={quick === id}
                    onClick={() => {
                      setQuick(id);
                      setLimit(25);
                    }}
                  >
                    {label}
                  </button>
                ))}
                <select
                  aria-label="Sinf bosqichi"
                  value={grade}
                  onChange={(e) => {
                    setGrade(e.target.value);
                    setLimit(25);
                  }}
                >
                  <option value="">Bosqich</option>
                  {[...new Set(data.classes.map((c) => c.grade))]
                    .sort((a, b) => a - b)
                    .map((n) => (
                      <option key={n} value={n}>
                        {n}-sinflar
                      </option>
                    ))}
                </select>
              </div>
              <div className={s.legend}>
                <span>Biriktirilgan</span>
                <span>Sinf guruhi</span>
                <span>Daraja guruhi</span>
                <span>Yo‘q yoki oshgan</span>
              </div>
            </div>
            <div
              className={`${s.matrixScroll} ${classes.length > 25 ? s.matrixScrollLimited : ""}`}
            >
              <table
                className={s.matrix}
                style={{ minWidth: 80 + subjects.length * 124 }}
              >
                <thead>
                  <tr>
                    <th>Sinf</th>
                    {subjects.map((sub) => (
                      <th key={sub.id}>{sub.name}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {classes.slice(0, limit).map((c) => (
                    <tr key={c.id}>
                      <th scope="row">{c.code}</th>
                      {subjects.map((sub) => {
                        const key = c.id + ":" + sub.id,
                          ps = cells.get(key) ?? [],
                          p = ps[0],
                          type = p?.mode ?? "WHOLE_CLASS",
                          hours =
                            type === "WHOLE_CLASS"
                              ? ps.reduce((n, p) => n + p.weeklyHours, 0)
                              : (p?.weeklyHours ?? 0),
                          over = ps.some(
                            (p) =>
                              teacherMap.get(p.teacherId ?? "")?.load! > 18,
                          ),
                          missing = needed.has(key) && !assigned(ps),
                          gs = data.classes
                            .filter((c) =>
                              current.some(
                                (p) =>
                                  p.schemeId &&
                                  p.schemeId === ps[0]?.schemeId &&
                                  p.classId === c.id,
                              ),
                            )
                            .map((c) => c.grade);
                        return (
                          <td key={sub.id}>
                            <button
                              aria-label={`${c.code} · ${sub.name} biriktirish`}
                              disabled={!data.editable}
                              className={`${s.cell} ${type === "INTERNAL_GROUP" ? s.groupCell : type === "LEVEL_GROUP" ? s.levelCell : ""} ${!p ? s.missingCell : ""} ${over ? s.overCell : ""}`}
                              onClick={() =>
                                setEdit({ classIds: [c.id], subjectId: sub.id })
                              }
                            >
                              {!p ? (
                                <>
                                  <strong>+ Biriktirish</strong>
                                  <span>
                                    {expected.get(key)
                                      ? expected.get(key) + " soat kerak"
                                      : "Soatni belgilang"}
                                  </span>
                                </>
                              ) : type === "LEVEL_GROUP" ? (
                                <>
                                  <strong>Daraja guruhlari</strong>
                                  <span>
                                    {gs.length
                                      ? Math.min(...gs) + "–" + Math.max(...gs)
                                      : ""}{" "}
                                    · {hours} soat
                                  </span>
                                </>
                              ) : type === "INTERNAL_GROUP" ? (
                                <>
                                  {groupCell(ps)}
                                  <span>{hours} soat · guruh</span>
                                </>
                              ) : (
                                <>
                                  <strong>
                                    {ps
                                      .map((p) =>
                                        teacherMap.get(p.teacherId ?? ""),
                                      )
                                      .filter((t): t is TeachingTeacher => !!t)
                                      .map(teachingShort)
                                      .join(" · ") || "O‘qituvchi yo‘q"}
                                  </strong>
                                  <span>
                                    {hours} soat
                                    {over
                                      ? " · yuklama oshgan"
                                      : ps.length > 1
                                        ? " · bo‘lingan"
                                        : missing
                                          ? " · biriktirish kerak"
                                          : ""}
                                  </span>
                                </>
                              )}
                            </button>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {classes.length > limit && (
              <button
                className={s.more}
                onClick={() => setLimit((v) => v + 25)}
              >
                ⋮ yana {classes.length - limit} ta sinf
              </button>
            )}
            {!classes.length && (
              <p className={s.empty}>Tanlangan shartlarga mos sinf yo‘q.</p>
            )}
          </div>
          <p className={s.footnote}>
            Katakni bossangiz, “Fan va o‘qituvchi biriktirish” oynasi shu sinf
            va fan bilan ochiladi. Soatlar “Fan rejasi”dan olinadi, daraja
            guruhlari esa “Daraja guruhlari”da boshqariladi. Dars jadvali faqat
            shu biriktirishlardagi o‘qituvchilarni taklif qiladi.
          </p>
        </>
      )}
      {tab === "TEACHER" && (
        <div className={s.teacherLayout}>
          <div className={s.card}>
            <div className={s.filters}>
              <input
                aria-label="O‘qituvchi qidirish"
                placeholder="O‘qituvchi ismi bo‘yicha qidirish…"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
              <select
                aria-label="O‘qituvchi fani"
                value={subjectFilter}
                onChange={(e) => setSubjectFilter(e.target.value)}
              >
                <option value="">Fan</option>
                {data.subjects.map((sub) => (
                  <option key={sub.id} value={sub.id}>
                    {sub.name}
                  </option>
                ))}
              </select>
              <select
                aria-label="O‘qituvchi yuklamasi"
                value={loadFilter}
                onChange={(e) => setLoadFilter(e.target.value)}
              >
                <option value="">Yuklama</option>
                <option value="OVER">Oshgan</option>
                <option value="NORMAL">Me’yorida</option>
                <option value="LOW">Kam</option>
              </select>
            </div>
            <div className={s.tableScroll}>
              <table className={`${s.table} ${s.teacherTable}`}>
                <thead>
                  <tr>
                    <th>O‘qituvchi</th>
                    <th>Haftalik yuklama</th>
                    <th>Soat</th>
                    <th>Holat</th>
                  </tr>
                </thead>
                <tbody>
                  {teacherRows.slice(0, teacherLimit).map((t) => (
                    <tr
                      key={t.id}
                      className={chosen === t.id ? s.selectedRow : ""}
                      onClick={() => setChosen(t.id)}
                    >
                      <td>
                        <button
                          className={s.teacherName}
                          onClick={() => setChosen(t.id)}
                          aria-pressed={chosen === t.id}
                        >
                          <strong>{teachingShort(t)}</strong>
                          <small>
                            {t.subjects
                              .map((id) => subjectMap.get(id)?.name)
                              .filter(Boolean)
                              .join(", ") || "Fan belgilanmagan"}
                          </small>
                        </button>
                      </td>
                      <td>
                        <Bar
                          value={t.load}
                          max={t.limit}
                          tone={
                            t.load > t.limit
                              ? "red"
                              : t.load >= 17
                                ? "yellow"
                                : ""
                          }
                        />
                      </td>
                      <td>
                        <strong>
                          {t.load} / {t.limit}
                        </strong>
                      </td>
                      <td>
                        <Badge
                          tone={
                            t.load > t.limit
                              ? "red"
                              : t.load >= 17
                                ? "yellow"
                                : t.load < 9
                                  ? ""
                                  : "green"
                          }
                        >
                          {t.load > t.limit
                            ? "Oshgan"
                            : t.load >= 17
                              ? "To‘liq"
                              : t.load < 9
                                ? "Kam"
                                : "Me’yorida"}
                        </Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {teacherRows.length > teacherLimit ? (
              <button
                className={s.more}
                onClick={() => setTeacherLimit((v) => v + 25)}
              >
                ⋮ yana {teacherRows.length - teacherLimit} o‘qituvchi · me’yor:
                haftasiga 18 soat (stavka)
              </button>
            ) : (
              <p className={s.centerNote}>Me’yor: haftasiga 18 soat (stavka)</p>
            )}
            {!teacherRows.length && (
              <p className={s.empty}>O‘qituvchi topilmadi.</p>
            )}
          </div>
          {selectedTeacher && (
            <aside
              className={s.teacherPanel}
              aria-label="O‘qituvchi biriktirishlari"
            >
              <div className={s.cardHeading}>
                <h2>{teachingShort(selectedTeacher)}</h2>
                <Badge
                  tone={
                    selectedTeacher.load > selectedTeacher.limit
                      ? "red"
                      : "green"
                  }
                >
                  {selectedTeacher.load} / {selectedTeacher.limit}
                  {selectedTeacher.load > selectedTeacher.limit
                    ? " · +" +
                      (selectedTeacher.load - selectedTeacher.limit) +
                      " soat"
                    : ""}
                </Badge>
              </div>
              <p className={s.muted}>
                O‘qituvchi ·{" "}
                {selectedTeacher.subjects
                  .map((id) => subjectMap.get(id)?.name)
                  .filter(Boolean)
                  .join(", ")}
                {selectedTeacher.homeroom
                  ? " · sinf rahbari " + selectedTeacher.homeroom
                  : ""}
              </p>
              <div className={s.tableScroll}>
                <table className={s.table}>
                  <thead>
                    <tr>
                      <th>Sinf</th>
                      <th>Fan</th>
                      <th>Soat</th>
                      <th>Davr</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {selectedPlans.map((p) => (
                      <tr key={p.id}>
                        <td>
                          <strong>
                            {data.classes.find((c) => c.id === p.classId)?.code}
                          </strong>
                        </td>
                        <td>{subjectMap.get(p.subjectId)?.name}</td>
                        <td>{p.weeklyHours}</td>
                        <td className={s.muted}>{periodName(data, p)}</td>
                        <td>
                          <div className={s.rowActions}>
                            <button
                              className={s.iconButton}
                              disabled={!data.editable}
                              aria-label={`${p.id} biriktirishni tahrirlash`}
                              onClick={() =>
                                setEdit({
                                  classIds: [p.classId],
                                  subjectId: p.subjectId,
                                })
                              }
                            >
                              <Pencil size={15} />
                            </button>
                            <button
                              className={`${s.iconButton} ${s.red}`}
                              disabled={!data.editable}
                              aria-label={`${p.id} biriktirishni tugatish`}
                              onClick={() => setEnd(p)}
                            >
                              <X size={18} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {data.groups.some((g) =>
                g.teachers.some(
                  (t) => t.teacherId === chosen && teachingActive(t, at),
                ),
              ) && (
                <p className={s.footnote}>
                  Guruh darslari ham yuklamaga kiradi.{" "}
                  <Link href="/dashboard/groups/list">
                    Guruhlarda boshqarish →
                  </Link>
                </p>
              )}
              {!selectedPlans.length && (
                <p className={s.empty}>
                  Tanlangan sanada butun sinfga biriktirish yo‘q.
                </p>
              )}
              {recommendation && (
                <p className={s.warning}>
                  Yuklama {selectedTeacher.load - selectedTeacher.limit} soatga
                  oshgan. Tavsiya:{" "}
                  {
                    data.classes.find(
                      (c) => c.id === recommendation.plan.classId,
                    )?.code
                  }{" "}
                  ni {teachingShort(recommendation.teacher)} ga o‘tkazing (
                  {recommendation.teacher.load} →{" "}
                  {recommendation.teacher.load +
                    recommendation.plan.weeklyHours}{" "}
                  / {recommendation.teacher.limit}).
                </p>
              )}
              <div className={s.actions}>
                <button
                  className={s.secondary}
                  disabled={!data.editable}
                  onClick={() =>
                    setEdit({
                      classIds: [],
                      subjectId: selectedTeacher.subjects[0] ?? "",
                      teacherId: chosen,
                    })
                  }
                >
                  + Sinf qo‘shish
                </button>
                <button
                  className={s.primary}
                  disabled={!recommendation || !data.editable}
                  onClick={() => {
                    if (recommendation)
                      setEdit({
                        classIds: [recommendation.plan.classId],
                        subjectId: recommendation.plan.subjectId,
                        teacherId: recommendation.teacher.id,
                      });
                  }}
                >
                  Yuklamani qayta taqsimlash
                </button>
              </div>
              <p className={s.footnote}>
                Chorak o‘rtasida o‘qituvchi almashsa, davr bo‘yicha yangi yozuv
                yaratiladi, eskisi tarixda qoladi.
              </p>
            </aside>
          )}
        </div>
      )}
      {tab === "RECORDS" && (
        <div className={s.card}>
          <div className={s.filters}>
            <input
              placeholder="Sinf, fan yoki o‘qituvchi…"
              aria-label="Biriktirish yozuvlarini qidirish"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <select
              value={subjectFilter}
              aria-label="Yozuv fani"
              onChange={(e) => setSubjectFilter(e.target.value)}
            >
              <option value="">Barcha fanlar</option>
              {data.subjects.map((sub) => (
                <option key={sub.id} value={sub.id}>
                  {sub.name}
                </option>
              ))}
            </select>
            <label className={s.dateFilter}>
              Ko‘rish sanasi
              <input
                type="date"
                value={at}
                min={data.year.startDate.slice(0, 10)}
                max={data.year.endDate.slice(0, 10)}
                onChange={(e) => {
                  if (e.target.value) setAt(e.target.value);
                }}
              />
            </label>
          </div>
          <div className={s.tableScroll}>
            <table className={s.table}>
              <thead>
                <tr>
                  {[
                    "Sinf",
                    "Fan",
                    "O‘qituvchi",
                    "Haftalik soat",
                    "Amal qilish davri",
                    "Holat",
                    "Amallar",
                  ].map((h) => (
                    <th key={h}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {recordRows.slice(0, limit).map((p) => (
                  <tr
                    key={p.id}
                    className={
                      p.endDate.slice(0, 10) <= data.startDate ? s.dim : ""
                    }
                  >
                    <td>
                      {data.classes.find((c) => c.id === p.classId)?.code ??
                        p.classCode ??
                        "—"}
                    </td>
                    <td>
                      {subjectMap.get(p.subjectId)?.name ??
                        p.subjectName ??
                        "—"}
                    </td>
                    <td>
                      {p.mode === "WHOLE_CLASS"
                        ? (teacherMap.get(p.teacherId ?? "")?.name ??
                          p.teacherName ??
                          "O‘qituvchi")
                        : "Guruhlarda belgilanadi"}
                    </td>
                    <td>{p.weeklyHours}</td>
                    <td>
                      {teachingDate(p.startDate)} —{" "}
                      {p.startDate === p.endDate
                        ? "Tugatilgan"
                        : teachingDate(teachingEnd(p.endDate))}
                    </td>
                    <td>
                      <Badge tone={teachingActive(p, at) ? "green" : ""}>
                        {teachingActive(p, at)
                          ? "Faol"
                          : p.startDate.slice(0, 10) > at
                            ? "Rejalashtirilgan"
                            : "Tugagan"}
                      </Badge>
                    </td>
                    <td>
                      {p.mode === "WHOLE_CLASS" ? (
                        <button
                          className={s.textButton}
                          disabled={
                            !data.editable ||
                            p.endDate.slice(0, 10) <= data.startDate
                          }
                          onClick={() =>
                            setEdit({
                              classIds: [p.classId],
                              subjectId: p.subjectId,
                              from:
                                p.startDate.slice(0, 10) > data.startDate
                                  ? p.startDate.slice(0, 10)
                                  : data.startDate,
                              to: teachingEnd(p.endDate),
                            })
                          }
                        >
                          Tahrirlash
                        </button>
                      ) : (
                        <Link href="/dashboard/groups/list">Guruhlar →</Link>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {recordRows.length > limit && (
            <button className={s.more} onClick={() => setLimit((v) => v + 25)}>
              Keyingi 25 ta →
            </button>
          )}
          <p className={s.centerNote}>
            {Math.min(limit, recordRows.length)} / {recordRows.length} ta
            biriktirish
          </p>
        </div>
      )}
      <div ref={importRef} className={s.importAnchor}>
        {importing && (
          <AssignmentImport
            yearId={year}
            close={() => setImport(false)}
            ready={setJob}
            error={setError}
          />
        )}
      </div>
      {edit && (
        <AssignmentDialog
          data={data}
          initial={{
            ...edit,
            from: edit.from ?? (at >= data.startDate ? at : data.startDate),
          }}
          close={() => setEdit(null)}
          saved={(date) => {
            setEdit(null);
            refresh(
              "Biriktirish saqlandi. Yangi dars davomatda chiqishi uchun uni Dars jadvalida kun va soatga joylashtirib, «Nashr etish»ni bosing. Avvalgi yozuvlar tarixda qoldi.",
              date,
            );
          }}
        />
      )}
      {end && (
        <EndAssignment
          data={data}
          plan={end}
          close={() => setEnd(null)}
          saved={() => {
            setEnd(null);
            refresh(
              "Biriktirish tugatildi. Tarix va avvalgi darslar saqlandi.",
            );
          }}
        />
      )}
      {copying && (
        <CopyAssignments
          years={meta?.years ?? []}
          year={year}
          close={() => setCopy(false)}
          ready={(value) => {
            setCopy(false);
            setJob(value);
          }}
        />
      )}
      {job && (
        <JobDialog
          job={job}
          data={data}
          close={() => setJob(null)}
          saved={() => {
            setJob(null);
            refresh("Biriktirishlar tekshirilib saqlandi.");
          }}
        />
      )}
    </section>
  );
}
function periodName(data: TeachingBoard, p: TeachingPlan) {
  const t = data.terms.find(
    (t) =>
      t.startDate.slice(0, 10) <= p.startDate.slice(0, 10) &&
      t.endDate.slice(0, 10) >= teachingEnd(p.endDate),
  );
  return (
    t?.name ??
    (p.endDate.slice(0, 10) > data.year.endDate.slice(0, 10)
      ? "Butun yil"
      : teachingDate(p.startDate) +
        " – " +
        teachingDate(teachingEnd(p.endDate)))
  );
}
function AssignmentDialog({
  data,
  initial,
  close,
  saved,
}: {
  data: TeachingBoard;
  initial: Edit;
  close: () => void;
  saved: (date: string) => void;
}) {
  const initialFrom = initial.from ?? data.startDate;
  const active = data.plans.filter(
    (p) =>
      initial.classIds.includes(p.classId) &&
      p.subjectId === initial.subjectId &&
      teachingActive(p, initialFrom),
  );
  const [classIds, setClasses] = useState(initial.classIds),
    [subjectId, setSubject] = useState(initial.subjectId),
    [teacherId, setTeacher] = useState(
      initial.teacherId ?? active.find((p) => p.teacherId)?.teacherId ?? "",
    ),
    [secondTeacher, setSecond] = useState(
      active.filter((p) => p.teacherId)[1]?.teacherId ?? "",
    ),
    [hours, setHours] = useState(
      String(
        data.requirements.find(
          (q) =>
            q.classId === initial.classIds[0] &&
            q.subjectId === initial.subjectId,
        )?.weeklyHours ||
          active[0]?.weeklyHours ||
          "",
      ),
    ),
    [split, setSplit] = useState(active.filter((p) => p.teacherId).length > 1),
    [secondHours, setSecondHours] = useState(
      String(active.filter((p) => p.teacherId)[1]?.weeklyHours ?? 2),
    ),
    [mode, setMode] = useState(active[0]?.mode ?? "WHOLE_CLASS"),
    [period, setPeriod] = useState(
      initial.to && initial.to !== data.endDate ? "CUSTOM" : "YEAR",
    ),
    [from, setFrom] = useState(initialFrom),
    [to, setTo] = useState(initial.to ?? data.endDate),
    [preview, setPreview] = useState<TeachingPreview | null>(null),
    [previewKey, setPreviewKey] = useState(""),
    [checking, setChecking] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [previewError, setPreviewError] = useState(""),
    [ack, setAck] = useState(false),
    [updatePlan, setUpdatePlan] = useState(false),
    [grade, setGrade] = useState(
      String(
        data.classes.find((c) => c.id === initial.classIds[0])?.grade ??
          data.classes[0]?.grade ??
          1,
      ),
    );
  const parts = [
      { teacherId, hours: Number(hours) - (split ? Number(secondHours) : 0) },
      ...(split
        ? [{ teacherId: secondTeacher, hours: Number(secondHours) }]
        : []),
    ],
    body: TeachingBody = {
      yearId: data.year.id,
      classIds,
      subjectId,
      parts,
      updatePlannedHours: updatePlan,
      plannedHours: updatePlan
        ? Number(hours)
        : data.requirements.find(
            (q) => classIds.includes(q.classId) && q.subjectId === subjectId,
          )?.weeklyHours || Number(hours),
      startDate: from,
      endDate: to,
    },
    bodyKey = JSON.stringify(body);
  const valid =
    mode === "WHOLE_CLASS" &&
    classIds.length > 0 &&
    !!subjectId &&
    parts.every((p) => p.teacherId && p.hours > 0) &&
    Number(hours) <= 30 &&
    from &&
    to &&
    from <= to;
  useEffect(() => {
    setPreview(null);
    setPreviewError("");
    setAck(false);
    if (!valid) {
      setChecking(false);
      return;
    }
    const c = new AbortController();
    setChecking(true);
    const timer = setTimeout(() => {
      api<TeachingPreview>("/teaching-assignments/preview", {
        ...ttPost(JSON.parse(bodyKey)),
        signal: c.signal,
      })
        .then((v) => {
          setPreview(v);
          setPreviewKey(bodyKey);
        })
        .catch((e) => {
          if (!c.signal.aborted) setPreviewError(errorMessage(e));
        })
        .finally(() => {
          if (!c.signal.aborted) setChecking(false);
        });
    }, 250);
    return () => {
      clearTimeout(timer);
      c.abort();
    };
  }, [bodyKey, valid]);
  const sub = data.subjects.find((s) => s.id === subjectId),
    candidates = data.teachers
      .map((t) => {
        const server = preview?.candidates.find((c) => c.id === t.id),
          eligible =
            t.subjects.includes(subjectId) &&
            ["ACTIVE", "PROBATION"].includes(t.employmentStatus) &&
            t.startDate.slice(0, 10) <= from &&
            (!t.endDate || t.endDate.slice(0, 10) >= to),
          old = data.plans
            .filter(
              (p) =>
                p.teacherId === t.id &&
                p.subjectId === subjectId &&
                classIds.includes(p.classId) &&
                teachingActive(p, from),
            )
            .reduce((n, p) => n + p.weeklyHours, 0);
        return {
          ...t,
          eligible,
          current: server?.current ?? t.load,
          projected:
            server?.projected ??
            Math.max(0, t.load - old) + (Number(hours) || 0) * classIds.length,
        };
      })
      .sort(
        (a, b) =>
          Number(b.eligible) - Number(a.eligible) ||
          a.projected - b.projected ||
          a.name.localeCompare(b.name),
      ),
    chosen = data.teachers.find((t) => t.id === teacherId),
    total = (Number(hours) || 0) * classIds.length;
  function subject(value: string) {
    setSubject(value);
    setPreview(null);
    const existing = data.plans.filter(
        (p) =>
          classIds.includes(p.classId) &&
          p.subjectId === value &&
          teachingActive(p, from),
      ),
      requirement = data.requirements.find(
        (q) => classIds.includes(q.classId) && q.subjectId === value,
      );
    setHours(
      String(
        requirement?.weeklyHours ||
          existing.reduce((n, p) => n + p.weeklyHours, 0) ||
          "",
      ),
    );
    const eligible = data.teachers
      .filter(
        (t) =>
          t.subjects.includes(value) &&
          ["ACTIVE", "PROBATION"].includes(t.employmentStatus) &&
          t.startDate.slice(0, 10) <= from &&
          (!t.endDate || t.endDate.slice(0, 10) >= to),
      )
      .sort((a, b) => a.load - b.load);
    setTeacher(existing[0]?.teacherId ?? eligible[0]?.id ?? "");
    setMode(existing[0]?.mode ?? "WHOLE_CLASS");
    setSplit(
      existing.length > 1 && existing.every((p) => p.mode === "WHOLE_CLASS"),
    );
    setSecond(existing[1]?.teacherId ?? "");
    setSecondHours(String(existing[1]?.weeklyHours ?? 2));
  }
  function selectClass(id: string) {
    setClasses((v) =>
      v.includes(id) ? v.filter((c) => c !== id) : [...v, id],
    );
  }
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!preview || previewKey !== bodyKey || busy) return;
    setBusy(true);
    setError("");
    try {
      await api(
        "/teaching-assignments/save",
        ttPost({
          ...body,
          fingerprint: preview.fingerprint,
          acknowledgeOverload: ack,
        }),
      );
      saved(from);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog
      title="Fan va o‘qituvchi biriktirish"
      className={s.modal}
      onClose={() => !busy && close()}
    >
      <form onSubmit={submit} aria-busy={busy}>
        <p className={s.modalSubtitle}>O‘quv yili: {data.year.name}</p>
        <fieldset disabled={busy}>
          <span className={s.sectionLabel}>Sinf va fan</span>
          <div className={s.labelLine}>
            <span>Sinflar</span>
            <small>bir nechta tanlash mumkin</small>
          </div>
          <div className={s.classPills}>
            <span className={s.gradeControl}>
              <button
                className={s.gradeShortcut}
                type="button"
                onClick={() =>
                  setClasses((ids) => [
                    ...new Set([
                      ...ids,
                      ...data.classes
                        .filter((c) => String(c.grade) === grade)
                        .map((c) => c.id),
                    ]),
                  ])
                }
              >
                {grade}-sinflar
              </button>
              <select
                aria-label="Biriktirish sinf bosqichi"
                value={grade}
                onChange={(e) => setGrade(e.target.value)}
              >
                {[...new Set(data.classes.map((c) => c.grade))]
                  .sort((a, b) => a - b)
                  .map((n) => (
                    <option key={n} value={n}>
                      {n}-sinflar
                    </option>
                  ))}
              </select>
            </span>
            {data.classes.map((c) => (
              <button
                type="button"
                key={c.id}
                aria-pressed={classIds.includes(c.id)}
                onClick={() => selectClass(c.id)}
              >
                {c.code}
              </button>
            ))}
          </div>
          <div className={s.twoFields}>
            <label className={s.field}>
              Fan
              <select
                required
                aria-label="Biriktirish fani"
                value={subjectId}
                onChange={(e) => subject(e.target.value)}
              >
                <option value="">Fanni tanlang</option>
                {data.subjects.map((su) => (
                  <option key={su.id} value={su.id}>
                    {su.name} · {su.code}
                  </option>
                ))}
              </select>
            </label>
            <div className={s.field}>
              Guruh turi
              <div
                className={s.segmented}
                role="group"
                aria-label="Biriktirish guruhi"
              >
                {[
                  ["WHOLE_CLASS", "Butun sinf"],
                  ["INTERNAL_GROUP", "Sinf guruhi"],
                  ["LEVEL_GROUP", "Daraja"],
                ].map(([id, label]) => (
                  <button
                    type="button"
                    key={id}
                    aria-pressed={mode === id}
                    onClick={() => setMode(id)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          </div>
          {mode !== "WHOLE_CLASS" ? (
            <div className={s.info}>
              <strong>
                {mode === "LEVEL_GROUP" ? "Daraja guruhlari" : "Sinf guruhlari"}
              </strong>
              <p>
                Guruh tarkibi, o‘qituvchisi va soatlari guruhning o‘z bo‘limida
                boshqariladi.
              </p>
              {active[0]?.mode !== "WHOLE_CLASS" && active[0] && (
                <div>
                  {data.groups
                    .filter(
                      (g) =>
                        g.schemeId === active[0].schemeId &&
                        teachingActive(g, from),
                    )
                    .map((g) => (
                      <p key={g.id}>
                        {g.name} ·{" "}
                        {g.teachers
                          .filter((t) => teachingActive(t, from))
                          .map((t) =>
                            data.teachers.find((p) => p.id === t.teacherId),
                          )
                          .filter((t): t is TeachingTeacher => !!t)
                          .map(teachingShort)
                          .join(", ") || "O‘qituvchi tanlanmagan"}
                      </p>
                    ))}
                </div>
              )}
              <Link
                href={
                  mode === "LEVEL_GROUP"
                    ? "/dashboard/groups/level"
                    : "/dashboard/groups/internal"
                }
                className={s.secondary}
              >
                Guruhlarni boshqarish →
              </Link>
            </div>
          ) : (
            <>
              <section className={s.formSection}>
                <span className={`${s.sectionLabel} ${s.greenLabel}`}>
                  O‘qituvchi
                </span>
                <p className={s.muted}>
                  Faqat {sub?.name ?? "tanlangan fan"}ni o‘qitadigan xodimlar,
                  yuklamasi kamdan ko‘pga
                </p>
                <div
                  className={s.candidates}
                  role="group"
                  aria-label="Biriktirish uchun o‘qituvchilar"
                >
                  {candidates.map((t, index) => (
                    <div key={t.id} className={s.candidateEntry}>
                      <button
                        type="button"
                        disabled={
                          !t.eligible || (split && t.id === secondTeacher)
                        }
                        aria-pressed={t.id === teacherId}
                        className={`${s.candidate} ${t.id === teacherId ? s.selectedCandidate : ""}`}
                        onClick={() => setTeacher(t.id)}
                      >
                        <span>
                          <strong>{teachingShort(t)}</strong>
                          <small>
                            {!t.subjects.includes(subjectId)
                              ? "Fanlarida " +
                                (sub?.name ?? "tanlangan fan") +
                                " yo‘q"
                              : !t.eligible
                                ? "Tanlangan davrda ishlamaydi"
                                : index === 0
                                  ? "Eng mos · yuklama kam"
                                  : data.plans.some(
                                        (p) =>
                                          p.teacherId === t.id &&
                                          p.subjectId === subjectId &&
                                          classIds.includes(p.classId) &&
                                          teachingActive(p, from),
                                      )
                                    ? "Tanlangan sinfda amaldagi biriktirishi bor"
                                    : "Shu fanni o‘qitadi"}
                          </small>
                        </span>
                        {t.eligible && (
                          <>
                            <Bar
                              value={t.current}
                              max={t.limit}
                              tone={t.projected > t.limit ? "red" : ""}
                            />
                            <strong
                              className={t.projected > t.limit ? s.red : ""}
                            >
                              {t.current} → {t.projected} / {t.limit}
                            </strong>
                          </>
                        )}
                      </button>
                      {!t.subjects.includes(subjectId) &&
                        data.canManageStaff && (
                          <Link
                            className={s.addSubject}
                            target="_blank"
                            rel="noopener noreferrer"
                            href={
                              "/dashboard/staff?edit=" +
                              t.id +
                              "&q=" +
                              encodeURIComponent(t.employeeNo)
                            }
                          >
                            Fan qo‘shish →
                          </Link>
                        )}
                    </div>
                  ))}
                </div>
                {!candidates.length && (
                  <p className={s.empty}>
                    Xodimlar bazasida faol o‘qituvchi yo‘q.
                  </p>
                )}
              </section>
              <section className={s.formSection}>
                <span className={`${s.sectionLabel} ${s.purpleLabel}`}>
                  Soat va davr
                </span>
                <div className={s.twoFields}>
                  <label className={s.field}>
                    <span>
                      Haftalik soat (har sinfga){" "}
                      {data.requirements.some(
                        (q) =>
                          classIds.includes(q.classId) &&
                          q.subjectId === subjectId,
                      ) && <Badge tone="green">Fan rejasidan</Badge>}
                    </span>
                    <span className={s.unitInput}>
                      <input
                        required
                        type="number"
                        aria-label="Har sinf haftalik soati"
                        min={1}
                        max={30}
                        value={hours}
                        onChange={(e) => setHours(e.target.value)}
                      />
                      <span>soat</span>
                    </span>
                  </label>
                  <div className={s.field}>
                    Amal qilish davri
                    <div
                      className={s.segmented}
                      role="group"
                      aria-label="Biriktirish davri"
                    >
                      {[
                        ["YEAR", "Butun yil"],
                        ...data.terms.map((t) => [t.id, t.name]),
                        ["CUSTOM", "Sana"],
                      ].map(([id, label]) => (
                        <button
                          type="button"
                          key={id}
                          disabled={
                            data.terms.find((t) => t.id === id)?.status ===
                            "CLOSED"
                          }
                          aria-pressed={period === id}
                          onClick={() => {
                            setPeriod(id);
                            if (id === "YEAR") {
                              setFrom(data.startDate);
                              setTo(data.endDate);
                            } else if (id !== "CUSTOM") {
                              const term = data.terms.find((t) => t.id === id)!;
                              setFrom(
                                term.startDate.slice(0, 10) < data.startDate
                                  ? data.startDate
                                  : term.startDate.slice(0, 10),
                              );
                              setTo(term.endDate.slice(0, 10));
                            }
                          }}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
                {period === "CUSTOM" && (
                  <div className={s.twoFields}>
                    <label className={s.field}>
                      Boshlanish sanasi
                      <input
                        type="date"
                        required
                        aria-label="Biriktirish boshlanish sanasi"
                        min={data.startDate}
                        max={data.endDate}
                        value={from}
                        onChange={(e) => setFrom(e.target.value)}
                      />
                    </label>
                    <label className={s.field}>
                      Tugash sanasi
                      <input
                        type="date"
                        required
                        aria-label="Biriktirish tugash sanasi"
                        min={from}
                        max={data.endDate}
                        value={to}
                        onChange={(e) => setTo(e.target.value)}
                      />
                    </label>
                  </div>
                )}
                <button
                  type="button"
                  className={s.textButton}
                  onClick={() => setSplit((v) => !v)}
                >
                  {split
                    ? "− Ikkinchi o‘qituvchini olib tashlash"
                    : "+ Soatni ikkinchi o‘qituvchi bilan bo‘lish"}{" "}
                  <span className={s.muted}>(masalan, 3 + 2)</span>
                </button>
                {split && (
                  <div className={`${s.twoFields} ${s.splitBox}`}>
                    <label className={s.field}>
                      Ikkinchi o‘qituvchi
                      <select
                        required
                        aria-label="Ikkinchi o‘qituvchi"
                        value={secondTeacher}
                        onChange={(e) => setSecond(e.target.value)}
                      >
                        <option value="">Tanlang</option>
                        {candidates
                          .filter((t) => t.eligible && t.id !== teacherId)
                          .map((t) => (
                            <option key={t.id} value={t.id}>
                              {teachingShort(t)}
                            </option>
                          ))}
                      </select>
                    </label>
                    <label className={s.field}>
                      Ikkinchi o‘qituvchining soati
                      <input
                        type="number"
                        required
                        aria-label="Ikkinchi o‘qituvchi soati"
                        min={1}
                        max={Math.max(1, Number(hours) - 1)}
                        value={secondHours}
                        onChange={(e) => setSecondHours(e.target.value)}
                      />
                      <small>
                        Birinchi o‘qituvchiga{" "}
                        {Math.max(0, Number(hours) - Number(secondHours))} soat
                      </small>
                    </label>
                  </div>
                )}
              </section>
              <section className={s.result}>
                <span className={s.sectionTitle}>
                  Natija (saqlashdan oldin)
                </span>
                <strong>
                  {classIds.length} sinf · jami {total} soat ·{" "}
                  {chosen ? teachingShort(chosen) : "O‘qituvchini tanlang"}
                  {split
                    ? " + " +
                      (data.teachers.find((t) => t.id === secondTeacher)
                        ? teachingShort(
                            data.teachers.find((t) => t.id === secondTeacher)!,
                          )
                        : "ikkinchi o‘qituvchi")
                    : ""}
                </strong>
                <p>
                  {data.classes
                    .filter((c) => classIds.includes(c.id))
                    .map((c) => c.code)
                    .join(" va ")}{" "}
                  {sub?.name ?? ""}si tanlangan o‘qituvchiga biriktiriladi
                </p>
                <p>
                  Dars jadvali shu sinflar uchun faqat shu o‘qituvchilarni
                  taklif qiladi
                </p>
                <p>
                  Jurnalga kirish huquqi tegishli nashr etilgan darslar bilan
                  beriladi
                </p>
                {!!preview?.affectedLessons?.length && (
                  <details className={s.impactList}>
                    <summary>
                      Ta’sirlanadigan {preview.affectedLessons.length} ta
                      haftalik dars
                    </summary>
                    {preview.affectedLessons.slice(0, 20).map((l) => (
                      <p key={l.id}>
                        <span>
                          {data.classes.find((c) => c.id === l.classId)?.code} ·{" "}
                          {
                            [
                              "",
                              "Dushanba",
                              "Seshanba",
                              "Chorshanba",
                              "Payshanba",
                              "Juma",
                              "Shanba",
                            ][l.weekday]
                          }{" "}
                          · {l.ordinal}-dars
                        </span>
                        <span>{l.room}</span>
                      </p>
                    ))}
                    {preview.affectedLessons.length > 20 && (
                      <p>yana {preview.affectedLessons.length - 20} ta dars</p>
                    )}
                    <p>
                      Jadval qayta tekshiriladi. Oldingi baho va davomat
                      yozuvlari saqlanadi.
                    </p>
                  </details>
                )}
                {checking && (
                  <p role="status">Yuklama va biriktirishlar tekshirilmoqda…</p>
                )}
              </section>
              {!!preview?.overloaded.length && (
                <div className={s.warning}>
                  Yuklama oshadi:{" "}
                  {preview.overloaded
                    .map((id) => {
                      const t = data.teachers.find((t) => t.id === id)!,
                        c = preview.candidates.find((c) => c.id === id)!;
                      return (
                        teachingShort(t) +
                        " " +
                        c.current +
                        " → " +
                        c.projected +
                        " soat (me’yor " +
                        c.limit +
                        ")"
                      );
                    })
                    .join("; ")}
                  .
                  {(() => {
                    const alternative = preview.candidates
                        .filter(
                          (t) =>
                            t.eligible &&
                            !t.overloaded &&
                            !parts.some((p) => p.teacherId === t.id),
                        )
                        .sort((a, b) => a.projected - b.projected)[0],
                      teacher =
                        alternative &&
                        data.teachers.find((t) => t.id === alternative.id);
                    return teacher && alternative ? (
                      <span>
                        {" "}
                        Yaxshisi, {teachingShort(teacher)} ni tanlang (
                        {alternative.current} → {alternative.projected} /{" "}
                        {alternative.limit}).
                      </span>
                    ) : null;
                  })()}
                  <label className={s.check}>
                    <input
                      type="checkbox"
                      checked={ack}
                      onChange={(e) => setAck(e.target.checked)}
                    />
                    Oshgan yuklamani ko‘rib chiqdim
                  </label>
                </div>
              )}
              {preview?.mismatch && (
                <div className={s.warning}>
                  Soat mos kelmaydi:{" "}
                  {data.requirements
                    .filter(
                      (q) =>
                        classIds.includes(q.classId) &&
                        q.subjectId === subjectId,
                    )
                    .map(
                      (q) =>
                        (data.classes.find((c) => c.id === q.classId)?.code ??
                          "") +
                        " · reja " +
                        q.weeklyHours +
                        " soat",
                    )
                    .join("; ")}
                  . Biriktirish: har sinfga {hours} soat.
                  <label className={s.check}>
                    <input
                      type="checkbox"
                      checked={updatePlan}
                      onChange={(e) => setUpdatePlan(e.target.checked)}
                    />
                    Fan rejasidagi soatni ham {hours} soatga yangilash
                  </label>
                </div>
              )}
              {!!preview?.replacements.length && (
                <p className={s.error}>
                  {[
                    ...new Set(
                      preview.replacements.map(
                        (p) =>
                          data.classes.find((c) => c.id === p.classId)?.code,
                      ),
                    ),
                  ].join(", ")}{" "}
                  {sub?.name}si shu davrda biriktirilgan. Saqlasangiz
                  almashtiriladi, eski yozuvlar tarixga o‘tadi.
                </p>
              )}
              {previewError && (
                <p className={s.error} role="alert">
                  {previewError}
                </p>
              )}
            </>
          )}
          {error && (
            <p className={s.error} role="alert">
              {error}
            </p>
          )}
        </fieldset>
        <footer className={s.formActions}>
          <button
            type="button"
            className={s.secondary}
            disabled={busy}
            onClick={close}
          >
            Bekor qilish
          </button>
          {mode === "WHOLE_CLASS" && (
            <button
              className={s.primary}
              disabled={
                busy ||
                checking ||
                !preview ||
                previewKey !== bodyKey ||
                (!!preview.overloaded.length && !ack)
              }
            >
              {busy ? "Saqlanmoqda…" : "Biriktirish"}
            </button>
          )}
        </footer>
      </form>
    </Dialog>
  );
}
function EndAssignment({
  data,
  plan,
  close,
  saved,
}: {
  data: TeachingBoard;
  plan: TeachingPlan;
  close: () => void;
  saved: () => void;
}) {
  const [date, setDate] = useState(
      plan.startDate.slice(0, 10) > data.startDate
        ? plan.startDate.slice(0, 10)
        : data.startDate,
    ),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  return (
    <Dialog
      title="Biriktirishni tugatish"
      className={`${s.modal} ${s.smallModal}`}
      onClose={() => !busy && close()}
    >
      <form
        aria-busy={busy}
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          try {
            await api(
              "/teaching-assignments/end",
              ttPost({
                yearId: data.year.id,
                id: plan.id,
                version: plan.version,
                effectiveDate: date,
                fingerprint: data.fingerprint,
              }),
            );
            saved();
          } catch (e) {
            setError(errorMessage(e));
          } finally {
            setBusy(false);
          }
        }}
      >
        <p className={s.muted}>
          Avvalgi darslar va biriktirish tarixi saqlanadi. Tanlangan sanadan
          boshlab biriktirish tugaydi.
        </p>
        <label className={s.field}>
          Amal qilmaydigan birinchi sana
          <input
            type="date"
            required
            min={data.startDate}
            max={teachingEnd(plan.endDate)}
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
        </label>
        {error && (
          <p className={s.error} role="alert">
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
          <button className={s.primary} disabled={busy}>
            Biriktirishni tugatish
          </button>
        </footer>
      </form>
    </Dialog>
  );
}
function AssignmentImport({
  yearId,
  close,
  ready,
  error,
}: {
  yearId: string;
  close: () => void;
  ready: (j: TeachingJob) => void;
  error: (s: string) => void;
}) {
  const [file, setFile] = useState<File | null>(null),
    [busy, setBusy] = useState(false);
  return (
    <section className={s.importCard}>
      <div className={s.cardHeading}>
        <h2>Excel orqali biriktirish</h2>
        <button
          className={s.iconButton}
          aria-label="Importni yopish"
          disabled={busy}
          onClick={close}
        >
          <X size={20} />
        </button>
      </div>
      <p className={s.muted}>
        Namunadagi sinf, fan va xodim kodlaridan foydalaning. Sana YYYY-MM-DD
        shaklida; 200 qatorgacha. Formulalar va makroslar qabul qilinmaydi.
        Avval natija ko‘rsatiladi, tasdiqlamaguncha biriktirish yaratilmaydi.
      </p>
      <div className={s.actions}>
        <button
          className={s.secondary}
          disabled={busy}
          onClick={() =>
            void staffDownload(
              "/teaching-assignments/template",
              "biriktirish-namuna.xlsx",
              { yearId },
            ).catch((e) => error(errorMessage(e)))
          }
        >
          Excel namunasini yuklab olish
        </button>
        <label className={s.uploadLabel}>
          <Upload size={18} />
          {file?.name ?? "Excel faylini tanlash"}
          <input
            type="file"
            aria-label="Biriktirish Excel fayli"
            accept=".xlsx"
            disabled={busy}
            onChange={(e) => {
              const f = e.target.files?.[0] ?? null;
              if (
                f &&
                (!f.name.toLowerCase().endsWith(".xlsx") ||
                  f.size > 5 * 1024 * 1024)
              ) {
                error("5 MiBgacha bo‘lgan .xlsx faylni tanlang.");
                e.target.value = "";
                setFile(null);
                return;
              }
              setFile(f);
            }}
          />
        </label>
        <button
          className={s.primary}
          disabled={!file || busy}
          onClick={async () => {
            if (!file) return;
            setBusy(true);
            error("");
            const form = new FormData();
            form.set("file", file);
            try {
              ready(
                await api<TeachingJob>(
                  "/teaching-assignments/import?yearId=" + yearId,
                  { method: "POST", body: form },
                ),
              );
            } catch (e) {
              error(errorMessage(e));
            } finally {
              setBusy(false);
            }
          }}
        >
          {busy ? "Tekshirilmoqda…" : "Tekshirish"}
        </button>
      </div>
    </section>
  );
}
function CopyAssignments({
  years,
  year,
  close,
  ready,
}: {
  years: TTMeta["years"];
  year: string;
  close: () => void;
  ready: (j: TeachingJob) => void;
}) {
  const target = years.find((y) => y.id === year),
    previous = years.filter((y) => target && y.startDate < target.startDate),
    [source, setSource] = useState(previous[0]?.id ?? ""),
    [mapping, setMapping] = useState("SAME_GRADE"),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  return (
    <Dialog
      title="O‘tgan yildan nusxa olish"
      className={`${s.modal} ${s.smallModal}`}
      onClose={() => !busy && close()}
    >
      <form
        aria-busy={busy}
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          try {
            ready(
              await api<TeachingJob>(
                "/teaching-assignments/copy",
                ttPost({ yearId: year, fromYearId: source, mapping }),
              ),
            );
          } catch (e) {
            setError(errorMessage(e));
          } finally {
            setBusy(false);
          }
        }}
      >
        <p className={s.muted}>
          Oldingi yil oxiridagi butun sinf biriktirishlari bir xil bosqich va
          belgili joriy sinflarga ko‘chiriladi. Natijani avval ko‘rib chiqasiz.
          Guruhlar o‘z bo‘limida boshqariladi.
        </p>
        <label className={s.field}>
          Manba o‘quv yili
          <select
            required
            value={source}
            onChange={(e) => setSource(e.target.value)}
          >
            {previous.map((y) => (
              <option key={y.id} value={y.id}>
                {y.name}
              </option>
            ))}
          </select>
        </label>
        <label className={s.field}>
          Sinflarni moslashtirish
          <select
            aria-label="Nusxalash sinf tartibi"
            value={mapping}
            onChange={(e) => setMapping(e.target.value)}
          >
            <option value="SAME_GRADE">Bir xil bosqich (5A → 5A)</option>
            <option value="NEXT_GRADE">
              O‘quvchilar bilan davom (5A → 6A)
            </option>
          </select>
        </label>
        {!previous.length && (
          <p className={s.warning}>Oldingi o‘quv yili topilmadi.</p>
        )}
        {error && (
          <p role="alert" className={s.error}>
            {error}
          </p>
        )}
        <footer className={s.formActions}>
          <button
            type="button"
            className={s.secondary}
            disabled={busy}
            onClick={close}
          >
            Bekor qilish
          </button>
          <button className={s.primary} disabled={busy || !source}>
            {busy ? "Tekshirilmoqda…" : "Natijani ko‘rish"}
          </button>
        </footer>
      </form>
    </Dialog>
  );
}
function JobDialog({
  job,
  data,
  close,
  saved,
}: {
  job: TeachingJob;
  data: TeachingBoard;
  close: () => void;
  saved: () => void;
}) {
  const [busy, setBusy] = useState(false),
    [ack, setAck] = useState(false),
    [error, setError] = useState("");
  return (
    <Dialog
      title="Biriktirishlarni tekshirish"
      className={s.modal}
      onClose={() => !busy && close()}
    >
      <form
        aria-busy={busy}
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          try {
            await api(
              "/teaching-assignments/commit",
              ttPost({ id: job.id, acknowledgeOverload: ack }),
            );
            saved();
          } catch (e) {
            setError(errorMessage(e));
          } finally {
            setBusy(false);
          }
        }}
      >
        <p>
          {job.rows.length} ta biriktirish · {job.issues.length} ta xato ·
          muddati 15 daqiqa
        </p>
        <div className={s.tableScroll}>
          <table className={s.table}>
            <thead>
              <tr>
                <th>Sinf</th>
                <th>Fan</th>
                <th>O‘qituvchi · soat</th>
                <th>Davr</th>
              </tr>
            </thead>
            <tbody>
              {job.rows.map((r, i) => (
                <tr key={i}>
                  <td>
                    {r.classIds
                      .map((id) => data.classes.find((c) => c.id === id)?.code)
                      .join(", ")}
                  </td>
                  <td>
                    {data.subjects.find((s) => s.id === r.subjectId)?.name}
                  </td>
                  <td>
                    {r.parts
                      .map(
                        (p) =>
                          (data.teachers.find((t) => t.id === p.teacherId)
                            ?.name ?? "—") +
                          " · " +
                          p.hours,
                      )
                      .join(" + ")}
                  </td>
                  <td>
                    {teachingDate(r.startDate)} — {teachingDate(r.endDate)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {job.issues.map((issue, i) => (
          <p className={s.error} key={i}>
            {issue}
          </p>
        ))}
        {!!job.overloaded.length && (
          <div className={s.warning}>
            Yuklamasi oshadi:{" "}
            {job.overloaded
              .map((id) => data.teachers.find((t) => t.id === id)?.name)
              .join(", ")}
            <label className={s.check}>
              <input
                type="checkbox"
                checked={ack}
                onChange={(e) => setAck(e.target.checked)}
              />
              Oshgan yuklamani ko‘rib chiqdim
            </label>
          </div>
        )}
        <p className={s.warning}>
          Mos sinf–fan bo‘yicha amaldagi yozuvlar tanlangan davrda
          almashtiriladi; eski yozuvlar tarixda qoladi.
        </p>
        {error && (
          <p className={s.error} role="alert">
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
            Bekor qilish
          </button>
          <button
            className={s.primary}
            disabled={
              busy ||
              !!job.issues.length ||
              !job.rows.length ||
              (!!job.overloaded.length && !ack)
            }
          >
            {busy ? "Saqlanmoqda…" : "Tasdiqlab saqlash"}
          </button>
        </footer>
      </form>
    </Dialog>
  );
}
