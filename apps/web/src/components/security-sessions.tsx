"use client";
import { useEffect, useState } from "react";
import {
  Row,
  post,
  when,
  roleNames,
  errorText,
  actionNames,
} from "@/lib/security-studio";
import {
  useSecurity,
  Tabs,
  Panel,
  Metrics,
  Table,
  Tag,
  Empty,
  LoadError,
  Pager,
  ReasonDialog,
  Switch,
  Modal,
} from "./security-ui";
import s from "./security.module.css";
const tabs = [
  ["active", "Faol sessiyalar"],
  ["devices", "Qurilmalar"],
  ["history", "Kirish tarixi"],
  ["alerts", "Shubhali faollik"],
  ["policy", "Siyosat"],
];
export function EmergencyDialog({
  onClose,
  onChanged,
}: {
  onClose: () => void;
  onChanged: () => void;
}) {
  const load = useSecurity<Row>("/policy"),
    [enabled, setEnabled] = useState(true);
  useEffect(() => {
    if (load.data) setEnabled(!load.data.emergency);
  }, [load.data?.emergency]);
  return (
    <ReasonDialog
      title="🚨 Xavfsizlik rejimi"
      description="Faqat direktor. Moliya va eksport vaqtincha to‘xtatiladi."
      label={
        enabled ? "Xavfsizlik rejimini yoqish" : "Xavfsizlik rejimini o‘chirish"
      }
      danger={enabled}
      onClose={onClose}
      onSave={async (reason) => {
        if (!load.data) throw new Error("Siyosat yuklanishini kuting.");
        await post("/emergency", {
          version: load.data.version,
          enabled,
          reason,
        });
        onChanged();
        onClose();
      }}
    >
      {load.error ? (
        <LoadError error={load.error} reload={load.reload} />
      ) : (
        <>
          <p className={s.error}>
            Ma’lumot sizib chiqishi shubhasi bo‘lganda ishlating. Joriy direktor
            sessiyasi saqlanadi.
          </p>
          {[
            "Barcha boshqa sessiyalarni tugatish",
            "Eksportni bloklash",
            "Moliya modulini yopish",
            "Xavfsizlik hodisasini jurnalga yozish",
          ].map((x) => (
            <label className={s.kv} key={x}>
              <span>
                <input type="checkbox" checked readOnly /> {x}
              </span>
            </label>
          ))}
          <p className={s.note}>
            Himoyalar birgalikda qo‘llanadi. Yangi kirish ham xavfsizlik
            siyosatiga muvofiq tekshiriladi.
          </p>
        </>
      )}
    </ReasonDialog>
  );
}
function PolicyPanel({
  revision,
  onChanged,
}: {
  revision: number;
  onChanged: () => void;
}) {
  const load = useSecurity<Row>("/policy", revision),
    [draft, setDraft] = useState<Row | null>(null),
    [save, setSave] = useState(false);
  useEffect(() => {
    if (load.data) setDraft(load.data);
  }, [load.data]);
  return load.error ? (
    <LoadError error={load.error} reload={load.reload} />
  ) : !draft ? (
    <Empty>Siyosat yuklanmoqda…</Empty>
  ) : (
    <>
      <div className={s.columns}>
        <Panel title="Kirish">
          <div className={s.kv}>
            <span>Kirish usuli</span>
            <strong>Telefon yoki login + parol</strong>
          </div>
          <div className={s.kv}>
            <span>SMS kodi</span>
            <Tag tone="blue">Ishlatilmaydi</Tag>
          </div>
          <div className={s.kv}>
            <span>Qayta tasdiq</span>
            <strong>Autentifikator</strong>
          </div>
          <div className={s.kv}>
            <span>Jurnal saqlash muddati</span>
            <strong>10 yil</strong>
          </div>
        </Panel>
        <Panel title="2FA majburiy rollar">
          <div className={s.chips}>
            {["DIRECTOR", "DEPUTY", "ACCOUNTANT", "CASHIER", "ADMIN"].map(
              (k) => (
                <Tag key={k}>{roleNames[k]}</Tag>
              ),
            )}
          </div>
          <div className={s.kv}>
            <span>O‘qituvchilar uchun ham majburiy</span>
            <Switch
              checked={draft.teacherMfa}
              onChange={(v) => setDraft({ ...draft, teacherMfa: v })}
              label="O‘qituvchilarga 2FA majburiy"
            />
          </div>
          <small>Majburiy rol 2FAni chetlab o‘tmaydi.</small>
        </Panel>
        <Panel title="Sessiya">
          <label className={s.kv}>
            <span>Bo‘sh turganda chiqish (daqiqa)</span>
            <input
              type="number"
              min={15}
              max={90}
              value={draft.idleMinutes}
              onChange={(e) =>
                setDraft({ ...draft, idleMinutes: Number(e.target.value) })
              }
              aria-label="Oddiy sessiya bo‘sh turish muddati"
            />
          </label>
          <label className={s.kv}>
            <span>Moliya rollari (daqiqa)</span>
            <input
              type="number"
              min={5}
              max={15}
              value={draft.financeIdleMinutes}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  financeIdleMinutes: Number(e.target.value),
                })
              }
              aria-label="Moliya sessiyasi bo‘sh turish muddati"
            />
          </label>
          <label className={s.kv}>
            <span>Mutlaq muddat (soat)</span>
            <input
              type="number"
              min={1}
              max={20}
              value={draft.absoluteHours}
              onChange={(e) =>
                setDraft({ ...draft, absoluteHours: Number(e.target.value) })
              }
              aria-label="Sessiyaning mutlaq muddati"
            />
          </label>
          <label className={s.kv}>
            <span>Bir vaqtdagi sessiya</span>
            <input
              type="number"
              min={1}
              max={2}
              value={draft.maxSessions}
              onChange={(e) =>
                setDraft({ ...draft, maxSessions: Number(e.target.value) })
              }
              aria-label="Bir vaqtdagi sessiyalar soni"
            />
          </label>
        </Panel>
      </div>
      <div className={s.split}>
        <Panel title="Qo‘shimcha himoya">
          <label className={s.kv}>
            <span>Ta’til davrida</span>
            <select
              value={draft.leaveMode}
              onChange={(e) =>
                setDraft({ ...draft, leaveMode: e.target.value })
              }
            >
              <option value="PROFILE">Faqat o‘z profili</option>
              <option value="BLOCK">Kirishni cheklash</option>
            </select>
          </label>
          <div className={s.kv}>
            <span>
              Ekranda suv belgisi{" "}
              <small>· moliya sahifalarida ism va vaqt</small>
            </span>
            <Switch
              checked
              label="Moliya suv belgisi majburiy"
              disabled
              onChange={() => {}}
            />
          </div>
          <div className={s.kv}>
            <span>Niqobsiz ota-ona telefoni</span>
            <strong>Faqat zavuch, sabab bilan</strong>
          </div>
          <div className={s.kv}>
            <span>Ikkinchi tasdiqlovchi</span>
            <strong>Zavuch</strong>
          </div>
        </Panel>
        <Panel title="Diqqat">
          <p className={s.warning}>
            Siyosatni faqat direktor parol yoki autentifikator bilan qayta
            tasdiqlab o‘zgartiradi. Boshqa ochiq sessiyalar tugatiladi, amal
            jurnalga yoziladi.
          </p>
          <button className={s.primary} onClick={() => setSave(true)}>
            Saqlash
          </button>
        </Panel>
      </div>
      {save && (
        <ReasonDialog
          title="Sessiya siyosatini saqlash"
          onClose={() => setSave(false)}
          onSave={async (reason) => {
            await post("/policy", {
              version: draft.version,
              idleMinutes: draft.idleMinutes,
              financeIdleMinutes: draft.financeIdleMinutes,
              absoluteHours: draft.absoluteHours,
              maxSessions: draft.maxSessions,
              teacherMfa: draft.teacherMfa,
              leaveMode: draft.leaveMode,
              watermark: true,
              reason,
            });
            setSave(false);
            onChanged();
          }}
        />
      )}
    </>
  );
}
export function SecuritySessions({
  revision,
  onChanged,
  director,
}: {
  revision: number;
  onChanged: () => void;
  director: boolean;
}) {
  const [tab, setTab] = useState("active"),
    [search, setSearch] = useState(""),
    [role, setRole] = useState(""),
    [page, setPage] = useState(1),
    [action, setAction] = useState<Row | null>(null),
    [alertState, setAlertState] = useState("INVESTIGATING");
  useEffect(() => {
    const t = new URL(location.href).searchParams.get("tab");
    if (t && tabs.some(([id]) => id === t) && (t !== "policy" || director)) setTab(t);
  }, [director]);
  const q = new URLSearchParams({
      page: String(page),
      ...(search ? { search } : {}),
      ...(role ? { role } : {}),
    }),
    path =
      tab === "active"
        ? "/sessions"
        : tab === "devices"
          ? "/devices"
          : tab === "history"
            ? "/login-history"
            : tab === "alerts"
              ? "/alerts"
              : "/sessions",
    load = useSecurity(path + "?" + q, revision),
    data = load.data;
  const columns =
    tab === "active"
      ? [
          {
            title: "Foydalanuvchi",
            render: (r: Row) => (
              <>
                <strong>{r.name}</strong>{" "}
                {r.current && <Tag tone="green">joriy</Tag>}
              </>
            ),
          },
          { title: "Rol", render: (r: Row) => <Tag>{r.role}</Tag> },
          { title: "Qurilma", render: (r: Row) => r.device },
          { title: "IP", render: (r: Row) => <code>{r.ip}</code> },
          { title: "Shahar", render: (r: Row) => r.city },
          { title: "Boshlangan", render: (r: Row) => when(r.createdAt) },
          { title: "Oxirgi faollik", render: (r: Row) => when(r.lastSeenAt) },
          {
            title: "Amal",
            render: (r: Row) => (
              <button onClick={() => setAction({ ...r, kind: "session" })}>
                Tugatish
              </button>
            ),
          },
        ]
      : tab === "devices"
        ? [
            {
              title: "Foydalanuvchi",
              render: (r: Row) => <strong>{r.name}</strong>,
            },
            { title: "Qurilma", render: (r: Row) => r.label },
            { title: "Eslab qolingan", render: (r: Row) => when(r.createdAt) },
            { title: "Oxirgi kirish", render: (r: Row) => when(r.lastUsedAt) },
            {
              title: "Amal",
              render: (r: Row) => (
                <button onClick={() => setAction({ ...r, kind: "device" })}>
                  Bekor qilish
                </button>
              ),
            },
          ]
        : [
            { title: "Vaqt", render: (r: Row) => when(r.createdAt) },
            {
              title: "Foydalanuvchi",
              render: (r: Row) => <strong>{r.actorName}</strong>,
            },
            {
              title: "Natija",
              render: (r: Row) => (
                <Tag state={r.result}>{actionNames[r.action] ?? r.action}</Tag>
              ),
            },
            { title: "IP", render: (r: Row) => r.ip },
            { title: "Qurilma", render: (r: Row) => r.device },
          ];
  return (
    <>
      <Tabs
        items={tabs.filter(([k]) => k !== "policy" || director)}
        value={tab}
        onChange={(v) => {
          setTab(v);
          setPage(1);
        }}
      />
      {tab === "policy" ? (
        <PolicyPanel revision={revision} onChanged={onChanged} />
      ) : load.error ? (
        <LoadError error={load.error} reload={load.reload} />
      ) : !data ? (
        <Empty>Sessiya ma’lumotlari yuklanmoqda…</Empty>
      ) : (
        <>
          <Metrics items={data.metrics} />
          {tab === "active" && (
            <div className={s.filters}>
              <input
                type="search"
                aria-label="Sessiya foydalanuvchisini qidirish"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Foydalanuvchi…"
              />
              <select
                aria-label="Sessiya roli"
                value={role}
                onChange={(e) => {
                  setRole(e.target.value);
                  setPage(1);
                }}
              >
                <option value="">Rol</option>
                {Object.entries(roleNames).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
              <select aria-label="Shahar" disabled>
                <option>Shahar: aniqlanmagan</option>
              </select>
            </div>
          )}
          {tab === "alerts" ? (
            <Panel title="Shubhali faollik">
              {data.items.length ? (
                data.items.map((r) => (
                  <article className={s.alertCard} key={r.id}>
                    <div>
                      <Tag tone={r.severity === "HIGH" ? "red" : "amber"}>
                        {r.severity === "HIGH" ? "Yuqori" : "O‘rta"}
                      </Tag>
                      <strong>{r.summary}</strong>
                      <p>
                        {r.name} · {when(r.createdAt)}
                      </p>
                      <Tag state={r.state} />
                    </div>
                    <div className={s.actions}>
                      <button
                        onClick={() => {
                          setAction({ ...r, kind: "alert" });
                          setAlertState("INVESTIGATING");
                        }}
                      >
                        Ko‘rib chiqish
                      </button>
                      {r.userId && (
                        <a href={"/dashboard/users?userId=" + r.userId}>
                          Hisobni tekshirish
                        </a>
                      )}
                    </div>
                  </article>
                ))
              ) : (
                <Empty>Shubhali faollik qayd etilmagan.</Empty>
              )}
              <Pager data={data} onPage={setPage} />
            </Panel>
          ) : (
            <div className={tab === "history" ? s.split : undefined}>
              <Panel
                title={tabs.find((x) => x[0] === tab)?.[1] ?? "Sessiyalar"}
              >
                <Table items={data.items} columns={columns} />
                {tab === "devices" && (
                  <p className={s.note}>
                    Moliya va boshqaruv rollari eslab qolinmaydi. Ishonchli
                    qurilma parol yoki majburiy 2FAni almashtirmaydi.
                  </p>
                )}
                <Pager data={data} onPage={setPage} />
              </Panel>
              {tab === "history" && (
                <Panel title="Muvaffaqiyatsiz urinishlar · 7 kun">
                  <div className={s.barList}>
                    {data.charts?.map((r: Row) => (
                      <div className={s.barRow} key={r.day}>
                        <span>{r.day}</span>
                        <span className={s.track}>
                          <i
                            style={{
                              width:
                                Math.max(
                                  0,
                                  Math.min(
                                    100,
                                    (r.count /
                                      Math.max(
                                        1,
                                        ...data.charts.map((x: Row) => x.count),
                                      )) *
                                      100,
                                  ),
                                ) + "%",
                              background: "#ef745d",
                            }}
                          />
                        </span>
                        <strong>{r.count}</strong>
                      </div>
                    ))}
                  </div>
                  <small>
                    Diagramma haqiqiy kirish hodisalaridan tuzilgan.
                  </small>
                </Panel>
              )}
            </div>
          )}
        </>
      )}
      {action && (
        <ReasonDialog
          title={
            action.kind === "session"
              ? "Sessiyani tugatish"
              : action.kind === "device"
                ? "Qurilmani bekor qilish"
                : "Shubhali faollikni ko‘rib chiqish"
          }
          description={action.name}
          onClose={() => setAction(null)}
          onSave={async (reason) => {
            if (action.kind === "alert")
              await post("/alerts/" + action.id + "/state", {
                version: action.version,
                state: alertState,
                reason,
              });
            else
              await post(
                "/" +
                  (action.kind === "device" ? "devices" : "sessions") +
                  "/" +
                  action.id +
                  "/revoke",
                {
                  ...(action.kind === "session"
                    ? { version: action.version }
                    : {}),
                  reason,
                },
              );
            setAction(null);
            onChanged();
          }}
        >
          {action.kind === "alert" && (
            <label>
              Holat
              <select
                value={alertState}
                onChange={(e) => setAlertState(e.target.value)}
              >
                <option value="INVESTIGATING">Tekshirilmoqda</option>
                <option value="RESOLVED">Hal qilindi</option>
                <option value="FALSE_POSITIVE">Yolg‘on deb belgilash</option>
              </select>
            </label>
          )}
        </ReasonDialog>
      )}
    </>
  );
}
