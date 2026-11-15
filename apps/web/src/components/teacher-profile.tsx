"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams, useRouter } from "next/navigation";
import { api } from "@/lib/api";
import { TeacherProfile, teacherDate, teacherPost } from "@/lib/teacher";
import { actionNames, scopes } from "@/lib/security-studio";
import { auditDate } from "@/lib/dates";
import { TeacherHeading } from "./teacher-parts";
import p from "./teacher-pages.module.css";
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
  const search = useSearchParams(),
    router = useRouter(),
    tab = ["sessions", "activity"].includes(search.get("tab") || "")
      ? search.get("tab")!
      : "profile";
  const [sessions, setSessions] = useState<Sessions | null>(null),
    [activity, setActivity] = useState<Activity | null>(null),
    [page, setPage] = useState(1),
    [revision, refresh] = useState(0),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [grants, setGrants] = useState<
      { module: string; read: boolean; update: boolean; scope: string }[] | null
    >(null),
    [query, setQuery] = useState("");
  useEffect(() => {
    setPage(1);
    setError("");
    setNotice("");
    setQuery("");
  }, [tab]);
  useEffect(() => {
    const c = new AbortController();
    api<{ access: { grants: NonNullable<typeof grants> } }>(
      "/security-studio/access",
      { signal: c.signal },
    )
      .then((d) => {
        if (!c.signal.aborted) setGrants(d.access.grants);
      })
      .catch(() => {});
    return () => c.abort();
  }, []);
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
    setError("");
    try {
      await api(
        "/teacher/sessions/" + session.id + "/revoke",
        teacherPost({ version: session.version }),
      );
      refresh((n) => n + 1);
      setNotice("Sessiya tugatildi.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Sessiya tugatilmadi.");
    } finally {
      setBusy(false);
    }
  }
  async function revokeOthers() {
    setBusy(true);
    setError("");
    try {
      let next = 1,
        more = true;
      const all: Sessions["items"] = [];
      while (more) {
        const d = await api<Sessions>("/teacher/sessions?page=" + next++);
        all.push(...d.items);
        more = d.hasNext;
        if (more && next > 100)
          throw Error("Sessiyalar juda ko‘p. Alohida tugating.");
      }
      for (const x of all.filter((x) => !x.current))
        await api(
          "/teacher/sessions/" + x.id + "/revoke",
          teacherPost({ version: x.version }),
        );
      refresh((n) => n + 1);
      setPage(1);
      setNotice(
        "Boshqa qurilmalardagi sessiyalar tugatildi. Joriy sessiya ochiq.",
      );
    } catch (e) {
      refresh((n) => n + 1);
      setError(e instanceof Error ? e.message : "Amal bajarilmadi.");
    } finally {
      setBusy(false);
    }
  }
  const title =
      tab === "profile"
        ? "Shaxsiy ma’lumotlar"
        : tab === "sessions"
          ? "Sessiyalarim"
          : "Mening faoliyatim",
    data = tab === "sessions" ? sessions : activity;
  const labels: Record<string, string> = {
    OWN_SESSION_REVOKED: "Sessiyam tugatildi",
    OWN_ACTIVITY_VIEWED: "Faoliyatim ko‘rildi",
    TEACHER_LEVEL_RECOMMENDED: "Darajaga tavsiya yuborildi",
    SUBSTITUTION_TEACHER_ACCEPTED: "Dars almashtirish qabul qilindi",
    SUBSTITUTION_TEACHER_DECLINED: "Dars almashtirish rad etildi",
    JOURNAL_LESSON_OPENED: "Dars jurnali ochildi",
    ATTENDANCE_SAVED: "Davomat saqlandi",
  };
  return (
    <div className={p.page}>
      <TeacherHeading
        title={title}
        description={
          tab === "profile"
            ? "Kadrlar yozuvidagi ma’lumotlaringiz · faqat o‘qish"
            : tab === "sessions"
              ? "Qayerdan kirganingiz va xavfsizlik sozlamalari"
              : "Faqat sizning amallaringiz tarixi · o‘zgarmas jurnal"
        }
        actions={
          tab === "sessions" ? (
            <button
              className={p.button}
              disabled={busy || !sessions?.items.some((x) => !x.current)}
              onClick={() => void revokeOthers()}
            >
              Boshqa qurilmalardan chiqish
            </button>
          ) : (
            <Link className={p.button} href="/account/password">
              Parolni o‘zgartirish
            </Link>
          )
        }
      />
      <nav className={p.tabs} aria-label="Profil bo‘limlari">
        {[
          ["profile", "Shaxsiy ma’lumotlar"],
          ["sessions", "Sessiyalarim"],
          ["activity", "Mening faoliyatim"],
        ].map(([id, label]) => (
          <button
            key={id}
            aria-current={tab === id ? "page" : undefined}
            onClick={() =>
              router.push(
                "/dashboard/profile" + (id === "profile" ? "" : "?tab=" + id),
              )
            }
          >
            {label}
          </button>
        ))}
      </nav>
      {error && (
        <p role="alert" className={p.error}>
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className={p.notice}>
          {notice}
        </p>
      )}
      {tab === "profile" ? (
        <div className={p.split}>
          <section className={p.card}>
            <h2>Mening ma’lumotlarim</h2>
            {profile ? (
              <>
                <div className={p.formGrid}>
                  {[
                    ["Ism", profile.firstName],
                    ["Telefon raqam", profile.phone],
                    ["Familiya", profile.lastName],
                    ["Lavozim", profile.position],
                    ["Otasining ismi", profile.middleName],
                    [
                      "Ishni boshlagan sana",
                      teacherDate(profile.startDate) +
                        "." +
                        profile.startDate.slice(0, 4),
                    ],
                    ["Login", profile.login],
                    ["Xodim raqami", profile.employeeNo],
                  ].map(([label, value]) => (
                    <label className={p.field} key={label}>
                      {label}
                      <input disabled value={value || "—"} />
                    </label>
                  ))}
                  <label className={p.field + " " + p.full}>
                    O‘qitadigan fanlar
                    <input
                      disabled
                      value={
                        profile.subjects.map((x) => x.name).join(", ") || "—"
                      }
                    />
                  </label>
                </div>
                <p
                  className={p.notice}
                  style={{ marginTop: 14, marginBottom: 0 }}
                >
                  Ma’lumotlarni yangilash uchun kadrlar bo‘limiga murojaat
                  qiling. Telefon va kirish ma’lumotlari vakolatli xodim
                  tasdig‘i bilan yangilanadi.
                </p>
              </>
            ) : (
              <p className={p.empty}>Profil yuklanmoqda…</p>
            )}
          </section>
          <section className={p.card}>
            <h2>Mening huquqlarim</h2>
            <div className={p.kv}>
              <span>Rol</span>
              <span className={p.badge}>O‘qituvchi</span>
            </div>
            {[
              ["grades", "Baholar"],
              ["attendance", "Davomat"],
              ["points", "Jarima va rag‘bat"],
              ["exams", "Imtihonlar"],
              ["reports", "Hisobotlar"],
              ["bulletin", "Axborotnoma"],
            ].map(([module, label]) => {
              const g = grants?.find((x) => x.module === module);
              return (
                <div className={p.kv} key={module}>
                  <span>{label}</span>
                  <span
                    className={p.badge}
                    data-tone={g?.read ? "green" : undefined}
                  >
                    {grants
                      ? g?.read
                        ? scopes[g.scope] || "O‘z doirasida"
                        : "Ruxsat yo‘q"
                      : "Tekshirilmoqda…"}
                  </span>
                </div>
              );
            })}
            <p className={p.readonly}>
              Ota-ona kontaktlari va moliyaviy ma’lumotlar bu kabinetda
              ko‘rsatilmaydi.
            </p>
          </section>
        </div>
      ) : tab === "sessions" ? (
        <div className={p.split}>
          <section className={p.card}>
            <h2>Faol sessiyalar</h2>
            <div className={p.tableWrap}>
              <table className={p.table}>
                <thead>
                  <tr>
                    <th>Qurilma</th>
                    <th>IP · niqoblangan</th>
                    <th>Boshlangan</th>
                    <th>Amal</th>
                  </tr>
                </thead>
                <tbody>
                  {sessions?.items.map((x) => (
                    <tr key={x.id}>
                      <td>
                        {x.device}{" "}
                        {x.current && (
                          <span className={p.badge} data-tone="green">
                            joriy
                          </span>
                        )}
                        <small>Faollik: {auditDate(x.lastSeenAt)}</small>
                      </td>
                      <td>{x.ip}</td>
                      <td>{auditDate(x.createdAt)}</td>
                      <td>
                        {x.current ? (
                          "—"
                        ) : (
                          <button
                            className={p.button}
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
              <p className={p.empty}>Sessiyalar yuklanmoqda…</p>
            )}
            <p className={p.readonly}>
              Faqat o‘zingizning sessiyalaringiz. Tugatilgan qurilmadan qayta
              kirish talab qilinadi.
            </p>
          </section>
          <div className={p.stack}>
            <section className={p.card}>
              <h2>Kirish himoyasi</h2>
              <div className={p.kv}>
                <span>Kirish</span>
                <span className={p.badge}>Login va parol</span>
              </div>
              <div className={p.kv}>
                <span>Qurilmalar</span>
                <strong>{sessions?.total ?? "—"}</strong>
              </div>
              <div className={p.actions} style={{ marginTop: 14 }}>
                <Link className={p.button} href="/account/password">
                  Parolni o‘zgartirish
                </Link>
                <Link className={p.button} href="/account/preferences">
                  Mening sozlamalarim
                </Link>
              </div>
            </section>
            <section className={p.card}>
              <h2>Eslatma</h2>
              <p className={p.muted}>
                Notanish qurilmani ko‘rsangiz, sessiyasini tugating va
                parolingizni yangilang.
              </p>
            </section>
          </div>
        </div>
      ) : (
        <>
          <p className={p.notice}>
            Bu sizning o‘zingiz qilgan amallar ro‘yxati. Jurnalni o‘zgartirib
            yoki o‘chirib bo‘lmaydi.
          </p>
          <div className={p.filters}>
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              maxLength={100}
              placeholder="Shu sahifadagi amal yoki yozuvni qidirish…"
              aria-label="Faoliyat qidirish"
            />
          </div>
          <section className={p.card}>
            <h2>Mening amallarim</h2>
            <div className={p.tableWrap}>
              <table className={p.table}>
                <thead>
                  <tr>
                    <th>Vaqt</th>
                    <th>Amal</th>
                    <th>Obyekt</th>
                  </tr>
                </thead>
                <tbody>
                  {activity?.items
                    .filter(
                      (x) =>
                        !query ||
                        [
                          actionNames[x.action] || labels[x.action] || x.action,
                          x.entityId,
                        ]
                          .join(" ")
                          .toLocaleLowerCase()
                          .includes(query.toLocaleLowerCase()),
                    )
                    .map((x) => (
                      <tr key={x.id}>
                        <td>{auditDate(x.createdAt)}</td>
                        <td>
                          {actionNames[x.action] ||
                            labels[x.action] ||
                            x.action}
                        </td>
                        <td>{x.entityId}</td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
            {!activity && !error && (
              <p className={p.empty}>Faoliyat yuklanmoqda…</p>
            )}
            {activity && !activity.items.length && (
              <p className={p.empty}>Faoliyat yozuvi yo‘q.</p>
            )}
          </section>
        </>
      )}
      {tab !== "profile" && data && (
        <div className={p.filters}>
          <button
            className={p.button}
            disabled={page === 1 || busy}
            onClick={() => setPage((n) => n - 1)}
          >
            Oldingi
          </button>
          <span>
            {page}-sahifa · {data.total} ta yozuv
          </span>
          <button
            className={p.button}
            disabled={!data.hasNext || busy}
            onClick={() => setPage((n) => n + 1)}
          >
            Keyingi
          </button>
        </div>
      )}
    </div>
  );
}
