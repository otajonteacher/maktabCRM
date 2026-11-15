"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { api } from "@/lib/api";
import { TeacherProfile, teacherDate, teacherPost } from "@/lib/teacher";
import { actionNames } from "@/lib/security-studio";
import { auditDate } from "@/lib/dates";
import { TeacherCard, TeacherHeading } from "./teacher-parts";
import s from "./teacher.module.css";
type Sessions = {
  items: {
    id: string;
    device: string;
    ip: string;
    lastSeenAt: string;
    createdAt: string;
    current: boolean;
    version: number;
  }[];
  total: number;
  page: number;
  hasNext: boolean;
};
type Activity = {
  items: { id: string; action: string; entityId: string; createdAt: string }[];
  total: number;
  page: number;
  hasNext: boolean;
};
export function TeacherProfilePage({
  profile,
}: {
  profile: TeacherProfile | null;
}) {
  const [tab, setTab] = useState("profile"),
    [sessions, setSessions] = useState<Sessions | null>(null),
    [activity, setActivity] = useState<Activity | null>(null),
    [page, setPage] = useState(1),
    [revision, setRevision] = useState(0),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  useEffect(() => {
    if (tab === "profile") return;
    const c = new AbortController();
    setError("");
    setSessions(null);
    setActivity(null);
    api<Sessions & Activity>(
      (tab === "sessions" ? "/teacher/sessions" : "/security-studio/activity") +
        "?page=" +
        page,
      { signal: c.signal },
    )
      .then((d) => {
        if (!c.signal.aborted)
          (tab === "sessions" ? setSessions : setActivity)(d);
      })
      .catch((e) => {
        if (!c.signal.aborted) setError(e.message);
      });
    return () => c.abort();
  }, [tab, page, revision]);
  async function revoke(session: Sessions["items"][number]) {
    setBusy(true);
    try {
      await api(
        "/teacher/sessions/" + session.id + "/revoke",
        teacherPost({ version: session.version }),
      );
      setRevision((n) => n + 1);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Sessiya yopilmadi.");
    } finally {
      setBusy(false);
    }
  }
  const data = tab === "sessions" ? sessions : activity;
  return (
    <>
      <TeacherHeading
        title="Profil va xavfsizlik"
        description="Shaxsiy ma’lumotlar, sessiyalarim va mening faoliyatim"
        actions={
          <Link className={s.secondary} href="/account/password">
            Parolni o‘zgartirish
          </Link>
        }
      />
      <nav className={s.tabs} aria-label="Profil bo‘limlari">
        {[
          ["profile", "Shaxsiy ma’lumotlar"],
          ["sessions", "Sessiyalarim"],
          ["activity", "Mening faoliyatim"],
        ].map(([id, label]) => (
          <button
            key={id}
            aria-current={tab === id ? "page" : undefined}
            onClick={() => {
              setTab(id);
              setPage(1);
            }}
          >
            {label}
          </button>
        ))}
      </nav>
      {error && (
        <p className={s.error} role="alert">
          {error}
        </p>
      )}
      {tab === "profile" ? (
        <TeacherCard title="Shaxsiy ma’lumotlar · faqat o‘qish">
          {profile ? (
            <>
              <div className={s.profileGrid}>
                {[
                  [
                    "F.I.Sh.",
                    [
                      profile.lastName,
                      profile.firstName,
                      profile.middleName,
                    ].join(" "),
                  ],
                  ["Xodim raqami", profile.employeeNo],
                  ["Fanlar", profile.subjects.map((x) => x.name).join(", ")],
                  ["Login", profile.login],
                  ["Telefon", profile.phone],
                  ["Lavozim", profile.position],
                  [
                    "Ish boshlangan",
                    teacherDate(profile.startDate) +
                      "." +
                      profile.startDate.slice(0, 4),
                  ],
                  ["E-mail", profile.detail?.email],
                  ["Ma’lumoti", profile.detail?.education],
                  ["Malakasi", profile.detail?.qualification],
                ].map(([label, value]) => (
                  <div className={s.field} key={label}>
                    <small>{label}</small>
                    <strong>{value || "—"}</strong>
                  </div>
                ))}
              </div>
              <p className={s.small}>
                Ma’lumotlarni yangilash uchun kadrlar bo‘limiga murojaat qiling.
              </p>
              <Link className={s.secondary} href="/account/preferences">
                Mening sozlamalarim
              </Link>
            </>
          ) : (
            <p className={s.empty}>Profil yuklanmoqda…</p>
          )}
        </TeacherCard>
      ) : tab === "sessions" ? (
        <TeacherCard title="Faol sessiyalarim">
          <div className={s.tableScroll}>
            <table className={s.table}>
              <thead>
                <tr>
                  <th>Qurilma</th>
                  <th>IP</th>
                  <th>Oxirgi faollik</th>
                  <th>Amal</th>
                </tr>
              </thead>
              <tbody>
                {sessions?.items.map((x) => (
                  <tr key={x.id}>
                    <td>
                      <strong>{x.device}</strong>{" "}
                      {x.current && (
                        <span className={s.pill + " " + s.pillGreen}>
                          joriy
                        </span>
                      )}
                    </td>
                    <td>{x.ip}</td>
                    <td>{auditDate(x.lastSeenAt)}</td>
                    <td>
                      {!x.current && (
                        <button
                          className={s.secondary}
                          disabled={busy}
                          onClick={() => void revoke(x)}
                        >
                          Tugatish
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!sessions && !error && (
            <p className={s.empty}>Sessiyalar yuklanmoqda…</p>
          )}
        </TeacherCard>
      ) : (
        <TeacherCard title="Mening faoliyatim">
          <div className={s.tableScroll}>
            <table className={s.table}>
              <thead>
                <tr>
                  <th>Vaqt</th>
                  <th>Amal</th>
                  <th>Yozuv</th>
                </tr>
              </thead>
              <tbody>
                {activity?.items.map((x) => (
                  <tr key={x.id}>
                    <td>{auditDate(x.createdAt)}</td>
                    <td>
                      {actionNames[x.action] ||
                        (
                          {
                            OWN_SESSION_REVOKED: "Sessiyam tugatildi",
                            OWN_ACTIVITY_VIEWED: "Faoliyatim ko‘rildi",
                            TEACHER_LEVEL_RECOMMENDED:
                              "Darajaga tavsiya yuborildi",
                            SUBSTITUTION_TEACHER_ACCEPTED:
                              "Zamena qabul qilindi",
                            SUBSTITUTION_TEACHER_DECLINED: "Zamena rad etildi",
                            JOURNAL_LESSON_OPENED: "Dars jurnali ochildi",
                            ATTENDANCE_SAVED: "Davomat saqlandi",
                          } as Record<string, string>
                        )[x.action] ||
                        x.action}
                    </td>
                    <td>{x.entityId}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {activity && !activity.items.length && (
            <p className={s.empty}>Faoliyat yozuvi yo‘q.</p>
          )}
          {!activity && !error && (
            <p className={s.empty}>Faoliyat yuklanmoqda…</p>
          )}
        </TeacherCard>
      )}
      {tab !== "profile" && data && (
        <div className={s.filters} style={{ marginTop: 14 }}>
          <button
            className={s.secondary}
            disabled={page === 1 || busy}
            onClick={() => setPage((n) => n - 1)}
          >
            Oldingi
          </button>
          <span>
            {page}-sahifa · {data.total} ta yozuv
          </span>
          <button
            className={s.secondary}
            disabled={!data.hasNext || busy}
            onClick={() => setPage((n) => n + 1)}
          >
            Keyingi
          </button>
        </div>
      )}
    </>
  );
}
