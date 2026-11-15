"use client";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import {
  Catalog,
  Data,
  Feed,
  Write,
  labels,
  states,
  monthNow,
  date,
  percent,
  send,
  privateFile,
} from "@/lib/bulletin";
import { TeacherHeading } from "./teacher-parts";
import { Compose } from "./bulletin-compose";
import { PostDetails } from "./bulletin-details";
import { Calendar, SafeText } from "./bulletin-parts";
import p from "./teacher-pages.module.css";
import b from "./bulletin.module.css";
export function TeacherMessages() {
  const [catalog, setCatalog] = useState<Catalog | null>(null),
    [data, setData] = useState<Data | null>(null),
    [tab, setTab] = useState("sent"),
    [month, setMonth] = useState(monthNow),
    [page, setPage] = useState(1),
    [revision, refresh] = useState(0),
    [compose, setCompose] = useState(false),
    [initial, setInitial] = useState<Partial<Write>>(),
    [detail, setDetail] = useState(""),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  useEffect(() => {
    const c = new AbortController();
    api<Catalog>("/bulletin/catalog", { signal: c.signal })
      .then((d) => {
        if (!c.signal.aborted) setCatalog(d);
      })
      .catch((e) => {
        if (!c.signal.aborted) setError(e.message);
      });
    return () => c.abort();
  }, [revision]);
  useEffect(() => {
    if (!catalog) return;
    const url = new URL(location.href),
      studentId = url.searchParams.get("studentId");
    if (!studentId) return;
    const c = new AbortController();
    api<Partial<Write>>(
      "/bulletin/context?" +
        new URLSearchParams({
          studentId,
          category: url.searchParams.get("category") ?? "GRADES",
        }),
      { signal: c.signal },
    )
      .then((d) => {
        if (!c.signal.aborted) {
          setInitial(d);
          setCompose(true);
        }
      })
      .catch((e) => {
        if (!c.signal.aborted) setError(e.message);
      });
    return () => c.abort();
  }, [!!catalog]);
  const params = new URLSearchParams({
    kind: "MESSAGE",
    tab: "sent",
    month,
    page: String(page),
  }).toString();
  useEffect(() => {
    const c = new AbortController();
    setData(null);
    setError("");
    api<Data>("/bulletin/data?" + params, { signal: c.signal })
      .then((d) => {
        if (!c.signal.aborted) setData(d);
      })
      .catch((e) => {
        if (!c.signal.aborted) setError(e.message);
      });
    return () => c.abort();
  }, [params, revision]);
  function changed() {
    setCompose(false);
    refresh((n) => n + 1);
    setNotice(
      "Xabar saqlandi. Yuborish va tasdiqlash holati ro‘yxatda ko‘rinadi.",
    );
    window.dispatchEvent(new Event("community-inbox-updated"));
  }
  return (
    <div className={p.page + " " + b.studio}>
      <TeacherHeading
        title="Xabarlar"
        description="Mening guruhlarim ota-onalariga bir tomonlama xabarlar"
        actions={
          <>
            <button
              className={p.button}
              disabled={!catalog?.access.export}
              onClick={() =>
                privateFile("/bulletin/export", "xabarlar.xlsx", {
                  kind: "MESSAGE",
                  tab: "sent",
                  month,
                  format: "xlsx",
                  masked: true,
                }).catch((e) => setError(e.message))
              }
            >
              ↓ Excel
            </button>
            <button
              className={p.button + " " + p.primary}
              disabled={!catalog?.access.send}
              onClick={() => {
                setInitial(undefined);
                setCompose(true);
              }}
            >
              + Yangi xabar
            </button>
          </>
        }
      />
      <nav className={p.tabs} aria-label="Xabar tablari">
        {[
          ["sent", "Yuborilganlar"],
          ["templates", "Shablonlar"],
        ].map(([id, label]) => (
          <button
            key={id}
            aria-current={tab === id ? "page" : undefined}
            onClick={() => setTab(id)}
          >
            {label}
          </button>
        ))}
      </nav>
      <p className={p.notice + " " + p.warning}>
        Telegram bot hali ulanmagan. Xabarlar kabinet orqali, SMS ulanishi
        mavjud bo‘lsa SMS orqali ham yetkaziladi.{" "}
        {catalog
          ? "Kunlik limit: har bir qabul qiluvchiga " +
            catalog.settings.dailyLimit +
            " ta oddiy xabar."
          : ""}
      </p>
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
      {tab === "templates" ? (
        <div className={p.grid}>
          {catalog?.templates
            .filter((t) =>
              ["ATTENDANCE", "GRADES", "DISCIPLINE", "GENERAL"].includes(
                t.category,
              ),
            )
            .map((t) => (
              <section className={p.card} key={t.id}>
                <h2>{t.name}</h2>
                <p className={p.muted}>{t.body}</p>
                <button
                  className={p.button}
                  disabled={!catalog.access.send}
                  onClick={() => {
                    setInitial({
                      title: t.name,
                      body: t.body,
                      category: t.category,
                      templateId: t.id,
                    });
                    setCompose(true);
                  }}
                >
                  Shablondan foydalanish
                </button>
              </section>
            ))}
        </div>
      ) : (
        <>
          <div className={p.filters}>
            <input
              type="month"
              aria-label="Xabar oyi"
              value={month}
              onChange={(e) => {
                setMonth(e.target.value);
                setPage(1);
              }}
            />
          </div>
          <section className={p.card}>
            <h2>Yuborilgan xabarlarim</h2>
            <div className={p.tableWrap}>
              <table className={p.table}>
                <thead>
                  <tr>
                    {[
                      "Sana",
                      "Toifa",
                      "Xabar",
                      "Kimga",
                      "Kanal",
                      "Yetdi",
                      "Holat",
                      "Amal",
                    ].map((x) => (
                      <th key={x}>{x}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {data?.items.map((x) => (
                    <tr key={x.id}>
                      <td>{date(x.publishAt)}</td>
                      <td>
                        <span className={p.badge}>
                          {labels[x.category] || x.category}
                        </span>
                      </td>
                      <td>
                        {x.title}
                        <small>{x.author}</small>
                      </td>
                      <td>{x.recipients} ta ota-ona</td>
                      <td>{x.channel}</td>
                      <td>{percent(x.deliveryRate)}</td>
                      <td>
                        <span
                          className={p.badge}
                          data-tone={
                            x.state === "DELIVERED" ? "green" : undefined
                          }
                        >
                          {states[x.state] || x.state}
                        </span>
                      </td>
                      <td>
                        <button
                          className={p.button}
                          onClick={() => setDetail(x.id)}
                        >
                          Ko‘rish
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {!data && !error && (
              <p className={p.empty}>Xabarlar yuklanmoqda…</p>
            )}
            {data && !data.items.length && (
              <p className={p.empty}>Bu oyda xabar yo‘q.</p>
            )}
            <p className={p.readonly}>
              Faqat o‘z guruhlaringiz ota-onalariga yuborasiz. Ota-ona javob
              yoza olmaydi.
            </p>
          </section>
          {data && (
            <div className={p.filters}>
              <button
                className={p.button}
                disabled={page === 1}
                onClick={() => setPage((n) => n - 1)}
              >
                Oldingi
              </button>
              <small>
                {page}-sahifa · {data.total} ta yozuv
              </small>
              <button
                className={p.button}
                disabled={!data.hasNext}
                onClick={() => setPage((n) => n + 1)}
              >
                Keyingi
              </button>
            </div>
          )}
        </>
      )}
      {compose && catalog && (
        <Compose
          kind="MESSAGE"
          catalog={catalog}
          initial={initial}
          onClose={() => setCompose(false)}
          onSaved={changed}
        />
      )}
      {detail && catalog && (
        <PostDetails
          id={detail}
          kind="MESSAGE"
          catalog={catalog}
          onClose={() => setDetail("")}
          onChanged={changed}
        />
      )}
    </div>
  );
}
export function TeacherAnnouncements() {
  const [calendarMonth, setCalendarMonth] = useState(monthNow),
    [data, setData] = useState<Feed | null>(null),
    [tab, setTab] = useState("active"),
    [page, setPage] = useState(1),
    [revision, refresh] = useState(0),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  useEffect(() => {
    const c = new AbortController();
    setData(null);
    setError("");
    api<Feed>("/bulletin/inbox?tab=announcements&page=" + page, {
      signal: c.signal,
    })
      .then((d) => {
        if (!c.signal.aborted) setData(d);
      })
      .catch((e) => {
        if (!c.signal.aborted) setError(e.message);
      });
    return () => c.abort();
  }, [page, revision]);
  async function read(x: Feed["items"][number]) {
    setBusy(true);
    try {
      await send(
        "/bulletin/inbox/" + x.receiptId + (x.requireAck ? "/ack" : "/read"),
        {},
      );
      refresh((n) => n + 1);
      window.dispatchEvent(new Event("community-inbox-updated"));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Saqlanmadi.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className={p.page + " " + b.studio}>
      <TeacherHeading
        title="E’lonlar"
        description="Maktab e’lonlari · faqat o‘qish"
      />
      <nav className={p.tabs} aria-label="E’lon tablari">
        {[
          ["active", "Faol"],
          ["calendar", "Taqvim"],
        ].map(([id, label]) => (
          <button
            key={id}
            aria-current={tab === id ? "page" : undefined}
            onClick={() => setTab(id)}
          >
            {label}
            {id === "active" && data ? " " + data.total : ""}
          </button>
        ))}
      </nav>
      {error && (
        <p className={p.error} role="alert">
          {error}
        </p>
      )}
      {!data && !error && <p className={p.empty}>E’lonlar yuklanmoqda…</p>}
      {data && (
        <div className={p.split}>
          <section className={p.card}>
            <h2>{tab === "active" ? "Faol e’lonlar" : "E’lonlar taqvimi"}</h2>
            {tab === "calendar" && (
              <>
                <p className={p.readonly}>
                  Shu sahifadagi e’lonlar, e’lon qilingan sana bo‘yicha. Boshqa
                  e’lonlar uchun keyingi sahifani oching.
                </p>
                <div className={p.calendarWrap}>
                  <Calendar
                    month={calendarMonth}
                    onMonth={setCalendarMonth}
                    events={data.items.map((x) => ({
                      id: x.receiptId,
                      title: x.title,
                      category: x.category,
                      at: x.publishAt,
                    }))}
                    onOpen={(id) =>
                      document
                        .getElementById("announcement-" + id)
                        ?.scrollIntoView({
                          block: "center",
                          behavior: "smooth",
                        })
                    }
                  />
                </div>
              </>
            )}
            {data.items.map((x) => (
              <article
                id={"announcement-" + x.receiptId}
                className={p.announcement}
                key={x.receiptId}
              >
                <div>
                  <span
                    className={p.badge}
                    data-tone={x.pinned ? "amber" : "green"}
                  >
                    {x.pinned ? "Muhim · " : ""}
                    {labels[x.category] || x.category}
                  </span>
                  <p>
                    <strong>{x.title}</strong>
                  </p>
                  <SafeText text={x.body} />
                  {x.attachmentId && (
                    <button
                      className={p.button}
                      onClick={() =>
                        privateFile(
                          "/bulletin/attachments/" + x.attachmentId,
                          "ilova",
                        ).catch((e) => setError(e.message))
                      }
                    >
                      Ilovani yuklab olish
                    </button>
                  )}
                </div>
                <div>
                  <small>{date(x.publishAt)}</small>
                  <p>
                    {(x.requireAck ? x.acknowledgedAt : x.readAt) ? (
                      <span className={p.badge} data-tone="green">
                        O‘qilgan
                      </span>
                    ) : (
                      <button
                        className={p.button}
                        style={{ background: "#16233f", color: "white" }}
                        disabled={busy}
                        onClick={() => void read(x)}
                      >
                        O‘qidim
                      </button>
                    )}
                  </p>
                </div>
              </article>
            ))}
            {!data.items.length && (
              <p className={p.empty}>Siz uchun faol e’lon yo‘q.</p>
            )}
            <div className={p.filters}>
              <button
                className={p.button}
                disabled={page === 1 || busy}
                onClick={() => setPage((n) => n - 1)}
              >
                Oldingi
              </button>
              <small>
                {page}-sahifa · {data.total} ta yozuv
              </small>
              <button
                className={p.button}
                disabled={!data.hasNext || busy}
                onClick={() => setPage((n) => n + 1)}
              >
                Keyingi
              </button>
            </div>
          </section>
          <section className={p.card}>
            <h2>{tab === "calendar" ? "Taqvim haqida" : "Muhim e’lonlar"}</h2>
            {data.items
              .filter((x) => x.pinned)
              .map((x) => (
                <div className={p.kv} key={x.id}>
                  <span>{x.title}</span>
                  <small>{date(x.publishAt)}</small>
                </div>
              ))}
            <p className={p.muted}>
              Sizga yuborilgan e’lonlar ko‘rsatiladi. E’lonning sanasi — e’lon
              qilingan sana.
            </p>
          </section>
        </div>
      )}
    </div>
  );
}
