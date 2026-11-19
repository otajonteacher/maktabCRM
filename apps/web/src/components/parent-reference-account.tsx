"use client";
import { FormEvent, useRef, useState, useEffect } from "react";
import Link from "next/link";
import { api } from "@/lib/api";
import {
  ParentMeta,
  ParentMessages,
  parentPost,
  parentLink,
} from "@/lib/parent-portal";
import {
  v,
  Header,
  Button,
  Tabs,
  Pills,
  Card,
  Badge,
  Status,
  Table,
  Empty,
  Notice,
  Modal,
  useData,
  Load,
  useAction,
  shortDate,
  fullDate,
  names,
  Pager,
} from "./parent-reference-ui";
type Preferences = {
  attendance: boolean;
  grades: boolean;
  discipline: boolean;
  announcements: boolean;
  cabinet: boolean;
  sms: boolean;
  version: number;
};
function PreferencesPage({
  meta,
  onTab,
}: {
  meta: ParentMeta;
  onTab: (tab: string) => void;
}) {
  const d = useData<Preferences>("/bulletin/preferences"),
    [draft, setDraft] = useState<Preferences | null>(null),
    [done, setDone] = useState(""),
    action = useAction();
  useEffect(() => {
    if (d.data) setDraft(d.data);
  }, [d.data]);
  function toggle(key: keyof Omit<Preferences, "version">) {
    if (draft) setDraft({ ...draft, [key]: !draft[key] });
  }
  async function save(e: FormEvent) {
    e.preventDefault();
    if (!draft) return;
    setDone("");
    await action.run(async () => {
      const {
        attendance,
        grades,
        discipline,
        announcements,
        cabinet,
        sms,
        version,
      } = draft;
      setDraft(
        await api<Preferences>(
          "/bulletin/preferences",
          parentPost({
            attendance,
            grades,
            discipline,
            announcements,
            cabinet,
            sms,
            version,
          }),
        ),
      );
      setDone("Xabar sozlamalari saqlandi.");
    });
  }
  const row = (
    key: keyof Omit<Preferences, "version">,
    label: string,
    hint?: string,
  ) => (
    <label className={v.toggleRow} key={key}>
      <span>
        {label}
        {hint && <small style={{ display: "block" }}>{hint}</small>}
      </span>
      <input
        className={v.switch}
        type="checkbox"
        aria-label={label}
        checked={draft?.[key] ?? false}
        disabled={action.busy}
        onChange={() => toggle(key)}
      />
    </label>
  );
  return (
    <form className={v.page} onSubmit={save}>
      <Header
        title="Xabarlar va e’lonlar"
        subtitle="Qaysi xabarlar va qaysi kanal orqali kelsin"
        actions={
          <Button type="submit" disabled={!draft || action.busy}>
            Saqlash
          </Button>
        }
      />
      <Tabs
        items={[
          ["messages", "Xabarlar va e’lonlar"],
          ["settings", "Sozlamalar"],
        ]}
        value="settings"
        onChange={onTab}
      />
      <Load {...d} />
      {draft && (
        <div className={v.two}>
          <Card title="Qaysi xabarlar kelsin">
            {row("attendance", "Davomat", "Farzandingiz kelmadi yoki kechikdi")}
            {row("grades", "Baho va chorak natijasi")}
            {row("discipline", "Intizom (jarima, rag‘bat)")}
            {row("announcements", "E’lonlar")}
            <div className={v.toggleRow}>
              <span>Qarz va to‘lov eslatmasi</span>
              <Badge>🔒 majburiy</Badge>
            </div>
            <div className={v.toggleRow}>
              <span>Shoshilinch xabarlar</span>
              <Badge>🔒 majburiy</Badge>
            </div>
          </Card>
          <Card title="Kanallar">
            {row("cabinet", "Kabinet")}
            {row("sms", "SMS", meta.profile?.phone)}
            <div className={v.toggleRow}>
              <span>Telegram</span>
              <Badge>bot ulanmagan</Badge>
            </div>
            <Notice>
              Majburiy xabarlarni o‘chirib bo‘lmaydi. SMS mazmuni maktabning
              xabar siyosatiga muvofiq yuboriladi.
            </Notice>
          </Card>
        </div>
      )}
      {action.error && <Notice tone="red">{action.error}</Notice>}
      {done && <Notice tone="green">{done}</Notice>}
    </form>
  );
}
export function ParentMessagesPage({
  meta,
  settings = false,
}: {
  meta: ParentMeta;
  settings?: boolean;
}) {
  const child = meta.children.find((c) => c.id === meta.childId)!,
    [tab, setTab] = useState(settings ? "settings" : "messages"),
    [filter, setFilter] = useState("ALL"),
    [page, setPage] = useState(1),
    [selected, setSelected] = useState(""),
    [revision, refresh] = useState(0),
    action = useAction(),
    d = useData<ParentMessages>(
      tab === "messages"
        ? "/parent-portal/messages?studentId=" + child.id + "&page=" + page
        : null,
      revision,
    ),
    items =
      d.data?.items.filter((m) =>
        filter === "ALL" || filter === "ANNOUNCEMENT"
          ? filter === "ALL" || m.kind === "ANNOUNCEMENT"
          : m.kind !== "ANNOUNCEMENT",
      ) ?? [],
    message = items.find((m) => m.receiptId === selected) ?? items[0];
  async function markAll() {
    let more = true,
      passes = 0;
    while (more && passes++ < 20) {
      const r = await api<{ marked: number; hasNext: boolean }>(
        "/parent-portal/messages/read-all",
        parentPost({ studentId: child.id }),
      );
      more = r.hasNext;
    }
    refresh((n) => n + 1);
  }
  if (tab === "settings") return <PreferencesPage meta={meta} onTab={setTab} />;
  return (
    <div className={v.page}>
      <Header
        title="Xabarlar va e’lonlar"
        subtitle="Maktabdan kelgan xabarlar. Bir tomonlama: javob yozib bo‘lmaydi."
        actions={
          <Button
            disabled={action.busy || !d.data?.unread}
            onClick={() => void action.run(markAll)}
          >
            Hammasini o‘qilgan deb belgilash
          </Button>
        }
      />
      <Tabs
        items={[
          ["messages", "Xabarlar va e’lonlar"],
          ["settings", "Sozlamalar"],
        ]}
        value={tab}
        onChange={setTab}
      />
      {action.error && <Notice tone="red">{action.error}</Notice>}
      <Load {...d} />
      {d.data && (
        <>
          <div className={v.inbox}>
            <aside className={v.inboxList}>
              <div>
                <Pills
                  label="Xabar turi"
                  items={[
                    { id: "ALL", name: "Hammasi" },
                    { id: "MESSAGE", name: "Xabarlar" },
                    { id: "ANNOUNCEMENT", name: "E’lonlar" },
                  ]}
                  value={filter}
                  onChange={(value) => {
                    setFilter(value);
                    setSelected("");
                  }}
                />
              </div>
              {items.map((m) => (
                <button
                  className={v.message}
                  key={m.receiptId}
                  aria-pressed={m.receiptId === message?.receiptId}
                  onClick={() => setSelected(m.receiptId)}
                >
                  <span>
                    <Badge tone={m.kind === "ANNOUNCEMENT" ? "amber" : "blue"}>
                      {m.kind === "ANNOUNCEMENT" ? "E’lon" : "Xabar"}
                    </Badge>
                    <small>{shortDate(m.publishAt)}</small>
                  </span>
                  <strong>{m.title}</strong>
                  {!m.readAt && <small>O‘qilmagan</small>}
                </button>
              ))}
              {!items.length && (
                <div>
                  <Empty>Xabar topilmadi.</Empty>
                </div>
              )}
            </aside>
            <article className={v.messageBody}>
              {message ? (
                <>
                  <Badge tone={message.mandatory ? "amber" : "blue"}>
                    {message.mandatory
                      ? "🔒 majburiy"
                      : message.kind === "ANNOUNCEMENT"
                        ? "E’lon"
                        : "Xabar"}
                  </Badge>{" "}
                  <small>
                    {fullDate(message.publishAt)}
                    {message.eventAt
                      ? " · Tadbir: " + fullDate(message.eventAt)
                      : ""}
                  </small>
                  <h2>{message.title}</h2>
                  <p>{message.body}</p>
                  {!message.readAt ||
                  (message.requireAck && !message.acknowledgedAt) ? (
                    <Button
                      primary
                      disabled={action.busy}
                      onClick={() =>
                        void action.run(async () => {
                          await api(
                            "/bulletin/inbox/" +
                              message.receiptId +
                              (message.requireAck ? "/ack" : "/read"),
                            parentPost({}),
                          );
                          refresh((n) => n + 1);
                        })
                      }
                    >
                      O‘qidim
                    </Button>
                  ) : (
                    <Badge tone="green">O‘qilgan ✓</Badge>
                  )}
                  <Notice>
                    Xabarlarga javob yozib bo‘lmaydi. Savol bo‘lsa, sinf
                    rahbari: {meta.homeroom ?? "maktab ma’muriyati"}.
                  </Notice>
                </>
              ) : (
                <Empty>Xabarni tanlang.</Empty>
              )}
            </article>
          </div>
          <Pager page={page} hasNext={d.data.hasNext} setPage={setPage} />
        </>
      )}
    </div>
  );
}
export function ParentLinkRequest({ onClose }: { onClose: () => void }) {
  const [child, setChild] = useState(""),
    [note, setNote] = useState(""),
    [done, setDone] = useState(false),
    action = useAction(),
    key = useRef(crypto.randomUUID());
  return (
    <Modal
      title="Yangi farzand ulash so‘rovi"
      subtitle="Ulanishni faqat maktab tasdiqlaydi"
      onClose={onClose}
      busy={action.busy}
    >
      {done ? (
        <>
          <Notice tone="green">
            So‘rov maktabga yuborildi. Maktab bog‘lanishni tekshirgach, farzand
            kabinetingizda ko‘rinadi.
          </Notice>
          <footer>
            <Button primary onClick={onClose}>
              Yopish
            </Button>
          </footer>
        </>
      ) : (
        <form
          className={v.form}
          onSubmit={(e) => {
            e.preventDefault();
            void action.run(async () => {
              await api(
                "/parent-portal/profile/link-request",
                parentPost({
                  requestKey: key.current,
                  childLabel: child,
                  note,
                }),
              );
              setDone(true);
            });
          }}
        >
          <label>
            Farzandning F.I.O. yoki o‘quvchi kodi *
            <input
              required
              minLength={3}
              maxLength={150}
              value={child}
              disabled={action.busy}
              onChange={(e) => setChild(e.target.value)}
            />
          </label>
          <label>
            Izoh
            <textarea
              maxLength={300}
              value={note}
              disabled={action.busy}
              onChange={(e) => setNote(e.target.value)}
            />
          </label>
          <Notice>
            So‘rov yuborish farzand ma’lumotlariga avtomatik kirish huquqini
            bermaydi.
          </Notice>
          {action.error && <Notice tone="red">{action.error}</Notice>}
          <footer>
            <Button disabled={action.busy} onClick={onClose}>
              Bekor qilish
            </Button>
            <Button primary type="submit" disabled={action.busy}>
              So‘rov yuborish
            </Button>
          </footer>
        </form>
      )}
    </Modal>
  );
}
export function ParentChildPicker({
  meta,
  onClose,
  onSelect,
}: {
  meta: ParentMeta;
  onClose: () => void;
  onSelect: (id: string) => void;
}) {
  const [request, setRequest] = useState(false);
  if (request) return <ParentLinkRequest onClose={onClose} />;
  return (
    <Modal
      compact
      title="Farzandni tanlang"
      subtitle="Yuqoridagi menyudan ham almashtirish mumkin"
      onClose={onClose}
    >
      {meta.children.map((c) => (
        <button
          className={v.childChoice}
          key={c.id}
          aria-pressed={c.id === meta.childId}
          onClick={() => onSelect(c.id)}
        >
          <span>
            {c.name
              .split(" ")
              .slice(0, 2)
              .map((w) => w[0])
              .join("")}
          </span>
          <div>
            <strong>{c.name}</strong>
            <small>
              {c.class?.code ?? "Sinf biriktirilmagan"}
              {c.id === meta.childId ? " · hozir ko‘rsatilmoqda" : ""}
            </small>
          </div>
          {c.id === meta.childId && <Badge tone="green">✓</Badge>}
        </button>
      ))}
      <Button onClick={() => setRequest(true)}>
        Yangi farzand ulash so‘rovi
      </Button>
      <p style={{ marginTop: 10 }}>
        <small>Ulanishni maktab tasdiqlaydi.</small>
      </p>
    </Modal>
  );
}
type Sessions = {
  items: {
    id: string;
    device: string;
    ip: string | null;
    current: boolean;
    lastSeenAt: string;
    createdAt: string;
    version: number;
  }[];
  page: number;
  hasNext: boolean;
};
type Views = {
  views: { actorRole: string; createdAt: string; action: string }[];
  counts?: { actorRole: string; count: number }[];
  hasNext: boolean;
};
type Logins = {
  items: { createdAt: string; device: string; result: string }[];
  hasNext: boolean;
};
export function ParentProfilePage({
  meta,
  name,
  security = false,
}: {
  meta: ParentMeta;
  name: string;
  security?: boolean;
}) {
  const child = meta.children.find((c) => c.id === meta.childId)!,
    [tab, setTab] = useState(security ? "security" : "profile"),
    [request, setRequest] = useState(false),
    [rev, refresh] = useState(0),
    [page, setPage] = useState(1),
    [loginPage, setLoginPage] = useState(1),
    action = useAction(),
    sessions = useData<Sessions>(
      tab === "security"
        ? "/parent-portal/security/sessions?page=" + page
        : null,
      rev,
    ),
    views = useData<Views>(
      tab === "security"
        ? "/parent-portal/security?studentId=" + child.id
        : null,
      rev,
    ),
    logins = useData<Logins>(
      tab === "security"
        ? "/parent-portal/security/logins?page=" + loginPage
        : null,
      rev,
    );
  async function logoutAll() {
    await api("/parent-portal/security/logout-all", parentPost({}));
    window.location.assign("/login");
  }
  const counts = views.data?.counts ?? [];
  return (
    <div className={v.page}>
      <Header
        title="Profil"
        subtitle={
          tab === "profile"
            ? (meta.profile
                ? [
                    meta.profile.lastName,
                    meta.profile.firstName,
                    meta.profile.middleName,
                  ]
                    .filter(Boolean)
                    .join(" ")
                : name) + " · ota-ona / vasiy"
            : "Xavfsizlik va maxfiylik"
        }
        actions={
          tab === "profile" ? (
            <Button
              onClick={() =>
                void action.run(async () => {
                  await api("/auth/logout", parentPost({}));
                  window.location.assign("/login");
                })
              }
            >
              Chiqish
            </Button>
          ) : (
            <Button
              disabled={action.busy}
              onClick={() => void action.run(logoutAll)}
            >
              Hamma qurilmadan chiqish
            </Button>
          )
        }
      />
      <Tabs
        items={[
          ["profile", "Profil"],
          ["security", "Xavfsizlik"],
        ]}
        value={tab}
        onChange={setTab}
      />
      {action.error && <Notice tone="red">{action.error}</Notice>}
      {tab === "profile" ? (
        <div className={v.two}>
          <Card title="Mening ma’lumotlarim">
            <div className={v.fact}>
              <span>F.I.O.</span>
              <strong>
                {meta.profile
                  ? [
                      meta.profile.lastName,
                      meta.profile.firstName,
                      meta.profile.middleName,
                    ]
                      .filter(Boolean)
                      .join(" ")
                  : name}
              </strong>
            </div>
            <div className={v.fact}>
              <span>Telefon</span>
              <strong>{meta.profile?.phone || "Mavjud emas"}</strong>
            </div>
            <div className={v.fact}>
              <span>Rol</span>
              <strong>{names[child.relationship] ?? "Ota-ona / vasiy"}</strong>
            </div>
            <p style={{ marginTop: 10 }}>
              <small>
                Telefon raqamini faqat maktab orqali o‘zgartirish mumkin.
              </small>
            </p>
          </Card>
          <Card title="Farzandlarim">
            {meta.children.map((c) => (
              <div className={v.row} key={c.id}>
                <div>
                  <Link
                    className={v.textButton}
                    href={parentLink("profile", c.id)}
                  >
                    {c.name}
                  </Link>
                  <small>{c.class?.code ?? "Sinf biriktirilmagan"}</small>
                </div>
                <Badge tone="green">bog‘langan ✓</Badge>
              </div>
            ))}
            <p style={{ margin: "9px 0" }}>
              <small>Farzandga bog‘lanishni faqat maktab tasdiqlaydi.</small>
            </p>
            <Button onClick={() => setRequest(true)}>
              Yangi farzand ulash so‘rovi
            </Button>
          </Card>
        </div>
      ) : (
        <>
          <div className={v.actions}>
            <Link className={v.button} href="/account/password">
              Parolni almashtirish
            </Link>
          </div>
          <div className={v.two}>
            <Card title="Faol qurilmalar">
              <Load {...sessions} />
              <Table heads={["Qurilma", "Oxirgi faollik", "Amal"]}>
                {sessions.data?.items.map((s) => (
                  <tr key={s.id}>
                    <td>
                      {s.device}{" "}
                      {s.current && <Badge tone="green">joriy</Badge>}
                    </td>
                    <td>{fullDate(s.lastSeenAt)}</td>
                    <td>
                      {s.current ? (
                        "—"
                      ) : (
                        <Button
                          disabled={action.busy}
                          onClick={() =>
                            void action.run(async () => {
                              await api(
                                "/parent-portal/security/sessions/" +
                                  s.id +
                                  "/revoke",
                                parentPost({ version: s.version }),
                              );
                              refresh((n) => n + 1);
                            })
                          }
                        >
                          Chiqarish
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </Table>
              <Pager
                page={page}
                hasNext={!!sessions.data?.hasNext}
                setPage={setPage}
              />
            </Card>
            <Card title="Ma’lumotlarimni kim ko‘rdi">
              <Load {...views} />
              <Table heads={["Rol", "Oxirgi 30 kun"]}>
                {counts.map((c, i) => (
                  <tr key={i}>
                    <td>{names[c.actorRole] ?? "Maktab xodimi"}</td>
                    <td>{c.count} marta</td>
                  </tr>
                ))}
              </Table>
              {views.data && !counts.length && <Empty>Qayd topilmadi.</Empty>}
              <Notice tone="green">
                Rol bo‘yicha ko‘rsatiladi, xodim ismi ko‘rsatilmaydi.
              </Notice>
            </Card>
          </div>
          <Card title="Oxirgi kirishlar">
            <Load {...logins} />
            <Table heads={["Vaqt", "Qurilma", "Natija"]}>
              {logins.data?.items.map((l, i) => (
                <tr key={i}>
                  <td>
                    {new Date(l.createdAt).toLocaleString("uz-UZ", {
                      timeZone: "Asia/Tashkent",
                      day: "2-digit",
                      month: "2-digit",
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </td>
                  <td>{l.device}</td>
                  <td>
                    <Badge tone={l.result === "SUCCESS" ? "green" : "amber"}>
                      {l.result === "SUCCESS"
                        ? "muvaffaqiyatli"
                        : "kirish rad etilgan"}
                    </Badge>
                  </td>
                </tr>
              ))}
            </Table>
            {logins.data && !logins.data.items.length && <Empty />}
            <Pager
              page={loginPage}
              hasNext={!!logins.data?.hasNext}
              setPage={setLoginPage}
            />
          </Card>
        </>
      )}
      {request && <ParentLinkRequest onClose={() => setRequest(false)} />}
    </div>
  );
}
