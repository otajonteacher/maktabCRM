"use client";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import {
  office,
  Birthdays,
  BirthdayPerson,
  OfficeCallbacks,
  monthNames,
} from "@/lib/staff-office";
import { errorMessage, shortDate } from "@/lib/staff-hub";
import { staffDownload } from "@/lib/staff-directory";
import { OfficeStats, StaffOfficeTabs } from "./staff-office-common";
import {
  StaffGreetingDialog,
  StaffBirthdaySettings,
} from "./staff-greeting-dialogs";
import s from "./staff-hub.module.css";
import c from "./staff-office.module.css";
export function StaffBirthdaysPanel({
  onTab,
  onProfile,
  onNew,
}: OfficeCallbacks) {
  const [data, setData] = useState<Birthdays | null>(null),
    [month, setMonth] = useState(""),
    [view, setView] = useState("UPCOMING"),
    [day, setDay] = useState<number | null>(null),
    [page, setPage] = useState(1),
    [search, setSearch] = useState(""),
    [q, setQ] = useState(""),
    [revision, setRevision] = useState(0),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [loading, setLoading] = useState(true),
    [greeting, setGreeting] = useState<BirthdayPerson[] | null>(null),
    [settings, setSettings] = useState(false),
    [exportMenu, setExportMenu] = useState(false),
    [schoolName, setSchoolName] = useState("Maktab");
  useEffect(() => {
    const ac = new AbortController();
    api<{ name: string }>("/branding", { signal: ac.signal })
      .then((d) => setSchoolName(d.name))
      .catch(() => {});
    return () => ac.abort();
  }, []);
  useEffect(() => {
    const ac = new AbortController();
    setLoading(true);
    setError("");
    const params = new URLSearchParams({
      view,
      page: String(page),
      ...(month ? { month } : {}),
      ...(q ? { q } : {}),
      ...(day ? { day: String(day) } : {}),
    });
    api<Birthdays>(office + "/birthdays?" + params, { signal: ac.signal })
      .then((d) => {
        if (ac.signal.aborted) return;
        if (page > d.pages) {
          setPage(d.pages);
          return;
        }
        setData(d);
        if (!month) setMonth(d.month);
      })
      .catch((e) => {
        if (!ac.signal.aborted) setError(errorMessage(e));
      })
      .finally(() => {
        if (!ac.signal.aborted) setLoading(false);
      });
    return () => ac.abort();
  }, [month, view, day, page, q, revision]);
  function choose(v: string) {
    setView(v);
    setDay(null);
    setPage(1);
  }
  function move(delta: number) {
    const d = new Date((month || data?.month || "2026-01") + "-01T00:00:00Z");
    d.setUTCMonth(d.getUTCMonth() + delta);
    setMonth(d.toISOString().slice(0, 7));
    setView("MONTH");
    setDay(null);
    setPage(1);
  }
  async function download(format: string, year = false) {
    try {
      await staffDownload(
        office + "/birthdays/export",
        format === "ICS"
          ? "xodim-tugilgan-kunlar.ics"
          : "xodim-tugilgan-kunlar.xlsx",
        { format, ...(year ? {} : { month }) },
      );
      setExportMenu(false);
    } catch (e) {
      setError(errorMessage(e));
    }
  }
  const people = [
      ...new Map(
        [
          ...(data?.todayItems || []),
          ...(data?.weekItems || []),
          ...(data?.upcomingItems || []),
          ...(data?.items || []),
        ].map((p) => [p.id, p]),
      ).values(),
    ],
    year = Number(month.slice(0, 4)),
    mn = Number(month.slice(5)),
    firstWeekday = month
      ? (new Date(month + "-01T00:00:00Z").getUTCDay() + 6) % 7
      : 0,
    days = month ? new Date(Date.UTC(year, mn, 0)).getUTCDate() : 0,
    selectedMonthTitle = month ? monthNames[mn - 1] + " " + year : "Kalendar",
    missing = () => choose("MISSING");
  function card(p: BirthdayPerson) {
    return (
      <article className={c.birthdayCard} key={p.id}>
        <div className={c.dateTile}>
          <b>{p.birthday?.day || "—"}</b>
          <small>
            {p.birthday
              ? monthNames[p.birthday.month - 1].slice(0, 3).toUpperCase()
              : "SANA"}
          </small>
        </div>
        <div>
          <button className={s.textButton} onClick={() => onProfile(p.id)}>
            {p.name}
          </button>
          {p.birthday?.jubilee && (
            <span className={s.tag + " " + c.jubilee}>
              {p.birthday.turningAge} yosh · jubiley
            </span>
          )}
          <p className={s.help}>
            {p.typeName}
            {p.birthday
              ? " · " +
                (p.birthday.days === 0
                  ? "Bugun"
                  : p.birthday.days + " kun qoldi")
              : ""}
          </p>
        </div>
        <button
          onClick={() => (p.birthday ? setGreeting([p]) : onProfile(p.id))}
        >
          {p.birthday ? "Tabriklash" : "To‘ldirish"}
        </button>
      </article>
    );
  }
  return (
    <>
      <header className={s.heading}>
        <div>
          <p className={s.muted}>Xodimlar</p>
          <h1>Xodimlar</h1>
          <p className={s.help}>
            Ro‘yxat, hisoblar (login va parol), xodim kartalari
          </p>
        </div>
        <div className={s.actions}>
          <button onClick={() => setSettings(true)}>⚙ Avtomatik tabrik</button>
          <div className={s.menuAnchor}>
            <button
              aria-expanded={exportMenu}
              disabled={!data?.access.export}
              onClick={() => setExportMenu(!exportMenu)}
            >
              Eksport ▾
            </button>
            {exportMenu && (
              <div className={s.menu}>
                <button onClick={() => download("XLSX")}>Shu oy · Excel</button>
                <button onClick={() => download("XLSX", true)}>
                  Butun yil · Excel
                </button>
                <button onClick={() => download("ICS", true)}>
                  Kalendarga qo‘shish (ICS)
                </button>
              </div>
            )}
          </div>
          {onNew && (
            <button className={s.primary} onClick={onNew}>
              + Yangi xodim
            </button>
          )}
        </div>
      </header>
      <OfficeStats
        items={[
          {
            label: "Bugun",
            value: data?.summary.today,
            tone: "yellow",
            help: data ? shortDate(data.today) : "",
          },
          { label: "Shu hafta", value: data?.summary.week },
          { label: "Keyingi 30 kun", value: data?.summary.upcoming },
          {
            label: "Tug‘ilgan sanasi yo‘q",
            value: data?.summary.missing,
            tone: "yellow",
            help: "To‘ldirish →",
            onClick: missing,
          },
        ]}
      />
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
      <div className={c.officeSplit}>
        <section className={s.card + " " + s.stack}>
          <StaffOfficeTabs
            active="birthdays"
            onTab={onTab}
            allowList={data?.access.director}
          />
          <div className={c.birthdayToolbar}>
            <select
              aria-label="Tug‘ilgan kunlar ko‘rinishi"
              value={view}
              onChange={(e) => choose(e.target.value)}
            >
              <option value="UPCOMING">Bugun va yaqin kunlar</option>
              <option value="MONTH">Oylar bo‘yicha</option>
              <option value="YEAR">Butun yil</option>
              <option value="JUBILEE">Jubileylar</option>
              <option value="MISSING">Sanasi kiritilmagan</option>
            </select>
            {view === "MONTH" && (
              <input
                type="month"
                aria-label="Tug‘ilgan kunlar oyi"
                min="1900-01"
                max="2199-12"
                value={month}
                onChange={(e) => {
                  setMonth(e.target.value);
                  setPage(1);
                  setDay(null);
                }}
              />
            )}
            <form
              className={c.searchButton}
              onSubmit={(e) => {
                e.preventDefault();
                setQ(search.trim());
                setPage(1);
              }}
            >
              <input
                aria-label="Xodim qidirish"
                placeholder="Xodim yoki kod bo‘yicha qidirish…"
                maxLength={100}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              <button>Qidirish</button>
            </form>
          </div>
          {loading ? (
            <p className={s.empty}>Yuklanmoqda…</p>
          ) : (
            data && (
              <>
                {view === "UPCOMING" && !q ? (
                  <>
                    {data.todayItems.length ? (
                      data.todayItems.map((p) => (
                        <article key={p.id} className={c.todayCard}>
                          <div className={s.avatar + " " + c.todayAvatar}>
                            {p.firstName[0]}
                            {p.lastName[0]}
                          </div>
                          <div>
                            <p>
                              <strong>BUGUN TUG‘ILGAN KUN</strong>
                            </p>
                            <h2>{p.name}</h2>
                            <p>
                              {p.typeName} · {p.birthday?.age} yosh{" "}
                              <small>
                                (yosh faqat vakolatli kadrlar uchun)
                              </small>
                            </p>
                          </div>
                          <button
                            className={s.dark}
                            onClick={() => setGreeting([p])}
                          >
                            Tabriklash
                          </button>
                        </article>
                      ))
                    ) : (
                      <p className={s.empty}>Bugun tug‘ilgan kunlar yo‘q</p>
                    )}
                    <div className={s.between}>
                      <h3>
                        Shu hafta <small>{data.summary.week} ta</small>
                      </h3>
                    </div>
                    <div className={c.birthdayGrid}>
                      {data.weekItems.map(card)}
                    </div>
                    {!data.weekItems.length && (
                      <p className={s.help}>Shu hafta tug‘ilgan kunlar yo‘q.</p>
                    )}
                    <div className={s.between}>
                      <h3>
                        Keyingi 30 kun <small>{data.summary.upcoming} ta</small>
                      </h3>
                      <span className={s.help}>Jubileylar belgilangan</span>
                    </div>
                    <div className={c.birthdayGrid}>
                      {data.upcomingItems.map(card)}
                    </div>
                    {!data.upcomingItems.length && (
                      <p className={s.help}>
                        Yaqin 30 kunda boshqa tug‘ilgan kunlar yo‘q.
                      </p>
                    )}
                  </>
                ) : (
                  <>
                    <h2>
                      {view === "MISSING"
                        ? "Tug‘ilgan sanasi kiritilmagan"
                        : view === "JUBILEE"
                          ? "Yaqinlashayotgan yubileylar"
                          : view === "YEAR"
                            ? "Yil davomidagi tug‘ilgan kunlar"
                            : selectedMonthTitle}
                      {day ? " · " + day + "-kun" : ""}
                    </h2>
                    <div className={c.birthdayGrid}>{data.items.map(card)}</div>
                    {!data.items.length && (
                      <p className={s.empty}>Filtrga mos xodim topilmadi</p>
                    )}
                    <div className={s.pagination}>
                      <small>
                        {data.total} xodim · {page}/{data.pages}
                      </small>
                      <div className={s.row}>
                        <button
                          disabled={page <= 1}
                          onClick={() => setPage(page - 1)}
                        >
                          ‹
                        </button>
                        <button
                          disabled={page >= data.pages}
                          onClick={() => setPage(page + 1)}
                        >
                          Keyingi 25 ta →
                        </button>
                      </div>
                    </div>
                  </>
                )}
                <div className={s.pagination}>
                  <small>Tanlangan hammaga bitta tabrik yuborish mumkin</small>
                  <button
                    disabled={!people.some((p) => p.birthday)}
                    onClick={() =>
                      setGreeting(
                        people.filter((p) => p.birthday).slice(0, 100),
                      )
                    }
                  >
                    Hammasini tabriklash
                  </button>
                </div>
              </>
            )
          )}
        </section>
        <aside className={s.stack}>
          <section className={s.card + " " + s.stack}>
            <div className={s.between}>
              <h2>{selectedMonthTitle}</h2>
              <div className={s.row}>
                <button
                  className={s.icon}
                  aria-label="Oldingi oy"
                  onClick={() => move(-1)}
                >
                  ‹
                </button>
                <button
                  className={s.icon}
                  aria-label="Keyingi oy"
                  onClick={() => move(1)}
                >
                  ›
                </button>
              </div>
            </div>
            <div className={c.calendar}>
              {["Du", "Se", "Ch", "Pa", "Ju", "Sh", "Ya"].map((d) => (
                <span key={d}>{d}</span>
              ))}
              {Array.from({ length: firstWeekday }, (_, i) => (
                <div key={"empty" + i} />
              ))}
              {Array.from({ length: days }, (_, i) => {
                const d = i + 1,
                  entries = data?.calendar.filter((p) => p.day === d) || [];
                return (
                  <button
                    key={d}
                    data-today={
                      data?.today === month + "-" + String(d).padStart(2, "0")
                    }
                    data-birthday={!!entries.length}
                    aria-pressed={view === "MONTH" && day === d}
                    title={entries.map((p) => p.name).join(", ") || String(d)}
                    onClick={() => {
                      setDay(d);
                      setView("MONTH");
                      setPage(1);
                    }}
                  >
                    {d}
                  </button>
                );
              })}
            </div>
            <div className={c.legend}>
              <span>
                <i />
                Bugun
              </span>
              <span>
                <i data-birthday />
                Tug‘ilgan kun
              </span>
            </div>
          </section>
          <section className={s.card + " " + s.warning + " " + s.stack}>
            <h3>{data?.summary.missing || 0} xodimda sana yo‘q</h3>
            <p>
              Tug‘ilgan sana ixtiyoriy maydon. Profilida yoki Excel orqali
              to‘ldiring.
            </p>
            <button
              className={s.primary}
              style={{ justifySelf: "start" }}
              onClick={missing}
            >
              To‘ldirish
            </button>
          </section>
          <section className={s.card + " " + s.stack}>
            <h3>Maxfiylik</h3>
            <p className={s.help}>
              Aniq yosh faqat admin va vakolatli kadrlar bo‘limiga ko‘rinadi.
              Kunini yashirgan xodim ro‘yxatda ko‘rinmaydi va unga avtomatik
              tabrik ketmaydi.
            </p>
          </section>
          {!!data?.retirement.length && data.access.director && (
            <section className={s.card + " " + s.warning + " " + s.stack}>
              <h3>Kadrlar eslatmasi</h3>
              {data.retirement.map((p) => (
                <button
                  className={s.textButton}
                  key={p.id}
                  onClick={() => onProfile(p.id)}
                >
                  {p.name} · {p.birthday?.age} yosh
                </button>
              ))}
            </section>
          )}
        </aside>
      </div>
      {greeting && data && (
        <StaffGreetingDialog
          initial={greeting}
          people={people.filter((p) => p.birthday)}
          schoolName={schoolName}
          smsReady={data.smsReady}
          telegramReady={data.telegramReady}
          templates={data.templates}
          onClose={() => setGreeting(null)}
          onDone={() => {
            setGreeting(null);
            setNotice(
              "Tabriklar navbatga qo‘yildi. Natijasi tarixda ko‘rinadi.",
            );
            setRevision((v) => v + 1);
          }}
        />
      )}
      {settings && (
        <StaffBirthdaySettings
          onClose={() => setSettings(false)}
          onDone={() => {
            setSettings(false);
            setNotice("Avtomatik tabrik sozlamalari saqlandi.");
            setRevision((v) => v + 1);
          }}
        />
      )}
    </>
  );
}
