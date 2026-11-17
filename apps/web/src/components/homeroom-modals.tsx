"use client";
import { FormEvent, ReactNode, useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import { teacherDate, teacherPost } from "@/lib/teacher";
import {
  HomeroomData,
  HomeParent,
  HomeTask,
  homeNumber as n,
  statusName,
} from "@/lib/homeroom";
import { DisciplineMeta, disciplineStatus } from "@/lib/discipline";
import type { Preview, Write } from "@/lib/bulletin";
import { DisciplineDialog, DisciplineGiveDialog } from "./discipline-dialogs";
import { HomeTabs, HomeBadge, HomeTable, Empty } from "./homeroom-workspace";
import p from "./teacher-pages.module.css";
import h from "./homeroom.module.css";
export type HomeModal =
  | { kind: "student"; studentId: string }
  | { kind: "phone"; parent: HomeParent }
  | { kind: "excuse"; studentId?: string }
  | { kind: "message"; studentId?: string; category?: string }
  | { kind: "task"; task: HomeTask }
  | {
      kind: "note";
      studentId: string;
      entryKind: "NOTE" | "PLAN" | "APPEAL";
      sourceId?: string;
    }
  | { kind: "give"; pointKind: string; studentId?: string };
type Props = {
  modal: HomeModal;
  data: HomeroomData;
  close: () => void;
  saved: (message?: string) => void;
  open: (m: HomeModal) => void;
};
function Frame({
  title,
  subtitle,
  close,
  children,
}: {
  title: string;
  subtitle?: string;
  close: () => void;
  children: ReactNode;
}) {
  return (
    <DisciplineDialog
      title={title}
      subtitle={subtitle}
      close={close}
      className={p.page + " " + h.dialog}
    >
      {children}
    </DisciplineDialog>
  );
}
function ActionForm({
  submit,
  close,
  children,
  button = "Saqlash",
}: {
  submit: () => Promise<void>;
  close: () => void;
  children: ReactNode;
  button?: string;
}) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    lock = useRef(false);
  async function go(e: FormEvent) {
    e.preventDefault();
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      await submit();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Saqlanmadi.");
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return (
    <form aria-busy={busy} onSubmit={go}>
      {error && (
        <p role="alert" className={p.error}>
          {error}
        </p>
      )}
      <fieldset disabled={busy}>
        {children}
        <div className={p.footer}>
          <button type="button" className={p.button} onClick={close}>
            Bekor qilish
          </button>
          <button className={p.button + " " + p.primary}>
            {busy ? "Saqlanmoqda…" : button}
          </button>
        </div>
      </fieldset>
    </form>
  );
}
export function HomeModals(props: Props) {
  const { modal } = props;
  if (modal.kind === "student")
    return <StudentModal {...props} studentId={modal.studentId} />;
  if (modal.kind === "phone")
    return <PhoneModal {...props} parent={modal.parent} />;
  if (modal.kind === "excuse")
    return <ExcuseModal {...props} initialStudent={modal.studentId} />;
  if (modal.kind === "message")
    return (
      <MessageModal
        {...props}
        initialStudent={modal.studentId}
        initialCategory={modal.category}
      />
    );
  if (modal.kind === "task") return <TaskModal {...props} task={modal.task} />;
  if (modal.kind === "note")
    return (
      <NoteModal
        {...props}
        studentId={modal.studentId}
        entryKind={modal.entryKind}
        sourceId={modal.sourceId}
      />
    );
  return (
    <GiveModal
      {...props}
      pointKind={modal.pointKind}
      studentId={modal.studentId}
    />
  );
}
function PhoneModal({
  parent,
  close,
}: {
  parent: HomeParent;
  close: () => void;
}) {
  const [reason, setReason] = useState(""),
    [revealed, setRevealed] = useState<{
      phone: string;
      expiresAt: string;
    } | null>(null);
  useEffect(() => {
    if (!revealed) return;
    const timer = setTimeout(
      () => setRevealed(null),
      Math.max(0, Date.parse(revealed.expiresAt) - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [revealed]);
  return (
    <Frame title="Telefonni ko‘rsatish" subtitle={parent.name} close={close}>
      {revealed ? (
        <>
          <p className={h.success}>{revealed.phone}</p>
          <p className={p.readonly}>
            Raqam faqat shu oynada vaqtincha ko‘rinadi. Ko‘rish sababi auditga
            yozildi.
          </p>
          <div className={p.footer}>
            <button className={p.button} onClick={close}>
              Yopish
            </button>
          </div>
        </>
      ) : (
        <ActionForm
          close={close}
          button="Ko‘rsatish"
          submit={async () =>
            setRevealed(
              await api(
                "/security-studio/reveal/" + parent.id,
                teacherPost({ reason }),
              ),
            )
          }
        >
          <p className={p.notice}>
            Faqat siz rahbarlik qilayotgan sinfning bog‘langan ota-onasi. Sabab
            auditga yoziladi.
          </p>
          <label className={p.field}>
            Ko‘rish sababi *
            <textarea
              required
              minLength={5}
              maxLength={300}
              rows={3}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Masalan: o‘quvchining davomati yuzasidan bog‘lanish"
            />
          </label>
        </ActionForm>
      )}
    </Frame>
  );
}
function NoteModal({
  data,
  studentId,
  entryKind,
  sourceId,
  close,
  saved,
}: {
  data: HomeroomData;
  studentId: string;
  entryKind: string;
  sourceId?: string;
  close: () => void;
  saved: (m?: string) => void;
}) {
  const [text, setText] = useState(""),
    key = useRef(crypto.randomUUID());
  return (
    <Frame
      title={
        entryKind === "PLAN"
          ? "Yordam rejasini yozish"
          : entryKind === "APPEAL"
            ? "E’tirozga izoh qo‘shish"
            : "Shaxsiy izoh qo‘shish"
      }
      subtitle={data.students.find((s) => s.id === studentId)?.name}
      close={close}
    >
      <ActionForm
        close={close}
        submit={async () => {
          await api(
            "/homeroom/entries",
            teacherPost({
              classId: data.class.id,
              studentId,
              kind: entryKind,
              sourceId,
              requestKey: key.current,
              text,
            }),
          );
          saved();
        }}
      >
        <label className={p.field}>
          {entryKind === "PLAN" ? "Reja va keyingi tekshiruv" : "Izoh"} *
          <textarea
            rows={4}
            required
            minLength={3}
            maxLength={2000}
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
        </label>
        <p className={p.notice}>
          {entryKind === "APPEAL"
            ? "Bu izoh e’tirozga qo‘shiladi. Yakuniy qarorni zavuch qabul qiladi."
            : "Izoh shifrlanadi va shu kabinetda faqat sizga ko‘rinadi."}
        </p>
      </ActionForm>
    </Frame>
  );
}
function TaskModal({
  data,
  task,
  close,
  saved,
}: {
  data: HomeroomData;
  task: HomeTask;
  close: () => void;
  saved: (m?: string) => void;
}) {
  const latest = data.notes.find(
    (e) =>
      e.sourceId === task.id &&
      (e.kind === "TASK_STEP" || e.kind === "TASK_DONE"),
  );
  const [text, setText] = useState(latest?.text || ""),
    [steps, setSteps] = useState(latest?.steps || []),
    [meeting, setMeeting] = useState(
      latest?.meetingAt
        ? new Date(Date.parse(latest.meetingAt) + 5 * 3600000)
            .toISOString()
            .slice(0, 16)
        : "",
    ),
    [participants, setParticipants] = useState(latest?.participants || ""),
    [notify, setNotify] = useState(true),
    [finish, setFinish] = useState(false),
    key = useRef(crypto.randomUUID());
  const required =
    task.threshold >= 10
      ? ["notified", "conversation", "meeting"]
      : ["notified", "conversation"];
  const director = data.discipline?.config.actions.find(
    (s) => task.key === "ACTION:" + s.key,
  )?.director;
  return (
    <Frame
      title="Chorani bajarildi deb belgilash"
      subtitle={
        data.students.find((s) => s.id === task.studentId)?.name +
        " · " +
        task.title
      }
      close={close}
    >
      {director ? (
        <p className={p.notice}>
          Bu chora direktor vakolatini talab qiladi. Sinf rahbari uni yopa
          olmaydi.
        </p>
      ) : (
        <ActionForm
          close={close}
          button={finish ? "Yopish" : "Qadamlarni saqlash"}
          submit={async () => {
            await api(
              "/homeroom/entries",
              teacherPost({
                classId: data.class.id,
                studentId: task.studentId,
                sourceId: task.id,
                kind: finish ? "TASK_DONE" : "TASK_STEP",
                version: task.version,
                requestKey: key.current,
                text,
                steps,
                meetingAt: meeting
                  ? new Date(meeting + ":00+05:00").toISOString()
                  : undefined,
                participants,
                notifyDeputy: finish && notify,
              }),
            );
            saved(
              finish
                ? "Chora bajarildi va tarixga saqlandi."
                : "Vazifa qadamlari saqlandi.",
            );
          }}
        >
          <div className={h.checks}>
            {required.map((s, i) => (
              <label key={s}>
                <input
                  type="checkbox"
                  checked={steps.includes(s)}
                  onChange={(e) =>
                    setSteps(
                      e.target.checked
                        ? [...steps, s]
                        : steps.filter((x) => x !== s),
                    )
                  }
                />
                {
                  [
                    "Ota-onaga ogohlantirish yetkazildi",
                    "Sinf rahbari suhbati o‘tkazildi",
                    "Ota-ona maktabga chaqirildi",
                  ][i]
                }
              </label>
            ))}
          </div>
          <div className={p.formGrid}>
            <label className={p.field}>
              Uchrashuv sanasi {finish && task.threshold >= 10 ? "*" : ""}
              <input
                type="datetime-local"
                required={finish && task.threshold >= 10}
                value={meeting}
                onChange={(e) => setMeeting(e.target.value)}
              />
            </label>
            <label className={p.field}>
              Kim qatnashdi {finish && task.threshold >= 10 ? "*" : ""}
              <input
                required={finish && task.threshold >= 10}
                maxLength={200}
                value={participants}
                onChange={(e) => setParticipants(e.target.value)}
                placeholder="Ota va o‘quvchi"
              />
            </label>
            <label className={p.field + " " + p.full}>
              Natija izohi *
              <textarea
                required
                minLength={3}
                maxLength={2000}
                rows={3}
                value={text}
                onChange={(e) => setText(e.target.value)}
              />
            </label>
          </div>
          <div className={h.checks}>
            <label>
              <input
                type="checkbox"
                checked={finish}
                onChange={(e) => setFinish(e.target.checked)}
              />
              Barcha qadamlar bajarildi, vazifani yopish
            </label>
            <label>
              <input
                type="checkbox"
                checked={notify}
                disabled={!finish}
                onChange={(e) => setNotify(e.target.checked)}
              />
              Zavuchga natija haqida kabinet xabari yuborilsin
            </label>
          </div>
          <p className={p.notice}>
            Yopilgan vazifa tarixda qoladi. Natija izohi shifrlanadi. Zavuch
            xabarida chora bajarilgani ko‘rsatiladi.
          </p>
        </ActionForm>
      )}
    </Frame>
  );
}
function ExcuseModal({
  data,
  initialStudent,
  close,
  saved,
}: {
  data: HomeroomData;
  initialStudent?: string;
  close: () => void;
  saved: (m?: string) => void;
}) {
  const [studentId, setStudent] = useState(
      initialStudent || data.students[0]?.id || "",
    ),
    [from, setFrom] = useState(data.date),
    [to, setTo] = useState(data.date),
    [reason, setReason] = useState("ILLNESS"),
    [note, setNote] = useState(""),
    [file, setFile] = useState<File | null>(null),
    [created, setCreated] = useState(""),
    [uploaded, setUploaded] = useState(false),
    key = useRef(crypto.randomUUID());
  return (
    <Frame
      title="Sababli deb belgilash"
      subtitle={
        data.class.code +
        " · " +
        data.students.find((s) => s.id === studentId)?.name
      }
      close={close}
    >
      <ActionForm
        close={close}
        button={created ? "Davom ettirish" : "Belgilash"}
        submit={async () => {
          const body = {
            studentId,
            date: from,
            endDate: to,
            reason,
            note,
            ordinals: [],
            notifyParents: true,
          };
          let id = created;
          if (!id) {
            await api("/student-excuses/preview", teacherPost(body));
            const row = await api<{ id: string }>(
              "/student-excuses/create",
              teacherPost({ ...body, requestKey: key.current }),
            );
            id = row.id;
            setCreated(id);
          }
          if (file && !uploaded) {
            const form = new FormData();
            form.append("file", file);
            await api("/student-excuses/" + id + "/document", {
              method: "POST",
              body: form,
            });
            setUploaded(true);
          }
          const detail = await api<{
            version: number;
            startDate: string;
            endDate: string;
          }>("/student-excuses/" + id);
          const days =
            Math.round(
              (Date.parse(detail.endDate) - Date.parse(detail.startDate)) /
                86400000,
            ) + 1;
          if (days <= 3) {
            await api(
              "/student-excuses/" + id + "/approve",
              teacherPost({
                version: detail.version,
                reason:
                  note ||
                  "Sinf rahbari ota-ona taqdim etgan sababni tekshirdi.",
              }),
            );
            saved(
              "Sababli yo‘qlik tasdiqlandi. Davomat va takliflar yangilandi.",
            );
          } else
            saved(
              "Ariza saqlandi. Uch kundan uzun davrni zavuch yoki direktor tasdiqlaydi.",
            );
        }}
      >
        <fieldset disabled={!!created}>
          <label className={p.field}>
            O‘quvchi *
            <select
              required
              value={studentId}
              onChange={(e) => setStudent(e.target.value)}
            >
              {data.students.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
          <div className={p.formGrid}>
            <label className={p.field}>
              Dan *
              <input
                type="date"
                required
                value={from}
                onChange={(e) => {
                  setFrom(e.target.value);
                  if (to < e.target.value) setTo(e.target.value);
                }}
              />
            </label>
            <label className={p.field}>
              Gacha *
              <input
                type="date"
                required
                min={from}
                value={to}
                onChange={(e) => setTo(e.target.value)}
              />
            </label>
          </div>
          <p>Sabab *</p>
          <div className={p.pillButtons}>
            {[
              ["ILLNESS", "Kasallik"],
              ["FAMILY", "Oilaviy sabab"],
              ["COMPETITION", "Musobaqa yoki tadbir"],
              ["MEDICAL", "Tibbiy ko‘rik"],
              ["OTHER", "Boshqa"],
            ].map(([id, label]) => (
              <button
                key={id}
                type="button"
                className={p.button}
                aria-pressed={reason === id}
                onClick={() => setReason(id)}
              >
                {label}
              </button>
            ))}
          </div>

          <label className={p.field}>
            Izoh
            <textarea
              maxLength={300}
              rows={2}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Ota-ona aytgan sabab…"
            />
          </label>
        </fieldset>
        <label className={p.field}>
          Hujjat (ixtiyoriy, PDF/JPG/PNG, 2 MB)
          <input
            type="file"
            accept="application/pdf,image/jpeg,image/png"
            onChange={(e) => setFile(e.target.files?.[0] || null)}
          />
        </label>
        <p className={p.notice}>
          Sababsiz davomat sababli holatga o‘tadi. O‘zgarish jurnalga yoziladi.
          Oldin tasdiqlangan intizom yozuvini vakolatli xodim alohida ko‘rib
          chiqadi.
        </p>
        {created && (
          <p className={p.notice}>
            Ariza saqlandi. Qolgan bosqichni davom ettirishingiz mumkin.
          </p>
        )}
      </ActionForm>
    </Frame>
  );
}
function MessageModal({
  data,
  initialStudent,
  initialCategory,
  close,
  saved,
}: {
  data: HomeroomData;
  initialStudent?: string;
  initialCategory?: string;
  close: () => void;
  saved: (m?: string) => void;
}) {
  const [group, setGroup] = useState(initialStudent ? "student" : "all"),
    [category, setCategory] = useState(initialCategory || "GENERAL"),
    [body, setBody] = useState(""),
    [sms, setSms] = useState(data.smsReady),
    [preview, setPreview] = useState<Preview | null>(null),
    [draft, setDraft] = useState<Write | null>(null),
    [persisted, setPersisted] = useState<{
      id: string;
      version: number;
    } | null>(null),
    [publish, setPublish] = useState(true),
    key = useRef(crypto.randomUUID()),
    decisionKey = useRef(crypto.randomUUID());
  const subset = data.parents.filter((g) =>
      group === "student"
        ? g.studentId === initialStudent
        : group === "absent"
          ? data.lessons.some((l) =>
              l.rows.some(
                (r) => r.studentId === g.studentId && r.status === "ABSENT",
              ),
            )
          : group === "risk"
            ? data.students.some(
                (s) =>
                  s.id === g.studentId &&
                  ((s.average != null && s.average < 65) ||
                    (s.attendance != null && s.attendance < 90)),
              )
            : group === "inactive"
              ? !g.active || g.blocked
              : true,
    ),
    count = new Set(subset.map((g) => g.id)).size;
  const changed = () => {
    setPreview(null);
    setDraft(null);
  };
  return (
    <Frame
      title="Sinfga xabar"
      subtitle={data.class.code + " ota-onalari · bir tomonlama"}
      close={close}
    >
      <ActionForm
        close={close}
        button={
          !preview
            ? "Oldindan ko‘rish"
            : publish
              ? "Yuborish"
              : "Qoralamani saqlash"
        }
        submit={async () => {
          if (!preview) {
            if (!count) throw Error("Bu tanlovda bog‘langan ota-ona yo‘q.");
            const w: Write = {
              key: key.current,
              kind: "MESSAGE",
              category,
              title: body.trim().slice(0, 100),
              body,
              selector: {
                profileKind: "GUARDIAN",
                classIds: [data.class.id],
                groupIds: [],
                ids:
                  group === "all" ? [] : [...new Set(subset.map((g) => g.id))],
              },
              sms,
              telegram: false,
              publishAt: new Date().toISOString(),
              pinned: false,
              banner: false,
              requireAck: false,
              version: 0,
            };
            setPreview(await api<Preview>("/bulletin/preview", teacherPost(w)));
            setDraft(w);
            return;
          }
          let row = persisted;
          if (!row) {
            row = await api<{ id: string; version: number }>(
              "/bulletin/posts",
              teacherPost({ ...draft, fingerprint: preview.fingerprint }),
            );
            setPersisted(row);
          }
          if (publish) {
            const ready = await api<Preview>(
              "/bulletin/posts/" + row.id + "/ready",
              teacherPost({}),
            );
            const result = await api<{ state?: string }>(
              "/bulletin/posts/" + row.id + "/submit",
              teacherPost({
                key: decisionKey.current,
                version: row.version,
                reason:
                  "Sinf rahbari ko‘rib chiqqan sinf auditoriyasiga yuborish.",
                fingerprint: ready.fingerprint,
              }),
            );
            saved(
              result.state === "PENDING"
                ? "Xabar tasdiqlash uchun yuborildi."
                : "Xabar yuborish navbatiga qo‘yildi. Yetkazish holati Xabarlar tabida ko‘rinadi.",
            );
          } else
            saved(
              "Qoralama saqlandi. Axborotnoma · Xabarlar bo‘limida davom ettirish mumkin.",
            );
        }}
      >
        <fieldset disabled={!!persisted}>
          <p>Kimga *</p>
          <div className={p.pillButtons}>
            {[
              ...(initialStudent
                ? [
                    [
                      "student",
                      data.students.find((s) => s.id === initialStudent)
                        ?.name || "O‘quvchi",
                    ],
                  ]
                : []),
              ["all", "Hammasi"],
              ["absent", "Faqat kelmaganlar"],
              ["risk", "Xavf guruhi"],
              ["inactive", "Kabinetga kirmaganlar"],
            ].map(([id, label]) => (
              <button
                key={id}
                type="button"
                className={p.button}
                aria-pressed={group === id}
                onClick={() => {
                  setGroup(id);
                  changed();
                }}
              >
                {label}
              </button>
            ))}
          </div>
          <p>Toifa</p>
          <div className={p.pillButtons}>
            {[
              ["ATTENDANCE", "Davomat"],
              ["GRADES", "Baho"],
              ["DISCIPLINE", "Intizom"],
              ["GENERAL", "Umumiy"],
            ].map(([id, label]) => (
              <button
                type="button"
                key={id}
                className={p.button}
                aria-pressed={category === id}
                onClick={() => {
                  setCategory(id);
                  changed();
                }}
              >
                {label}
              </button>
            ))}
            <button className={p.button} type="button" disabled>
              🔒 Moliya
            </button>
          </div>
          <p>Kanal</p>
          <div className={h.messageChecks}>
            <label>
              <input type="checkbox" checked readOnly />
              Kabinet<small>doim</small>
            </label>
            <label>
              <input
                type="checkbox"
                checked={sms}
                disabled={!data.smsReady}
                onChange={(e) => {
                  setSms(e.target.checked);
                  changed();
                }}
              />
              SMS<small>{data.smsReady ? "zaxira" : "ulanmagan"}</small>
            </label>
            <label className={h.disabled}>
              <input type="checkbox" disabled />
              Telegram<small>bot ulanmagan</small>
            </label>
          </div>
          <label className={p.field}>
            Matn *
            <textarea
              required
              maxLength={4000}
              rows={4}
              value={body}
              onChange={(e) => {
                setBody(e.target.value);
                changed();
              }}
              placeholder={data.class.code + " ota-onalariga xabar…"}
            />
          </label>
          <p className={p.readonly}>
            {body.length} belgi · {count} ta ota-ona · faqat {data.class.code}
          </p>
        </fieldset>
        {preview && (
          <>
            <p className={p.notice}>
              Xulosa: {preview.summary.recipients} ta ota-ona. Kabinet:{" "}
              {preview.summary.platform}. SMS: {preview.summary.sms}.
              Telefonsiz: {preview.summary.missingPhone}.{" "}
              {preview.summary.requiresApproval
                ? "Tasdiqlash talab qilinadi."
                : ""}
            </p>
            <div className={h.checks}>
              <label>
                <input
                  type="checkbox"
                  checked={publish}
                  onChange={(e) => setPublish(e.target.checked)}
                />
                Hozir yuborish (o‘chirilsa qoralama)
              </label>
            </div>
          </>
        )}
        <p className={p.notice}>
          Ota-ona javob yoza olmaydi. Moliya toifasi sinf rahbariga yopiq.
        </p>
      </ActionForm>
    </Frame>
  );
}
function GiveModal({
  data,
  pointKind,
  studentId,
  close,
  saved,
}: {
  data: HomeroomData;
  pointKind: string;
  studentId?: string;
  close: () => void;
  saved: (m?: string) => void;
}) {
  const [meta, setMeta] = useState<DisciplineMeta | null>(null),
    [error, setError] = useState("");
  useEffect(() => {
    const c = new AbortController();
    api<DisciplineMeta>(
      "/discipline/meta?" +
        new URLSearchParams({
          classId: data.class.id,
          ...(data.termId ? { termId: data.termId } : {}),
        }),
      { signal: c.signal },
    )
      .then((m) => {
        if (!c.signal.aborted)
          setMeta({
            ...m,
            classes: m.classes.filter((cl) => cl.id === data.class.id),
            pupils: m.pupils.filter((s) =>
              data.students.some((p) => p.id === s.id),
            ),
          });
      })
      .catch((e) => {
        if (!c.signal.aborted) setError(e.message);
      });
    return () => c.abort();
  }, [data.class.id, data.termId, data.students]);
  return meta ? (
    <DisciplineGiveDialog
      kind={pointKind}
      meta={meta}
      initialClass={data.class.id}
      initialStudent={studentId}
      compact
      close={close}
      saved={() =>
        saved("Yozuv saqlandi. Tasdiqlash holati sinf yozuvlarida ko‘rinadi.")
      }
    />
  ) : (
    <Frame title="Intizom yozuvi" close={close}>
      <p className={error ? p.error : p.empty}>
        {error || "Mezonlar yuklanmoqda…"}
      </p>
    </Frame>
  );
}
function StudentModal({
  data,
  studentId,
  close,
  open,
}: {
  data: HomeroomData;
  studentId: string;
  close: () => void;
  open: (m: HomeModal) => void;
}) {
  const [tab, setTab] = useState("main"),
    s = data.students.find((p) => p.id === studentId);
  if (!s)
    return (
      <Frame title="O‘quvchi topilmadi" close={close}>
        <Empty />
      </Frame>
    );
  const noteButton = (
    <button
      className={p.button}
      onClick={() => open({ kind: "note", studentId, entryKind: "NOTE" })}
    >
      + Izoh qo‘shish
    </button>
  );
  const parents = (
    <>
      {s.parents.map((g) => (
        <section key={g.id}>
          <div className={p.kv}>
            <span>{g.relationship}</span>
            <strong>{g.name}</strong>
          </div>
          <div className={p.kv}>
            <span>Telefon</span>
            <span>
              {g.phone}{" "}
              <button
                className={p.button + " " + h.small}
                onClick={() => open({ kind: "phone", parent: g })}
              >
                Ko‘rsatish
              </button>
            </span>
          </div>
          <div className={p.kv}>
            <span>Kabinet</span>
            <HomeBadge tone={g.active && !g.blocked ? "green" : "amber"}>
              {g.blocked ? "Bloklangan" : g.active ? "Kirgan" : "Kirmagan"}
            </HomeBadge>
          </div>
        </section>
      ))}
      {!s.parents.length && <Empty>Ota-ona bog‘lanmagan.</Empty>}
    </>
  );
  const grades = (
    <div className={h.subjectBars}>
      {data.subjects.map((f) => (
        <div key={f.id}>
          <span>{f.name}</span>
          <span className={h.track}>
            <i
              style={{
                width: (s.grades[f.id] || 0) + "%",
                background:
                  s.grades[f.id] != null && s.grades[f.id]! < 65
                    ? "#e67360"
                    : "#334f96",
              }}
            />
          </span>
          <span>{n(s.grades[f.id], "%")}</span>
        </div>
      ))}
    </div>
  );
  const notes = (
    <>
      {data.notes
        .filter(
          (e) => e.studentId === studentId && ["NOTE", "PLAN"].includes(e.kind),
        )
        .map((e) => (
          <div key={e.id} className={h.note}>
            {e.text}
            <small>
              {e.kind === "PLAN" ? "Reja" : "Sizning izohingiz"} ·{" "}
              {teacherDate(e.createdAt)}
            </small>
          </div>
        ))}
      {!data.notes.some(
        (e) => e.studentId === studentId && ["NOTE", "PLAN"].includes(e.kind),
      ) && <Empty>Hali izoh yozilmagan.</Empty>}
    </>
  );
  return (
    <Frame
      title={s.name}
      subtitle={data.class.code + " · " + s.studentNo}
      close={close}
    >
      <HomeTabs
        options={[
          ["main", "Umumiy"],
          ["grades", "Baholar"],
          ["attendance", "Davomat"],
          ["discipline", "Intizom"],
          ["parents", "Ota-ona"],
          ["notes", "Izohlar"],
        ]}
        value={tab}
        change={setTab}
      />
      {tab === "main" ? (
        <>
          <div className={p.metrics}>
            <div className={p.metric}>
              <small>O‘rtacha ball</small>
              <strong
                className={
                  s.average != null && s.average < 65 ? p.red : p.green
                }
              >
                {n(s.average, "%")}
              </strong>
            </div>
            <div className={p.metric}>
              <small>Davomat</small>
              <strong>{n(s.attendance, "%")}</strong>
            </div>
            <div className={p.metric}>
              <small>Intizom balansi</small>
              <strong>
                {s.balance > 0 ? "+" : ""}
                {s.balance}
              </strong>
            </div>
          </div>
          <div className={p.grid}>
            <section className={p.card}>
              <h2>Fanlar bo‘yicha</h2>
              {grades}
            </section>
            <section className={p.card}>
              <h2>Ota-ona va izohlar</h2>
              {parents}
              {notes}
            </section>
          </div>
        </>
      ) : tab === "grades" ? (
        grades
      ) : tab === "parents" ? (
        parents
      ) : tab === "notes" ? (
        notes
      ) : tab === "attendance" ? (
        <HomeTable headers={["Sana", "Holat", "Kechikish", "Dars qoldirish"]}>
          {s.days.map((d) => (
            <tr key={d.date}>
              <td>{teacherDate(d.date)}</td>
              <td>{statusName[d.status]}</td>
              <td>{d.late ? "Ha" : "—"}</td>
              <td>{d.skip ? "Ha" : "—"}</td>
            </tr>
          ))}
        </HomeTable>
      ) : (
        <HomeTable headers={["Sana", "Mezon", "Ball", "Holat"]}>
          {data.discipline?.records
            .filter((r) => r.studentId === studentId)
            .map((r) => (
              <tr key={r.id}>
                <td>{teacherDate(r.eventDate)}</td>
                <td>{r.criterionName}</td>
                <td>
                  {r.kind === "REWARD" ? "+" : "−"}
                  {r.points}
                </td>
                <td>
                  {r.voidedAt ? "Bekor qilingan" : disciplineStatus[r.status]}
                </td>
              </tr>
            ))}
        </HomeTable>
      )}
      <div className={p.footer}>
        {noteButton}
        <button
          className={p.button}
          onClick={() => open({ kind: "message", studentId })}
        >
          Ota-onaga xabar
        </button>
        <button
          className={p.button + " " + p.primary}
          onClick={() => {
            const task = data.discipline?.tasks.find(
              (t) =>
                t.kind === "ACTION" &&
                t.status === "OPEN" &&
                t.studentId === studentId,
            );
            if (task) open({ kind: "task", task });
            else open({ kind: "note", studentId, entryKind: "PLAN" });
          }}
        >
          Chora / yordam rejasi
        </button>
      </div>
    </Frame>
  );
}
