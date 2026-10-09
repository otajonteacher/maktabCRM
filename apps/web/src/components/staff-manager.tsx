"use client";
import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import {
  Briefcase,
  GraduationCap,
  Plus,
  Pencil,
  Archive,
  RotateCcw,
  RefreshCw,
  X,
  Search,
} from "lucide-react";
import { Button } from "./button";
import { TeacherImport } from "./teacher-import";
import { api } from "@/lib/api";
import {
  Staff,
  StaffDetail,
  StaffKind,
  StaffSummary,
  staffName,
} from "@/lib/staff";
type Subject = { id: string; code: string; name: string; active: boolean };
type Page = { items: Staff[]; total: number; nextCursor: string | null };
type Draft = {
  employeeNo: string;
  lastName: string;
  firstName: string;
  middleName: string;
  phone: string;
  kind: StaffKind;
  position: string;
  startDate: string;
  subjectIds: string[];
};
const blank: Draft = {
  employeeNo: "",
  lastName: "",
  firstName: "",
  middleName: "",
  phone: "",
  kind: "TEACHER",
  position: "O‘qituvchi",
  startDate: "",
  subjectIds: [],
};
export function StaffManager() {
  const [rows, setRows] = useState<Staff[]>([]),
    [total, setTotal] = useState(0),
    [summary, setSummary] = useState<StaffSummary | null>(null),
    [q, setQ] = useState(""),
    [kind, setKind] = useState(""),
    [active, setActive] = useState("true"),
    [cursor, setCursor] = useState<string | null>(null),
    [next, setNext] = useState<string | null>(null),
    [back, setBack] = useState<(string | null)[]>([]),
    [query, setQuery] = useState({ q: "", kind: "", active: "true" });
  const [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [loading, setLoading] = useState(true),
    [editing, setEditing] = useState<StaffDetail | null | undefined>(undefined),
    [state, setState] = useState<Staff | null>(null),
    [subjects, setSubjects] = useState<Subject[]>([]);
  const refresh = useCallback(
    async (signal?: AbortSignal) => {
      setLoading(true);
      try {
        const params = new URLSearchParams({ ...query, limit: "25" });
        for (const key of ["kind", "active", "q"])
          if (!params.get(key)) params.delete(key);
        if (cursor) params.set("cursor", cursor);
        const [page, counts] = await Promise.all([
          api<Page>("/staff?" + params, { signal }),
          api<StaffSummary>("/staff/summary", { signal }),
        ]);
        if (!signal?.aborted) {
          setRows(page.items);
          setTotal(page.total);
          setNext(page.nextCursor);
          setSummary(counts);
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
  async function open(row?: Staff) {
    setError("");
    try {
      let all: Subject[] = [],
        after: string | null = null;
      do {
        const params = new URLSearchParams({ limit: "100", active: "true" });
        if (after) params.set("cursor", after);
        const page = await api<{ items: Subject[]; nextCursor: string | null }>(
          "/academic/subjects?" + params,
        );
        all = all.concat(page.items);
        after = page.nextCursor;
        if (all.length >= 1000 && after)
          throw Error(
            "Fanlar ro‘yxati juda katta. Administrator bilan bog‘laning.",
          );
      } while (after);
      const detail = row ? await api<StaffDetail>("/staff/" + row.id) : null;
      setSubjects(
        detail
          ? [
              ...all,
              ...detail.subjects
                .map((s) => s.subject)
                .filter((s) => !all.some((a) => a.id === s.id)),
            ]
          : all,
      );
      setEditing(detail);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Karta ochilmadi.");
    }
  }
  async function saved(message: string) {
    setEditing(undefined);
    setState(null);
    setNotice(message);
    await refresh();
  }
  return (
    <>
      <div className="staff-summary">
        {[
          [GraduationCap, "Faol o‘qituvchilar", summary?.teachers],
          [Briefcase, "Boshqa faol xodimlar", summary?.others],
          [Archive, "Arxivdagi kartalar", summary?.archived],
        ].map(([Icon, label, value]) => {
          const I = Icon as typeof Briefcase;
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
      {error && (
        <p className="alert error" role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p className="alert success" role="status">
          {notice}
        </p>
      )}
      <section className="card">
        <div className="card-heading">
          <div>
            <h2>Xodim va o‘qituvchi kartalari</h2>
            <p className="muted">
              Profil yaratilganda login akkaunti yoki sinfga kirish huquqi
              berilmaydi.
            </p>
          </div>
          <div className="staff-actions">
            <Button
              secondary
              disabled={loading}
              aria-label="Ro‘yxatni yangilash"
              onClick={() => void refresh()}
            >
              <RefreshCw size={16} />
            </Button>
            <Button onClick={() => void open()}>
              <Plus size={16} />
              Xodim qo‘shish
            </Button>
          </div>
        </div>
        <form
          className="staff-filters"
          onSubmit={(e) => {
            e.preventDefault();
            setCursor(null);
            setBack([]);
            setQuery({ q: q.trim(), kind, active });
          }}
        >
          <label>
            Qidirish
            <input
              maxLength={100}
              placeholder="F.I.Sh. yoki ichki raqam"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          </label>
          <label>
            Turi
            <select
              aria-label="Turi"
              value={kind}
              onChange={(e) => setKind(e.target.value)}
            >
              <option value="">Barchasi</option>
              <option value="TEACHER">O‘qituvchi</option>
              <option value="STAFF">Boshqa xodim</option>
            </select>
          </label>
          <label>
            Holat
            <select
              aria-label="Holat"
              value={active}
              onChange={(e) => setActive(e.target.value)}
            >
              <option value="true">Faol</option>
              <option value="false">Arxiv</option>
              <option value="">Barchasi</option>
            </select>
          </label>
          <Button secondary disabled={loading}>
            <Search size={16} />
            Qidirish
          </Button>
        </form>
        <div className="table-scroll">
          <table className="academic-table">
            <thead>
              <tr>
                <th>Xodim</th>
                <th>Ichki raqam</th>
                <th>Lavozim</th>
                <th>Fanlar</th>
                <th>Ish boshlash</th>
                <th>Holat</th>
                <th>Amallar</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id}>
                  <td>
                    <strong>{staffName(row)}</strong>
                    <small className="muted staff-kind">
                      {row.kind === "TEACHER" ? "O‘qituvchi" : "Boshqa xodim"}
                    </small>
                  </td>
                  <td>{row.employeeNo}</td>
                  <td>{row.position}</td>
                  <td>{row.kind === "TEACHER" ? row._count.subjects : "—"}</td>
                  <td>
                    {row.startDate.slice(0, 10).split("-").reverse().join(".")}
                  </td>
                  <td>
                    <span
                      className={`status-pill ${row.active ? "" : "quiet"}`}
                    >
                      {row.active ? "Faol" : "Arxiv"}
                    </span>
                  </td>
                  <td>
                    <div className="row-actions">
                      {row.active && (
                        <button
                          className="text-button"
                          onClick={() => void open(row)}
                        >
                          <Pencil size={14} />
                          Tahrirlash
                        </button>
                      )}
                      <button
                        className="text-button"
                        onClick={() => setState(row)}
                      >
                        {row.active ? (
                          <Archive size={14} />
                        ) : (
                          <RotateCcw size={14} />
                        )}{" "}
                        {row.active ? "Arxivlash" : "Tiklash"}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!rows.length && (
          <p className="empty" role="status">
            {loading
              ? "Yuklanmoqda…"
              : "Bu tanlovga mos xodim yo‘q. Yangi karta qo‘shing yoki filtrni o‘zgartiring."}
          </p>
        )}
        <div className="pagination">
          <span className="muted">
            {total} ta karta · sahifada {rows.length} ta
          </span>
          <div>
            <Button
              secondary
              disabled={!back.length || loading}
              onClick={() => {
                setCursor(back[back.length - 1]);
                setBack(back.slice(0, -1));
              }}
            >
              Oldingi
            </Button>
            <Button
              secondary
              disabled={!next || loading}
              onClick={() => {
                setBack([...back, cursor]);
                setCursor(next);
              }}
            >
              Keyingi
            </Button>
          </div>
        </div>
      </section>
      <TeacherImport
        onSaved={() => void saved("O‘qituvchilar importi saqlandi.")}
      />
      {editing !== undefined && (
        <StaffDialog
          row={editing}
          subjects={subjects}
          onClose={() => setEditing(undefined)}
          onSaved={() =>
            void saved(
              editing
                ? "Karta va fanlar yangilandi."
                : "Yangi xodim kartasi yaratildi.",
            )
          }
        />
      )}
      {state && (
        <StateDialog
          row={state}
          onClose={() => setState(null)}
          onSaved={() =>
            void saved(
              state.active
                ? "Karta arxivlandi."
                : "Karta tiklandi. Login kirishi alohida boshqariladi.",
            )
          }
        />
      )}
    </>
  );
}
function StaffDialog({
  row,
  subjects,
  onClose,
  onSaved,
}: {
  row: StaffDetail | null;
  subjects: Subject[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null),
    held = useRef(false);
  const initial: Draft = row
    ? {
        employeeNo: row.employeeNo,
        lastName: row.lastName,
        firstName: row.firstName,
        middleName: row.middleName,
        phone: row.phone,
        kind: row.kind,
        position: row.position,
        startDate: row.startDate.slice(0, 10),
        subjectIds: row.subjects.map((s) => s.subject.id),
      }
    : { ...blank, subjectIds: [] };
  const [draft, setDraft] = useState(initial),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  function close() {
    if (busy) return;
    if (
      JSON.stringify(initial) !== JSON.stringify(draft) &&
      !window.confirm("Saqlanmagan o‘zgarishlar bor. Yopilsinmi?")
    )
      return;
    onClose();
  }
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (held.current) return;
    held.current = true;
    setBusy(true);
    setError("");
    try {
      await api("/staff" + (row ? "/" + row.id : ""), {
        method: row ? "PATCH" : "POST",
        body: JSON.stringify({
          ...draft,
          ...(row ? { version: row.version } : {}),
        }),
      });
      onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Saqlanmadi.");
    } finally {
      held.current = false;
      setBusy(false);
    }
  }
  const field = (
    name: keyof Draft,
    label: string,
    required = false,
    max = 100,
  ) => (
    <label>
      {label}
      <input
        required={required}
        maxLength={max}
        value={String(draft[name])}
        onChange={(e) => setDraft({ ...draft, [name]: e.target.value })}
      />
    </label>
  );
  return (
    <dialog
      ref={dialog}
      className="academic-dialog staff-dialog"
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
    >
      <div className="card-heading">
        <h2>{row ? "Xodim kartasini tahrirlash" : "Yangi xodim kartasi"}</h2>
        <button
          type="button"
          onClick={close}
          disabled={busy}
          aria-label="Yopish"
        >
          <X size={20} />
        </button>
      </div>
      <p className="muted">
        Login akkaunti va sinf/guruh vakolati keyin alohida beriladi.
      </p>
      {error && (
        <p className="alert error" role="alert">
          {error}
        </p>
      )}
      <form onSubmit={submit}>
        <fieldset disabled={busy}>
          <div className="staff-form-grid">
            {field("employeeNo", "Ichki raqam", true, 40)}
            <label>
              Turi
              <select
                aria-label="Turi"
                value={draft.kind}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    kind: e.target.value as StaffKind,
                    subjectIds:
                      e.target.value === "STAFF" ? [] : draft.subjectIds,
                  })
                }
              >
                <option value="TEACHER">O‘qituvchi</option>
                <option value="STAFF">Boshqa xodim</option>
              </select>
            </label>
            {field("lastName", "Familiya", true)}
            {field("firstName", "Ism", true)}
            {field("middleName", "Otasining ismi")}
            {field("phone", "Telefon (+998...)", false, 16)}
            {field("position", "Lavozim", true)}
            <label>
              Ish boshlash sanasi
              <input
                type="date"
                required
                min="2000-01-01"
                max="2099-12-31"
                value={draft.startDate}
                onChange={(e) =>
                  setDraft({ ...draft, startDate: e.target.value })
                }
              />
            </label>
          </div>
          {draft.kind === "TEACHER" && (
            <div className="subject-picker">
              <strong>
                O‘qitadigan fanlari ({draft.subjectIds.length}/30)
              </strong>
              <p className="muted">
                Fan biriktirish barcha sinflarni ko‘rish huquqini bermaydi.
              </p>
              {!subjects.length && <p>Avval O‘quv tuzilmasida fan kiriting.</p>}
              <div className="subject-options">
                {subjects.map((subject) => (
                  <label key={subject.id}>
                    <input
                      type="checkbox"
                      checked={draft.subjectIds.includes(subject.id)}
                      disabled={
                        (!subject.active &&
                          !draft.subjectIds.includes(subject.id)) ||
                        (draft.subjectIds.length >= 30 &&
                          !draft.subjectIds.includes(subject.id))
                      }
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          subjectIds: e.target.checked
                            ? [...draft.subjectIds, subject.id]
                            : draft.subjectIds.filter(
                                (id) => id !== subject.id,
                              ),
                        })
                      }
                    />
                    <span>
                      {subject.name}
                      <small className="muted">
                        {subject.code}
                        {!subject.active ? " · Arxivdagi fan" : ""}
                      </small>
                    </span>
                  </label>
                ))}
              </div>
            </div>
          )}
        </fieldset>
        <div className="form-actions">
          <Button type="button" secondary onClick={close} disabled={busy}>
            Bekor qilish
          </Button>
          <Button disabled={busy}>{busy ? "Saqlanmoqda…" : "Saqlash"}</Button>
        </div>
      </form>
    </dialog>
  );
}
function StateDialog({
  row,
  onClose,
  onSaved,
}: {
  row: Staff;
  onClose: () => void;
  onSaved: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null),
    held = useRef(false);
  const [reason, setReason] = useState(""),
    [endDate, setEndDate] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  async function save(e: FormEvent) {
    e.preventDefault();
    if (held.current) return;
    held.current = true;
    setBusy(true);
    setError("");
    try {
      await api("/staff/" + row.id + (row.active ? "/archive" : "/restore"), {
        method: "POST",
        body: JSON.stringify({
          version: row.version,
          reason,
          ...(row.active ? { endDate } : {}),
        }),
      });
      onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Amal bajarilmadi.");
    } finally {
      held.current = false;
      setBusy(false);
    }
  }
  return (
    <dialog
      ref={ref}
      className="academic-dialog delete-dialog"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) onClose();
      }}
    >
      <h2>{row.active ? "Xodimni arxivlash" : "Kartani tiklash"}</h2>
      <p>
        <strong>{staffName(row)}</strong> · {row.employeeNo}
      </p>
      <p className="muted">
        {row.active
          ? "Tarix saqlanadi. Bog‘langan login mavjud bo‘lsa, kirishi bekor qilinadi."
          : "Profil faollashadi. Login akkaunti kirishi avtomatik tiklanmaydi."}
      </p>
      {error && (
        <p role="alert" className="alert error">
          {error}
        </p>
      )}
      <form onSubmit={save}>
        {row.active && (
          <label>
            Ish tugash sanasi
            <input
              type="date"
              required
              min={row.startDate.slice(0, 10)}
              max="2099-12-31"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              disabled={busy}
            />
          </label>
        )}
        <label>
          Sabab
          <textarea
            required
            minLength={5}
            maxLength={300}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            disabled={busy}
          />
        </label>
        <div className="form-actions">
          <Button secondary type="button" disabled={busy} onClick={onClose}>
            Bekor qilish
          </Button>
          <Button disabled={busy}>
            {busy ? "Bajarilmoqda…" : row.active ? "Arxivlash" : "Tiklash"}
          </Button>
        </div>
      </form>
    </dialog>
  );
}
