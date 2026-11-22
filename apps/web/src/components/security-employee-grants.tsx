"use client";
import { useEffect, useState } from "react";
import {
  Row,
  moduleNames,
  scopes,
  post,
  errorText,
} from "@/lib/security-studio";
import {
  Panel,
  Table,
  Tag,
  ReasonDialog,
  Empty,
  LoadError,
  Pager,
  useSecurity,
} from "./security-ui";
import s from "./security.module.css";
const actions = [
  ["create", "Yaratish"],
  ["update", "Tahrirlash"],
  ["archive", "O‘chirish"],
  ["approve", "Tasdiqlash"],
  ["export", "Eksport"],
];
const modules = [
  "students",
  "parents",
  "grades",
  "attendance",
  "points",
  "exams",
  "finance",
  "staff",
  "reports",
  "bulletin",
];
export function SecurityEmployeeGrants({
  roles,
  revision,
  onChanged,
}: {
  roles: Row[];
  revision: number;
  onChanged: () => void;
}) {
  const [roleId, setRoleId] = useState(""),
    [search, setSearch] = useState(""),
    [q, setQ] = useState(""),
    [page, setPage] = useState(1),
    [selected, setSelected] = useState<string[]>([]),
    [all, setAll] = useState(false),
    [module, setModule] = useState("finance"),
    [scope, setScope] = useState("ALL"),
    [chosen, setChosen] = useState<string[]>([]),
    [mode, setMode] = useState("ADD"),
    [preview, setPreview] = useState<Row | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  const params = new URLSearchParams({
      page: String(page),
      ...(roleId ? { roleId } : {}),
      ...(q ? { q } : {}),
    }),
    load = useSecurity("/delegations/recipients?" + params, revision),
    d = load.data,
    maximum = roles
      .find((r) => r.key === "TEACHER")
      ?.ceiling?.find((g: Row) => g.module === module),
    count = all ? (d?.total ?? 0) : selected.length;
  useEffect(() => {
    setSelected([]);
    setAll(false);
    setPage(1);
  }, [roleId, q]);
  function grant(m = module, which = chosen, coverage = scope) {
    return {
      module: m,
      read: true,
      create: which.includes("create"),
      update: which.includes("update"),
      archive: which.includes("archive"),
      approve: which.includes("approve"),
      export: which.includes("export"),
      scope: coverage,
    };
  }
  async function prepare(single?: Row, extra?: Row) {
    if (busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      setPreview(
        await post("/delegations/preview", {
          requestKey: crypto.randomUUID(),
          mode: extra ? "REVOKE" : mode,
          all: single ? false : all,
          ...(!single && roleId ? { roleId } : {}),
          ...(!single && q ? { q } : {}),
          staffIds: single ? [single.id] : all ? [] : selected,
          grants: [extra ? grant(extra.module, [], extra.scope) : grant()],
        }),
      );
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className={s.employeeGrants}>
      <p className={s.note}>
        Rolning standart huquqlari saqlanadi. Bu yerdagi ruxsatlar aynan
        tanlangan xodimlarga qo‘shiladi. Hisobi yo‘q xodimga berilgan qo‘shimcha
        ruxsat hisob ochilganda ishlaydi. Keyin ishga kiradigan xodimlar
        standart rol huquqlari bilan boshlaydi.
      </p>
      {notice && (
        <p role="status" className={s.success}>
          {notice}
        </p>
      )}
      {error && (
        <p role="alert" className={s.error}>
          {error}
        </p>
      )}
      <Panel title="Xodimlarni tanlash">
        <form
          className={s.filters}
          onSubmit={(e) => {
            e.preventDefault();
            setQ(search.trim());
          }}
        >
          <select
            aria-label="Xodim roli"
            value={roleId}
            onChange={(e) => setRoleId(e.target.value)}
          >
            <option value="">Barcha xodim rollari</option>
            {roles
              .filter((r) => r.base !== "DIRECTOR")
              .map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
          </select>
          <input
            aria-label="Xodimni qidirish"
            placeholder="Ism yoki xodim kodi…"
            value={search}
            maxLength={100}
            onChange={(e) => setSearch(e.target.value)}
          />
          <button>Qidirish</button>
        </form>
        <label className={s.note}>
          <input
            type="checkbox"
            checked={all}
            onChange={(e) => {
              setAll(e.target.checked);
              setSelected([]);
            }}
          />{" "}
          Filtrdagi barchasi — {d?.total ?? 0} xodim
        </label>
        {load.error ? (
          <LoadError error={load.error} reload={load.reload} />
        ) : !d ? (
          <Empty>Xodimlar yuklanmoqda…</Empty>
        ) : (
          <>
            <Table
              items={d.items}
              columns={[
                {
                  title: "Tanlash",
                  render: (r) => (
                    <input
                      type="checkbox"
                      aria-label={r.name + "ni tanlash"}
                      checked={all || selected.includes(r.id)}
                      disabled={all}
                      onChange={(e) =>
                        setSelected((v) =>
                          e.target.checked
                            ? [...v, r.id]
                            : v.filter((id) => id !== r.id),
                        )
                      }
                    />
                  ),
                },
                {
                  title: "Xodim",
                  render: (r) => (
                    <>
                      <strong>{r.name}</strong>
                      <small>
                        {r.code} ·{" "}
                        {r.hasAccount
                          ? "Hisobi bor"
                          : "Hisob ochilganda ishlaydi"}
                      </small>
                    </>
                  ),
                },
                { title: "Rol", render: (r) => r.roleName },
                {
                  title: "Shaxsiy qo‘shimcha huquqlar",
                  render: (r) =>
                    r.extras.length ? (
                      <div>
                        {r.extras.map((g: Row) => (
                          <div key={g.module}>
                            <Tag tone="green">
                              {moduleNames[g.module]} · {scopes[g.scope]}
                            </Tag>{" "}
                            <button
                              className={s.smallButton}
                              disabled={busy}
                              onClick={() => prepare(r, g)}
                              aria-label={
                                r.name +
                                " · " +
                                moduleNames[g.module] +
                                " qo‘shimcha huquqini bekor qilish"
                              }
                            >
                              Bekor qilish
                            </button>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <span className={s.muted}>Faqat rol huquqlari</span>
                    ),
                },
              ]}
            />
            <Pager data={d} onPage={setPage} />
          </>
        )}
      </Panel>
      <Panel title={"Qo‘shimcha huquqlar · " + count + " xodim"}>
        <div className={s.two}>
          <label>
            Amal
            <select value={mode} onChange={(e) => setMode(e.target.value)}>
              <option value="ADD">Qo‘shimcha huquq berish</option>
              <option value="REVOKE">
                Shu modulning shaxsiy qo‘shimcha huquqlarini bekor qilish
              </option>
            </select>
          </label>
          <label>
            Modul
            <select
              value={module}
              onChange={(e) => {
                setModule(e.target.value);
                setChosen([]);
                setScope("ALL");
              }}
            >
              {modules.map((m) => (
                <option key={m} value={m}>
                  {moduleNames[m]}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className={s.two}>
          <label>
            Qamrov
            <select value={scope} onChange={(e) => setScope(e.target.value)}>
              {(module === "finance" ? ["ALL", "FINANCE"] : ["ALL"]).map(
                (v) => (
                  <option key={v} value={v}>
                    {scopes[v]}
                  </option>
                ),
              )}
            </select>
          </label>
          <p className={s.note}>
            Ko‘rish huquqi qo‘shiladi. Boshqa amallarni alohida belgilang.
            Maxfiy maydonlarning amaldagi sozlamalari saqlanadi.
          </p>
        </div>
        {mode === "ADD" && (
          <div className={s.filters}>
            {actions.map(([key, title]) => (
              <label key={key}>
                <input
                  type="checkbox"
                  checked={chosen.includes(key)}
                  disabled={!maximum?.[key]}
                  onChange={(e) =>
                    setChosen((v) =>
                      e.target.checked
                        ? [...v, key]
                        : v.filter((k) => k !== key),
                    )
                  }
                />{" "}
                {title}
              </label>
            ))}
          </div>
        )}
        <p className={s.note}>
          {mode === "REVOKE"
            ? "Faqat shaxsiy qo‘shimchalar bekor qilinadi. Rolning standart huquqlari saqlanadi."
            : "Moliya yoki eksport huquqi mavjud ikkinchi shaxs tasdig‘idan keyin kuchga kiradi."}
        </p>
        <button
          className={s.primary}
          disabled={busy || !count}
          onClick={() => prepare()}
        >
          {busy ? "Tekshirilmoqda…" : count + " xodim uchun oldindan ko‘rish"}
        </button>
      </Panel>
      {preview && (
        <ReasonDialog
          title={
            preview.mode === "ADD"
              ? "Qo‘shimcha huquq berish"
              : "Qo‘shimcha huquqni bekor qilish"
          }
          description={
            preview.count +
            " xodim · " +
            moduleNames[preview.grants[0].module] +
            " · " +
            scopes[preview.grants[0].scope]
          }
          label="Tasdiqlash"
          onClose={() => setPreview(null)}
          onSave={async (reason) => {
            const result = await post(
              "/delegations/" + preview.id + "/confirm",
              { version: preview.version, reason },
            );
            setNotice(
              result.status === "PENDING"
                ? "So‘rov saqlandi. Ikkinchi shaxs tasdig‘i kutilmoqda."
                : "Huquqlar saqlandi. Xodim qayta kirganda yangi ruxsatlar ishlaydi.",
            );
            setPreview(null);
            setSelected([]);
            setAll(false);
            load.reload();
          }}
        >
          <p className={s.warning}>
            Aynan quyidagi tanlovga qo‘llanadi: {preview.count} xodim. Xodim
            yoki ruxsatlar o‘zgarsa, qayta tekshirish talab qilinadi.
          </p>
          <p>
            {preview.grants
              .map(
                (g: Row) =>
                  moduleNames[g.module] +
                  ": Ko‘rish" +
                  actions
                    .filter(([k]) => g[k])
                    .map(([, title]) => " · " + title)
                    .join(""),
              )
              .join("; ")}
          </p>
          <ul>
            {preview.sample.map((r: Row) => (
              <li key={r.id}>
                {r.name} · {r.roleName}
              </li>
            ))}
          </ul>
          {preview.count > 10 && <p>Yana {preview.count - 10} xodim</p>}
        </ReasonDialog>
      )}
    </div>
  );
}
