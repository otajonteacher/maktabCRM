"use client";
import { Button as UiButton, Input as UiInput, Select as UiSelect, Table as UiTable, TableCell as UiTableCell, TableHeadCell as UiTableHeadCell, TableRow as UiTableRow, Tabs as UiTabs } from "./compact-ui";

import { useEffect, useState } from "react";
import { GraduationCap, Pencil, History } from "lucide-react";
import { api } from "@/lib/api";
import { Button } from "./button";
import {
  catalog,
  Dialog,
  Pagination,
  ProfileForm,
  Reason,
  useAction,
} from "./student-controls";
import { GuardianPanel } from "./guardian-manager";
import {
  Enrollment,
  Page,
  SchoolClass,
  SchoolYear,
  Student,
  StudentDetail,
  StudentStatus,
  genderNames,
  shortDate,
  statusNames,
  studentName,
  today,
} from "@/lib/students";
export function StudentCard({
  id,
  years,
  initialYearId,
  onClose,
  onChanged,
}: {
  id: string;
  years: SchoolYear[];
  initialYearId: string;
  onClose: () => void;
  onChanged: () => Promise<void>;
}) {
  const [row, setRow] = useState<StudentDetail | null>(null),
    [tab, setTab] = useState("profile"),
    [error, setError] = useState(""),
    [editing, setEditing] = useState(false),
    [similar, setSimilar] = useState<{ items: Student[]; more: boolean }>({
      items: [],
      more: false,
    }),
    [revision, setRevision] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    api<StudentDetail>("/students/" + id, { signal: controller.signal })
      .then((value) => {
        if (!controller.signal.aborted) {
          setRow(value);
          setError("");
        }
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError(e.message);
      });
    return () => controller.abort();
  }, [id, revision]);
  useEffect(() => {
    const controller = new AbortController();
    api<{ items: Student[]; more: boolean }>("/students/" + id + "/similar", {
      signal: controller.signal,
    })
      .then((result) => {
        if (!controller.signal.aborted) setSimilar(result);
      })
      .catch(() => {});
    return () => controller.abort();
  }, [id, revision]);
  async function changed() {
    setRevision((value) => value + 1);
    await onChanged();
  }
  return (
    <Dialog
      title={row ? studentName(row) : "O‘quvchi kartasi"}
      onClose={onClose}
    >
      {error && (
        <p role="alert" className="alert error">
          {error}
        </p>
      )}
      {!row ? (
        <p className="empty" role="status">
          Karta yuklanmoqda…
        </p>
      ) : (
        <>
          <div className="student-profile-heading">
            <span className="avatar">
              <GraduationCap size={23} />
            </span>
            <div>
              <strong>{row.studentNo}</strong>
              <span className="status-pill">{statusNames[row.status]}</span>
            </div>
          </div>
          <UiTabs as="div"
            className="academic-tabs student-tabs"
            role="tablist"
            aria-label="O‘quvchi kartasi bo‘limlari"
          >
            {[
              ["profile", "Ma’lumotlar"],
              ["classes", "Sinf va tarix"],
              ["guardians", "Ota-ona / vasiy"],
            ].map(([key, name]) => (
              <UiButton plain
                key={key}
                className={tab === key ? "selected" : ""}
                role="tab"
                aria-selected={tab === key}
                aria-controls={`student-panel-${key}`}
                id={`student-tab-${key}`}
                tabIndex={tab === key ? 0 : -1}
                onKeyDown={(e) => {
                  const tabs = Array.from(
                    e.currentTarget.parentElement!.querySelectorAll<HTMLButtonElement>(
                      '[role="tab"]',
                    ),
                  );
                  const i = tabs.indexOf(e.currentTarget);
                  const target =
                    e.key === "ArrowRight"
                      ? tabs[(i + 1) % tabs.length]
                      : e.key === "ArrowLeft"
                        ? tabs[(i + tabs.length - 1) % tabs.length]
                        : e.key === "Home"
                          ? tabs[0]
                          : e.key === "End"
                            ? tabs.at(-1)
                            : null;
                  if (target) {
                    e.preventDefault();
                    target.click();
                    target.focus();
                  }
                }}
                onClick={(e) => {
                  if (
                    e.currentTarget
                      .closest("dialog")
                      ?.querySelector('[aria-busy="true"]')
                  )
                    return;
                  setTab(key);
                  setEditing(false);
                }}
              >
                {name}
              </UiButton>
            ))}
          </UiTabs>
          <div
            role="tabpanel"
            id={`student-panel-${tab}`}
            aria-labelledby={`student-tab-${tab}`}
          >
            {tab === "profile" &&
              (editing ? (
                <ProfileForm
                  key={row.version}
                  row={row}
                  onCancel={() => setEditing(false)}
                  onSaved={(result) => {
                    setRow(result);
                    setEditing(false);
                    void changed();
                  }}
                />
              ) : (
                <>
                  <dl className="student-details">
                    <div>
                      <dt>F.I.Sh.</dt>
                      <dd>{studentName(row)}</dd>
                    </div>
                    <div>
                      <dt>Tug‘ilgan sana</dt>
                      <dd>
                        {row.birthDate
                          ? shortDate(row.birthDate)
                          : "Ko‘rsatilmagan"}
                      </dd>
                    </div>
                    <div>
                      <dt>Jins</dt>
                      <dd>{genderNames[row.gender]}</dd>
                    </div>
                  </dl>
                  {similar.items.length > 0 && (
                    <div className="alert student-duplicate" role="status">
                      <strong>O‘xshash kartalar topildi</strong>
                      <p>
                        Ism, familiya va tug‘ilgan sana bir xil:{" "}
                        {similar.items.map((s) => s.studentNo).join(", ")}
                        {similar.more ? " va boshqalar" : ""}. Alohida
                        o‘quvchilar bo‘lishi mumkin; kartalar avtomatik
                        birlashtirilmaydi.
                      </p>
                    </div>
                  )}
                  <Button secondary onClick={() => setEditing(true)}>
                    <Pencil size={16} />
                    Tahrirlash
                  </Button>
                  <StateForm key={row.version} row={row} onSaved={changed} />
                </>
              ))}
            {tab === "classes" && (
              <EnrollmentPanel
                key={revision}
                row={row}
                years={years}
                initialYearId={initialYearId}
                onSaved={changed}
              />
            )}
            {tab === "guardians" && (
              <GuardianPanel key={revision} row={row} onSaved={changed} />
            )}
          </div>
        </>
      )}
    </Dialog>
  );
}
function StateForm({
  row,
  onSaved,
}: {
  row: StudentDetail;
  onSaved: () => Promise<void>;
}) {
  const options = (
    row.status === "ACTIVE"
      ? ["PAUSED", "WITHDRAWN", "GRADUATED"]
      : row.status === "READY"
        ? ["WITHDRAWN", "GRADUATED"]
        : row.status === "PAUSED"
          ? ["READY", "WITHDRAWN", "GRADUATED"]
          : ["READY"]
  ) as StudentStatus[];
  const [status, setStatus] = useState<StudentStatus>(options[0]),
    [date, setDate] = useState(today()),
    [reason, setReason] = useState("");
  const action = useAction();
  return (
    <section className="student-section">
      <h3>Holatni o‘zgartirish</h3>
      <p className="muted">
        Kartasi va sinf tarixi saqlanadi. Chiqarish yoki to‘xtatish tanlangan
        sanadan sinf va unga bog‘liq guruh a’zoligini tugatadi.
      </p>
      <form
        aria-busy={action.busy}
        onSubmit={(e) => {
          e.preventDefault();
          void action.run(async () => {
            await api("/students/" + row.id + "/state", {
              method: "POST",
              body: JSON.stringify({
                version: row.version,
                status,
                date,
                reason,
              }),
            });
            await onSaved();
          });
        }}
      >
        {action.error && (
          <p role="alert" className="alert error">
            {action.error}
          </p>
        )}
        <fieldset disabled={action.busy} className="student-fields">
          <div className="staff-form-grid">
            <label>
              Yangi holat
              <UiSelect
                aria-label="Yangi holat"
                value={status}
                onChange={(e) => setStatus(e.target.value as StudentStatus)}
              >
                {options.map((value) => (
                  <option key={value} value={value}>
                    {statusNames[value]}
                  </option>
                ))}
              </UiSelect>
            </label>
            <label>
              Amal sanasi
              <UiInput
                type="date"
                required
                min="2000-01-01"
                max={today()}
                value={date}
                onChange={(e) => setDate(e.target.value)}
              />
            </label>
          </div>
          <Reason value={reason} onChange={setReason} />
        </fieldset>
        <Button disabled={action.busy}>
          {action.busy ? "Bajarilmoqda…" : "Holatni saqlash"}
        </Button>
      </form>
    </section>
  );
}
function EnrollmentPanel({
  row,
  years,
  initialYearId,
  onSaved,
}: {
  row: StudentDetail;
  years: SchoolYear[];
  initialYearId: string;
  onSaved: () => Promise<void>;
}) {
  const [history, setHistory] = useState<Page<Enrollment>>({
      items: [],
      total: 0,
      nextCursor: null,
    }),
    [yearId, setYearId] = useState(initialYearId),
    [classes, setClasses] = useState<SchoolClass[]>([]),
    [classId, setClassId] = useState(""),
    [startDate, setStartDate] = useState(today()),
    [reason, setReason] = useState(""),
    [cursors, setCursors] = useState<(string | null)[]>([null]),
    [error, setError] = useState("");
  const action = useAction();
  useEffect(() => {
    const controller = new AbortController();
    api<Page<Enrollment>>(
      "/students/" +
        row.id +
        "/enrollments?limit=25" +
        (cursors.at(-1) ? "&cursor=" + cursors.at(-1) : ""),
      { signal: controller.signal },
    )
      .then((value) => {
        if (!controller.signal.aborted) setHistory(value);
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError(e.message);
      });
    return () => controller.abort();
  }, [row.id, cursors]);
  useEffect(() => {
    setClasses([]);
    setClassId("");
    if (!yearId) return;
    const controller = new AbortController();
    catalog<SchoolClass>(
      "/academic/classes?active=true&yearId=" + yearId,
      controller.signal,
    )
      .then((items) => {
        if (!controller.signal.aborted) setClasses(items);
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError(e.message);
      });
    return () => controller.abort();
  }, [yearId]);
  return (
    <>
      {error && (
        <p role="alert" className="alert error">
          {error}
        </p>
      )}
      {!["WITHDRAWN", "GRADUATED"].includes(row.status) && (
        <section>
          <h3>Sinfga qabul / boshqa sinfga o‘tkazish</h3>
          <p className="muted">Sinf almashtirilsa, eski sinfga bog‘liq fan guruhlari ham o‘tkazish sanasidan yakunlanadi. Yangi sinf guruhlariga «Guruhlar» bo‘limidan biriktiring.</p>
          <p className="muted student-note">
            Oldingi a’zolik o‘tish sanasida tugaydi. Yangi sinfning sig‘imi va
            o‘quv yili tekshiriladi.
          </p>
          <form
            aria-busy={action.busy}
            onSubmit={(e) => {
              e.preventDefault();
              void action.run(async () => {
                await api("/students/" + row.id + "/enroll", {
                  method: "POST",
                  body: JSON.stringify({
                    version: row.version,
                    classId,
                    startDate,
                    reason,
                  }),
                });
                await onSaved();
              });
            }}
          >
            {action.error && (
              <p role="alert" className="alert error">
                {action.error}
              </p>
            )}
            <fieldset disabled={action.busy} className="student-fields">
              <div className="staff-form-grid">
                <label>
                  O‘quv yili
                  <UiSelect
                    aria-label="O‘quv yili"
                    required
                    value={yearId}
                    onChange={(e) => setYearId(e.target.value)}
                  >
                    <option value="">Tanlang</option>
                    {years
                      .filter((y) => ["ACTIVE", "DRAFT"].includes(y.status))
                      .map((y) => (
                        <option key={y.id} value={y.id}>
                          {y.name}
                        </option>
                      ))}
                  </UiSelect>
                </label>
                <label>
                  Yangi sinf
                  <UiSelect
                    aria-label="Yangi sinf"
                    required
                    value={classId}
                    onChange={(e) => setClassId(e.target.value)}
                  >
                    <option value="">Sinfni tanlang</option>
                    {classes.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.code} · {c.capacity} o‘rin
                      </option>
                    ))}
                  </UiSelect>
                </label>
                <label>
                  Qabul / o‘tish sanasi
                  <UiInput
                    required
                    type="date"
                    min={
                      years
                        .find((y) => y.id === yearId)
                        ?.startDate.slice(0, 10) || "2000-01-01"
                    }
                    max={today()}
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                  />
                </label>
              </div>
              <Reason value={reason} onChange={setReason} />
            </fieldset>
            {!row.birthDate && (
              <p className="alert error">
                Avval Ma’lumotlar bo‘limida tug‘ilgan sanani kiriting.
              </p>
            )}
            <Button disabled={action.busy || !classId || !row.birthDate}>
              {action.busy ? "Bajarilmoqda…" : "Sinfga biriktirish"}
            </Button>
          </form>
        </section>
      )}
      <section className="student-section">
        <h3>
          <History size={16} /> Sinf tarixi
        </h3>
        <p className="muted">
          Tugash sanasi a’zolikka kirmaydi. Bir kunda bekor qilingan qabul ham
          tarixda qoladi.
        </p>
        <div data-ui="table-scroll" className="table-scroll">
          <UiTable kind="default" scroll={false}>
            <thead>
              <UiTableRow>
                <UiTableHeadCell>Sinf</UiTableHeadCell>
                <UiTableHeadCell>O‘quv yili</UiTableHeadCell>
                <UiTableHeadCell>Boshlanish</UiTableHeadCell>
                <UiTableHeadCell>Tugash</UiTableHeadCell>
              </UiTableRow>
            </thead>
            <tbody>
              {history.items.map((item) => (
                <UiTableRow key={item.id}>
                  <UiTableCell>{item.schoolClass.code}</UiTableCell>
                  <UiTableCell>{item.schoolClass.academicYear.name}</UiTableCell>
                  <UiTableCell>{shortDate(item.startDate)}</UiTableCell>
                  <UiTableCell>{shortDate(item.endDate)}</UiTableCell>
                </UiTableRow>
              ))}
            </tbody>
          </UiTable>
        </div>
        {!history.items.length && (
          <p className="empty">Sinfga hali biriktirilmagan.</p>
        )}
        <Pagination
          total={history.total}
          count={history.items.length}
          index={cursors.length}
          busy={action.busy}
          previous={
            cursors.length > 1
              ? () => setCursors((v) => v.slice(0, -1))
              : undefined
          }
          next={
            history.nextCursor
              ? () => setCursors((v) => [...v, history.nextCursor])
              : undefined
          }
        />
      </section>
    </>
  );
}
