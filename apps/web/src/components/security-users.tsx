"use client";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import {
  Row,
  SecurityData,
  when,
  roleNames,
  post,
  actionNames,
  errorText,
  scopes,
  moduleNames,
} from "@/lib/security-studio";
import {
  Panel,
  Table,
  Tag,
  Tabs,
  Metrics,
  Pager,
  Empty,
  LoadError,
  useSecurity,
  Modal,
  ReasonDialog,
} from "./security-ui";
import s from "./security.module.css";
import {StaffLoginDialog} from "./staff-login-cards";
const tabs = [
  ["all", "Hammasi"],
  ["staff", "Xodimlar"],
  ["parents", "Ota-onalar"],
  ["students", "O‘quvchilar"],
  ["blocked", "Bloklanganlar"],
  ["pending", "Birinchi kirishni kutayotganlar"],
];
export function InviteDialog(props:{profileId?:string;type?:string;onClose:()=>void;onChanged:()=>void}){
  if((props.type??'STAFF')==='STAFF')return <StaffLoginDialog initialIds={props.profileId?[props.profileId]:[]} autoCreate={!!props.profileId} onClose={props.onClose} onChanged={props.onChanged}/>;
  return <CabinetInviteDialog {...props}/>;
}
function CabinetInviteDialog({
  profileId,
  type = "STAFF",
  onClose,
  onChanged,
}: {
  profileId?: string;
  type?: string;
  onClose: () => void;
  onChanged: () => void;
}) {
  const [selected, setSelected] = useState(profileId ?? ""),
    [search, setSearch] = useState(""),
    [issued, setIssued] = useState<Row | null>(null),
    choices = useSecurity<Row>("/choices?search=" + encodeURIComponent(search));
  if (issued)
    return (
      <Modal
        title="Taklif tayyor"
        onClose={() => {
          onChanged();
          onClose();
        }}
        small
      >
        <p className={s.note}>{issued.message ?? "Tasdiq so‘rovi saqlandi."}</p>
        {issued.url && (
          <>
            <div className={s.secretLink}>{issued.url}</div>
            <p className={s.muted}>
              24 soat amal qiladi. Havolani faqat shu xodimga shaxsiy usulda
              bering.
            </p>
            <button onClick={() => navigator.clipboard.writeText(issued.url)}>
              Havolani nusxalash
            </button>
          </>
        )}
        <footer className={s.modalFoot}>
          <button
            className={s.primary}
            onClick={() => {
              onChanged();
              onClose();
            }}
          >
            Yopish
          </button>
        </footer>
      </Modal>
    );
  return (
    <ReasonDialog
      title={
        type === "STAFF"
          ? "Xodim uchun hisob yaratish"
          : "Kabinet uchun kirish taklifi"
      }
      description="Kadrlar yozuvi bilan bog‘lanadi, bitta xodim bitta hisob"
      label="Taklif yaratish"
      onClose={onClose}
      onSave={async (reason) => {
        if (!selected) throw new Error("Xodimni tanlang.");
        const result = await post("/invites", {
          type,
          profileId: selected,
          reason,
        });
        setIssued(result);
      }}
    >
      {type !== "STAFF" && profileId ? (
        <p className={s.note}>
          Tanlangan shaxsning bazadagi tasdiqlangan profiliga taklif yaratiladi.
        </p>
      ) : (
        <>
          <label>
            Xodimni qidirish
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Ism yoki xodim kodi"
            />
          </label>
          <label>
            Xodim *
            <select
              required
              value={selected}
              onChange={(e) => setSelected(e.target.value)}
            >
              <option value="">Tanlang</option>
              {choices.data?.staff?.map((x: Row) => (
                <option value={x.id} key={x.id}>
                  {x.name} · {x.employeeNo}
                </option>
              ))}
            </select>
          </label>
        </>
      )}
      {choices.error && (
        <LoadError error={choices.error} reload={choices.reload} />
      )}
      <p className={s.note}>
        Rol kadrlar yozuvidan olinadi. Direktor, zavuch, administrator, kassir
        va buxgalter autentifikator ulaydi. SMS yuborilmaydi.
      </p>
    </ReasonDialog>
  );
}
export function UserProfile({
  id,
  onClose,
  onChanged,
}: {
  id: string;
  onClose: () => void;
  onChanged: () => void;
}) {
  const [tab, setTab] = useState("general"),
    [action, setAction] = useState(""),
    [temporary, setTemporary] = useState<{login:string;password:string}|null>(null),
    [revision, setRevision] = useState(0);
  const loaded = useSecurity<Row>("/users/" + id, revision),
    d = loaded.data,
    u = d?.user;
  const closeAction = () => {
    setAction("");
    setRevision((v) => v + 1);
    onChanged();
  };
  return (
    <Modal
      title={u?.name ?? "Foydalanuvchi profili"}
      subtitle={u?.roleName}
      onClose={onClose}
    >
      {loaded.error ? (
        <LoadError error={loaded.error} reload={loaded.reload} />
      ) : !d ? (
        <Empty>Profil yuklanmoqda…</Empty>
      ) : (
        <>
          <div className={s.profileTitle}>
            <span className={s.avatar}>
              {u!.name
                .split(/\s+/)
                .slice(0, 2)
                .map((x: string) => x[0])
                .join("")}
            </span>
            <div>
              <Tag>{u!.roleName}</Tag>
              <Tag state={u!.active ? "ACTIVE" : "BLOCKED"} />
            </div>
          </div>
          <Tabs
            items={[
              ["general", "Umumiy"],
              ["rights", "Rol va huquqlar"],
              ["login", "Kirish tarixi"],
              ["devices", "Qurilmalar"],
              ["audit", "Jurnal"],
            ]}
            value={tab}
            onChange={setTab}
          />
          {tab === "general" ? (
            <>
              <div className={s.kv}>
                <span>Login</span>
                <strong>{u!.login}</strong>
              </div>
              <div className={s.kv}>
                <span>Telefon</span>
                <strong>{u!.phone}</strong>
              </div>
              <div className={s.kv}>
                <span>Holat</span>
                <Tag state={u!.active ? "ACTIVE" : "BLOCKED"} />
              </div>
              <p className={s.note}>
                Shaxsiy parol ko‘rsatilmaydi. Xodim uchun profilidagi parolni tiklashdan, ota-ona/o‘quvchi uchun bir martalik taklifdan foydalaning.
                Hisob o‘chirilmaydi, tarixi saqlanadi.
              </p>
            </>
          ) : tab === "rights" ? (
            <>
              <small>EFFEKTIV HUQUQ: NIMANI KO‘RA VA QILA OLADI</small>
              <Table
                items={d.access.grants}
                columns={[
                  {
                    title: "Modul",
                    render: (r) => moduleNames[r.module] ?? r.module,
                  },
                  {
                    title: "Ko‘rish",
                    render: (r) => (
                      <Tag tone={r.read ? "green" : "blue"}>
                        {r.read ? "ha" : "yo‘q"}
                      </Tag>
                    ),
                  },
                  {
                    title: "Yozish",
                    render: (r) => (
                      <Tag tone={r.create || r.update ? "green" : "blue"}>
                        {r.create || r.update ? "ha" : "yo‘q"}
                      </Tag>
                    ),
                  },
                  {
                    title: "Eksport",
                    render: (r) => (
                      <Tag tone={r.export ? "green" : "blue"}>
                        {r.export ? "ha" : "yo‘q"}
                      </Tag>
                    ),
                  },
                  {
                    title: "Qamrov",
                    render: (r) => scopes[r.scope] ?? r.scope,
                  },
                ]}
              />
              <p className={s.note}>
                “Foydalanuvchi sifatida kirish” imkoniyati yo‘q. Qamrov
                serverdagi haqiqiy sinf, guruh va farzand biriktirishlari bilan
                cheklanadi.
              </p>
            </>
          ) : tab === "devices" ? (
            <Table
              items={d.devices}
              columns={[
                { title: "Qurilma", render: (r) => r.label },
                { title: "Eslab qolingan", render: (r) => when(r.createdAt) },
                { title: "Oxirgi kirish", render: (r) => when(r.lastUsedAt) },
              ]}
            />
          ) : (
            <Table
              items={d.history.filter(
                (x: Row) =>
                  tab === "audit" || /LOGIN|MFA|RECOVERY/.test(x.action),
              )}
              columns={[
                { title: "Vaqt", render: (r) => when(r.createdAt) },
                {
                  title: "Amal",
                  render: (r) => actionNames[r.action] ?? r.action,
                },
                { title: "Obyekt", render: (r) => <small>{r.entityId}</small> },
              ]}
            />
          )}
          <footer className={s.modalFoot}>
            {u!.profileType==='STAFF'&&u!.profileId ? (d.technicalAdmin
              ? <button disabled={!d.canManageState||!u!.active} onClick={()=>setAction('reset')}>Parolni tiklash</button>
              : <a href={'/dashboard/staff?profile='+u!.profileId}>Xodim profilida parolni tiklash</a>)
              : u!.profileType==='STUDENT' && u!.profileId
                ? !d.technicalAdmin && <a href={'/dashboard/students?tab=access&pupil='+u!.profileId}>O‘quvchi parolini tiklash</a>
                : <button disabled={!u!.profileId||u!.role==='DIRECTOR'||d.technicalAdmin&&!d.canManageState} onClick={()=>setAction('invite')}>Kirishni tiklash</button>}

            <button
              disabled={!d.canManageState}
              onClick={() => setAction("sessions")}
            >
              Sessiyalarni tugatish
            </button>
            <button
              className={u!.active ? s.danger : s.primary}
              disabled={u!.role === "DIRECTOR" || !d.canManageState}
              onClick={() => setAction("state")}
            >
              {u!.active ? "Hisobni bloklash" : "Hisobni ochish"}
            </button>
          </footer>
        </>
      )}
      {action === "reset" && u && (
        <ReasonDialog title="Parolni tiklash" description={u.name} onClose={()=>setAction("")}
          onSave={async reason=>{
            setTemporary(await api<{login:string;password:string}>("/staff-logins/users/" + id + "/reset",
              {method:"POST",body:JSON.stringify({version:u.version,reason})}));
            closeAction();
          }}/>
      )}
      {temporary && (
        <Modal title="Vaqtinchalik parol" onClose={()=>setTemporary(null)}>
          <p>Login <strong>{temporary.login}</strong></p>
          <p>Parol <strong>{temporary.password}</strong></p>
          <button className={s.primary} onClick={()=>setTemporary(null)}>Yopish</button>
        </Modal>
      )}
      {action === "invite" && u && (
        <InviteDialog
          profileId={u.profileId}
          type={u.profileType ?? "STAFF"}
          onClose={() => setAction("")}
          onChanged={closeAction}
        />
      )}
      {action === "sessions" && u && (
        <ReasonDialog
          title="Sessiyalarni tugatish"
          description={u.name}
          onClose={() => setAction("")}
          onSave={async (reason) => {
            await post("/users/" + id + "/sessions/revoke", {
              version: u.version,
              reason,
            });
            closeAction();
          }}
        />
      )}
      {action === "state" && u && (
        <ReasonDialog
          title={u.active ? "Hisobni bloklash" : "Hisobni ochish"}
          danger={u.active}
          description="Tarix saqlanadi. Ochiq sessiyalar tugatiladi."
          onClose={() => setAction("")}
          onSave={async (reason) => {
            await post("/users/" + id + "/state", {
              active: !u.active,
              version: u.version,
              reason,
            });
            closeAction();
          }}
        />
      )}
    </Modal>
  );
}
export function SecurityUsers({
  revision,
  onChanged,
  onCreate,
}: {
  revision: number;
  onChanged: () => void;
  onCreate: () => void;
}) {
  useEffect(() => {
    const id = new URL(location.href).searchParams.get("userId");
    if (id && /^[a-f0-9-]{36}$/i.test(id)) setProfile(id);
  }, []);
  const [tab, setTab] = useState("all"),
    [search, setSearch] = useState(""),
    [role, setRole] = useState(""),
    [state, setState] = useState(""),
    [mfa, setMfa] = useState(""),
    [page, setPage] = useState(1),
    [profile, setProfile] = useState(""),
    [resend, setResend] = useState<Row | null>(null),
    [cancel, setCancel] = useState<Row | null>(null);
  const query = new URLSearchParams({
      tab,
      page: String(page),
      ...(search ? { search } : {}),
      ...(role ? { role } : {}),
      ...(state ? { state } : {}),
      ...(mfa ? { mfa } : {}),
    }),
    load = useSecurity("/users?" + query, revision),
    data = load.data;
  const columns =
    tab === "pending"
      ? [
          { title: "Xodim", render: (r: Row) => <strong>{r.name}</strong> },
          { title: "Telefon (niqobli)", render: (r: Row) => r.phone },
          { title: "Rol", render: (r: Row) => <Tag>{r.roleName}</Tag> },
          { title: "Muddati", render: (r: Row) => when(r.temporaryUntil ?? r.inviteUntil) },
          {
            title: "Amal",
            render: (r: Row) => (
              <>
                {r.type==='STAFF'?<>{r.inviteId&&<button onClick={()=>setResend(r)}>Login/parol yaratish</button>}<button onClick={()=>setProfile(r.id)}>Profil va parolni tiklash</button></>:<><button onClick={()=>setResend(r)}>Qayta yuborish</button><button onClick={()=>setCancel(r)}>Bekor qilish</button></>}
              </>
            ),
          },
        ]
      : tab === "blocked"
        ? [
            {
              title: "Foydalanuvchi",
              render: (r: Row) => <strong>{r.name}</strong>,
            },
            {
              title: "Turi",
              render: (r: Row) =>
                r.type === "STAFF"
                  ? "Xodim"
                  : r.type === "PARENT"
                    ? "Ota-ona"
                    : "O‘quvchi",
            },
            { title: "Sabab", render: (r: Row) => r.reason },
            { title: "Kim bloklagan", render: (r: Row) => r.blockedBy },
            {
              title: "Amal",
              render: (r: Row) => (
                <button onClick={() => setProfile(r.id)}>
                  Tarix va boshqaruv
                </button>
              ),
            },
          ]
        : tab === "parents"
          ? [
              {
                title: "Ota-ona",
                render: (r: Row) => <strong>{r.name}</strong>,
              },
              {
                title: "Farzand(lar)",
                render: (r: Row) =>
                  r.children
                    .map((x: Row) => x.name + " · " + x.className)
                    .join(", ") || "Bog‘lanish yo‘q",
              },
              {
                title: "Bog‘lanish",
                render: (r: Row) => (
                  <Tag tone={r.children.length ? "green" : "amber"}>
                    {r.children.length
                      ? "Maktab tasdiqlagan"
                      : "Tasdiqlangan farzand yo‘q"}
                  </Tag>
                ),
              },
              { title: "Oxirgi kirish", render: (r: Row) => when(r.lastLogin) },
              { title: "Holat", render: (r: Row) => <Tag state={r.state} /> },
              {
                title: "",
                render: (r: Row) => (
                  <button onClick={() => setProfile(r.id)}>Profil</button>
                ),
              },
            ]
          : [
              {
                title:
                  tab === "staff"
                    ? "Xodim"
                    : tab === "students"
                      ? "O‘quvchi"
                      : "Ism",
                render: (r: Row) => <strong>{r.name}</strong>,
              },
              {
                title: tab === "staff" ? "Lavozim" : "Turi",
                render: (r: Row) =>
                  tab === "staff"
                    ? r.position
                    : r.type === "STAFF"
                      ? "Xodim"
                      : r.type === "PARENT"
                        ? "Ota-ona"
                        : "O‘quvchi",
              },
              { title: "Telefon (niqobli)", render: (r: Row) => r.phone },
              { title: "Rol", render: (r: Row) => <Tag>{r.roleName}</Tag> },
              {
                title: "2FA",
                render: (r: Row) => (
                  <Tag tone={r.mfa ? "green" : r.mfaRequired ? "red" : "blue"}>
                    {r.mfa
                      ? "2FA yoqiq"
                      : r.mfaRequired
                        ? "2FA talab qilinadi"
                        : "Ixtiyoriy"}
                  </Tag>
                ),
              },
              ...(tab === "staff"
                ? [{ title: "Qurilma", render: (r: Row) => r.sessions + " ta" }]
                : []),
              { title: "Oxirgi kirish", render: (r: Row) => when(r.lastLogin) },
              { title: "Holat", render: (r: Row) => <Tag state={r.state} /> },
              {
                title: "Amal",
                render: (r: Row) => (
                  <button onClick={() => setProfile(r.id)}>Profil</button>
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
      {tab === "students" && (
        <p className={s.note}>
          Faqat maktab yoqqan shaxsiy kabinetlar. O‘quvchi faqat o‘ziga tegishli
          ma’lumotni ko‘radi.
        </p>
      )}
      {load.error ? (
        <LoadError error={load.error} reload={load.reload} />
      ) : !data ? (
        <Empty>Hisoblar yuklanmoqda…</Empty>
      ) : (
        <>
          <Metrics items={data.metrics} />
          {!["blocked", "pending"].includes(tab) && (
            <div className={s.filters}>
              <select
                aria-label="Turi"
                onChange={(e) => {
                  setTab(e.target.value);
                  setPage(1);
                }}
                value={
                  ["staff", "parents", "students"].includes(tab) ? tab : "all"
                }
              >
                <option value="all">Turi: hammasi</option>
                <option value="staff">Xodimlar</option>
                <option value="parents">Ota-onalar</option>
                <option value="students">O‘quvchilar</option>
              </select>
              <select
                aria-label="Rol"
                value={role}
                onChange={(e) => {
                  setRole(e.target.value);
                  setPage(1);
                }}
              >
                <option value="">Rol</option>
                {Object.entries(roleNames).map(([k, v]) => (
                  <option value={k} key={k}>
                    {v}
                  </option>
                ))}
              </select>
              <select
                aria-label="2FA"
                value={mfa}
                onChange={(e) => {
                  setMfa(e.target.value);
                  setPage(1);
                }}
              >
                <option value="">2FA</option>
                <option value="on">Yoqiq</option>
                <option value="off">Yo‘q</option>
              </select>
              <select
                aria-label="Holat"
                value={state}
                onChange={(e) => {
                  setState(e.target.value);
                  setPage(1);
                }}
              >
                <option value="">Holat</option>
                <option value="ACTIVE">Faol</option>
                <option value="BLOCKED">Bloklangan</option>
              </select>
              <input
                type="search"
                placeholder="Ism yoki login bo‘yicha…"
                aria-label="Hisob qidirish"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
              />
            </div>
          )}
          <Panel
            title={tabs.find((x) => x[0] === tab)?.[1] ?? "Hisoblar"}
            action={<small>🔒 telefon niqoblangan</small>}
          >
            <Table items={data.items} columns={columns} />
            {tab === "parents" && (
              <p className={s.note}>
                Ota-ona faqat maktab tasdiqlagan farzandini ko‘radi. Bog‘lanish
                ota-onalar bazasida boshqariladi.
              </p>
            )}
            <Pager data={data} onPage={setPage} />
          </Panel>
        </>
      )}
      {profile && (
        <UserProfile
          id={profile}
          onClose={() => setProfile("")}
          onChanged={onChanged}
        />
      )}
      {resend && (
        <InviteDialog
          profileId={resend.profileId}
          type={
            resend.type === "PARENT"
              ? "GUARDIAN"
              : resend.type === "STUDENT"
                ? "STUDENT"
                : "STAFF"
          }
          onClose={() => setResend(null)}
          onChanged={onChanged}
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
export function RevealPhone({ id, masked }: { id: string; masked: string }) {
  const [open, setOpen] = useState(false),
    [revealed, setRevealed] = useState<Row | null>(null);
  useEffect(() => {
    if (!revealed) return;
    const t = setTimeout(
      () => setRevealed(null),
      Math.max(0, new Date(revealed.expiresAt).getTime() - Date.now()),
    );
    return () => clearTimeout(t);
  }, [revealed]);
  return (
    <span>
      {revealed ? revealed.phone : masked}{" "}
      <button onClick={() => (revealed ? setRevealed(null) : setOpen(true))}>
        {revealed ? "Yashirish" : "Niqobsiz ko‘rish"}
      </button>
      {open && (
        <ReasonDialog
          title="Niqobsiz ko‘rish"
          description="Ota-ona telefoni · faqat zavuch"
          label="Ko‘rsatish"
          onClose={() => setOpen(false)}
          onSave={async (reason) => {
            setRevealed(await post("/reveal/" + id, { reason }));
            setOpen(false);
          }}
        >
          <p className={s.warning}>
            Raqam 10 daqiqaga ochiladi. Sabab va ko‘rish vaqti jurnalga
            yoziladi.
          </p>
        </ReasonDialog>
      )}
    </span>
  );
}
