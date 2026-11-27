"use client";
import { OperationalPermissionEditor } from "./operational-permission-editor";
import { FinancePermissionEditor } from "./finance-permission-editor";
import { financeActionNames } from "@/lib/finance-permissions";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import {
  Row,
  moduleNames,
  scopes,
  post,
  errorText,
} from "@/lib/security-studio";
import {
  Panel,
  ReasonDialog,
  Empty,
  LoadError,
  Pager,
  useSecurity,
} from "./security-ui";
import s from "./security.module.css";

const actions = [
  ["read", "Ko‘rish"],
  ["create", "Yaratish"],
  ["update", "Tahrirlash"],
  ["archive", "O‘chirish"],
  ["approve", "Tasdiqlash"],
  ["export", "Eksport"],
] as const;
type Action = (typeof actions)[number][0];
type Change = Partial<Record<Action, boolean>> & {
  module: string;
  scope?: string;
  reset?: true;
  financePermissions?: string[];
  pagePermissions?: string[];
};
type MatrixRow = {
  module: string;
  actions: Record<Action, boolean | null>;
  allowed: Record<Action, boolean>;
  scope: string | null;
  canReset: boolean;
  financePermissions?: string[] | null;
  pagePermissions?: string[] | null;
};
type Matrix = {
  name: string | null;
  count: number;
  snapshot: string;
  rows: MatrixRow[];
};
type Preview = {
  id: string;
  version: number;
  count: number;
  sample: { id: string; name: string }[];
};

function describe(change: Change) {
  if (change.reset) return "Rol standartiga qaytarish";
  return [
    ...actions.flatMap(([action, label]) =>
      change[action] === undefined
        ? []
        : [label + " · " + (change[action] ? "yoqish" : "o‘chirish")],
    ),
    ...(change.pagePermissions ? [`Ichki sahifalar · ${change.pagePermissions.filter(key => key.endsWith(".read")).length}`] : []),
    ...(change.financePermissions ? [`Moliya bo‘limlari · ${change.financePermissions.filter(key => key.endsWith(".read")).length}`] : []),
    ...(change.scope ? ["Qamrov · " + scopes[change.scope]] : []),
  ].join(", ");
}

