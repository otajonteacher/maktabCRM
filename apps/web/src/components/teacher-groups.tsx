"use client";
import { FormEvent, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { api } from "@/lib/api";
import {
  JournalCatalog,
  JournalGrid,
  JournalPerson,
  JournalScope,
  journalName,
} from "@/lib/journal";
import { teacherGrid, teacherNumber, teacherPost } from "@/lib/teacher";
import { TeacherCard, TeacherHeading, TeacherStats } from "./teacher-parts";
import { Dialog } from "./student-controls";
import { courseColor } from "./teacher-schedule";
import s from "./teacher.module.css";
export function TeacherGroups() {
  const [catalog, setCatalog] = useState<JournalCatalog | null>(null),
    [counts, setCounts] = useState<Record<string, number>>({}),
    [selected, setSelected] = useState<JournalScope | null>(null),
    [grid, setGrid] = useState<JournalGrid | null>(null),
    [query, setQuery] = useState(""),
    [student, setStudent] = useState<JournalPerson | null>(null),
    [recommend, setRecommend] = useState<JournalPerson | null>(null),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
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
              const scope = d.scopes[cursor++],
                part = await api<JournalGrid>(
                  "/journal/grid?" +
                    new URLSearchParams({
                      scopeId: scope.id,
                      termId: d.termId!,
                      page: "1",
                    }),
                  { signal: c.signal },
                );
              if (!c.signal.aborted)
                setCounts((old) => ({ ...old, [scope.id]: part.total }));
            }
          }),
        );
      } catch (e) {
        if (!c.signal.aborted)
          setError(e instanceof Error ? e.message : "Guruhlar ochilmadi.");
      }
    })();
    return () => c.abort();
  }, []);
  useEffect(() => {
    if (!selected || !catalog?.termId) return;
    const c = new AbortController();
    setGrid(null);
    setError("");
    teacherGrid(selected.id, catalog.termId, c.signal)
      .then((d) => {
        if (!c.signal.aborted) setGrid(d);
      })
      .catch((e) => {
        if (!c.signal.aborted) setError(e.message);
      });
    return () => c.abort();
  }, [selected, catalog?.termId]);
  const scopes =
    catalog?.scopes.filter((g) =>
      (g.name + " " + g.subjectName)
        .toLocaleLowerCase("uz")
        .includes(query.toLocaleLowerCase("uz")),
    ) || [];
  return (
    <>
      <TeacherHeading
        title="Sinflar va guruhlarim"
        description="Faqat sizga biriktirilgan sinf va guruhlar"
      />
      <div className={s.filters}>
        <input
          aria-label="Mening sinf yoki guruhimni qidirish"
          placeholder="Sinf, guruh yoki fan…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        {selected && (
          <button
            className={s.secondary}
            onClick={() => {
              setSelected(null);
              setGrid(null);
            }}
          >
            Barcha guruhlar
          </button>
        )}
      </div>
      {error && (
        <p role="alert" className={s.error}>
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className={s.notice}>
          {notice}
        </p>
      )}
      {!selected ? (
        <>
          <TeacherStats
            items={[
              {
                label: "Sinf va guruhlarim",
                value: catalog?.scopes.length ?? "—",
              },
              {
                label: "Fanlar",
                value: catalog
                  ? new Set(catalog.scopes.map((s) => s.subjectId)).size
                  : "—",
              },
              {
                label: "Daraja guruhlari",
                value: catalog
                  ? catalog.scopes.filter((g) => g.mode === "LEVEL_GROUP")
                      .length
                  : "—",
              },
            ]}
          />
          <div className={s.threeColumns}>
            {scopes.map((g) => (
              <TeacherCard key={g.id} title={g.name}>
                <span
                  className={s.pill}
                  style={{ background: courseColor(g.name) }}
                >
                  {g.mode === "LEVEL_GROUP"
                    ? "Daraja guruhi"
                    : g.mode === "WHOLE_CLASS"
                      ? "Sinf"
                      : "Sinf ichidagi guruh"}
                </span>
                <p>
                  <strong>{g.subjectName}</strong>
                </p>
                <p className={s.muted}>{counts[g.id] ?? "—"} o‘quvchi</p>
                <button className={s.secondary} onClick={() => setSelected(g)}>
                  O‘quvchilarni ko‘rish
                </button>
              </TeacherCard>
            ))}
          </div>
          {catalog && !scopes.length && (
            <p className={s.empty}>Biriktirilgan guruh topilmadi.</p>
          )}
        </>
      ) : (
        <TeacherCard title={selected.name + " · " + selected.subjectName}>
          <div className={s.actions}>
            <Link
              className={s.secondary}
              href={"/dashboard/journal?scope=" + selected.id}
            >
              Jurnal
            </Link>
            <Link
              className={s.secondary}
              href={"/dashboard/attendance?scope=" + selected.id}
            >
              Davomat
            </Link>
          </div>
          <div className={s.tableScroll}>
            <table className={s.table}>
              <thead>
                <tr>
                  <th>№</th>
                  <th>O‘quvchi</th>
                  <th>Joriy chorak</th>
                  <th>Amal</th>
                </tr>
              </thead>
              <tbody>
                {grid?.students.map((p, i) => (
                  <tr key={p.id}>
                    <td>{i + 1}</td>
                    <td>
                      <button
                        className={s.textButton}
                        onClick={() => setStudent(p)}
                      >
                        {journalName(p)}
                      </button>
                      <small className={s.muted} style={{ display: "block" }}>
                        {p.studentNo}
                      </small>
                    </td>
                    <td>
                      {teacherNumber(
                        grid.averages.find((a) => a.studentId === p.id)?.value,
                      )}
                    </td>
                    <td>
                      {selected.mode === "LEVEL_GROUP" && (
                        <button
                          className={s.secondary}
                          onClick={() => setRecommend(p)}
                        >
                          Yuqori darajaga tavsiya
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!grid && !error && (
            <p className={s.empty}>To‘liq ro‘yxat yuklanmoqda…</p>
          )}
          <p className={s.small}>
            O‘quvchi kartasi faqat shu fan va guruh doirasidagi ma’lumotlarni
            ko‘rsatadi.
          </p>
        </TeacherCard>
      )}
      {student && selected && grid && (
        <Dialog
          title={journalName(student)}
          className={s.dialog}
          onClose={() => setStudent(null)}
        >
          <span className={s.pill}>Cheklangan o‘quvchi kartasi</span>
          <p>
            {student.studentNo} · {selected.name} · {selected.subjectName}
          </p>
          <TeacherStats
            items={[
              {
                label: "Joriy chorak",
                value: teacherNumber(
                  grid.averages.find((a) => a.studentId === student.id)?.value,
                ),
              },
              {
                label: "Baholar soni",
                value: grid.marks.filter(
                  (m) => m.studentId === student.id && m.status === "SCORED",
                ).length,
              },
            ]}
          />
          <p className={s.small}>
            Bu kartada ota-ona kontaktlari, moliyaviy ma’lumotlar, hujjatlar va
            boshqa fanlarning shaxsiy izohlari berilmaydi.
          </p>
          <footer className={s.actions}>
            <button className={s.secondary} onClick={() => setStudent(null)}>
              Yopish
            </button>
          </footer>
        </Dialog>
      )}
      {recommend && selected && (
        <LevelRecommendation
          pupil={recommend}
          scope={selected}
          close={() => setRecommend(null)}
          saved={() => {
            setRecommend(null);
            setNotice(
              "Tavsiya zavuchga yuborildi. O‘quvchi avtomatik ko‘chirilmadi.",
            );
          }}
        />
      )}
    </>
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
