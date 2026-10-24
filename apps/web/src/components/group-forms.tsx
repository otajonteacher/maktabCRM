"use client";
import { FormEvent, useEffect, useRef, useState } from "react";
import { Button } from "./button";
import { Dialog, Reason, useAction } from "./student-controls";
import { api } from "@/lib/api";
import { SchoolClass, SchoolYear, today } from "@/lib/students";
import {
  Group,
  GroupDetail,
  Scheme,
  Plan,
  Subject,
  Person,
  teachers,
  fullName,
  inclusiveEnd,
  dateValue,
  modeNames,
  periodText,
  GroupAvailability,
  groupAvailability,
  GroupMode,
  schemeHeading,
} from "@/lib/groups";
export type ConfigKind =
  | "scheme"
  | "scheme-edit"
  | "group"
  | "group-edit"
  | "plan";
const titles: Record<ConfigKind, string> = {
  scheme: "Guruh sxemasini yaratish",
  "scheme-edit": "Sxemani tahrirlash",
  group: "Guruh yaratish",
  "group-edit": "Guruhni tahrirlash",
  plan: "Butun sinf uchun fan rejasi",
};
export function GroupConfig({
  kind,
  year,
  scheme,
  row,
  classes,
  subjects,
  onSaved,
  onClose,
  initialMode = "INTERNAL_GROUP",
}: {
  initialMode?: GroupMode;
  kind: ConfigKind;
  year: SchoolYear;
  scheme?: Scheme;
  row?: Group;
  classes: SchoolClass[];
  subjects: Subject[];
  onSaved: (newSchemeId?: string) => void;
  onClose: () => void;
}) {
  const action = useAction(),
    edit = kind.endsWith("-edit");
  const [code, setCode] = useState(edit ? (row || scheme)?.code || "" : ""),
    [name, setName] = useState(edit ? (row || scheme)?.name || "" : "");
  const editedNames = useRef({ code: false, name: false });
  const startEdited = useRef(false);
  const [subjectId, setSubjectId] = useState(
    scheme?.subjectId || subjects[0]?.id || "",
  );
  const [mode, setMode] = useState<"INTERNAL_GROUP" | "LEVEL_GROUP">(
    initialMode,
  );
  const [classIds, setClassIds] = useState<string[]>([]),
    [eligible, setEligible] = useState<Person[]>([]),
    [teacherError, setTeacherError] = useState(""),
    [loading, setLoading] = useState(false);
  const [startDate, setStartDate] = useState(
      scheme ? dateValue(scheme.startDate) : dateValue(year.startDate),
    ),
    [endDate, setEndDate] = useState(
      scheme ? inclusiveEnd(scheme.endDate) : dateValue(year.endDate),
    ),
    [availability, setAvailability] = useState<GroupAvailability | null>(null),
    [budgetLoading, setBudgetLoading] = useState(false),
    [budgetError, setBudgetError] = useState(""),
    [capacity, setCapacity] = useState(String(row?.capacity || 20));
  const [teacherId, setTeacherId] = useState("");
  const [defaultsBusy, setDefaultsBusy] = useState(false),
    [defaultsError, setDefaultsError] = useState("");
  useEffect(() => {
    if (kind !== "scheme" || !subjectId) return;
    const c = new AbortController();
    setDefaultsBusy(true);
    setDefaultsError("");
    // Changing the source selection refreshes both real input values.
    setCode("");
    setName("");
    const timer = setTimeout(() => {
      api<{ code: string; name: string; startDate: string }>(
        "/groups/schemes/defaults",
        {
          method: "POST",
          body: JSON.stringify({
            academicYearId: year.id,
            subjectId,
            mode,
            classIds,
          }),
          signal: c.signal,
        },
      )
        .then((v) => {
          if (!c.signal.aborted) {
            setCode(v.code);
            setName(v.name);
            if (!startEdited.current) setStartDate(v.startDate);
          }
        })
        .catch((e) => {
          if (!c.signal.aborted)
            setDefaultsError(
              e instanceof Error ? e.message : "Kod va nom tayyorlanmadi.",
            );
        })
        .finally(() => {
          if (!c.signal.aborted) setDefaultsBusy(false);
        });
    }, 150);
    return () => {
      clearTimeout(timer);
      c.abort();
    };
  }, [kind, year.id, subjectId, mode, classIds]);
  const needsBudget =
    (kind === "group" || kind === "group-edit") &&
    scheme?.mode === "INTERNAL_GROUP";
  useEffect(() => {
    if (!scheme || !(kind === "group" || kind === "group-edit")) return;
    const c = new AbortController();
    setBudgetLoading(true);
    setBudgetError("");
    setAvailability(null);
    groupAvailability(
      scheme,
      row ? dateValue(row.startDate) : startDate,
      row ? inclusiveEnd(row.endDate) : endDate,
      row?.id,
      c.signal,
    )
      .then((v) => {
        if (c.signal.aborted) return;
        setAvailability(v);
        if (kind === "group") {
          if (!editedNames.current.code) setCode(v.defaults.code);
          if (!editedNames.current.name) setName(v.defaults.name);
        }
        if (kind === "group" && needsBudget)
          setCapacity(String(Math.min(500, v.remaining)));
      })
      .catch((e) => {
        if (!c.signal.aborted)
          setBudgetError(e instanceof Error ? e.message : "Sig‘im yuklanmadi.");
      })
      .finally(() => {
        if (!c.signal.aborted) setBudgetLoading(false);
      });
    return () => c.abort();
  }, [needsBudget, scheme, row, startDate, endDate, kind]);
  const visibleTeachers = eligible.filter(
    (p) => !availability?.unavailableTeacherIds.includes(p.id),
  );
  const needsTeacher = kind === "group" || kind === "plan";
  useEffect(() => {
    if (!needsTeacher || !subjectId) return;
    const c = new AbortController();
    setLoading(true);
    setEligible([]);
    setTeacherError("");
    teachers(subjectId, c.signal)
      .then((v) => {
        if (!c.signal.aborted) setEligible(v);
      })
      .catch((e) => {
        if (!c.signal.aborted)
          setTeacherError(
            e instanceof Error ? e.message : "O‘qituvchilar yuklanmadi.",
          );
      })
      .finally(() => {
        if (!c.signal.aborted) setLoading(false);
      });
    return () => c.abort();
  }, [subjectId, needsTeacher]);
  const subjectName =
    subjects.find((s) => s.id === subjectId)?.name ||
    scheme?.subject.name ||
    "Fan";
  const selectedCodes = classes
    .filter((c) => classIds.includes(c.id))
    .map((c) => c.code);
  const nameHint =
    kind === "scheme"
      ? `${subjectName} — ${selectedCodes.join(", ") || (mode === "LEVEL_GROUP" ? "7A, 9A" : "1A")} ${mode === "LEVEL_GROUP" ? "daraja guruhlari" : "sinf guruhlari"}`
      : `${scheme?.subject.name || subjectName} — ${scheme?.mode === "LEVEL_GROUP" ? "boshlang‘ich guruh" : "1-guruh"}`;
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const str = (key: string) => String(f.get(key) || "");
    await action.run(async () => {
      let path = "/groups",
        method = "POST";
      let body: Record<string, unknown> = {};
      if (kind === "scheme" || kind === "scheme-edit") {
        path = "/groups/schemes" + (edit ? "/" + scheme!.id : "");
        body = {
          code: str("code"),
          name: str("name"),
          ...(edit
            ? { version: scheme!.version, active: str("active") === "true" }
            : {
                academicYearId: year.id,
                subjectId,
                mode,
                classIds,
                startDate: str("startDate"),
                endDate: str("endDate"),
              }),
        };
      }
      if (kind === "group" || kind === "group-edit") {
        path = "/groups" + (edit ? "/" + row!.id : "");
        body = {
          code: str("code"),
          name: str("name"),
          level: str("level"),
          capacity: Number(str("capacity")),
          ...(edit
            ? { version: row!.version, active: str("active") === "true" }
            : {
                schemeId: scheme!.id,
                teacherId: str("teacherId"),
                startDate: str("startDate"),
                endDate: str("endDate"),
              }),
        };
      }
      if (kind === "plan") {
        path = "/groups/plans";
        body = {
          classId: str("classId"),
          subjectId,
          teacherId: str("teacherId"),
          startDate: str("startDate"),
          endDate: str("endDate"),
        };
      }
      if (edit) method = "PATCH";
      const result = await api<{ id: string }>(path, {
        method,
        body: JSON.stringify(body),
      });
      onSaved(kind === "scheme" ? result.id : undefined);
    });
  }
  return (
    <Dialog title={titles[kind]} onClose={onClose}>
      <form aria-busy={action.busy} onSubmit={save}>
        {defaultsError && (
          <p className="alert error" role="alert">
            {defaultsError}
          </p>
        )}
        {action.error && (
          <p className="alert error" role="alert">
            {action.error}
          </p>
        )}
        <p className="muted">
          {year.name}
          {scheme ? " · " + schemeHeading(scheme) : ""}
        </p>
        <fieldset className="student-fields" disabled={action.busy}>
          <div className="staff-form-grid">
            {kind !== "plan" && (
              <>
                <label>
                  Kod
                  <input
                    name="code"
                    disabled={defaultsBusy}
                    required
                    maxLength={40}
                    pattern="[A-Za-z0-9]([A-Za-z0-9_]|-)*"
                    value={code}
                    onChange={(e) => {
                      editedNames.current.code = true;
                      setCode(e.target.value);
                    }}
                    placeholder={
                      kind === "scheme"
                        ? mode === "LEVEL_GROUP"
                          ? "RUS_7_9_DARAJA"
                          : "RUS_1A"
                        : scheme?.mode === "LEVEL_GROUP"
                          ? "RUS_A1"
                          : "RUS_1A_1"
                    }
                  />
                </label>
                <label>
                  Nomi
                  <input
                    name="name"
                    disabled={defaultsBusy}
                    required
                    maxLength={100}
                    value={name}
                    onChange={(e) => {
                      editedNames.current.name = true;
                      setName(e.target.value);
                    }}
                    placeholder={nameHint}
                  />
                </label>
              </>
            )}
            {(kind === "scheme" || kind === "plan") && (
              <label>
                Fan
                <select
                  required
                  aria-label="Fan"
                  value={subjectId}
                  onChange={(e) => setSubjectId(e.target.value)}
                >
                  {subjects.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} · {s.code}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {kind === "scheme" && (
              <label>
                O‘qitish tartibi
                <select
                  aria-label="O‘qitish tartibi"
                  disabled
                  value={mode}
                  onChange={(e) => {
                    setMode(e.target.value as typeof mode);
                    setClassIds([]);
                  }}
                >
                  <option value="INTERNAL_GROUP">Sinf ichidagi guruh</option>
                  <option value="LEVEL_GROUP">
                    Daraja guruhi — bir nechta sinf
                  </option>
                </select>
              </label>
            )}
            {kind === "plan" && (
              <label>
                Sinf
                <select required aria-label="Sinf" name="classId">
                  <option value="">Sinfni tanlang</option>
                  {classes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.code}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {(kind === "group" || kind === "group-edit") && (
              <>
                <label>
                  Daraja / izoh (ixtiyoriy)
                  <input
                    name="level"
                    maxLength={100}
                    defaultValue={row?.level || ""}
                  />
                </label>
                <label>
                  Guruh sig‘imi
                  <input
                    required
                    type="number"
                    name="capacity"
                    min={1}
                    max={
                      needsBudget
                        ? Math.max(
                            row?.capacity || 0,
                            Math.min(500, availability?.remaining || 0),
                          )
                        : 500
                    }
                    value={capacity}
                    disabled={
                      budgetLoading ||
                      !!budgetError ||
                      (kind === "group" && needsBudget && availability?.remaining === 0)
                    }
                    onChange={(e) => setCapacity(e.target.value)}
                  />
                </label>
              </>
            )}
            {needsTeacher && (
              <label>
                O‘qituvchi
                <select
                  name="teacherId"
                  aria-label="O‘qituvchi"
                  required
                  value={teacherId}
                  onChange={(e) => setTeacherId(e.target.value)}
                  disabled={loading || !!teacherError || budgetLoading}
                  key={
                    subjectId +
                    String(loading) +
                    (availability?.unavailableTeacherIds.join(",") || "")
                  }
                >
                  <option value="">
                    {loading ? "Yuklanmoqda…" : "O‘qituvchini tanlang"}
                  </option>
                  {visibleTeachers.map((p) => (
                    <option key={p.id} value={p.id}>
                      {fullName(p)} · {p.employeeNo}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {!edit && (
              <>
                <label>
                  Boshlanish sanasi
                  <input
                    required
                    name="startDate"
                    type="date"
                    min={dateValue(scheme?.startDate || year.startDate)}
                    max={
                      scheme
                        ? inclusiveEnd(scheme.endDate)
                        : dateValue(year.endDate)
                    }
                    value={startDate}
                    onChange={(e) => {
                      startEdited.current = true;
                      setStartDate(e.target.value);
                    }}
                  />
                </label>
                <label>
                  Tugash sanasi (shu kun ham kiradi)
                  <input
                    required
                    name="endDate"
                    type="date"
                    min={dateValue(scheme?.startDate || year.startDate)}
                    max={
                      scheme
                        ? inclusiveEnd(scheme.endDate)
                        : dateValue(year.endDate)
                    }
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                  />
                </label>
              </>
            )}
            {edit && (
              <label>
                Holat
                <select
                  name="active"
                  aria-label="Holat"
                  defaultValue={String((row || scheme)?.active)}
                >
                  <option value="true">Faol</option>
                  <option value="false">Arxiv</option>
                </select>
              </label>
            )}
          </div>
          {kind === "scheme" && (
            <section className="student-section">
              <p className="muted" role="status">
                {defaultsBusy
                  ? "Kod va nom tayyorlanmoqda…"
                  : "Kod va nom tanlangan fan hamda sinfdan to‘ldiriladi. Saqlashdan oldin tahrirlashingiz mumkin."}
              </p>
              <h3>
                {mode === "INTERNAL_GROUP"
                  ? "Bitta sinfni tanlang"
                  : "Sxemaga kiradigan sinflarni tanlang"}
              </h3>
              <div className="group-class-options">
                {classes.map((c) => (
                  <label key={c.id}>
                    <input
                      type={mode === "INTERNAL_GROUP" ? "radio" : "checkbox"}
                      name="class-choice"
                      checked={classIds.includes(c.id)}
                      onChange={(e) =>
                        setClassIds(
                          mode === "INTERNAL_GROUP"
                            ? [c.id]
                            : e.target.checked
                              ? [...classIds, c.id]
                              : classIds.filter((id) => id !== c.id),
                        )
                      }
                    />
                    {c.code}
                  </label>
                ))}
              </div>
              <p className="muted">
                Bir sinf va fan uchun bir davrda bitta o‘qitish tartibi amal
                qiladi. Tanlangan sinflar uchun fan rejasi birga yaratiladi.
              </p>
            </section>
          )}
          {kind === "group" && scheme?.mode === "LEVEL_GROUP" && (
            <TeacherReuseNotice
              teacherId={teacherId}
              availability={availability}
            />
          )}
          {needsBudget && (
            <p className="muted" role="status">
              {budgetLoading
                ? "Sinf sig‘imi tekshirilmoqda…"
                : availability
                  ? `Sinfda ${availability.pupils} ta faol o‘quvchi. Boshqa guruhlarda ${availability.reserved} ta joy. Qolgan sig‘im: ${availability.remaining}.`
                  : ""}
            </p>
          )}
          {budgetError && (
            <p className="alert error" role="alert">
              {budgetError}
            </p>
          )}
          {kind === "group" && needsBudget && availability?.remaining === 0 && (
            <p className={availability.pupils === 0 ? "alert" : "alert error"} role={availability.pupils === 0 ? "status" : "alert"}>
              {availability.pupils === 0
                ? "Bu sinfda guruh davri bo‘yicha hisoblanadigan faol o‘quvchi yo‘q. Avval O‘quvchilar bo‘limida o‘quvchilarni shu sinfga biriktiring, keyin guruh yarating. Guruhlar sig‘imi sinfdagi faol o‘quvchilar sonidan hisoblanadi."
                : "Sinfdagi faol o‘quvchilar uchun joylar guruhlarga to‘liq taqsimlangan. Yangi guruh uchun avval mavjud guruh sig‘imini kamaytiring yoki foydalanilmagan guruhni o‘chiring."}
            </p>
          )}
          {teacherError && (
            <p className="alert error" role="alert">
              {teacherError}
            </p>
          )}
          {needsTeacher && !loading && !teacherError && !eligible.length && (
            <p className="alert error">
              Bu fanga biriktirilgan faol o‘qituvchi yo‘q. Avval Xodimlar
              bo‘limidan fanini belgilang.
            </p>
          )}
          {edit && (
            <p className="muted">
              Davr va fan tarixi saqlanadi. Kelgusi fan rejasi yoki a’zoligi bor
              yozuv arxivlanmaydi.
            </p>
          )}
          <div className="form-actions">
            <Button secondary type="button" onClick={onClose}>
              Bekor qilish
            </Button>
            <Button
              disabled={
                loading ||
                defaultsBusy ||
                !!defaultsError ||
                !!teacherError ||
                (needsTeacher && !visibleTeachers.length) ||
                budgetLoading ||
                !!budgetError ||
                (kind === "group" && needsBudget && availability?.remaining === 0) ||
                (kind === "scheme" && !classIds.length)
              }
            >
              {action.busy ? "Saqlanmoqda…" : "Saqlash"}
            </Button>
          </div>
        </fieldset>
      </form>
    </Dialog>
  );
}
export type MembershipAction = {
  kind: "add" | "move" | "end";
  studentIds: string[];
  names: string[];
  sourceId?: string;
  targetId: string;
  date: string;
};
export function GroupAction({
  request,
  plan,
  teacherGroup,
  scheme,
  onSaved,
  onClose,
}: {
  request?: MembershipAction;
  plan?: Plan;
  teacherGroup?: Group;
  scheme?: Scheme;
  onSaved: () => void;
  onClose: () => void;
}) {
  const action = useAction(),
    [reason, setReason] = useState(""),
    [snapshot, setSnapshot] = useState<{
      target: GroupDetail;
      source?: GroupDetail;
    } | null>(null),
    [error, setError] = useState(""),
    [eligible, setEligible] = useState<Person[]>([]),
    [teacherId, setTeacherId] = useState(""),
    [availability, setAvailability] = useState<GroupAvailability | null>(null);
  const title = plan
    ? "Fan rejasini yakunlash"
    : teacherGroup
      ? "O‘qituvchini almashtirish"
      : request?.kind === "move"
        ? "O‘quvchilarni ko‘chirish"
        : request?.kind === "end"
          ? "A’zolikni yakunlash"
          : "O‘quvchilarni biriktirish";
  useEffect(() => {
    const c = new AbortController();
    async function load() {
      if (plan) return;
      const id = teacherGroup?.id || request!.targetId;
      const target = await api<GroupDetail>("/groups/" + id, {
        signal: c.signal,
      });
      const source = request?.sourceId
        ? await api<GroupDetail>("/groups/" + request.sourceId, {
            signal: c.signal,
          })
        : undefined;
      const budget =
        teacherGroup && scheme
          ? await groupAvailability(
              scheme,
              today(),
              inclusiveEnd(target.endDate),
              target.id,
              c.signal,
            )
          : null;
      const current = target.teachers.find(
        (t) =>
          dateValue(t.startDate) <= today() && dateValue(t.endDate) > today(),
      )?.teacher.id;
      const people = teacherGroup
        ? (await teachers(scheme!.subjectId, c.signal)).filter(
            (p) =>
              p.id !== current && !budget?.unavailableTeacherIds.includes(p.id),
          )
        : [];
      if (!c.signal.aborted) {
        setSnapshot({ target, source });
        setEligible(people);
        setAvailability(budget);
      }
    }
    load().catch((e) => {
      if (!c.signal.aborted)
        setError(e instanceof Error ? e.message : "Ma’lumot yuklanmadi.");
    });
    return () => c.abort();
  }, [request, plan, teacherGroup, scheme]);
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    await action.run(async () => {
      let path: string, body: Record<string, unknown>;
      if (plan) {
        path = "/groups/plans/" + plan.id + "/end";
        body = { version: plan.version, date: today(), reason };
      } else if (teacherGroup) {
        path = "/groups/" + teacherGroup.id + "/teacher";
        body = {
          version: snapshot!.target.version,
          date: today(),
          teacherId: String(form.get("teacherId")),
          reason,
        };
      } else {
        path =
          "/groups/" +
          request!.targetId +
          "/members" +
          (request!.kind === "add"
            ? ""
            : request!.kind === "move"
              ? "/move"
              : "/end");
        body = {
          version: snapshot!.target.version,
          date: request!.date,
          studentIds: request!.studentIds,
          reason,
          ...(request!.kind === "move"
            ? {
                fromGroupId: request!.sourceId,
                fromVersion: snapshot!.source!.version,
              }
            : {}),
        };
      }
      await api(path, { method: "POST", body: JSON.stringify(body) });
      onSaved();
    });
  }
  return (
    <Dialog title={title} onClose={onClose}>
      <form onSubmit={save} aria-busy={action.busy}>
        {(error || action.error) && (
          <p className="alert error" role="alert">
            {error || action.error}
          </p>
        )}
        {!plan && !snapshot && !error && <p>Yuklanmoqda…</p>}
        <fieldset
          className="student-fields"
          disabled={action.busy || !!error || (!plan && !snapshot)}
        >
          {plan ? (
            <>
              <p>
                <strong>
                  {plan.schoolClass.code} · {plan.subject.name}
                </strong>
              </p>
              <p className="muted">
                {periodText(plan.startDate, plan.endDate)}
              </p>
              <p>
                Reja bugundan yakunlanadi. Unga tegishli guruh a’zoliklari ham
                yakunlanadi. Tarix o‘chmaydi.
              </p>
            </>
          ) : teacherGroup ? (
            <>
              <p>
                <strong>
                  {snapshot?.target.code} · {snapshot?.target.name}
                </strong>
              </p>
              <p>
                Oldingi o‘qituvchi davri bugundan yakunlanadi. Yangi o‘qituvchi
                guruh davri oxirigacha biriktiriladi.
              </p>
              <label>
                Yangi o‘qituvchi
                <select
                  name="teacherId"
                  aria-label="Yangi o‘qituvchi"
                  required
                  value={teacherId}
                  onChange={(e) => setTeacherId(e.target.value)}
                >
                  <option value="">Tanlang</option>
                  {eligible.map((p) => (
                    <option key={p.id} value={p.id}>
                      {fullName(p)}
                    </option>
                  ))}
                </select>
              </label>
              {scheme?.mode === "LEVEL_GROUP" && (
                <TeacherReuseNotice
                  teacherId={teacherId}
                  availability={availability}
                />
              )}
            </>
          ) : (
            <>
              <p>
                <strong>{request!.names.length} ta o‘quvchi</strong> · Amal
                sanasi: {request!.date}
              </p>
              <p>
                {snapshot?.source && `${snapshot.source.code} → `}
                {snapshot?.target.code}
              </p>
              <div className="group-selection-summary">
                {request!.names.map((name, i) => (
                  <p key={request!.studentIds[i]}>{name}</p>
                ))}
              </div>
              <p className="muted">
                {request!.kind === "add"
                  ? "A’zolik sinf, fan rejasi va guruhning tugash sanalarigacha amal qiladi."
                  : request!.kind === "move"
                    ? "Eski a’zolik yakunlanadi va yangi guruhga birga ko‘chiriladi."
                    : "Tanlangan o‘quvchilarning shu guruhdagi a’zoligi bugundan yakunlanadi."}{" "}
                Asosiy sinf va ichki raqam saqlanadi.
              </p>
            </>
          )}
          <Reason value={reason} onChange={setReason} />
          <div className="form-actions">
            <Button secondary type="button" onClick={onClose}>
              Bekor qilish
            </Button>
            <Button>{action.busy ? "Saqlanmoqda…" : "Tasdiqlash"}</Button>
          </div>
        </fieldset>
      </form>
    </Dialog>
  );
}
export function GroupHistory({
  id,
  onClose,
}: {
  id: string;
  onClose: () => void;
}) {
  const [data, setData] = useState<GroupDetail | null>(null),
    [history, setHistory] = useState<
      | import("@/lib/groups").OffsetPage<import("@/lib/groups").HistoryRow>
      | null
    >(null),
    [page, setPage] = useState(1),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(true);
  useEffect(() => {
    const c = new AbortController();
    setBusy(true);
    setError("");
    setHistory(null);
    Promise.all([
      api<GroupDetail>("/groups/" + id, { signal: c.signal }),
      api<typeof history>("/groups/" + id + "/history?page=" + page, {
        signal: c.signal,
      }),
    ])
      .then(([detail, rows]) => {
        if (!c.signal.aborted) {
          setData(detail);
          setHistory(rows);
        }
      })
      .catch((e) => {
        if (!c.signal.aborted)
          setError(e instanceof Error ? e.message : "Yuklanmadi.");
      })
      .finally(() => {
        if (!c.signal.aborted) setBusy(false);
      });
    return () => c.abort();
  }, [id, page]);
  return (
    <Dialog title="Guruh va a’zolik tarixi" onClose={onClose}>
      {error && (
        <p className="alert error" role="alert">
          {error}
        </p>
      )}
      {busy && <p>Yuklanmoqda…</p>}
      {data && (
        <>
          <h3>
            {data.code} · {data.name}
          </h3>
          <p className="muted">
            {data.members} ta joriy a’zolik / {data.capacity} o‘rin ·{" "}
            {periodText(data.startDate, data.endDate)}
          </p>
          <h3>O‘qituvchilar tarixi</h3>
          <div className="group-teacher-history">
            {data.teachers.map((t) => (
              <p key={t.id}>
                <strong>{fullName(t.teacher)}</strong>
                <br />
                <span className="muted">
                  {periodText(t.startDate, t.endDate)}
                </span>
              </p>
            ))}
          </div>
        </>
      )}
      {history && (
        <>
          <h3>O‘quvchilar tarixi</h3>
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Ichki raqam</th>
                  <th>O‘quvchi</th>
                  <th>Sinf</th>
                  <th>A’zolik davri</th>
                </tr>
              </thead>
              <tbody>
                {history.items.map((r) => (
                  <tr key={r.id}>
                    <td>{r.student.studentNo}</td>
                    <td>{fullName(r.student)}</td>
                    <td>{r.plan.schoolClass.code}</td>
                    <td>{periodText(r.startDate, r.endDate)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="pagination">
            <span>
              {history.total} ta · {page}-sahifa
            </span>
            <div>
              <Button
                secondary
                disabled={busy || page === 1}
                onClick={() => setPage((v) => v - 1)}
              >
                Oldingi
              </Button>
              <Button
                secondary
                disabled={busy || !history.hasNext}
                onClick={() => setPage((v) => v + 1)}
              >
                Keyingi
              </Button>
            </div>
          </div>
        </>
      )}
    </Dialog>
  );
}

export function DeleteGroup({
  group,
  onSaved,
  onClose,
}: {
  group: Group;
  onSaved: () => void;
  onClose: () => void;
}) {
  const action = useAction(),
    [reason, setReason] = useState(""),
    [detail, setDetail] = useState<GroupDetail | null>(null),
    [loadingError, setLoadingError] = useState("");
  useEffect(() => {
    const c = new AbortController();
    api<GroupDetail>("/groups/" + group.id, { signal: c.signal })
      .then((v) => {
        if (!c.signal.aborted) setDetail(v);
      })
      .catch((e) => {
        if (!c.signal.aborted)
          setLoadingError(
            e instanceof Error ? e.message : "Guruh holati yuklanmadi.",
          );
      });
    return () => c.abort();
  }, [group.id]);
  return (
    <Dialog title="Guruhni o‘chirish" onClose={onClose}>
      <form
        aria-busy={action.busy}
        onSubmit={(e) => {
          e.preventDefault();
          void action.run(async () => {
            await api("/groups/" + group.id + "/delete", {
              method: "POST",
              body: JSON.stringify({ version: group.version, reason }),
            });
            onSaved();
          });
        }}
      >
        <p>
          <strong>
            {group.code} · {group.name}
          </strong>
        </p>
        <p className="muted">
          Guruh bo‘sh bo‘lsa, sabab yozib o‘chirishingiz mumkin. Guruh
          ro‘yxatdan olinadi va sig‘imi bo‘shaydi; oldingi o‘quvchi, o‘qituvchi
          hamda o‘zgarishlar tarixi saqlanadi.
        </p>
        {!detail && !loadingError && (
          <p role="status">Guruh holati tekshirilmoqda…</p>
        )}
        {loadingError && (
          <p role="alert" className="alert error">
            {loadingError}
          </p>
        )}
        {!!detail?.blockingMembers && (
          <p role="alert" className="alert error">
            Guruhda {detail.blockingMembers} ta amaldagi yoki kelgusi a’zolik
            bor. Avval o‘quvchilarni taqsimlash jadvalida boshqa guruhga
            ko‘chiring yoki a’zoliklarini yakunlang. Keyin guruhni
            o‘chirishingiz mumkin.
          </p>
        )}
        {action.error && (
          <p className="alert error" role="alert">
            {action.error}
          </p>
        )}
        <fieldset className="student-fields" disabled={action.busy}>
          <Reason value={reason} onChange={setReason} />
          <div className="form-actions">
            <Button secondary type="button" onClick={onClose}>
              Bekor qilish
            </Button>
            <Button disabled={!detail || !!detail.blockingMembers}>
              {action.busy ? "O‘chirilmoqda…" : "O‘chirishni tasdiqlash"}
            </Button>
          </div>
        </fieldset>
      </form>
    </Dialog>
  );
}

function TeacherReuseNotice({
  teacherId,
  availability,
}: {
  teacherId: string;
  availability: GroupAvailability | null;
}) {
  const count =
    availability?.teacherUsage.find((t) => t.teacherId === teacherId)?.groups ||
    0;
  return count ? (
    <p className="group-teacher-notice" role="status">
      Bu o‘qituvchi tanlangan davrda shu sxemaning {count} ta guruhiga
      biriktirilgan. Yana bir daraja guruhiga biriktirish mumkin.
    </p>
  ) : null;
}