export function SecurityEmployeeGrants({
  roles,
  revision,
}: {
  roles: Row[];
  revision: number;
}) {
  const [roleId, setRoleId] = useState("");
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<string[]>([]);
  const [all, setAll] = useState(false);
  const [draft, setDraft] = useState<Change[]>([]);
  const [matrix, setMatrix] = useState<Matrix | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [refresh, setRefresh] = useState(0);
  const [loadError, setLoadError] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const filter = {
    ...(roleId ? { roleId } : {}),
    ...(query ? { q: query } : {}),
  };
  const list = useSecurity(
    "/delegations/recipients?" +
      new URLSearchParams({ ...filter, page: String(page) }),
    revision + refresh,
  );
  const selection = JSON.stringify({
    ...filter,
    all,
    staffIds: all ? [] : selected,
  });
  const count = all ? (list.data?.total ?? 0) : selected.length;

  useEffect(() => {
    setMatrix(null);
    setDraft([]);
    setLoadError("");
    const body = JSON.parse(selection);
    if (!body.all && !body.staffIds.length) return;
    const controller = new AbortController();
    api<Matrix>("/security-studio/delegations/matrix", {
      method: "POST",
      body: selection,
      signal: controller.signal,
    })
      .then((result) => {
        if (!controller.signal.aborted) setMatrix(result);
      })
      .catch((e) => {
        if (!controller.signal.aborted) setLoadError(errorText(e));
      });
    return () => controller.abort();
  }, [selection, refresh, revision]);

  function changeSelection(apply: () => void) {
    if (
      draft.length &&
      !window.confirm("Saqlanmagan o‘zgarishlar bor. Tanlovni almashtirasizmi?")
    )
      return;
    setMatrix(null);
    setDraft([]);
    setError("");
    setNotice("");
    apply();
  }

  function edit(module: string, change: Omit<Change, "module">) {
    setDraft((rows) => {
      const old = rows.find((row) => row.module === module);
      const patch = {
        ...(old?.reset || change.reset ? {} : old),
        ...change,
        module,
      };
      const saved = matrix?.rows.find((row) => row.module === module);
      if (!patch.reset && saved) {
        for (const [action] of actions) {
          if (
            patch[action] === saved.actions[action] ||
            (action !== "read" &&
              patch.read === false &&
              patch[action] === true)
          )
            delete patch[action];
        }
        if (patch.financePermissions && saved.financePermissions &&
            [...patch.financePermissions].sort().join(",") === [...saved.financePermissions].sort().join(","))
          delete patch.financePermissions;
        if (patch.pagePermissions && saved.pagePermissions &&
            [...patch.pagePermissions].sort().join(",") === [...saved.pagePermissions].sort().join(","))
          delete patch.pagePermissions;
        if (patch.scope === saved.scope || patch.scope === undefined)
          delete patch.scope;
      }
      const other = rows.filter((row) => row.module !== module);
      return Object.keys(patch).length > 1 ? [...other, patch] : other;
    });
  }

  async function save() {
    if (!matrix || !draft.length || busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      setPreview(
        await post<Preview>("/delegations/matrix/preview", {
          ...JSON.parse(selection),
          requestKey: crypto.randomUUID(),
          snapshot: matrix.snapshot,
          changes: draft,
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
        Yangi xodim rolning standart huquqlari bilan boshlaydi. Bu yerdagi
        o‘zgarishlar tanlangan xodimlarga qo‘llanadi.
      </p>
      {notice && (
        <p className={s.success} role="status">
          {notice}
        </p>
      )}
      {error && (
        <p className={s.error} role="alert">
          {error}
        </p>
      )}
      <div className={s.employeeMatrixLayout}>
        <Panel
          title={
            matrix?.name
              ? "Ruxsatlar matritsasi · " + matrix.name
              : "Ruxsatlar matritsasi"
          }
          action={
            <button
              className={s.primary}
              disabled={!matrix || !draft.length || busy}
              onClick={save}
            >
              Saqlash
            </button>
          }
        >
          {!count ? (
            <Empty>O‘ngdagi ro‘yxatdan xodimlarni tanlang.</Empty>
          ) : loadError ? (
            <LoadError
              error={loadError}
              reload={() => setRefresh((value) => value + 1)}
            />
          ) : !matrix ? (
            <Empty>Ruxsatlar yuklanmoqda…</Empty>
          ) : (
            <>
              {matrix.count > 1 && (
                <p className={s.muted}>
                  {matrix.count} xodim tanlangan. «Aralash» holat xodimlarning
                  huquqlari farq qilishini bildiradi.
                </p>
              )}
              <div className={s.tableWrap}>
                <table className={s.matrix}>
                  <thead>
                    <tr>
                      <th>Modul</th>
                      {actions.map(([action, label]) => (
                        <th key={action}>{label}</th>
                      ))}
                      <th>Qamrov</th>
                    </tr>
                  </thead>
                  <tbody>
                    {matrix.rows.map((row) => {
                      const patch = draft.find(
                        (change) => change.module === row.module,
                      );
                      const read =
                        patch?.read ?? (patch?.scope ? true : row.actions.read);
                      return (
                        <tr
                          key={row.module}
                          className={patch?.reset ? s.resetRow : undefined}
                        >
                          <td>
                            {moduleNames[row.module]}
                            <OperationalPermissionEditor module={row.module}
                              value={patch?.pagePermissions ?? row.pagePermissions}
                              allowed={row.allowed}
                              disabled={busy || !!patch?.reset || !row.allowed.read}
                              onChange={pagePermissions => edit(row.module, {
                                ...Object.fromEntries(actions
                                  .filter(([action]) => pagePermissions.some(key => key.endsWith("." + action)))
                                  .map(([action]) => [action, true])),
                                pagePermissions,
                              })}
                            />
                            {row.module === "finance" && (
                              <FinancePermissionEditor
                                value={patch?.financePermissions ?? row.financePermissions}
                                disabled={busy || !!patch?.reset || !row.allowed.read}
                                onChange={(financePermissions) => {
                                  const required = Object.keys(financeActionNames).filter(action =>
                                    financePermissions.some(key => key.endsWith("." + action)));
                                  edit(row.module, {
                                    ...Object.fromEntries(required.map(action => [action, true])),
                                    ...(required.length && (patch?.scope ?? row.scope) === "OWN_CASH" ? { scope: "FINANCE" } : {}),
                                    financePermissions,
                                  });
                                }}
                              />
                            )}
                            {row.canReset && (
                              <div className={s.employeeReset}>
                                <button
                                  disabled={busy}
                                  onClick={() => {
                                    if (patch?.reset)
                                      setDraft((rows) =>
                                        rows.filter(
                                          (change) =>
                                            change.module !== row.module,
                                        ),
                                      );
                                    else edit(row.module, { reset: true });
                                  }}
                                >
                                  {patch?.reset
                                    ? "Qaytarishni bekor qilish"
                                    : "Rol standartiga qaytarish"}
                                </button>
                              </div>
                            )}
                          </td>
                          {actions.map(([action, label]) => {
                            const value =
                              action === "read"
                                ? read
                                : read === false
                                  ? false
                                  : (patch?.[action] ?? row.actions[action]);
                            return (
                              <td
                                key={action}
                                className={
                                  value === true
                                    ? s.allowed
                                    : value === null
                                      ? s.mixedCell
                                      : undefined
                                }
                              >
                                <button
                                  type="button"
                                  role="checkbox"
                                  aria-label={
                                    moduleNames[row.module] + " · " + label
                                  }
                                  aria-checked={
                                    value === null ? "mixed" : value
                                  }
                                  disabled={
                                    busy ||
                                    !!patch?.reset ||
                                    !row.allowed[action] ||
                                    (action !== "read" && read !== true)
                                  }
                                  onClick={() =>
                                    edit(
                                      row.module,
                                      action === "read" && value === true
                                        ? { read: false, scope: undefined }
                                        : { [action]: value !== true },
                                    )
                                  }
                                >
                                  {value === null
                                    ? "Aralash"
                                    : value
                                      ? "✓"
                                      : "—"}
                                </button>
                              </td>
                            );
                          })}
                          <td>
                            <select
                              aria-label={moduleNames[row.module] + " qamrovi"}
                              disabled={
                                busy || !!patch?.reset || read === false
                              }
                              value={
                                patch?.scope ??
                                (read === false ? "NONE" : (row.scope ?? ""))
                              }
                              onChange={(e) =>
                                edit(row.module, { scope: e.target.value })
                              }
                            >
                              {!row.scope && (
                                <option value="" disabled>
                                  Aralash
                                </option>
                              )}
                              {row.scope &&
                                !["ALL", "FINANCE"].includes(row.scope) && (
                                  <option value={row.scope} disabled>
                                    {scopes[row.scope]}
                                  </option>
                                )}
                              {read === false && row.scope !== "NONE" && (
                                <option value="NONE" disabled>
                                  —
                                </option>
                              )}
                              <option value="ALL">Hamma</option>
                              {row.module === "finance" && (
                                <option value="FINANCE">
                                  Moliya doirasida
                                </option>
                              )}
                            </select>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <p className={s.muted}>
                Direktor izoh yozib, autentifikator bilan tasdiqlagach, o‘zgargan
                kataklar darhol qo‘llanadi.
              </p>
            </>
          )}
        </Panel>
        <Panel title="Xodimlarni tanlash">
          <form
            className={s.filters}
            onSubmit={(e) => {
              e.preventDefault();
              if (query !== search.trim())
                changeSelection(() => {
                  setQuery(search.trim());
                  setPage(1);
                  setSelected([]);
                  setAll(false);
                });
            }}
          >
            <select
              aria-label="Xodim roli"
              value={roleId}
              disabled={busy}
              onChange={(e) => {
                const value = e.target.value;
                changeSelection(() => {
                  setRoleId(value);
                  setPage(1);
                  setSelected([]);
                  setAll(false);
                });
              }}
            >
              <option value="">Barcha xodim rollari</option>
              {roles
                .filter((role) => role.base !== "DIRECTOR")
                .map((role) => (
                  <option key={role.id} value={role.id}>
                    {role.name}
                  </option>
                ))}
            </select>
            <input
              disabled={busy}
              aria-label="Xodimni qidirish"
              maxLength={100}
              placeholder="Ism yoki xodim kodi…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <button disabled={busy}>Qidirish</button>
          </form>
          <label className={s.note}>
            <input
              type="checkbox"
              checked={all}
              disabled={busy || !list.data?.total}
              onChange={(e) => {
                const checked = e.target.checked;
                changeSelection(() => {
                  setAll(checked);
                  setSelected([]);
                });
              }}
            />
            Filtrdagi barchasi · {list.data?.total ?? 0} xodim
          </label>
          {list.error ? (
            <LoadError error={list.error} reload={list.reload} />
          ) : !list.data ? (
            <Empty>Xodimlar yuklanmoqda…</Empty>
          ) : (
            <>
              <div className={s.employeeList}>
                {list.data.items.map((person) => (
                  <label key={person.id} className={s.employeeListRow}>
                    <input
                      type="checkbox"
                      checked={all || selected.includes(person.id)}
                      disabled={all || busy}
                      aria-label={person.name + "ni tanlash"}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        changeSelection(() =>
                          setSelected((ids) =>
                            checked
                              ? [...ids, person.id]
                              : ids.filter((id) => id !== person.id),
                          ),
                        );
                      }}
                    />
                    <span>
                      <strong>{person.name}</strong>
                      <small>
                        {person.code} ·{" "}
                        {person.hasAccount ? "Hisobi bor" : "Hisobi yo‘q"}
                      </small>
                      <small>{person.position || person.roleName}</small>
                    </span>
                  </label>
                ))}
                {!list.data.items.length && <Empty>Xodim topilmadi.</Empty>}
              </div>
              <Pager data={list.data} onPage={setPage} />
            </>
          )}
        </Panel>
      </div>
      {preview && (
        <ReasonDialog
          title="Xodim ruxsatlarini saqlash"
          description={preview.count + " xodim"}
          label="Tasdiqlash"
          onClose={() => setPreview(null)}
          onSave={async (reason) => {
            await post(
              "/delegations/" + preview.id + "/confirm",
              { version: preview.version, reason },
            );
            setPreview(null);
            setNotice("Ruxsatlar saqlandi. Xodim qayta kirganda yangi ruxsatlar ishlaydi.");
            setRefresh((value) => value + 1);
          }}
        >
          <ul>
            {draft.map((change) => (
              <li key={change.module}>
                <strong>{moduleNames[change.module]}</strong> ·{" "}
                {describe(change)}
              </li>
            ))}
          </ul>
          <ul>
            {preview.sample.map((person) => (
              <li key={person.id}>{person.name}</li>
            ))}
          </ul>
          {preview.count > preview.sample.length && (
            <p>Yana {preview.count - preview.sample.length} xodim</p>
          )}
        </ReasonDialog>
      )}
    </div>
  );
}
