"use client";
import { useCallback, useEffect, useState } from "react";
import {
  GraduationCap,
  Users,
  UserRoundPlus,
  Plus,
  Search,
  RefreshCw,
  UserRound,
} from "lucide-react";
import { api } from "@/lib/api";
import { Button } from "./button";
import { TeacherImport } from "./teacher-import";
import { catalog, Dialog, Pagination, ProfileForm } from "./student-controls";
import { StudentCard } from "./student-card";
import { StudentExportButton } from "./student-export-button";
import {
  Page,
  SchoolClass,
  SchoolYear,
  Student,
  StudentSummary,
  StudentStatus,
  genderNames,
  statusNames,
  studentName,
} from "@/lib/students";
export function LegacyStudentManager({initialStatus=''}:{initialStatus?:StudentStatus|''}) {
  const [rows, setRows] = useState<Student[]>([]),
    [total, setTotal] = useState(0),
    [summary, setSummary] = useState<StudentSummary | null>(null),
    [query, setQuery] = useState<{q:string;status:string;classId:string}>({ q: "", status: initialStatus, classId: "" }),
    [q, setQ] = useState(""),
    [status, setStatus] = useState<string>(initialStatus),
    [classId, setClassId] = useState("");
  const [cursor, setCursor] = useState<string | null>(null),
    [back, setBack] = useState<(string | null)[]>([]),
    [next, setNext] = useState<string | null>(null),
    [years, setYears] = useState<SchoolYear[]>([]),
    [yearId, setYearId] = useState(""),
    [classes, setClasses] = useState<SchoolClass[]>([]),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  const [detailId, setDetailId] = useState<string | null>(null),
    [creating, setCreating] = useState(false);

  const refresh = useCallback(
    async (signal?: AbortSignal) => {
      setLoading(true);
      try {
        const params = new URLSearchParams({ limit: "25" });
        for (const [key, value] of Object.entries(query))
          if (value) params.set(key, value);
        if (cursor) params.set("cursor", cursor);
        const [result, counts] = await Promise.all([
          api<Page<Student>>("/students?" + params, { signal }),
          api<StudentSummary>("/students/summary", { signal }),
        ]);
        if (!signal?.aborted) {
          setRows(result.items);
          setTotal(result.total);
          setSummary(counts);
          setNext(result.nextCursor);
          setError("");
        }
      } catch (e) {
        if (!signal?.aborted)
          setError(e instanceof Error ? e.message : "Ro‘yxat ochilmadi.");
      } finally {
        if (!signal?.aborted) setLoading(false);
      }
    },
    [query, cursor],
  );
  useEffect(() => {
    const controller = new AbortController();
    void refresh(controller.signal);
    return () => controller.abort();
  }, [refresh]);
  useEffect(() => {
    const controller = new AbortController();
    catalog<SchoolYear>("/academic/years", controller.signal)
      .then((items) => {
        if (!controller.signal.aborted) {
          setYears(items);
          setYearId(
            items.find((y) => y.status === "ACTIVE")?.id ||
              items.find((y) => y.status === "DRAFT")?.id ||
              "",
          );
        }
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError(e.message);
      });
    return () => controller.abort();
  }, []);
  useEffect(() => {
    setClasses([]);
    if (!yearId) return;
    const controller = new AbortController();
    catalog<SchoolClass>(
      "/academic/classes?active=true&yearId=" + yearId,
      controller.signal,
    )
      .then((items) => {
        if (!controller.signal.aborted)
          setClasses(
            items.sort(
              (a, b) =>
                a.grade - b.grade ||
                a.label.localeCompare(b.label, "uz", { numeric: true }) ||
                a.shift.localeCompare(b.shift) ||
                a.code.localeCompare(b.code, "uz", { numeric: true }),
            ),
          );
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError(e.message);
      });
    return () => controller.abort();
  }, [yearId]);
  function reset() {
    setCursor(null);
    setBack([]);
  }
  async function changed() {
    setNotice("O‘zgarish saqlandi.");
    await refresh();
  }
  return (
    <>
      <div className="staff-summary">
        {[
          [GraduationCap, "Faol o‘quvchilar", summary?.total],
          [
            Users,
            "O‘g‘il / Qiz",
            summary ? `${summary.boys} / ${summary.girls}` : undefined,
          ],
          [UserRoundPlus, "Qabulga tayyor", summary?.ready],
        ].map(([Icon, label, value]) => {
          const I = Icon as typeof Users;
          return (
            <section className="card compact-stat" key={String(label)}>
              <I size={20} />
              <div>
                <small>{String(label)}</small>
                <strong>{value === undefined ? "—" : String(value)}</strong>
              </div>
            </section>
          );
        })}
      </div>
      {summary && summary.unknown > 0 && (
        <p className="muted student-note">
          {summary.unknown} ta faol o‘quvchining jinsi ko‘rsatilmagan.
        </p>
      )}
      {error && (
        <p role="alert" className="alert error">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="alert success">
          {notice}
        </p>
      )}
      <section className="card">
        <div className="card-heading">
          <div>
            <h2>O‘quvchilar ro‘yxati</h2>
            <p className="muted">
              Sinflar bo‘yicha tartib: 1 → 11; sinf ichida ichki raqam bo‘yicha.
              Biriktirilmagan kartalar oxirida.
            </p>
          </div>
          <div className="staff-actions">
            <Button
              secondary
              disabled={loading}
              aria-label="O‘quvchilarni yangilash"
              onClick={() => void refresh()}
            >
              <RefreshCw size={16} />
            </Button>
            <Button onClick={() => setCreating(true)}>
              <Plus size={16} />
              O‘quvchi qo‘shish
            </Button>
          </div>
        </div>
        <label className="student-year">
          O‘quv yili
          <select
            aria-label="O‘quv yili"
            value={yearId}
            onChange={(e) => {
              setYearId(e.target.value);
              setClassId("");
              setQuery((value) => ({ ...value, classId: "" }));
              reset();
            }}
          >
            <option value="">O‘quv yilini tanlang</option>
            {years.map((y) => (
              <option key={y.id} value={y.id}>
                {y.name} ·{" "}
                {y.status === "ACTIVE"
                  ? "Faol"
                  : y.status === "DRAFT"
                    ? "Qoralama"
                    : "Yopilgan"}
              </option>
            ))}
          </select>
        </label>
        {['WITHDRAWN','GRADUATED'].includes(initialStatus)&&<p className="academic-note">Arxiv va bitiruvchilar: holat filtridan «Bitirgan» yoki «Chiqarilgan»ni tanlab, qidirishni bosing.</p>}
        <form
          className="staff-filters student-filters"
          onSubmit={(e) => {
            e.preventDefault();
            setQuery({ q: q.trim(), status, classId });
            reset();
          }}
        >
          <label>
            Qidirish
            <input
              maxLength={100}
              placeholder="Ism yoki ichki raqam"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          </label>
          <label>
            Holat
            <select
              aria-label="Holat"
              value={status}
              onChange={(e) => setStatus(e.target.value)}
            >
              <option value="">Barchasi</option>
              {Object.entries(statusNames).map(([key, value]) => (
                <option key={key} value={key}>
                  {value}
                </option>
              ))}
            </select>
          </label>
          <label>
            Sinf
            <select
              aria-label="Sinf"
              value={classId}
              onChange={(e) => setClassId(e.target.value)}
            >
              <option value="">Barcha sinflar</option>
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.code}
                </option>
              ))}
            </select>
          </label>
          <Button secondary disabled={loading}>
            <Search size={16} />
            Qidirish
          </Button>
          <StudentExportButton
            onError={setError}
            onSaved={() =>
              setNotice(
                "Barcha o‘quvchilar va amaldagi vasiylar uchun Excel eksporti tayyorlandi.",
              )
            }
          />
        </form>
        <div className="table-scroll" aria-busy={loading}>
          {loading ? (
            <p role="status" className="empty">
              Ro‘yxat yuklanmoqda…
            </p>
          ) : (
            <table className="academic-table">
              <thead>
                <tr>
                  <th>O‘quvchi</th>
                  <th>Ichki raqam</th>
                  <th>Jins</th>
                  <th>Hozirgi sinf</th>
                  <th>Holat</th>
                  <th>Amallar</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.id}>
                    <td>
                      <strong>{studentName(row)}</strong>
                    </td>
                    <td>{row.studentNo}</td>
                    <td>{genderNames[row.gender]}</td>
                    <td>
                      {row.enrollments?.[0]?.schoolClass.code ||
                        "Biriktirilmagan"}
                    </td>
                    <td>
                      <span
                        className={`status-pill ${row.status === "ACTIVE" ? "" : "quiet"}`}
                      >
                        {statusNames[row.status]}
                      </span>
                    </td>
                    <td>
                      <button
                        className="text-button"
                        onClick={() => setDetailId(row.id)}
                      >
                        <UserRound size={15} />
                        Karta
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
        {!loading && !rows.length && (
          <p className="empty">Tanlangan filtr bo‘yicha o‘quvchilar yo‘q.</p>
        )}
        <Pagination
          total={total}
          count={rows.length}
          index={back.length + 1}
          busy={loading}
          previous={
            back.length
              ? () => {
                  setCursor(back.at(-1)!);
                  setBack((value) => value.slice(0, -1));
                }
              : undefined
          }
          next={
            next
              ? () => {
                  setBack((value) => [...value, cursor]);
                  setCursor(next);
                }
              : undefined
          }
        />
      </section>
      <TeacherImport
        onSaved={() => void refresh()}
        kind="students"
        academicYearId={yearId || undefined}
      />
      {creating && (
        <Dialog title="O‘quvchi qo‘shish" onClose={() => setCreating(false)}>
          <ProfileForm
            years={years}
            initialYearId={yearId}
            onSaved={(row) => {
              setCreating(false);
              setDetailId(row.id);
              void changed();
            }}
          />
        </Dialog>
      )}
      {detailId && (
        <StudentCard
          id={detailId}
          years={years}
          initialYearId={yearId}
          onClose={() => setDetailId(null)}
          onChanged={changed}
        />
      )}
    </>
  );
}
