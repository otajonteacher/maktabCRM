"use client";
import { useState } from "react";
import { Row, post, roleNames, when, errorText } from "@/lib/security-studio";
import {
  useSecurity,
  Tabs,
  Metrics,
  Panel,
  Table,
  Tag,
  Pager,
  Empty,
  LoadError,
  Modal,
  ReasonDialog,
} from "./security-ui";
import { InviteDialog, UserProfile } from "./security-users";
import s from "./security.module.css";
const tabs = [
  ["none", "Hisobi yo‘q"],
  ["pending", "Birinchi kirishni kutayotganlar"],
  ["active", "Faol hisoblar"],
  ["leave", "Ta’tilda"],
  ["left", "Ishdan ketganlar"],
  ["orphan", "Yetim hisoblar"],
];
export function HandoverDialog({
  id,
  onClose,
  onChanged,
}: {
  id: string;
  onClose: () => void;
  onChanged: () => void;
}) {
  const load = useSecurity<Row>("/staff/" + id + "/handover"),
    [reason, setReason] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  return (
    <Modal
      title={
        load.data ? "Hisobni yopish: " + load.data.name : "Topshirish ro‘yxati"
      }
      subtitle="Mas’uliyatlar bazadagi haqiqiy biriktirishlardan tekshiriladi"
      onClose={onClose}
      busy={busy}
    >
      {load.error ? (
        <LoadError error={load.error} reload={load.reload} />
      ) : !load.data ? (
        <Empty>Ro‘yxat tekshirilmoqda…</Empty>
      ) : (
        <form
          className={s.form}
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setError("");
            try {
              await post("/staff/" + id + "/close", { reason });
              onChanged();
              onClose();
            } catch (e) {
              setError(errorText(e));
            } finally {
              setBusy(false);
            }
          }}
        >
          {load.data.items.map((x: Row) => (
            <div className={x.complete ? s.note : s.warning} key={x.key}>
              <label className={s.kv}>
                <span>
                  <input type="checkbox" checked={x.complete} readOnly />{" "}
                  {x.label}: {x.count}
                </span>
                {!x.complete && (
                  <a
                    href={
                      x.key === "classes"
                        ? "/dashboard/classes"
                        : x.key === "plans"
                          ? "/dashboard/schedule/assignments"
                          : x.key === "groups"
                            ? "/dashboard/group-list"
                            : "/dashboard/finance"
                    }
                  >
                    Topshirish
                  </a>
                )}
              </label>
              <small>{x.details || "Ochiq biriktirish yo‘q"}</small>
            </div>
          ))}
          <p className={s.note}>
            Hisob bloklanadi va sessiyalar tugaydi. Hisob o‘chirilmaydi, tarix
            saqlanadi. Ro‘yxat to‘liq bo‘lmaguncha yopish tasdiqlanmaydi.
          </p>
          <label>
            Sabab *
            <textarea
              required
              minLength={5}
              maxLength={300}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              rows={2}
            />
          </label>
          {error && (
            <p className={s.error} role="alert">
              {error}
            </p>
          )}
          <footer className={s.modalFoot}>
            <small>Server yuborishdan oldin yana tekshiradi.</small>
            <button type="button" onClick={onClose} disabled={busy}>
              Bekor qilish
            </button>
            <button
              className={s.danger}
              disabled={busy || !load.data.canClose || reason.trim().length < 5}
            >
              {busy ? "Yopilmoqda…" : "Hisobni yopish"}
            </button>
          </footer>
        </form>
      )}
    </Modal>
  );
}
export function SecurityStaff({
  revision,
  onChanged,
}: {
  revision: number;
  onChanged: () => void;
}) {
  const [tab, setTab] = useState("none"),
    [search, setSearch] = useState(""),
    [role, setRole] = useState(""),
    [page, setPage] = useState(1),
    [invite, setInvite] = useState<Row | null>(null),
    [profile, setProfile] = useState(""),
    [handover, setHandover] = useState(""),
    [block, setBlock] = useState<Row | null>(null),
    [cancel, setCancel] = useState<Row | null>(null);
  const q = new URLSearchParams({
      tab,
      page: String(page),
      ...(search ? { search } : {}),
      ...(role ? { role } : {}),
    }),
    load = useSecurity("/staff?" + q, revision),
    data = load.data;
  const columns =
    tab === "orphan"
      ? [
          { title: "Hisob", render: (r: Row) => <strong>{r.name}</strong> },
          {
            title: "Sabab",
            render: (r: Row) =>
              r.employmentStatus === "MISSING"
                ? "Kadrlarda xodim yozuvi topilmadi"
                : "Xodim ketgan, hisob ochiq",
          },
          { title: "Rol", render: (r: Row) => <Tag>{r.roleName}</Tag> },
          {
            title: "Oxirgi kirish",
            render: (r: Row) => when(r.account?.lastLogin),
          },
          {
            title: "Amal",
            render: (r: Row) => (
              <>
                <button
                  className={s.danger}
                  onClick={() => setBlock(r.account)}
                >
                  Darhol bloklash
                </button>
                <button onClick={() => setProfile(r.userId)}>Tekshirish</button>
              </>
            ),
          },
        ]
      : tab === "left"
        ? [
            { title: "Xodim", render: (r: Row) => <strong>{r.name}</strong> },
            { title: "Lavozim", render: (r: Row) => r.position },
            { title: "Ketgan sana", render: (r: Row) => when(r.endDate) },
            {
              title: "Hisob holati",
              render: (r: Row) => (
                <Tag state={r.account?.active ? "PENDING" : "BLOCKED"}>
                  {!r.account
                    ? "Hisob yo‘q"
                    : r.account.active
                      ? "Ochiq"
                      : "Bloklangan"}
                </Tag>
              ),
            },
            {
              title: "Amal",
              render: (r: Row) => (
                <>
                  <button onClick={() => setHandover(r.id)}>Topshirish</button>
                  {r.account?.active ? (
                    <button
                      className={s.danger}
                      onClick={() => setBlock(r.account)}
                    >
                      Bloklash
                    </button>
                  ) : (
                    r.account && (
                      <button onClick={() => setProfile(r.account.id)}>
                        Tarix
                      </button>
                    )
                  )}
                </>
              ),
            },
          ]
        : tab === "leave"
          ? [
              { title: "Xodim", render: (r: Row) => <strong>{r.name}</strong> },
              { title: "Lavozim", render: (r: Row) => r.position },
              {
                title: "Hisob holati",
                render: (r: Row) => (
                  <Tag tone="amber">
                    {r.account?.active ? "Faqat o‘z profili" : "Bloklangan"}
                  </Tag>
                ),
              },
              {
                title: "Amal",
                render: (r: Row) => (
                  <a href="/dashboard/users/sessions?tab=policy">
                    Siyosatni sozlash
                  </a>
                ),
              },
            ]
          : tab === "pending"
            ? [
                {
                  title: "Xodim",
                  render: (r: Row) => <strong>{r.name}</strong>,
                },
                { title: "Telefon (niqobli)", render: (r: Row) => r.phone },
                { title: "Rol", render: (r: Row) => <Tag>{r.roleName}</Tag> },
                {
                  title: "Muddati",
                  render: (r: Row) => when(r.account?.temporaryUntil ?? r.account?.inviteUntil),
                },
                {
                  title: "Amal",
                  render: (r: Row) => (
                    <>
                      {r.account?.inviteId&&<button onClick={() => setInvite(r)}>Login/parol yaratish</button>}
                      <button onClick={()=>setProfile(r.account.id)}>Profil va parolni tiklash</button>
                    </>
                  ),
                },
              ]
            : [
                {
                  title: "Xodim",
                  render: (r: Row) => <strong>{r.name}</strong>,
                },
                { title: "Lavozim", render: (r: Row) => r.position },
                ...(tab === "none"
                  ? [
                      {
                        title: "Telefon (niqobli)",
                        render: (r: Row) => r.phone,
                      },
                    ]
                  : []),
                {
                  title: tab === "none" ? "Tavsiya etilgan rol" : "Rol",
                  render: (r: Row) => (
                    <Tag>{roleNames[r.role] ?? r.roleName}</Tag>
                  ),
                },
                {
                  title: "2FA",
                  render: (r: Row) => (
                    <Tag tone={r.account?.mfa ? "green" : "red"}>
                      {r.account?.mfa ? "2FA yoqiq" : "2FA yo‘q"}
                    </Tag>
                  ),
                },
                ...(tab === "active"
                  ? [
                      {
                        title: "Oxirgi kirish",
                        render: (r: Row) => when(r.account?.lastLogin),
                      },
                      {
                        title: "Sessiya",
                        render: (r: Row) => (r.account?.sessions ?? 0) + " ta",
                      },
                    ]
                  : []),
                {
                  title: "Amal",
                  render: (r: Row) =>
                    tab === "none" ? (
                      <button
                        className={s.primary}
                        onClick={() => setInvite(r)}
                      >
                        Hisob yaratish
                      </button>
                    ) : (
                      <button onClick={() => setProfile(r.account?.id)}>
                        Boshqarish
                      </button>
                    ),
                },
              ];
  return (
    <>
      <Tabs
        items={tabs}
        value={tab}
        counts={data?.counts}
        onChange={(v) => {
          setTab(v);
          setPage(1);
        }}
      />
      {tab === "none" && data?.counts?.none ? (
        <p className={s.warning}>
          {data.counts.none} ta xodimning kirish hisobi yo‘q. Hisob
          yaratilmaguncha kira olmaydi.
        </p>
      ) : tab === "orphan" ? (
        <p className={s.error}>
          Yetim hisoblar: xodim yozuvi yo‘q yoki xodim ketgan, lekin kirish
          hisobi faol. Tekshirib, darhol bloklang.
        </p>
      ) : null}
      {load.error ? (
        <LoadError error={load.error} reload={load.reload} />
      ) : !data ? (
        <Empty>Xodim hisoblari yuklanmoqda…</Empty>
      ) : (
        <>
          <Metrics items={data.metrics} />
          {!["orphan", "left", "leave", "pending"].includes(tab) && (
            <div className={s.filters}>
              <select
                aria-label="Lavozim va rol"
                value={role}
                onChange={(e) => {
                  setRole(e.target.value);
                  setPage(1);
                }}
              >
                <option value="">Rol: hammasi</option>
                {Object.entries(roleNames)
                  .filter(([k]) => !["PARENT", "STUDENT"].includes(k))
                  .map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
              </select>
              <input
                type="search"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Xodim ismi bo‘yicha…"
                aria-label="Xodim qidirish"
              />
            </div>
          )}
          <Panel
            title={tabs.find((x) => x[0] === tab)?.[1] ?? "Xodim hisoblari"}
          >
            <Table items={data.items} columns={columns} />
            {tab === "none" && (
              <small>
                Rol xodimning kadrlar yozuvidan olinadi. Sinf rahbarligi
                ustozlar sahifasidagi biriktirishdan avtomatik aniqlanadi.
              </small>
            )}
            {tab === "pending" && (
              <p className={s.note}>
                Xodim vaqtinchalik login/parol bilan kirib, shaxsiy parol o‘rnatadi.
                Tegishli rollarda autentifikator talab qilinadi. Oldingi taklifni login/parolga o‘tkazish mumkin.
              </p>
            )}
            {tab === "left" && (
              <small>
                Xodim ketganda hisob avtomatik bloklanadi. Qolgan mas’uliyatlar
                topshirish ro‘yxatida ko‘rinadi.
              </small>
            )}
            <Pager data={data} onPage={setPage} />
          </Panel>
        </>
      )}
      {invite && (
        <InviteDialog
          profileId={invite.id}
          onClose={() => setInvite(null)}
          onChanged={onChanged}
        />
      )}
      {profile && (
        <UserProfile
          id={profile}
          onClose={() => setProfile("")}
          onChanged={onChanged}
        />
      )}
      {handover && (
        <HandoverDialog
          id={handover}
          onClose={() => setHandover("")}
          onChanged={onChanged}
        />
      )}
      {block && (
        <ReasonDialog
          title="Hisobni bloklash"
          danger
          description={block.name}
          onClose={() => setBlock(null)}
          onSave={async (reason) => {
            await post("/users/" + block.id + "/state", {
              active: false,
              version: block.version,
              reason,
            });
            setBlock(null);
            onChanged();
          }}
        />
      )}
      {cancel && (
        <ReasonDialog
          title="Taklifni bekor qilish"
          onClose={() => setCancel(null)}
          onSave={async (reason) => {
            await post("/invites/" + cancel.inviteId + "/cancel", {
              version: cancel.inviteVersion ?? 0,
              reason,
            });
            setCancel(null);
            onChanged();
          }}
        />
      )}
    </>
  );
}
