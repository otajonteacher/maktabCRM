"use client";
import { OperationalPermissionEditor } from "./operational-permission-editor";
import { FinancePermissionEditor } from "./finance-permission-editor";
import { financeActionNames } from "@/lib/finance-permissions";
import { useEffect, useState } from "react";
import {
  Row,
  when,
  moduleNames,
  scopes,
  post,
  errorText,
  roleNames,
} from "@/lib/security-studio";
import {
  useSecurity,
  Panel,
  Table,
  Tabs,
  Tag,
  Metrics,
  Empty,
  LoadError,
  Modal,
  ReasonDialog,
  Switch,
  Pager,
} from "./security-ui";
import s from "./security.module.css";
import {SecurityEmployeeGrants} from "./security-employee-grants";
const tabs = [
  ["roles", "Rollar"],
  ["permissions", "Ruxsatlar"],
  ["fields", "Maxfiy maydonlar"],
  ["temporary", "Vaqtinchalik huquqlar"],
  ["requests", "Ruxsat so‘rovlari"],
  ["reviews", "Huquqlarni tekshirish"],
];
const actions = [
  ["read", "Ko‘rish"],
  ["create", "Yaratish"],
  ["update", "Tahrirlash"],
  ["archive", "O‘chirish"],
  ["approve", "Tasdiqlash"],
  ["export", "Eksport"],
];
const fieldNames: Record<string, string> = {
  guardianPhone: "Ota-ona telefoni",
  address: "Manzil",
  document: "Hujjat raqami",
  birthDate: "Tug‘ilgan sana",
  grade: "Baho",
  health: "Salomatlik izohi",
  debt: "Qarz summasi",
  salary: "Ish haqi",
  staffPhone: "Xodim telefoni",
};
const fieldLabels: Record<string, string> = {
  VISIBLE: "Ko‘rinadi",
  MASKED: "Niqobli",
  HIDDEN: "Yashirin",
};
function RoleCreate({
  roles,
  onClose,
  onChanged,
}: {
  roles: Row[];
  onClose: () => void;
  onChanged: () => void;
}) {
  const [name, setName] = useState(""),
    [copy, setCopy] = useState(""),
    [mfa, setMfa] = useState(true),
    [readOnly, setReadOnly] = useState(true);
  return (
    <ReasonDialog
      title="Yangi rol yaratish"
      description="Boshida hech narsaga ruxsat yo‘q"
      label="Rolni yaratish"
      onClose={onClose}
      onSave={async (reason) => {
        await post("/roles", {
          name,
          ...(copy ? { copyId: copy } : {}),
          mfa,
          readOnly,
          reason,
        });
        onChanged();
        onClose();
      }}
    >
      <div className={s.two}>
        <label>
          Rol nomi *
          <input
            required
            minLength={2}
            maxLength={80}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <label>
          Nusxa olish
          <select value={copy} onChange={(e) => setCopy(e.target.value)}>
            <option value="">Hech narsa (bo‘sh rol)</option>
            {roles
              .filter((x) => x.base !== "DIRECTOR")
              .map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name}
                </option>
              ))}
          </select>
        </label>
      </div>
      <div className={s.kv}>
        <span>2FA majburiy</span>
        <Switch
          checked={mfa}
          label="Yangi rolga 2FA majburiy"
          onChange={setMfa}
        />
      </div>
      <div className={s.kv}>
        <span>Faqat o‘qish rejimi</span>
        <Switch
          checked={readOnly}
          label="Faqat o‘qish rejimi"
          onChange={setReadOnly}
        />
      </div>
      <p className={s.note}>
        Nusxa asosiy rolning chegarasini oladi. Ruxsatlar alohida beriladi va
        xavfli huquqlar tasdiqsiz kuchga kirmaydi. Direktor roli nusxalanmaydi.
      </p>
    </ReasonDialog>
  );
}
function AssignDialog({
  roles,
  onClose,
  onChanged,
}: {
  roles: Row[];
  onClose: () => void;
  onChanged: () => void;
}) {
  const choices = useSecurity<Row>("/choices"),
    [userId, setUserId] = useState(""),
    [roleId, setRoleId] = useState(""),
    [from, setFrom] = useState(""),
    [until, setUntil] = useState("");
  return (
    <ReasonDialog
      title="Vaqtinchalik huquq"
      description="Muddati va ikkinchi shaxs tasdig‘i bilan"
      onClose={onClose}
      onSave={async (reason) => {
        await post("/assignments", {
          userId,
          roleId,
          ...(from ? { from: from + ":00+05:00" } : {}),
          ...(until ? { until: until + ":00+05:00" } : {}),
          classIds: [],
          groupIds: [],
          reason,
        });
        onChanged();
        onClose();
      }}
    >
      <label>
        Xodim *
        <select
          required
          value={userId}
          onChange={(e) => setUserId(e.target.value)}
        >
          <option value="">Tanlang</option>
          {choices.data?.users
            ?.filter(
              (u: Row) => !["DIRECTOR", "PARENT", "STUDENT"].includes(u.role),
            )
            .map((u: Row) => (
              <option key={u.id} value={u.id}>
                {u.name}
              </option>
            ))}
        </select>
      </label>
      <label>
        Rol *
        <select
          required
          value={roleId}
          onChange={(e) => setRoleId(e.target.value)}
        >
          <option value="">Tanlang</option>
          {roles
            .filter((x) => x.base !== "DIRECTOR")
            .map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
              </option>
            ))}
        </select>
      </label>
      <div className={s.two}>
        <label>
          Boshlanishi (Toshkent)
          <input
            type="datetime-local"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
          />
        </label>
        <label>
          Tugashi (Toshkent) *
          <input
            type="datetime-local"
            required
            value={until}
            onChange={(e) => setUntil(e.target.value)}
          />
        </label>
      </div>
      <p className={s.note}>
        90 kungacha. Qamrov kadrlar va dars biriktirishidan olinadi. O‘ziga yoki
        asosiy vakolatidan ortiq huquq berilmaydi.
      </p>
    </ReasonDialog>
  );
}
export function ChangeDialog({
  row,
  onClose,
  onChanged,
  actorId,
}: {
  row: Row;
  onClose: () => void;
  onChanged: () => void;
  actorId: string;
}) {
  const detail = useSecurity<Row>("/changes/" + row.id),
    [action, setAction] = useState("APPROVE"),
    [issued, setIssued] = useState<Row | null>(null),
    d = detail.data ?? row,
    own = d.ownerId === actorId,
    employeeRequest = own && d.kind === "USER_GRANTS";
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
        <p className={s.note}>
          Taklif tasdiqlandi. Havolani shaxsga xavfsiz usulda bering.
        </p>
        <div className={s.secretLink}>{issued.url}</div>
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
      title="Huquq berishni tasdiqlash"
      description={employeeRequest
        ? "So‘rovdagi xodim huquqlari direktor tasdiqlagach darhol qo‘llanadi."
        : "Xavfli huquqlar ikkinchi shaxs tasdig‘idan keyin ishlaydi"}
      label={action === "APPROVE" ? "Tasdiqlash" : "Rad etish"}
      onClose={onClose}
      onSave={async (reason) => {
        const result = await post("/changes/" + row.id + "/decision", {
          version: d.version,
          action,
          reason,
        });
        if (result.invite?.url) setIssued(result.invite);
        else {
          onChanged();
          onClose();
        }
      }}
    >
      {detail.error && (
        <LoadError error={detail.error} reload={detail.reload} />
      )}
      <div className={s.warning}>
        {employeeRequest
          ? "Qaroringiz sababini yozing va autentifikator bilan tasdiqlang."
          : own
          ? "O‘z so‘rovingizni tasdiqlay olmaysiz."
          : "Direktor so‘rovini zavuch tasdiqlaydi. Qolgan xavfli so‘rovlar avval direktor, keyin zavuchdan o‘tadi."}
      </div>
      <div className={s.kv}>
        <span>So‘rovchi</span>
        <strong>{d.name ?? row.name}</strong>
      </div>
      <div className={s.kv}>
        <span>Huquq</span>
        <strong>{d.kind}</strong>
      </div>
      <div className={s.kv}>
        <span>Sabab</span>
        <span>{d.reason}</span>
      </div>
      <div className={s.kv}>
        <span>Muddati</span>
        <span>{when(d.expiresAt)}</span>
      </div>
      {d.decisionReason&&<p className={s.note}>Qaror sababi: {d.decisionReason}</p>}
      {d.proposal && (
        <Panel title="Taklif tafsiloti">
          <p>{d.proposal.summary}</p>
          {d.proposal.recipients&&<ul>{d.proposal.recipients.map((x:Row,i:number)=><li key={i}>{x.name} · {x.roleName}</li>)}</ul>}
          {d.proposal.mode==="PATCH" ? (
            <ul>{(d.proposal.grants as Row[]).map(change=><li key={change.module}>
              {moduleNames[change.module]} · {change.reset ? "Rol standartiga qaytarish" :
                [...actions.flatMap(([key,label])=>change[key]===undefined?[]:[label+" "+(change[key]?"yoqiladi":"o‘chiriladi")]),
                  ...(change.scope?[scopes[change.scope]]:[])].join(", ")}
            </li>)}</ul>
          ) : d.proposal.grants && (
            <Table
              items={d.proposal.grants}
              columns={[
                {
                  title: "Modul",
                  render: (r) => moduleNames[r.module] ?? r.module,
                },
                { title: "Ko‘rish", render: (r) => (r.read ? "ha" : "yo‘q") },
                { title: "Yaratish", render: (r) => (r.create ? "ha" : "yo‘q") },
                { title: "Tahrirlash", render: (r) => (r.update ? "ha" : "yo‘q") },
                { title: "O‘chirish", render: (r) => (r.archive ? "ha" : "yo‘q") },
                { title: "Tasdiqlash", render: (r) => (r.approve ? "ha" : "yo‘q") },
                { title: "Eksport", render: (r) => (r.export ? "ha" : "yo‘q") },
                { title: "Qamrov", render: (r) => scopes[r.scope] },
              ]}
            />
          )}
        </Panel>
      )}
      <label>
        Qaror
        <select
          value={action}
          onChange={(e) => setAction(e.target.value)}
          disabled={own && !employeeRequest}
        >
          <option value="APPROVE">Tasdiqlash</option>
          <option value="REJECT">Rad etish</option>
        </select>
      </label>
    </ReasonDialog>
  );
}
export function SecurityRights({
  revision,
  onChanged,
  actorId,
  create,
  onCreated,
}: {
  revision: number;
  onChanged: () => void;
  actorId: string;
  create: boolean;
  onCreated: () => void;
}) {
  const [audience,setAudience] = useState("roles"),
    [tab, setTab] = useState("roles"),
    [selected, setSelected] = useState(""),
    [draft, setDraft] = useState<Row[]>([]),
    [save, setSave] = useState(false),
    [field, setField] = useState<Row | null>(null),
    [fieldState, setFieldState] = useState("MASKED"),
    [assign, setAssign] = useState(false),
    [decision, setDecision] = useState<Row | null>(null),
    [revoke, setRevoke] = useState<Row | null>(null),
    [review, setReview] = useState<Row | null>(null),
    [compare, setCompare] = useState(false),
    [compareA, setCompareA] = useState(""),
    [compareB, setCompareB] = useState("");
  const load = useSecurity<Row>("/roles", revision),
    data = load.data,
    roles: Row[] = data?.items ?? [],
    role =
      roles.find((x) => x.id === selected) ??
      roles.find((x) => x.key === "TEACHER") ??
      roles[0],
    extraPath =
      tab === "temporary"
        ? "/assignments"
        : tab === "requests"
          ? "/changes"
          : tab === "reviews"
            ? "/reviews"
            : "/assignments",
    extra = useSecurity(extraPath, revision);
  useEffect(() => {
    setDraft(role?.grants?.map((x: Row) => ({ ...x })) ?? []);
  }, [role?.id, role?.version]);
  function update(module: string, key: string, value: boolean | string) {
    setDraft((rows) =>
      rows.map((r) =>
        r.module === module
          ? {
              ...r,
              [key]: value,
              ...(value === true
                ? {
                    read: true,
                    scope:
                      r.read && r.scope!=="NONE" ? r.scope : role?.ceiling?.find((x: Row) => x.module === module)
                        ?.scope ?? "NONE",
                  }
                : {}),
              ...(key === "read" && !value
                ? Object.fromEntries(
                    actions
                      .filter(([k]) => k !== "read")
                      .map(([k]) => [k, false]),
                  )
                : {}),
            }
          : r,
      ),
    );
  }
  const matrix = (
    <Panel
      title={"Ruxsatlar matritsasi: " + (role?.name ?? "")}
      action={
        role &&
        role.base !== "DIRECTOR" && (
          <button className={s.primary} onClick={() => setSave(true)}>
            Saqlash
          </button>
        )
      }
    >
      <div className={s.tableWrap}>
        <table className={s.matrix}>
          <thead>
            <tr>
              <th>Modul</th>
              {actions.map(([k, v]) => (
                <th
                  className={["archive", "export"].includes(k) ? s.red : ""}
                  key={k}
                >
                  {v}
                </th>
              ))}
              <th>Qamrov</th>
            </tr>
          </thead>
          <tbody>
            {draft.map((g) => (
              <tr key={g.module}>
                <td>
                  {moduleNames[g.module] ?? g.module}
                  {!["DIRECTOR", "PARENT", "STUDENT"].includes(role?.base) && (
                    <OperationalPermissionEditor module={g.module}
                      value={g.pagePermissions}
                      allowed={Object.fromEntries(actions.map(([key]) => [key,
                        !!role?.ceiling?.find((row: Row) => row.module === g.module)?.[key] &&
                          (!role?.readOnly || ["read", "export"].includes(key)),
                      ]))}
                      onChange={pagePermissions => setDraft(draft.map(row => {
                        if (row.module !== g.module) return row;
                        const required = actions.filter(([action]) =>
                          pagePermissions.some(key => key.endsWith("." + action)));
                        return {
                          ...row,
                          ...Object.fromEntries(required.map(([action]) => [action, true])),
                          ...(required.length && row.scope === "NONE" ? { scope: "ALL" } : {}),
                          pagePermissions,
                        };
                      }))}
                    />
                  )}
                  {g.module === "finance" && !["DIRECTOR", "PARENT", "STUDENT"].includes(role?.base) && (
                    <FinancePermissionEditor
                      value={g.financePermissions}
                      actions={role?.readOnly ? { create: false, update: false, approve: false } : undefined}
                      onChange={financePermissions => setDraft(draft.map(row => {
                        if (row.module !== g.module) return row;
                        const required = Object.keys(financeActionNames).filter(action =>
                          financePermissions.some(key => key.endsWith("." + action)));
                        return {
                          ...row,
                          ...Object.fromEntries(required.map(action => [action, true])),
                          ...(required.length && ["NONE", "OWN_CASH"].includes(row.scope) ? { scope: "FINANCE" } : {}),
                          financePermissions,
                        };
                      }))}
                    />
                  )}
                </td>
                {actions.map(([key, title]) => {
                  const max = role?.ceiling?.find(
                      (x: Row) => x.module === g.module,
                    )?.[key],
                    disabled =
                      role?.base === "DIRECTOR" ||
                      !max ||
                      (role?.readOnly &&
                        ["create", "update", "archive", "approve"].includes(
                          key,
                        ));
                  return (
                    <td key={key} className={g[key] ? s.allowed : ""}>
                      <button
                        type="button"
                        role="checkbox"
                        aria-checked={!!g[key]}
                        aria-label={moduleNames[g.module] + " · " + title}
                        disabled={disabled}
                        onClick={() => update(g.module, key, !g[key])}
                      >
                        {g[key] ? "✓" : "—"}
                      </button>
                    </td>
                  );
                })}
                <td>
                  <select
                    aria-label={moduleNames[g.module] + " qamrovi"}
                    value={g.read ? g.scope : "NONE"}
                    disabled={!g.read || role?.base === "DIRECTOR"}
                    onChange={(e) => update(g.module, "scope", e.target.value)}
                  >
                    {[...new Set([g.scope, role?.defaultScopes?.[g.module], ...(g.module==='finance'?['ALL','FINANCE']:['ALL']), role?.ceiling?.find((x:Row)=>x.module===g.module)?.scope])].filter(v=>v&&(v!=="NONE"||!g.read)).map(v=><option key={v} value={v}>{scopes[v]??v}</option>)}
                  </select>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Panel>
  );
  return (
    <>
      <Tabs items={tabs} value={tab} onChange={setTab} />
      {tab==='permissions'&&data?.access.director&&<Tabs items={[["roles","Rol standarti"],["people","Xodimlarga qo‘shimcha huquq"]]} value={audience} onChange={setAudience}/>}
      {tab==='permissions'&&audience==='people'&&data?.access.director?<SecurityEmployeeGrants roles={roles} revision={revision}/>:load.error ? (
        <LoadError error={load.error} reload={load.reload} />
      ) : !data ? (
        <Empty>Rollar va vakolatlar yuklanmoqda…</Empty>
      ) : (
        <>
          {tab === "roles" ? (
            <>
              <Metrics items={data.metrics} />
              <Panel
                title="Rollar"
                action={
                  <button onClick={() => setCompare(true)}>
                    Rollarni taqqoslash
                  </button>
                }
              >
                <Table
                  items={roles}
                  columns={[
                    { title: "Rol", render: (r) => <Tag>{r.name}</Tag> },
                    { title: "Odam", render: (r) => r.count },
                    {
                      title: "Qamrov (standart)",
                      render: (r) =>
                        r.base === "TEACHER" || r.base === "HOMEROOM"
                          ? "O‘z sinfi va guruhlari"
                          : r.base === "ACCOUNTANT"
                            ? "Moliya"
                            : r.base === "CASHIER"
                              ? "O‘z kassasi"
                              : r.base === "AUDITOR"
                                ? "Faqat xavfsizlik jurnali"
                                : r.base === "ADMIN"
                                  ? "Hisob va rollar"
                                  : "Hamma (vakolat doirasida)",
                    },
                    {
                      title: "2FA",
                      render: (r) => (
                        <Tag tone={r.mfa ? "green" : "blue"}>
                          {r.mfa ? "Majburiy" : "Ixtiyoriy"}
                        </Tag>
                      ),
                    },
                    {
                      title: "Xavfli ruxsatlar",
                      render: (r) => (
                        <>
                          {r.grants.some((g: Row) => g.export) && (
                            <Tag tone="red">Eksport</Tag>
                          )}
                          {r.grants.some(
                            (g: Row) => g.module === "finance" && g.read,
                          ) && <Tag tone="red">Moliya</Tag>}
                          {r.base === "DIRECTOR" && (
                            <Tag tone="red">Huquq berish</Tag>
                          )}
                        </>
                      ),
                    },
                    {
                      title: "Turi",
                      render: (r) => (r.system ? "Standart" : "Maxsus"),
                    },
                    {
                      title: "",
                      render: (r) => (
                        <button
                          onClick={() => {
                            setSelected(r.id);
                            setTab("permissions");
                          }}
                        >
                          Ruxsatlar
                        </button>
                      ),
                    },
                  ]}
                />
                <small>
                  Yangi maxsus rolga huquq alohida beriladi. Direktor roli
                  nusxalanmaydi.
                </small>
              </Panel>
            </>
          ) : tab === "permissions" ? (
            <>
              <div className={s.chips}>
                <span>Rol:</span>
                {roles.map((r) => (
                  <button
                    key={r.id}
                    className={r.id === role?.id ? s.selected : ""}
                    onClick={() => setSelected(r.id)}
                  >
                    {r.name}
                  </button>
                ))}
              </div>
              <div className={s.split}>
                <div>{matrix}</div>
                <aside>
                  <Panel title="Diqqat">
                    <p className={s.error}>
                      Eksport va o‘chirish — xavfli ruxsat. Moliya yoki eksport
                      huquqi oshsa, ikki shaxs tasdig‘i talab qilinadi.
                    </p>
                    <p className={s.warning}>
                      Yangi modul boshida yopiq. Mavjud rolning serverdagi
                      chegarasidan oshib bo‘lmaydi.
                    </p>
                  </Panel>
                  <Panel title="Qamrov turlari">
                    {["OWN", "ASSIGNED", "FINANCE", "ALL"].map((k) => (
                      <div key={k} className={s.kv}>
                        <span>{scopes[k]}</span>
                      </div>
                    ))}
                    <small>
                      Asosiy himoya serverda. O‘qituvchi biriktirilmagan dars
                      yoki farzand ma’lumotini olmaydi.
                    </small>
                  </Panel>
                </aside>
              </div>
            </>
          ) : tab === "fields" ? (
            <div className={s.split}>
              <Panel title="Maxfiy maydonlar × rol">
                <div className={s.tableWrap}>
                  <table className={s.matrix}>
                    <thead>
                      <tr>
                        <th>Maydon</th>
                        {roles
                          .filter((r) =>
                            [
                              "DIRECTOR",
                              "DEPUTY",
                              "HOMEROOM",
                              "TEACHER",
                              "ACCOUNTANT",
                              "CASHIER",
                            ].includes(r.key),
                          )
                          .map((r) => (
                            <th key={r.id}>{r.name}</th>
                          ))}
                      </tr>
                    </thead>
                    <tbody>
                      {Object.entries(fieldNames).map(([key, title]) => (
                        <tr key={key}>
                          <td>{title}</td>
                          {roles
                            .filter((r) =>
                              [
                                "DIRECTOR",
                                "DEPUTY",
                                "HOMEROOM",
                                "TEACHER",
                                "ACCOUNTANT",
                                "CASHIER",
                              ].includes(r.key),
                            )
                            .map((r) => {
                              const value =
                                r.grants[0]?.fields?.[key] ?? "HIDDEN";
                              return (
                                <td key={r.id}>
                                  <button
                                    onClick={() => {
                                      setField({ role: r, key, title });
                                      setFieldState(value);
                                    }}
                                  >
                                    <Tag
                                      tone={
                                        value === "VISIBLE"
                                          ? "green"
                                          : value === "MASKED"
                                            ? "amber"
                                            : "blue"
                                      }
                                    >
                                      {fieldLabels[value]}
                                    </Tag>
                                  </button>
                                </td>
                              );
                            })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Panel>
              <aside>
                <Panel title="Niqob namunasi">
                  <div className={s.kv}>
                    <span>Telefon</span>
                    <code>+998 •• ••• •• 67</code>
                  </div>
                  <div className={s.kv}>
                    <span>Hujjat raqami</span>
                    <code>••••</code>
                  </div>
                </Panel>
                <Panel title="Niqobsiz ko‘rish">
                  <p>
                    Telefon faqat zavuchga, sabab va autentifikator tasdig‘i
                    bilan 10 daqiqaga ochiladi.
                  </p>
                  <Tag tone="amber">Sabab majburiy</Tag>
                  <Tag tone="amber">Jurnalga yoziladi</Tag>
                </Panel>
              </aside>
            </div>
          ) : extra.error ? (
            <LoadError error={extra.error} reload={extra.reload} />
          ) : !extra.data ? (
            <Empty>Ma’lumot yuklanmoqda…</Empty>
          ) : (
            <>
              <Metrics items={extra.data.metrics} />
              <Panel
                title={tabs.find((x) => x[0] === tab)?.[1] ?? "Huquqlar"}
                action={
                  tab === "temporary" &&
                  data.access.director && (
                    <button
                      className={s.primary}
                      onClick={() => setAssign(true)}
                    >
                      + Vaqtinchalik huquq
                    </button>
                  )
                }
              >
                {tab === "temporary" ? (
                  <Table
                    items={extra.data.items}
                    columns={[
                      {
                        title: "Kimga",
                        render: (r) => <strong>{r.name}</strong>,
                      },
                      {
                        title: "Huquq",
                        render: (r) => <Tag>{r.roleName}</Tag>,
                      },
                      {
                        title: "Muddat",
                        render: (r) =>
                          when(r.from) +
                          " — " +
                          (r.until ? when(r.until) : "Doimiy"),
                      },
                      { title: "Holat", render: (r) => <Tag>{r.state}</Tag> },
                      {
                        title: "Amal",
                        render: (r) =>
                          !r.revokedAt && (
                            <button onClick={() => setRevoke(r)}>
                              Bekor qilish
                            </button>
                          ),
                      },
                    ]}
                  />
                ) : tab === "requests" ? (
                  <Table
                    items={extra.data.items}
                    columns={[
                      {
                        title: "Kim",
                        render: (r) => <strong>{r.name}</strong>,
                      },
                      {
                        title: "So‘ralgan huquq",
                        render: (r) => r.kind === "USER_GRANTS" ? "Xodimlarga qo‘shimcha huquq" : r.kind,
                      },
                      { title: "Sabab", render: (r) => r.reason },
                      { title: "Sana", render: (r) => when(r.createdAt) },
                      {
                        title: "Tasdiq turi",
                        render: (r) => (
                          <Tag tone="red">
                            {r.kind === "USER_GRANTS"
                              ? "Direktor tasdig‘i"
                              : r.firstApproverId
                              ? "Zavuch kutilmoqda"
                              : "Ikki shaxs tekshiruvi"}
                          </Tag>
                        ),
                      },
                      {
                        title: "Holat",
                        render: (r) => <Tag state={r.state} />,
                      },
                      {
                        title: "Amal",
                        render: (r) =>
                          r.state === "PENDING" && (
                            <button
                              disabled={r.kind === "USER_GRANTS"
                                ? r.ownerId !== actorId
                                : r.ownerId === actorId}
                              onClick={() => setDecision(r)}
                            >
                              Ko‘rib chiqish
                            </button>
                          ),
                      },
                    ]}
                  />
                ) : (
                  <Table
                    items={extra.data.items}
                    columns={[
                      { title: "Rol", render: (r) => <Tag>{r.name}</Tag> },
                      { title: "Odam", render: (r) => r.count },
                      {
                        title: "90 kun ishlatilmagan huquqlar",
                        render: (r) =>
                          r.unusedKnown
                            ? r.unused
                                .map(
                                  (g: Row) =>
                                    (moduleNames[g.module] ?? g.module) +
                                    " · " +
                                    (actions.find(
                                      (x) => x[0] === g.action,
                                    )?.[1] ?? g.action),
                                )
                                .join(", ") || "—"
                            : "Kuzatuv yig‘ilmoqda",
                      },
                      {
                        title: "Tavsiya",
                        render: (r) =>
                          r.recommendation ?? "Huquqlarni ko‘rib chiqing",
                      },
                      {
                        title: "Holat",
                        render: (r) => (
                          <Tag tone={r.reviewed ? "green" : "amber"}>
                            {r.reviewed ? "Tasdiqlangan" : "Kutilmoqda"}
                          </Tag>
                        ),
                      },
                      {
                        title: "Amal",
                        render: (r) => (
                          <button
                            onClick={() => setReview(r)}
                            disabled={r.reviewed || !data.access.director}
                          >
                            Tasdiqlayman
                          </button>
                        ),
                      },
                    ]}
                  />
                )}
                {tab === "temporary" && data.access.director && (
                  <p className={s.note}>
                    Vaqt tugashi har bir so‘rovda tekshiriladi. O‘rinbosar faqat
                    mavjud asosiy roli va biriktirishlari doirasida ishlaydi.
                  </p>
                )}
                {tab === "reviews" && (
                  <small>
                    Kuzatuv yetarli bo‘lmagan huquq “ishlatilmagan” deb
                    ko‘rsatilmaydi.
                  </small>
                )}
              </Panel>
            </>
          )}
        </>
      )}
      {create && (
        <RoleCreate roles={roles} onClose={onCreated} onChanged={onChanged} />
      )}
      {save && role && (
        <ReasonDialog
          title="Ruxsatlarni saqlash"
          description="Xavfli o‘sish tasdiqqa yuboriladi. Huquq o‘zgarsa tegishli sessiyalar tugaydi."
          onClose={() => setSave(false)}
          onSave={async (reason) => {
            const grants = draft.filter(g => {
              const original = role.grants.find((row: Row) => row.module === g.module);
              return !original || actions.some(([key]) => g[key] !== original[key]) ||
                g.scope !== original.scope ||
                JSON.stringify(g.pagePermissions ?? null) !== JSON.stringify(original.pagePermissions ?? null) ||
                JSON.stringify(g.financePermissions ?? null) !== JSON.stringify(original.financePermissions ?? null);
            });
            if (!grants.length) {
              setSave(false);
              return;
            }
            await post("/roles/" + role.id + "/grants", {
              version: role.version,
              grants: grants.map((g) =>
                Object.fromEntries(
                  [
                    "module",
                    "read",
                    "create",
                    "update",
                    "archive",
                    "approve",
                    "export",
                    "scope",
                    ...(Array.isArray(g.pagePermissions) ? ["pagePermissions"] : []),
                    ...(Array.isArray(g.financePermissions) ? ["financePermissions"] : []),
                  ].map((k) => [k, g[k]]),
                ),
              ),
              reason,
            });
            setSave(false);
            onChanged();
          }}
        />
      )}
      {field && (
        <ReasonDialog
          title={field.title + " · " + field.role.name}
          onClose={() => setField(null)}
          onSave={async (reason) => {
            await post("/roles/" + field.role.id + "/field", {
              version: field.role.version,
              field: field.key,
              state: fieldState,
              reason,
            });
            setField(null);
            onChanged();
          }}
        >
          <label>
            Ko‘rinish
            <select
              value={fieldState}
              onChange={(e) => setFieldState(e.target.value)}
            >
              {Object.entries(fieldLabels)
                .filter(
                  ([k]) => field.key !== "guardianPhone" || k !== "VISIBLE",
                )
                .map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
            </select>
          </label>
        </ReasonDialog>
      )}
      {assign && (
        <AssignDialog
          roles={roles}
          onClose={() => setAssign(false)}
          onChanged={onChanged}
        />
      )}
      {decision && (
        <ChangeDialog
          row={decision}
          actorId={actorId}
          onClose={() => setDecision(null)}
          onChanged={onChanged}
        />
      )}
      {revoke && (
        <ReasonDialog
          title="Vaqtinchalik huquqni bekor qilish"
          onClose={() => setRevoke(null)}
          onSave={async (reason) => {
            await post("/assignments/" + revoke.id + "/revoke", {
              version: revoke.version,
              reason,
            });
            setRevoke(null);
            onChanged();
          }}
        />
      )}
      {review && (
        <ReasonDialog
          title="Chorak huquqlarini tekshirish"
          description={review.name}
          onClose={() => setReview(null)}
          onSave={async (reason) => {
            await post("/roles/" + review.id + "/review", {
              version: review.version,
              reason,
            });
            setReview(null);
            onChanged();
          }}
        />
      )}
      {compare && (
        <Modal title="Rollarni taqqoslash" onClose={() => setCompare(false)}>
          <div className={s.two}>
            {[
              [compareA, setCompareA],
              [compareB, setCompareB],
            ].map(([v, fn], i) => (
              <label key={i}>
                {i + 1}-rol
                <select
                  value={v as string}
                  onChange={(e) => (fn as (v: string) => void)(e.target.value)}
                >
                  <option value="">Tanlang</option>
                  {roles.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name}
                    </option>
                  ))}
                </select>
              </label>
            ))}
          </div>
          <Table
            items={Object.keys(moduleNames).map((module) => ({
              id: module,
              module,
              a: roles
                .find((r) => r.id === compareA)
                ?.grants.find((g: Row) => g.module === module),
              b: roles
                .find((r) => r.id === compareB)
                ?.grants.find((g: Row) => g.module === module),
            }))}
            columns={[
              { title: "Modul", render: (r) => moduleNames[r.module] },
              {
                title: "1-rol",
                render: (r) =>
                  r.a?.read
                    ? "Ko‘rish" + (r.a.export ? " · Eksport" : "")
                    : "—",
              },
              {
                title: "2-rol",
                render: (r) =>
                  r.b?.read
                    ? "Ko‘rish" + (r.b.export ? " · Eksport" : "")
                    : "—",
              },
            ]}
          />
        </Modal>
      )}
    </>
  );
}
