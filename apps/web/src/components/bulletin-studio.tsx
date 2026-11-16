"use client";
import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { ArrowDownToLine, Pencil, Pin, Plus, Archive } from "lucide-react";
import { api } from "@/lib/api";
import {
  Catalog,
  Data,
  Detail,
  Kind,
  Post,
  Preview,
  Write,
  date,
  labels,
  monthNow,
  num,
  percent,
  privateFile,
  send,
  textError,
} from "@/lib/bulletin";
import { Automatic, SettingsPanel, Templates } from "./bulletin-admin";
import { Compose } from "./bulletin-compose";
import {
  Badge,
  Banner,
  Calendar,
  Delivery,
  Empty,
  Metrics,
  Modal,
  Pager,
  TelegramWarning,
} from "./bulletin-parts";
import { PostDetails } from "./bulletin-details";
import s from "./bulletin.module.css";
const messageTabs = [
  ["sent", "Yuborilganlar"],
  ["scheduled", "Rejalashtirilgan"],
  ["automatic", "Avtomatik"],
  ["templates", "Shablonlar"],
  ["delivery", "Yetkazilish hisoboti"],
  ["settings", "Sozlamalar"],
];
const announcementTabs = [
  ["active", "Faol"],
  ["scheduled", "Rejalashtirilgan"],
  ["draft", "Qoralama"],
  ["archive", "Arxiv"],
  ["calendar", "Taqvim"],
];
type Action = {
  post: Post;
  action: "approve" | "submit" | "reject" | "cancel";
  preview?: Preview;
  key: string;
};
export function BulletinStudio({ kind }: { kind: Kind }) {
  const ann = kind === "ANNOUNCEMENT";
  const requestedTab = useSearchParams().get("tab");
  const [tab, setTab] = useState(ann ? "active" : "sent"),
    [catalog, setCatalog] = useState<Catalog | null>(null),
    [data, setData] = useState<Data | null>(null),
    [error, setError] = useState(""),
    [catalogError, setCatalogError] = useState(""),
    [notice, setNotice] = useState(""),
    [revision, setRevision] = useState(0),
    [month, setMonth] = useState(monthNow),
    [category, setCategory] = useState(""),
    [channel, setChannel] = useState(""),
    [status, setStatus] = useState(""),
    [search, setSearch] = useState(""),
    [page, setPage] = useState(1),
    [busy, setBusy] = useState(false),
    [compose, setCompose] = useState(false),
    [edit, setEdit] = useState<Detail | undefined>(),
    [detailId, setDetailId] = useState(""),
    [action, setAction] = useState<Action | null>(null),
    [reason, setReason] = useState(""),
    [exportOpen, setExportOpen] = useState(false);
  const [initial, setInitial] = useState<Partial<Write>>();
  useEffect(() => {
    const allowed = (ann ? announcementTabs : messageTabs).some(([id]) => id === requestedTab);
    setTab(allowed && (requestedTab !== "settings" || catalog?.access.settings)
      ? requestedTab! : ann ? "active" : "sent");
  }, [requestedTab, ann, catalog?.access.settings]);
  useEffect(() => {
    if (!catalog) return;
    const url = new URL(window.location.href),
      studentId = url.searchParams.get("studentId"),
      post = url.searchParams.get("post");
    if (post && /^[a-f0-9-]{36}$/i.test(post)) setDetailId(post);
    if (!studentId || kind !== "MESSAGE") return;
    const c = new AbortController();
    api<Partial<Write>>(
      "/bulletin/context?" +
        new URLSearchParams({
          studentId,
          category: url.searchParams.get("category") ?? "ATTENDANCE",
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
        if (!c.signal.aborted) setError(textError(e));
      });
    return () => c.abort();
  }, [!!catalog, kind]);
  const query = new URLSearchParams({
    kind,
    tab,
    month,
    page: String(page),
    ...(category ? { category } : {}),
    ...(channel ? { channel } : {}),
    ...(status ? { status } : {}),
    ...(search ? { search } : {}),
  }).toString();
  useEffect(() => {
    const c = new AbortController();
    setError("");
    setCatalogError("");
    api<Catalog>("/bulletin/catalog", { signal: c.signal })
      .then((d) => {
        if (!c.signal.aborted) setCatalog(d);
      })
      .catch((e) => {
        if (!c.signal.aborted) setCatalogError(textError(e));
      });
    return () => c.abort();
  }, [revision]);
  useEffect(() => {
    const c = new AbortController();
    setData(null);
    const timer = setTimeout(
      () =>
        api<Data>("/bulletin/data?" + query, { signal: c.signal })
          .then((d) => {
            if (!c.signal.aborted) setData(d);
          })
          .catch((e) => {
            if (!c.signal.aborted) setError(textError(e));
          }),
      180,
    );
    return () => {
      clearTimeout(timer);
      c.abort();
    };
  }, [query, revision]);
  function changed() {
    setRevision((v) => v + 1);
    setCompose(false);
    setEdit(undefined);
    setAction(null);
    setNotice("Amal saqlandi. Tarix o‘zgarishlar jurnaliga yozildi.");
    window.dispatchEvent(new Event("community-inbox-updated"));
  }
  function changeTab(t: string) {
    setTab(t);
    setPage(1);
    setStatus("");
    setSearch("");
    setNotice("");
  }
  async function openEdit(p: Post) {
    setBusy(true);
    setError("");
    try {
      const d = await api<Detail>("/bulletin/posts/" + p.id);
      setEdit(d);
      setCompose(true);
    } catch (e) {
      setError(textError(e));
    } finally {
      setBusy(false);
    }
  }
  async function prepareAction(p: Post, a: Action["action"]) {
    setBusy(true);
    setError("");
    try {
      const preview = ["approve", "submit"].includes(a)
        ? await send<Preview>("/bulletin/posts/" + p.id + "/ready", {})
        : undefined;
      setAction({ post: p, action: a, preview, key: crypto.randomUUID() });
      setReason("");
    } catch (e) {
      setError(textError(e));
    } finally {
      setBusy(false);
    }
  }
  async function decide() {
    if (!action || busy || reason.trim().length < 5) return;
    setBusy(true);
    setError("");
    try {
      await send(`/bulletin/posts/${action.post.id}/${action.action}`, {
        key: action.key,
        version: action.post.version,
        reason,
        ...(action.preview ? { fingerprint: action.preview.fingerprint } : {}),
      });
      changed();
    } catch (e) {
      setError(textError(e));
    } finally {
      setBusy(false);
    }
  }
  async function exportData(format: string) {
    setBusy(true);
    try {
      await privateFile("/bulletin/export", "axborotnoma." + format, {
        kind,
        tab,
        month,
        page: 1,
        ...(category ? { category } : {}),
        ...(channel ? { channel } : {}),
        ...(status ? { status } : {}),
        ...(search ? { search } : {}),
        format,
        masked: true,
      });
      setExportOpen(false);
    } catch (e) {
      setError(textError(e));
    } finally {
      setBusy(false);
    }
  }
  const tabs = (ann ? announcementTabs : messageTabs).filter(
    ([id]) => id !== "settings" || catalog?.access.settings,
  );
  return (
    <div className={s.studio}>
      <div className={s.crumb}>
        Axborotnoma › {ann ? "E’lonlar" : "Xabarlar"}
      </div>
      <header className={s.heading}>
        <div>
          <h1>{ann ? "E’lonlar" : "Xabarlar"}</h1>
          <p>
            {ann
              ? "Maktab e’lonlari · kabinet lentasi, Bosh sahifa va Telegram kanal"
              : "Ota-onalar, o‘quvchilar va xodimlarga bir tomonlama xabarlar"}
          </p>
        </div>
        <div className={s.actions}>
          {catalog?.access.export && (
            <button onClick={() => setExportOpen(true)}>
              <ArrowDownToLine size={13} /> Eksport
            </button>
          )}
          <button
            className={s.primary}
            disabled={
              !catalog ||
              busy ||
              (ann &&
                catalog.access.mode === "TEACHER" &&
                !catalog.access.homeIds.length)
            }
            title={
              ann &&
              catalog?.access.mode === "TEACHER" &&
              !catalog.access.homeIds.length
                ? "E’lon qoralamasini faqat sinf rahbari yaratadi"
                : undefined
            }
            onClick={() => {
              setEdit(undefined);
              setCompose(true);
            }}
          >
            <Plus size={14} />
            {ann ? "Yangi e’lon" : "Yangi xabar"}
          </button>
        </div>
      </header>
      <nav
        className={s.tabs}
        role="tablist"
        aria-label={ann ? "E’lonlar tablari" : "Xabarlar tablari"}
      >
        {tabs.map(([id, title]) => (
          <button
            role="tab"
            id={"bulletin-tab-" + id}
            aria-controls="bulletin-panel"
            aria-selected={tab === id}
            className={s.tab}
            key={id}
            onClick={() => changeTab(id)}
          >
            {title}
            {data?.counts[id] != null
              ? " " + data.counts[id]
              : id === "automatic"
                ? " 11"
                : id === "templates" && catalog
                  ? " " + catalog.templates.length
                  : ""}
          </button>
        ))}
      </nav>
      <TelegramWarning
        settings={
          catalog?.access.settings ? () => changeTab("settings") : undefined
        }
      />
      {catalog?.access.settings &&
        catalog.budget &&
        catalog.budget.limit > 0 &&
        catalog.budget.limit - catalog.budget.reserved <=
          Math.max(1, catalog.budget.limit * 0.1) && (
          <p className={s.warning} role="status">
            SMS segment limiti tugayapti:{" "}
            {num(Math.max(0, catalog.budget.limit - catalog.budget.reserved))}{" "}
            ta qoldi. Sozlamalarda limitni tekshiring.
          </p>
        )}
      {(catalogError || error) && (
        <p className={s.error} role="alert">
          {catalogError || error}
          {catalogError && (
            <>
              {" "}
              <button type="button" onClick={() => setRevision((v) => v + 1)}>
                Qayta urinish
              </button>
            </>
          )}
        </p>
      )}
      {notice && (
        <p className={`${s.note} ${s.success}`} role="status">
          {notice}
        </p>
      )}
      <div
        role="tabpanel"
        id="bulletin-panel"
        aria-labelledby={
          "bulletin-tab-" + (tab === "draft" && !ann ? "sent" : tab)
        }
      >
        {!catalog ? (
          <Empty>
            {catalogError
              ? "Sahifa sozlamalari yuklanmadi. Qayta urinib ko‘ring."
              : "Vakolatlar va tanlovlar yuklanmoqda…"}
          </Empty>
        ) : tab === "automatic" ? (
          <Automatic
            catalog={catalog}
            revision={revision}
            onChanged={changed}
          />
        ) : tab === "templates" ? (
          <Templates catalog={catalog} onChanged={changed} />
        ) : tab === "settings" ? (
          <SettingsPanel
            key={catalog.settings.version}
            catalog={catalog}
            onChanged={changed}
          />
        ) : (
          <>
            {data &&
              !["scheduled", "draft", "archive", "calendar"].includes(tab) &&
              tab !== "delivery" && <Metrics items={data.metrics} />}
            {!["active", "draft", "calendar", "scheduled"].includes(tab) && (
              <div className={s.filters}>
                <input
                  type="month"
                  aria-label="Davr"
                  value={month}
                  onChange={(e) => {
                    if (e.target.value) setMonth(e.target.value);
                    setPage(1);
                  }}
                />
                <select
                  aria-label="Toifa"
                  value={category}
                  onChange={(e) => {
                    setCategory(e.target.value);
                    setPage(1);
                  }}
                >
                  <option value="">Toifa</option>
                  {Object.entries(labels)
                    .filter(([k]) =>
                      catalog.access.mode === "ACCOUNTANT"
                        ? k === "FINANCE"
                        : catalog.access.finance || k !== "FINANCE",
                    )
                    .map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                      </option>
                    ))}
                </select>
                {!ann && (
                  <>
                    <select
                      aria-label="Kanal"
                      value={channel}
                      onChange={(e) => {
                        setChannel(e.target.value);
                        setPage(1);
                      }}
                    >
                      <option value="">Kanal</option>
                      <option value="PLATFORM">Kabinet</option>
                      <option value="SMS">SMS</option>
                      <option disabled>Telegram · bot ulanmagan</option>
                    </select>
                    {tab !== "delivery" && (
                      <select
                        aria-label="Holat"
                        value={status}
                        onChange={(e) => {
                          setStatus(e.target.value);
                          setPage(1);
                        }}
                      >
                        <option value="">Holat</option>
                        <option value="DELIVERED">Yuborildi</option>
                        <option value="PARTIAL">Qisman yetdi</option>
                        <option value="FAILED">Xato</option>
                      </select>
                    )}
                  </>
                )}
                <input
                  type="search"
                  aria-label="Xabar yoki e’lon qidirish"
                  placeholder={
                    ann ? "Sarlavha bo‘yicha…" : "Xabar matni yoki sarlavhasi…"
                  }
                  value={search}
                  maxLength={100}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setPage(1);
                  }}
                />
              </div>
            )}
            {!data ? (
              <section className={s.panel}>
                <Empty>Ma’lumotlar yuklanmoqda…</Empty>
              </section>
            ) : tab === "delivery" ? (
              <Delivery data={data} />
            ) : tab === "calendar" ? (
              <Calendar
                events={data.calendar}
                month={month}
                onMonth={setMonth}
                onOpen={setDetailId}
              />
            ) : tab === "active" ? (
              <div className={s.grid}>
                <section className={s.panel}>
                  <div className={s.panelHeading}>
                    <h3>
                      Faol e’lonlar <small>tartib: muhim, keyin yangi</small>
                    </h3>
                  </div>
                  {data.items.map((p) => (
                    <article className={s.announcement} key={p.id}>
                      <div>
                        <Badge category={p.category} />
                        <h3>
                          {p.pinned && <Pin size={12} />} {p.title}
                        </h3>
                        <p>{p.body}</p>
                        <small>
                          Kimga:{" "}
                          {p.selector?.profileKind === "GUARDIAN"
                            ? "ota-onalar"
                            : p.selector?.profileKind === "STUDENT"
                              ? "o‘quvchilar"
                              : p.selector?.profileKind === "STAFF"
                                ? "xodimlar"
                                : "hamma"}{" "}
                          · <Badge>Kabinet</Badge>{" "}
                          {p.banner && <Badge>Bosh sahifa</Badge>}
                        </small>
                        <small>Telegram kanal (ulanmagan)</small>
                      </div>
                      <aside className={s.announcementAside}>
                        <div>
                          <small>
                            {date(p.publishAt)} – {date(p.expiresAt)}
                          </small>
                          <small>
                            Ko‘rdi <b>{percent(p.seenRate)}</b> · O‘qidim{" "}
                            <b>{percent(p.ackRate)}</b>
                          </small>
                          <span className={s.bar}>
                            <i style={{ width: (p.seenRate ?? 0) + "%" }} />
                          </span>
                        </div>
                        <div className={s.actions} style={{ marginTop: 10 }}>
                          <button onClick={() => setDetailId(p.id)}>
                            Statistika
                          </button>
                          <button
                            className={s.iconButton}
                            aria-label={p.title + " e’lonini tahrirlash"}
                            disabled={busy || p.legacy}
                            onClick={() => openEdit(p)}
                          >
                            <Pencil size={12} />
                          </button>
                          <button
                            className={s.iconButton}
                            aria-label={p.title + " e’lonini arxivlash"}
                            disabled={busy}
                            onClick={() => prepareAction(p, "cancel")}
                          >
                            <Archive size={12} />
                          </button>
                        </div>
                      </aside>
                    </article>
                  ))}
                  {!data.items.length && (
                    <Empty>Hozircha faol e’lon yo‘q.</Empty>
                  )}
                  <Pager
                    page={page}
                    total={data.total}
                    hasNext={data.hasNext}
                    setPage={setPage}
                  />
                </section>
                <aside className={s.panel}>
                  <h3>Bosh sahifada ko‘rinishi</h3>
                  <Banner post={data.banner} />
                  <p className={s.help}>
                    Faqat “muhim” belgisi bor faol e’lon banner bo‘lib chiqadi,
                    boshqalari lentada.
                  </p>
                </aside>
              </div>
            ) : (
              <section className={s.panel}>
                {tab === "scheduled" && (
                  <div className={s.panelHeading}>
                    <h3>
                      {ann
                        ? "Rejalashtirilgan e’lonlar"
                        : "Rejalashtirilgan xabarlar"}
                    </h3>
                    <small>
                      Yuborishdan oldin bekor qilish va vaqtini o‘zgartirish
                      mumkin
                    </small>
                  </div>
                )}
                <div className={s.tableWrap}>
                  <table className={s.table}>
                    <thead>
                      <tr>
                        {(tab === "draft"
                          ? [
                              "Toifa",
                              "Sarlavha",
                              "Kimga",
                              "Holat",
                              "Muallif",
                              "Amal",
                            ]
                          : tab === "scheduled"
                            ? [
                                "Boshlanishi",
                                "Toifa",
                                "Xabar",
                                "Kimga",
                                "Joylanish",
                                "Holat",
                                "Yubordi",
                                "Amal",
                              ]
                            : tab === "archive"
                              ? [
                                  "Tugagan",
                                  "Toifa",
                                  "Sarlavha",
                                  "Ko‘rdi",
                                  "O‘qidim",
                                  "Muallif",
                                  "",
                                ]
                              : [
                                  "Sana",
                                  "Toifa",
                                  "Xabar",
                                  "Kimga",
                                  "Kanal",
                                  "Yetdi",
                                  "O‘qildi",
                                  "Holat",
                                  "",
                                ]
                        ).map((v, i) => (
                          <th key={i}>{v}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {data.items.map((p) => (
                        <tr key={p.id}>
                          {tab === "draft" ? (
                            <>
                              <td>
                                <Badge category={p.category} />
                              </td>
                              <td>{p.title}</td>
                              <td>{num(p.recipients)} kishi</td>
                              <td>
                                <Badge status={p.state} />
                              </td>
                              <td>{p.author}</td>
                              <td>
                                <div className={s.actions}>
                                  {p.state === "PENDING" &&
                                  catalog.access.approve ? (
                                    <>
                                      <button
                                        disabled={busy}
                                        onClick={() =>
                                          prepareAction(p, "approve")
                                        }
                                      >
                                        Tasdiqlash
                                      </button>
                                      <button
                                        disabled={busy}
                                        onClick={() =>
                                          prepareAction(p, "reject")
                                        }
                                      >
                                        Rad etish
                                      </button>
                                    </>
                                  ) : (
                                    <>
                                      <button
                                        disabled={busy}
                                        onClick={() => openEdit(p)}
                                      >
                                        Davom ettirish
                                      </button>
                                      <button
                                        disabled={busy}
                                        onClick={() =>
                                          prepareAction(p, "cancel")
                                        }
                                      >
                                        Bekor qilish
                                      </button>
                                    </>
                                  )}
                                </div>
                              </td>
                            </>
                          ) : tab === "scheduled" ? (
                            <>
                              <td>{date(p.publishAt, true)}</td>
                              <td>
                                <Badge category={p.category} />
                              </td>
                              <td>{p.title}</td>
                              <td>{num(p.recipients)} kishi</td>
                              <td>
                                Kabinet{p.channel === "BOTH" ? " · SMS" : ""}
                                {p.banner ? " · Bosh sahifa" : ""}
                              </td>
                              <td>
                                <Badge
                                  status={
                                    p.state === "PENDING"
                                      ? "PENDING"
                                      : "SCHEDULED"
                                  }
                                />
                              </td>
                              <td>{p.author}</td>
                              <td>
                                <div className={s.actions}>
                                  {p.state === "PENDING" &&
                                  catalog.access.approve ? (
                                    <>
                                      <button
                                        disabled={busy}
                                        onClick={() =>
                                          prepareAction(p, "approve")
                                        }
                                      >
                                        Tasdiqlash
                                      </button>
                                      <button
                                        disabled={busy}
                                        onClick={() =>
                                          prepareAction(p, "reject")
                                        }
                                      >
                                        Rad etish
                                      </button>
                                    </>
                                  ) : (
                                    <>
                                      <button
                                        disabled={busy}
                                        onClick={() => openEdit(p)}
                                      >
                                        Tahrirlash
                                      </button>
                                      <button
                                        disabled={busy}
                                        onClick={() =>
                                          prepareAction(p, "cancel")
                                        }
                                      >
                                        Bekor qilish
                                      </button>
                                    </>
                                  )}
                                </div>
                              </td>
                            </>
                          ) : tab === "archive" ? (
                            <>
                              <td>{date(p.expiresAt ?? p.publishAt)}</td>
                              <td>
                                <Badge category={p.category} />
                              </td>
                              <td>{p.title}</td>
                              <td>{percent(p.seenRate)}</td>
                              <td>{percent(p.ackRate)}</td>
                              <td>{p.author}</td>
                              <td>
                                <button onClick={() => setDetailId(p.id)}>
                                  Ko‘rish
                                </button>
                              </td>
                            </>
                          ) : (
                            <>
                              <td>{date(p.publishAt)}</td>
                              <td>
                                <Badge category={p.category} />
                              </td>
                              <td>
                                {p.title}
                                <small>
                                  {p.author} ·{" "}
                                  {p.legacy
                                    ? "Oldingi tarix"
                                    : p.state === "PENDING"
                                      ? "Tasdiq kutilmoqda"
                                      : "Qo‘lda / avtomatik"}
                                </small>
                              </td>
                              <td>{num(p.recipients)} kishi</td>
                              <td>
                                Kabinet{p.channel === "BOTH" ? " · SMS" : ""}
                              </td>
                              <td>
                                <b>{percent(p.deliveryRate)}</b>
                              </td>
                              <td>
                                <b>{percent(p.readRate)}</b>
                              </td>
                              <td>
                                <Badge status={p.status} />
                              </td>
                              <td>
                                <button onClick={() => setDetailId(p.id)}>
                                  Ko‘rish
                                </button>
                              </td>
                            </>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {!data.items.length && (
                    <Empty>
                      {tab === "sent"
                        ? "Yuborilgan xabarlar hali yo‘q. Yangi xabar yarating yoki qoralamalaringizni oching."
                        : "Bu tabda yozuv yo‘q."}
                    </Empty>
                  )}
                </div>
                <Pager
                  page={page}
                  total={data.total}
                  hasNext={data.hasNext}
                  setPage={setPage}
                />
                {tab === "scheduled" ? (
                  <p className={s.note}>
                    {catalog.settings.approvalThreshold} dan ortiq qabul
                    qiluvchiga qo‘lda xabar zavuch yoki direktor tasdig‘idan
                    keyin yuboriladi. Tinch soatlardagi oddiy xabarlar ertalabga
                    suriladi.
                  </p>
                ) : (
                  <p className={s.help}>
                    Yuborilgan xabar o‘chirilmaydi, tarixda qoladi. Ota-ona
                    xabarga javob yoza olmaydi.
                  </p>
                )}
              </section>
            )}
            {!ann && tab === "sent" && (
              <button onClick={() => changeTab("draft")}>
                Qoralamalar va tasdiq kutilayotganlar ({data?.counts.draft ?? 0}
                )
              </button>
            )}
          </>
        )}
      </div>
      {compose && catalog && (
        <Compose
          kind={kind}
          catalog={catalog}
          detail={edit}
          initial={initial}
          onClose={() => {
            setCompose(false);
            setEdit(undefined);
          }}
          onSaved={changed}
        />
      )}
      {detailId && catalog && (
        <PostDetails
          id={detailId}
          kind={kind}
          catalog={catalog}
          onClose={() => setDetailId("")}
          onChanged={changed}
        />
      )}
      {action && (
        <Modal
          title={
            action.action === "cancel"
              ? "Bekor qilish / arxivlash"
              : action.action === "reject"
                ? "Rad etish"
                : "Yuborishni tasdiqlash"
          }
          subtitle={action.post.title}
          small
          busy={busy}
          onClose={() => setAction(null)}
        >
          {error && (
            <p className={s.error} role="alert">
              {error}
            </p>
          )}
          {action.preview && (
            <p className={s.note}>
              {num(action.preview.summary.recipients)} ta qabul qiluvchi · SMS{" "}
              {num(action.preview.summary.sms)} ta /{" "}
              {num(action.preview.summary.segments)} segment. Telefoni yo‘q:{" "}
              {num(action.preview.summary.missingPhone)}. Taxminiy xarajat:{" "}
              {action.preview.summary.estimatedCost == null
                ? "sozlanmagan"
                : num(action.preview.summary.estimatedCost) + " so‘m"}
              .
            </p>
          )}
          <p>{action.preview?.preview[0]?.body ?? action.post.body}</p>
          <label className={s.field}>
            <span>Qaror sababi *</span>
            <textarea
              minLength={5}
              maxLength={300}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </label>
          <footer className={s.modalFooter}>
            <small>Qaror audit tarixida saqlanadi.</small>
            <button
              className={s.primary}
              disabled={busy || reason.trim().length < 5}
              onClick={decide}
            >
              {busy ? "Bajarilmoqda…" : "Tasdiqlash"}
            </button>
          </footer>
        </Modal>
      )}
      {exportOpen && (
        <Modal
          title="Axborotnomani eksport qilish"
          subtitle="Faqat vakolatingiz va tanlangan filtr doirasidagi yozuvlar."
          small
          onClose={() => setExportOpen(false)}
          busy={busy}
        >
          {error && (
            <p className={s.error} role="alert">
              {error}
            </p>
          )}
          <p>
            Shaxsiy telefonlar eksportga kiritilmaydi. Eksport o‘zgarishlar
            jurnaliga yoziladi.
          </p>
          <div className={s.actions}>
            <button disabled={busy} onClick={() => exportData("xlsx")}>
              ↓ Excel
            </button>
            <button disabled={busy} onClick={() => exportData("pdf")}>
              ↓ PDF
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
