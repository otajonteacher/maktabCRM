"use client";
import { useEffect, useRef, useState } from "react";
import { Pin } from "lucide-react";
import { api } from "@/lib/api";
import {
  Feed,
  Preferences,
  date,
  privateFile,
  send,
  textError,
} from "@/lib/bulletin";
import {
  Badge,
  Empty,
  Mandatory,
  Pager,
  SafeText,
  TelegramWarning,
  Toggle,
} from "./bulletin-parts";
import s from "./bulletin.module.css";
export function BulletinInbox() {
  const [data, setData] = useState<Feed | null>(null),
    [prefs, setPrefs] = useState<Preferences | null>(null),
    [tab, setTab] = useState("all"),
    [page, setPage] = useState(1),
    [revision, setRevision] = useState(0),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const feed = useRef<HTMLElement>(null);
  useEffect(() => {
    const c = new AbortController();
    setData(null);
    Promise.all([
      api<Feed>(`/bulletin/inbox?tab=${tab}&page=${page}`, {
        signal: c.signal,
      }),
      api<Preferences>("/bulletin/preferences", { signal: c.signal }),
    ])
      .then(([d, p]) => {
        if (!c.signal.aborted) {
          setData(d);
          setPrefs(p);
        }
      })
      .catch((e) => {
        if (!c.signal.aborted) setError(textError(e));
      });
    return () => c.abort();
  }, [tab, page, revision]);
  useEffect(() => {
    if (!data || !feed.current) return;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const e of entries)
          if (e.isIntersecting) {
            const receipt = (e.target as HTMLElement).dataset.receipt;
            if (receipt) {
              observer.unobserve(e.target);
              send("/bulletin/inbox/" + receipt + "/seen", {}).catch(() => {});
            }
          }
      },
      { threshold: 0.5 },
    );
    for (const el of feed.current.querySelectorAll("[data-receipt]"))
      observer.observe(el);
    return () => observer.disconnect();
  }, [data]);
  function changed() {
    setRevision((v) => v + 1);
    window.dispatchEvent(new Event("community-inbox-updated"));
  }
  async function mark(id?: string) {
    setBusy(true);
    try {
      if (id) await send("/bulletin/inbox/" + id + "/ack", {});
      else {
        let more = true;
        while (more) {
          const result = await send<{ hasNext: boolean }>(
            "/bulletin/inbox/read-all",
            {},
          );
          more = result.hasNext;
        }
      }
      changed();
    } catch (e) {
      setError(textError(e));
    } finally {
      setBusy(false);
    }
  }
  async function preference(key: keyof Omit<Preferences, "version">) {
    if (!prefs || busy) return;
    setBusy(true);
    try {
      const {
        attendance,
        grades,
        discipline,
        announcements,
        cabinet,
        sms,
        version,
      } = prefs;
      const p = await send<Preferences>("/bulletin/preferences", {
        attendance,
        grades,
        discipline,
        announcements,
        cabinet,
        sms,
        version,
        [key]: !prefs[key],
      });
      setPrefs(p);
    } catch (e) {
      setError(textError(e));
      changed();
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className={s.studio}>
      <div className={s.crumb}>Kabinet › Xabarlar va e’lonlar</div>
      <header className={s.heading}>
        <div>
          <h1>Xabarlar va e’lonlar</h1>
          <p>Shaxsiy xabarlar va maktab e’lonlari</p>
        </div>
        <button disabled={busy || !data?.unread} onClick={() => mark()}>
          Barchasini o‘qilgan deb belgilash
        </button>
      </header>
      <nav className={s.tabs} role="tablist" aria-label="Kabinet lentasi">
        {[
          ["all", "Hammasi"],
          ["messages", "Xabarlar"],
          ["announcements", "E’lonlar"],
        ].map(([k, v]) => (
          <button
            role="tab"
            aria-selected={tab === k}
            aria-controls="personal-feed"
            className={s.tab}
            key={k}
            onClick={() => {
              setTab(k);
              setPage(1);
            }}
          >
            {v}
          </button>
        ))}
      </nav>
      <TelegramWarning />
      {error && (
        <p role="alert" className={s.error}>
          {error}
        </p>
      )}
      <div className={s.grid}>
        <section
          className={s.panel}
          ref={feed}
          id="personal-feed"
          role="tabpanel"
        >
          <h3>Lenta</h3>
          {!data ? (
            <Empty>Yuklanmoqda…</Empty>
          ) : (
            <>
              {data.items.map((p) => (
                <article
                  className={s.feedItem}
                  data-pinned={p.pinned}
                  data-receipt={p.postId && !p.seenAt ? p.receiptId : undefined}
                  key={p.receiptId}
                >
                  <div className={s.feedTop}>
                    <div>
                      {p.pinned && <Pin size={13} />}{" "}
                      <Badge>
                        {p.kind === "ANNOUNCEMENT" ? "E’lon" : "Xabar"}
                      </Badge>{" "}
                      <Badge category={p.category} />{" "}
                      {p.mandatory && <Mandatory />}
                    </div>
                    <small>{date(p.publishAt, true)}</small>
                  </div>
                  <h3>{p.title}</h3>
                  <SafeText text={p.body} />
                  <div className={s.actions} style={{ marginTop: 12 }}>
                    {p.requireAck && !p.acknowledgedAt ? (
                      <button
                        className={s.navy}
                        disabled={busy}
                        onClick={() => mark(p.receiptId)}
                      >
                        O‘qidim
                      </button>
                    ) : p.acknowledgedAt ? (
                      <small>
                        “O‘qidim” tasdiqlandi · {date(p.acknowledgedAt, true)}
                      </small>
                    ) : !p.readAt ? (
                      <button
                        disabled={busy}
                        onClick={async () => {
                          setBusy(true);
                          try {
                            await send(
                              "/bulletin/inbox/" + p.receiptId + "/read",
                              {},
                            );
                            changed();
                          } catch (e) {
                            setError(textError(e));
                          } finally {
                            setBusy(false);
                          }
                        }}
                      >
                        O‘qilgan deb belgilash
                      </button>
                    ) : (
                      <small>O‘qilgan</small>
                    )}
                    {p.attachmentId && (
                      <button
                        onClick={() =>
                          privateFile(
                            "/bulletin/attachments/" + p.attachmentId,
                            "ilova",
                          ).catch((e) => setError(textError(e)))
                        }
                      >
                        Ilovani yuklab olish
                      </button>
                    )}
                  </div>
                </article>
              ))}
              {!data.items.length && <Empty>Siz uchun yangi xabar yo‘q.</Empty>}
              <Pager
                page={page}
                total={data.total}
                hasNext={data.hasNext}
                setPage={setPage}
              />
            </>
          )}
          <p className={s.help}>
            Xabarlarga javob yozib bo‘lmaydi. Savol bo‘lsa, sinf rahbariga
            murojaat qiling.
          </p>
        </section>
        <aside className={s.panel}>
          <h3>Xabar sozlamalari</h3>
          {prefs && (
            <>
              {(
                [
                  ["attendance", "Davomat"],
                  ["grades", "Baho va chorak natijasi"],
                  ["discipline", "Intizom (jarima, rag‘bat)"],
                  ["announcements", "E’lonlar"],
                ] as const
              ).map(([k, v]) => (
                <div className={s.settingRow} key={k}>
                  {v}
                  <Toggle
                    value={prefs[k]}
                    onChange={() => preference(k)}
                    disabled={busy}
                    label={v + " xabarlari"}
                  />
                </div>
              ))}
              <div className={s.settingRow}>
                Qarz va to‘lov eslatmasi
                <Mandatory />
              </div>
              <div className={s.settingRow}>
                Shoshilinch xabarlar
                <Mandatory />
              </div>
              <p className={s.help} style={{ marginTop: 24 }}>
                KANALLAR
              </p>
              {(
                [
                  ["cabinet", "Kabinet"],
                  ["sms", "SMS"],
                ] as const
              ).map(([k, v]) => (
                <div className={s.settingRow} key={k}>
                  {v}
                  <Toggle
                    value={prefs[k]}
                    onChange={() => preference(k)}
                    disabled={busy}
                    label={v + " oddiy xabarlari"}
                  />
                </div>
              ))}
              <div className={s.settingRow}>
                Telegram<Badge>tez orada</Badge>
              </div>
              <p className={s.help}>
                Sozlamalar oddiy xabarlarning kabinet va SMS ko‘rinishiga
                qo‘llanadi. Majburiy xabarlar o‘chirilmaydi.
              </p>
            </>
          )}
        </aside>
      </div>
    </div>
  );
}
export function BulletinHomeBanner() {
  const [data, setData] = useState<{
    id: string;
    title: string;
    body: string;
    href?: string;
  } | null>(null);
  useEffect(() => {
    const c = new AbortController();
    api<typeof data>("/bulletin/banner", { signal: c.signal })
      .then((d) => {
        if (!c.signal.aborted) setData(d);
      })
      .catch(() => {});
    return () => c.abort();
  }, []);
  return data ? (
    <aside className={s.studio}>
      <div className={s.banner}>
        <small>MUHIM E’LON</small>
        <h3>{data.title}</h3>
        <p>{data.body}</p>
        <a href={data.href ?? "/dashboard/inbox"}>Batafsil</a>
      </div>
    </aside>
  ) : null;
}
