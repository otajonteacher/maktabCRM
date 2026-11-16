"use client";
import { FormEvent, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { api } from "@/lib/api";
import type { DisciplinePage } from "@/lib/discipline";
import type { Catalog, StudioData } from "@/lib/reports-studio";
import { teacherReportDownload } from "@/lib/teacher-download";
import {
  JournalCatalog,
  JournalGrid,
  JournalPerson,
  JournalScope,
  journalName,
  dailyAverage,
} from "@/lib/journal";
import { teacherGrid, teacherNumber, teacherPost } from "@/lib/teacher";
import { TeacherHeading, TeacherStats } from "./teacher-parts";
import { Dialog } from "./student-controls";
import { DisciplineQuick } from "./discipline-quick";
import { Progress, TeacherChart } from "./teacher-visuals";
import s from "./teacher.module.css";
import p from "./teacher-pages.module.css";
const mean = (vs: (number | null | undefined)[]) => {
  const values = vs.filter((x): x is number => x != null);
  return values.length
    ? values.reduce((a, b) => a + b, 0) / values.length
    : null;
};
const avg = (g: JournalGrid | undefined, id: string) =>
  dailyAverage(g?.averages.find((a) => a.studentId === id));
const pct = (v: number | null | undefined) =>
  teacherNumber(v) + (v == null ? "" : "%");
export function TeacherGroups() {
  const [catalog, setCatalog] = useState<JournalCatalog | null>(null),
    [grids, setGrids] = useState<Record<string, JournalGrid>>({}),
    [balances, setBalances] = useState<DisciplinePage["balances"] | null>(null),
    [levelName, setLevelName] = useState(""),
    [attendance, setAttendance] = useState<
      Record<
        string,
        {
          rate: number | null;
          rows: Record<string, number | null>;
          canExport: boolean;
          query: Record<string, string>;
        }
      >
    >({}),
    [exporting, setExporting] = useState(false),
    [tab, setTab] = useState("groups"),
    [scopeId, setScopeId] = useState(""),
    [query, setQuery] = useState(""),
    [status, setStatus] = useState(""),
    [student, setStudent] = useState<{
      person: JournalPerson;
      scope: JournalScope;
    } | null>(null),
    [recommend, setRecommend] = useState<{
      person: JournalPerson;
      scope: JournalScope;
    } | null>(null),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [loading, setLoading] = useState(true);
  useEffect(() => {
    const c = new AbortController();
    void (async () => {
      try {
        const d = await api<JournalCatalog>("/journal/catalog", {
          signal: c.signal,
        });
        if (c.signal.aborted) return;
        setCatalog(d);
        if (!d.termId) return;
        let cursor = 0;
        await Promise.all(
          Array.from({ length: Math.min(2, d.scopes.length) }, async () => {
            while (cursor < d.scopes.length) {
              const scope = d.scopes[cursor++];
              const grid = await teacherGrid(scope.id, d.termId!, c.signal);
              if (!c.signal.aborted)
                setGrids((old) => ({ ...old, [scope.id]: grid }));
            }
          }),
        );
      } catch (e) {
        if (!c.signal.aborted)
          setError(e instanceof Error ? e.message : "Guruhlar ochilmadi.");
      } finally {
        if (!c.signal.aborted) setLoading(false);
      }
    })();
    return () => c.abort();
  }, []);
  const scopes = catalog?.scopes ?? [],
    levels = scopes.filter((x) => x.mode === "LEVEL_GROUP"),
    selected = scopes.find((x) => x.id === scopeId),
    level = selected?.mode === "LEVEL_GROUP" ? selected : levels[0],
    shown =
      tab === "levels"
        ? level
          ? [level]
          : []
        : selected
          ? [selected]
          : scopes;
  const rows = shown
    .flatMap((scope) =>
      (grids[scope.id]?.students ?? []).map((person) => ({
        person,
        scope,
        grid: grids[scope.id],
      })),
    )
    .filter(
      ({ person, grid }) =>
        (!query ||
          (journalName(person) + " " + person.studentNo)
            .toLocaleLowerCase()
            .includes(query.toLocaleLowerCase())) &&
        (!status ||
          (status === "risk"
            ? avg(grid, person.id) != null && avg(grid, person.id)! < 55
            : person.status === status)),
    );
  function showStudents(scope: JournalScope) {
    setScopeId(scope.id);
    setTab("students");
  }
  useEffect(() => {
    if (!catalog?.termId) return;
    const c = new AbortController();
    setBalances(null);
    api<DisciplinePage>(
      "/discipline/records?kind=ALL&termId=" + catalog.termId,
      { signal: c.signal },
    )
      .then((d) => {
        if (!c.signal.aborted) setBalances(d.balances);
      })
      .catch(() => {});
    return () => c.abort();
  }, [catalog?.termId]);
  useEffect(() => {
    setLevelName("");
    if (!level) return;
    const c = new AbortController();
    api<{ current: { name: string } }>("/teacher/levels?scopeId=" + level.id, {
      signal: c.signal,
    })
      .then((d) => {
        if (!c.signal.aborted) setLevelName(d.current.name);
      })
      .catch(() => {});
    return () => c.abort();
  }, [level?.id]);
  useEffect(() => {
    if (!catalog?.termId) return;
    const c = new AbortController();
    void (async () => {
      try {
        const choices = await api<Catalog>(
          "/reports/studio/catalog?" +
            new URLSearchParams({
              section: "attendance",
              teachingOnly: "true",
              ...(catalog.yearId ? { academicYearId: catalog.yearId } : {}),
            }),
          { signal: c.signal },
        );
        if (c.signal.aborted) return;
        let cursor = 0;
        await Promise.all(
          Array.from(
            { length: Math.min(2, catalog.scopes.length) },
            async () => {
              while (cursor < catalog.scopes.length) {
                const scope = catalog.scopes[cursor++],
                  classId = choices.classes.find(
                    (x) => x.code === scope.name,
                  )?.id;
                if (scope.mode === "WHOLE_CLASS" && !classId) continue;
                const query = {
                  section: "attendance",
                  tab: "students",
                  teachingOnly: "true",
                  termId: catalog.termId!,
                  subjectId: scope.subjectId,
                  ...(scope.mode === "WHOLE_CLASS"
                    ? { classId: classId! }
                    : { groupId: scope.id }),
                };
                const [result, summary] = await Promise.all([
                  api<StudioData>(
                    "/reports/studio/data?" + new URLSearchParams(query),
                    { signal: c.signal },
                  ),
                  api<StudioData>(
                    "/reports/studio/data?" +
                      new URLSearchParams({ ...query, tab: "classes" }),
                    { signal: c.signal },
                  ),
                ]);
                if (c.signal.aborted) return;
                const rate = summary.metrics.find(
                  (x) => x.id === "rate",
                )?.value;
                const rows = Object.fromEntries(
                  (
                    result.panels.find((x) => x.id === "students")?.rows ?? []
                  ).map((x) => [
                    String(x.id),
                    typeof x.rate === "number" ? x.rate : null,
                  ]),
                );
                setAttendance((old) => ({
                  ...old,
                  [scope.id]: {
                    rate: typeof rate === "number" ? rate : null,
                    rows,
                    canExport: result.canExport,
                    query,
                  },
                }));
              }
            },
          ),
        );
      } catch {
        /* Optional report permission: never replace an unavailable rate with an invented number. */
      }
    })();
    return () => c.abort();
  }, [catalog]);
  const rate = (scopeId: string, studentId?: string) =>
    studentId
      ? (attendance[scopeId]?.rows[studentId] ?? null)
      : (attendance[scopeId]?.rate ?? null);
  const exportScope =
    tab === "levels" ? level : tab === "students" ? selected : undefined;
  const canExport =
    tab === "levels" && !level
      ? false
      : exportScope
        ? attendance[exportScope.id]?.canExport
        : Object.values(attendance).some((x) => x.canExport);
  async function download() {
    if (exporting || !catalog?.termId || !canExport) return;
    setExporting(true);
    try {
      const query = exportScope
        ? attendance[exportScope.id].query
        : {
            section: "attendance",
            tab: "students",
            teachingOnly: "true",
            termId: catalog.termId,
            ...(catalog.yearId ? { academicYearId: catalog.yearId } : {}),
          };
      await teacherReportDownload(query, "xlsx");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Eksport bajarilmadi.");
    } finally {
      setExporting(false);
    }
  }
  const balance = (id: string) =>
    balances ? (balances.find((x) => x.id === id)?.net ?? 0) : null;
  const selectedStudent = student ? grids[student.scope.id] : undefined;
  const trend =
    student && selectedStudent
      ? Array.from(
          new Set(selectedStudent.columns.map((c) => c.date.slice(0, 7))),
        )
          .sort()
          .map((month) => {
            const ids = new Set(
              selectedStudent.columns
                .filter((c) => c.date.startsWith(month))
                .map((c) => c.id),
            );
            return {
              name: month.slice(5) + "." + month.slice(0, 4),
              value: mean(
                selectedStudent.marks
                  .filter(
                    (m) =>
                      m.studentId === student.person.id &&
                      ids.has(m.lessonId) &&
                      m.status === "SCORED",
                  )
                  .map((m) => m.score),
              ),
            };
          })
      : [];
  return (
    <div className={p.page}>
      <TeacherHeading
        title="Sinflar va guruhlarim"
        description="Siz dars o‘tadigan sinf va guruhlar · faqat o‘z fanlaringiz bo‘yicha"
        actions={
          <button
            className={p.button}
            title="Ruxsatli o‘quvchilar davomati · Excel"
            disabled={!canExport || exporting}
            onClick={() => void download()}
          >
            ↓ Excel
          </button>
        }
      />
      <nav className={p.tabs} aria-label="Sinflar va guruhlarim tablari">
        {[
          ["groups", "Guruhlarim"],
          ["students", "O‘quvchilar"],
          ["levels", "Daraja guruhi"],
        ].map(([id, label]) => (
          <button
            key={id}
            aria-current={tab === id ? "page" : undefined}
            onClick={() => {
              setTab(id);
              setQuery("");
              setStatus("");
              if (id === "levels") setScopeId(levels[0]?.id ?? "");
            }}
          >
            {label}
            {id === "groups" ? " " + scopes.length : ""}
          </button>
        ))}
      </nav>
      {error && (
        <p className={p.error} role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p className={p.notice} role="status">
          {notice}
        </p>
      )}
      {tab === "groups" ? (
        <div className={p.grid}>
          {scopes.map((scope, index) => {
            const g = grids[scope.id],
              average = mean(g?.averages.map(dailyAverage) ?? []),
              risk = g?.averages
                .map(dailyAverage)
                .filter((value) => value != null && value < 55).length;
            return (
              <section className={p.card} key={scope.id}>
                <span
                  className={p.badge}
                  style={{
                    background:
                      scope.mode === "LEVEL_GROUP"
                        ? "#e9ddf9"
                        : ["#e2e9fb", "#e0f2eb", "#fff0d3"][index % 3],
                  }}
                >
                  {scope.name} · {scope.subjectName}
                </span>
                <div className={p.metrics}>
                  <div className={p.metric}>
                    <small>O‘quvchi</small>
                    <strong>{g?.total ?? "—"}</strong>
                  </div>
                  <div className={p.metric}>
                    <small>O‘rtacha</small>
                    <strong>{pct(average)}</strong>
                  </div>
                  <div className={p.metric}>
                    <small>Davomat</small>
                    <strong>{pct(rate(scope.id))}</strong>
                  </div>
                </div>
                <p className={p.muted}>
                  {scope.mode === "LEVEL_GROUP"
                    ? "Daraja guruhi"
                    : scope.mode === "WHOLE_CLASS"
                      ? "Sinf"
                      : "Sinf ichidagi guruh"}
                </p>
                {risk != null && risk > 0 && (
                  <p>
                    <span className={p.badge} data-tone="amber">
                      {risk} ta o‘quvchining bali 55 dan past
                    </span>
                  </p>
                )}
                <div className={p.actions}>
                  <Link
                    className={p.button}
                    href={"/dashboard/journal?scope=" + scope.id}
                  >
                    Jurnal
                  </Link>
                  <Link
                    className={p.button}
                    href={"/dashboard/attendance?scope=" + scope.id}
                  >
                    Davomat
                  </Link>
                  <button
                    className={p.button}
                    onClick={() => showStudents(scope)}
                  >
                    O‘quvchilar
                  </button>
                </div>
              </section>
            );
          })}
          <section className={p.card}>
            <h2>Eslatma</h2>
            <p className={p.notice}>
              Bu yerda faqat o‘zingiz dars o‘tadigan guruhlar ko‘rinadi. Boshqa
              sinflar va maxfiy ma’lumotlar sizga ochiq emas.
            </p>
          </section>
        </div>
      ) : (
        <>
          <p className={p.notice}>
            Ota-ona telefoni, manzil va moliya ma’lumoti ko‘rinmaydi. Ota-onaga
            xabar “Axborotnoma” orqali yuboriladi.
          </p>
          <div className={p.filters}>
            <select
              aria-label="Guruh"
              value={tab === "levels" ? (level?.id ?? "") : scopeId}
              onChange={(e) => setScopeId(e.target.value)}
            >
              {tab !== "levels" && <option value="">Guruh: hammasi</option>}
              {(tab === "levels" ? levels : scopes).map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name} · {x.subjectName}
                </option>
              ))}
            </select>
            {tab !== "levels" && (
              <>
                <select
                  aria-label="O‘quvchi holati"
                  value={status}
                  onChange={(e) => setStatus(e.target.value)}
                >
                  <option value="">Holat: hammasi</option>
                  <option value="risk">Ball 55 dan past</option>
                </select>
                <input
                  aria-label="O‘quvchi qidirish"
                  placeholder="O‘quvchi ismi yoki kodi…"
                  maxLength={100}
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
              </>
            )}
          </div>
          {tab === "levels" && level && (
            <TeacherStats
              items={[
                { label: "Daraja", value: levelName || level.name },
                { label: "O‘quvchi", value: grids[level.id]?.total ?? "—" },
                {
                  label: "O‘rtacha ball",
                  value: pct(
                    mean(grids[level.id]?.averages.map(dailyAverage) ?? []),
                  ),
                },
                {
                  label: "Yuqori darajaga o‘tish",
                  value: "Tavsiya",
                  note: "Zavuch yoki direktor tasdiqlaydi",
                },
              ]}
            />
          )}
          <section className={p.card}>
            <h2>
              {tab === "levels"
                ? (level?.name ?? "Daraja guruhlari")
                : "O‘quvchilar"}{" "}
              <small>· {rows.length} ta yozuv</small>
            </h2>
            <div className={p.tableWrap}>
              <table className={p.table}>
                <thead>
                  <tr>
                    <th>O‘quvchi</th>
                    <th>Sinf / guruh</th>
                    {tab === "levels" ? (
                      <>
                        <th>Kirish testi</th>
                        <th>Joriy o‘rtacha</th>
                        <th>Daraja</th>
                      </>
                    ) : (
                      <>
                        <th>O‘rtacha ball</th>
                        <th>Davomat</th>
                        <th>Intizom balansi</th>
                        <th>Holat</th>
                      </>
                    )}
                    <th>Amal</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map(({ person, scope, grid }) => (
                    <tr key={scope.id + person.id}>
                      <td>
                        {journalName(person)}
                        <small>
                          {person.studentNo} · {scope.subjectName}
                        </small>
                      </td>
                      <td>
                        <span className={p.badge}>
                          {person.classCode || scope.name}
                        </span>
                      </td>
                      {tab === "levels" ? (
                        <>
                          <td>—</td>
                          <td>
                            <Progress value={avg(grid, person.id)} />
                          </td>
                          <td>
                            <span className={p.badge} data-tone="green">
                              {levelName || scope.name}
                            </span>
                          </td>
                        </>
                      ) : (
                        <>
                          <td>
                            <Progress value={avg(grid, person.id)} />
                          </td>
                          <td>{pct(rate(scope.id, person.id))}</td>
                          <td title="Sizga ko‘rinadigan intizom yozuvlari bo‘yicha">
                            {balance(person.id) == null
                              ? "—"
                              : (balance(person.id)! > 0 ? "+" : "") +
                                balance(person.id)}
                          </td>
                          <td>
                            {avg(grid, person.id) != null &&
                            avg(grid, person.id)! < 55 ? (
                              <span className={p.badge} data-tone="red">
                                Ball past
                              </span>
                            ) : (
                              "—"
                            )}
                          </td>
                        </>
                      )}
                      <td>
                        {tab === "levels" ? (
                          <button
                            className={p.button}
                            onClick={() => setRecommend({ person, scope })}
                          >
                            Yuqoriga tavsiya
                          </button>
                        ) : (
                          <button
                            className={p.button}
                            onClick={() => setStudent({ person, scope })}
                          >
                            Karta
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {!rows.length && (
              <p className={p.empty}>
                {loading
                  ? "To‘liq ro‘yxat yuklanmoqda…"
                  : "Tanlov bo‘yicha o‘quvchi topilmadi."}
              </p>
            )}
            {tab === "levels" && (
              <p className={p.readonly}>
                Darajani o‘zgartirishni siz tavsiya qilasiz, vakolatli zavuch
                yoki direktor tasdiqlaydi. O‘quvchi avtomatik ko‘chirilmaydi.
              </p>
            )}
          </section>
        </>
      )}
      {loading && tab === "groups" && (
        <p className={p.empty} role="status">
          Guruh ko‘rsatkichlari yuklanmoqda…
        </p>
      )}
      {student && selectedStudent && (
        <Dialog
          title="O‘quvchi kartasi · cheklangan"
          className={s.dialog + " " + p.detail}
          onClose={() => setStudent(null)}
        >
          <div className={p.studentHeader}>
            <span className={p.avatar}>
              {student.person.firstName[0]}
              {student.person.lastName[0]}
            </span>
            <div>
              <h3>{journalName(student.person)}</h3>
              <small>
                {student.person.studentNo} · {student.scope.name}
              </small>
            </div>
          </div>
          <p className={p.notice}>
            Siz faqat o‘z faningiz bo‘yicha ma’lumotni ko‘rasiz. Ota-ona
            kontakti va moliyaviy ma’lumotlar berilmaydi.
          </p>
          <div className={p.metrics}>
            <div className={p.metric}>
              <small>{student.scope.subjectName} o‘rtacha</small>
              <strong className={p.green}>
                {pct(avg(selectedStudent, student.person.id))}
              </strong>
            </div>
            <div className={p.metric}>
              <small>Davomat · mening darslarim</small>
              <strong>{pct(rate(student.scope.id, student.person.id))}</strong>
            </div>
            <div className={p.metric}>
              <small>Intizom · mening doiramda</small>
              <strong className={p.green}>
                {balance(student.person.id) == null
                  ? "—"
                  : (balance(student.person.id)! > 0 ? "+" : "") +
                    balance(student.person.id)}
              </strong>
            </div>
          </div>
          <section className={p.card}>
            <h2>{student.scope.subjectName}: oylik dinamika</h2>
            <TeacherChart items={trend} line />
            <p className={p.readonly}>
              Grafikdagi qiymat — oy ichidagi qo‘yilgan ballarning arifmetik
              o‘rtachasi. Yuqoridagi ko‘rsatkich — kundalik baholar o‘rtachasi;
              yakuniy chorak natijasi jurnalda alohida hisoblanadi.
            </p>
          </section>
          <footer className={p.footer}>
            <DisciplineQuick compact studentId={student.person.id} />
            <Link
              className={p.button}
              href={
                "/dashboard/messages?studentId=" +
                student.person.id +
                "&category=GRADES"
              }
            >
              Xabar yuborish
            </Link>
            <Link
              className={p.button + " " + p.primary}
              href={"/dashboard/journal?scope=" + student.scope.id}
            >
              Jurnalga o‘tish
            </Link>
          </footer>
        </Dialog>
      )}
      {recommend && (
        <LevelRecommendation
          pupil={recommend.person}
          scope={recommend.scope}
          close={() => setRecommend(null)}
          saved={() => {
            setRecommend(null);
            setNotice(
              "Tavsiya zavuchga yuborildi. O‘quvchi avtomatik ko‘chirilmadi.",
            );
          }}
        />
      )}
    </div>
  );
}
function LevelRecommendation({
  pupil,
  scope,
  close,
  saved,
}: {
  pupil: JournalPerson;
  scope: JournalScope;
  close: () => void;
  saved: () => void;
}) {
  const [data, setData] = useState<{
      current: { name: string };
      levels: { id: string; name: string }[];
    } | null>(null),
    [target, setTarget] = useState(""),
    [reason, setReason] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    key = useRef(crypto.randomUUID());
  useEffect(() => {
    const c = new AbortController();
    api<NonNullable<typeof data>>("/teacher/levels?scopeId=" + scope.id, {
      signal: c.signal,
    })
      .then((d) => {
        if (!c.signal.aborted) {
          setData(d);
          setTarget(d.levels[0]?.id || "");
        }
      })
      .catch((e) => {
        if (!c.signal.aborted) setError(e.message);
      });
    return () => c.abort();
  }, [scope.id]);
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await api(
        "/teacher/recommendations",
        teacherPost({
          scopeId: scope.id,
          studentId: pupil.id,
          toLevelId: target,
          reason,
          requestKey: key.current,
        }),
      );
      saved();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Tavsiya yuborilmadi.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog
      title="Yuqori darajaga tavsiya"
      className={s.dialog}
      onClose={() => !busy && close()}
    >
      <form aria-busy={busy} onSubmit={submit}>
        <p>
          {journalName(pupil)} · {scope.name}
        </p>
        <label>
          Hozirgi daraja<strong>{data?.current.name || "—"}</strong>
        </label>
        <label>
          Tavsiya etilayotgan daraja
          <select
            required
            value={target}
            onChange={(e) => setTarget(e.target.value)}
          >
            <option value="">Daraja tanlang</option>
            {data?.levels.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Asos *
          <textarea
            required
            minLength={5}
            maxLength={300}
            rows={3}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
        </label>
        <p className={s.notice}>
          Bu tavsiya. Guruhni o‘zgartirishni vakolatli zavuch yoki direktor
          bajaradi.
        </p>
        {error && (
          <p role="alert" className={s.error}>
            {error}
          </p>
        )}
        <footer className={s.actions}>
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
            disabled={busy || !target || reason.trim().length < 5}
          >
            Tavsiyani yuborish
          </button>
        </footer>
      </form>
    </Dialog>
  );
}
