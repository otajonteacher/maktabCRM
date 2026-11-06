"use client";
import { useEffect, useRef, useState } from "react";
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  MoreHorizontal,
  Plus,
} from "lucide-react";
import { api } from "@/lib/api";
import { staffDownload, staffTypes } from "@/lib/staff-directory";
import {
  office,
  OfficeAccounts,
  OfficeAccount,
  OfficeCallbacks,
  officeStateNames,
} from "@/lib/staff-office";
import { dateTime, shortDate, errorMessage } from "@/lib/staff-hub";
import {
  StaffOfficeTabs,
  StaffBulkDialog,
  OfficeStats,
} from "./staff-office-common";
import { SecurityAction, ProofAction } from "./staff-hub-dialogs";
import s from "./staff-hub.module.css";
import c from "./staff-office.module.css";
export function StaffAccountsPanel({
  onTab,
  onProfile,
  onCreate,
  onPackage,
  onNew,
}: OfficeCallbacks) {
  const [data, setData] = useState<OfficeAccounts | null>(null),
    [filters, setFilters] = useState({
      q: "",
      cabinetRole: "",
      state: "ALL",
      lastLogin: "",
      staffType: "",
    }),
    [search, setSearch] = useState(""),
    [page, setPage] = useState(1),
    [limit, setLimit] = useState(25),
    [revision, setRevision] = useState(0),
    [selected, setSelected] = useState<string[]>([]),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [loading, setLoading] = useState(true),
    [reportMenu, setReportMenu] = useState(false),
    [loginMenu, setLoginMenu] = useState(false),
    [bulk, setBulk] = useState<{ action: string; ids: string[] } | null>(null),
    [rowMenu, setRowMenu] = useState<OfficeAccount | null>(null),
    [roleAction, setRoleAction] = useState<ProofAction | null>(null);
  const reportRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const control = new AbortController();
    setLoading(true);
    setError("");
    const q = new URLSearchParams({ page: String(page), limit: String(limit) });
    Object.entries(filters).forEach(([k, v]) => {
      if (v) q.set(k, v);
    });
    api<OfficeAccounts>(office + "/accounts?" + q, { signal: control.signal })
      .then((v) => {
        if (control.signal.aborted) return;
        if (page > v.pages) {
          setPage(v.pages);
          return;
        }
        setData(v);
      })
      .catch((e) => {
        if (!control.signal.aborted) setError(errorMessage(e));
      })
      .finally(() => {
        if (!control.signal.aborted) setLoading(false);
      });
    return () => control.abort();
  }, [filters, page, limit, revision]);
  useEffect(() => {
    setSelected([]);
  }, [filters, page, limit]);
  function filter(k: keyof typeof filters, v: string) {
    setFilters((f) => ({ ...f, [k]: v }));
    setPage(1);
  }
  async function report(format: string) {
    setReportMenu(false);
    setBusy(true);
    setError("");
    try {
      await staffDownload(
        office + "/accounts/report",
        "xodim-hisoblari." + (format === "PDF" ? "pdf" : "xlsx"),
        {
          ...Object.fromEntries(Object.entries(filters).filter(([, v]) => v)),
          format,
        },
      );
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  async function packageList() {
    setLoginMenu(false);
    setError("");
    try {
      const packages = await api<{ id: string }[]>("/staff/hub/packages");
      if (!packages.length)
        throw Error(
          "Amaldagi 24 soatlik paket topilmadi. Avval hisob yarating yoki parolni tiklang.",
        );
      onPackage(packages[0].id);
    } catch (e) {
      setError(errorMessage(e));
    }
  }
  const summary = data?.summary,
    manage = !!data?.access.manage;
  return (
    <div className={s.stack}>
      <header className={s.heading}>
        <div>
          <p className={s.muted}>Xodimlar</p>
          <h1>Xodimlar</h1>
          <p className={s.help}>
            Ro‘yxat, hisoblar (login va parol), xodim kartalari
          </p>
        </div>
        <div className={s.actions}>
          <div className={s.menuAnchor}>
            <button
              disabled={!manage}
              aria-expanded={loginMenu}
              onClick={() => setLoginMenu((v) => !v)}
            >
              Login va parollar <ChevronDown size={13} />
              <span className={s.tag + " " + s.yellow}>
                {summary?.missing ?? 0}
              </span>
            </button>
            {loginMenu && (
              <div className={s.menu}>
                <button
                  onClick={() => {
                    setLoginMenu(false);
                    onCreate({
                      scope: "MISSING",
                      ids: [],
                      missing: summary?.missing || 0,
                    });
                  }}
                >
                  Hisobsizlarga login yaratish
                </button>
                <button
                  disabled={!selected.length}
                  onClick={() => {
                    setLoginMenu(false);
                    onCreate({
                      scope: "SELECTED",
                      ids: selected,
                      missing: summary?.missing || 0,
                    });
                  }}
                >
                  Tanlanganlarga login yaratish
                </button>
                <button onClick={() => void packageList()}>
                  Login varaqlarini yuklab olish
                </button>
              </div>
            )}
          </div>
          <div className={s.menuAnchor} ref={reportRef}>
            <button
              disabled={!data?.access.export || busy}
              aria-expanded={reportMenu}
              onClick={() => setReportMenu((v) => !v)}
            >
              Hisoblar hisoboti <ChevronDown size={13} />
            </button>
            {reportMenu && (
              <div className={s.menu}>
                <button onClick={() => void report("XLSX")}>
                  Excel · parolsiz
                </button>
                <button onClick={() => void report("PDF")}>
                  PDF · parolsiz
                </button>
              </div>
            )}
          </div>
          {onNew && (
            <button className={s.primary} onClick={onNew}>
              <Plus size={14} />
              Yangi xodim
            </button>
          )}
        </div>
      </header>
      <OfficeStats
        six
        items={[
          { label: "Hisobi bor", value: summary?.accounts, tone: "green" },
          { label: "Hisobi yo‘q", value: summary?.missing, tone: "yellow" },
          {
            label: "Parolni almashtirmagan",
            value: summary?.pending,
            tone: "blue",
          },
          { label: "Bloklangan", value: summary?.blocked, tone: "red" },
          { label: "30 kun kirmagan", value: summary?.stale },
          {
            label: "Shubhali urinish",
            value: summary?.suspicious,
            tone: "red",
            help: "Oxirgi 30 kun",
          },
        ]}
      />
      {error && (
        <p className={s.error} role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p className={s.notice} role="status">
          {notice}
        </p>
      )}
      <div className={c.officeSplit}>
        <section className={s.card + " " + s.stack}>
          <StaffOfficeTabs
            active="accounts"
            onTab={onTab}
            allowList={!!onNew}
            allowBirthdays={manage}
          />
          <form
            className={c.accountFilters}
            onSubmit={(e) => {
              e.preventDefault();
              filter("q", search.trim());
            }}
          >
            <input
              aria-label="Hisob qidirish"
              placeholder="Xodim, login yoki kod bo‘yicha qidirish…"
              maxLength={100}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <select
              aria-label="Hisob roli"
              value={filters.cabinetRole}
              onChange={(e) => filter("cabinetRole", e.target.value)}
            >
              <option value="">Rol</option>
              {data?.roles.map((r) => (
                <option key={r.role} value={r.role}>
                  {r.name}
                </option>
              ))}
            </select>
            <select
              aria-label="Hisob holati"
              value={filters.state}
              onChange={(e) => filter("state", e.target.value)}
            >
              <option value="ALL">Holat</option>
              {Object.entries(officeStateNames).map(([v, t]) => (
                <option key={v} value={v}>
                  {t}
                </option>
              ))}
            </select>
            <select
              aria-label="Oxirgi kirish filtri"
              value={filters.lastLogin}
              onChange={(e) => filter("lastLogin", e.target.value)}
            >
              <option value="">Oxirgi kirish</option>
              <option value="NEVER">Hech qachon</option>
              <option value="STALE">30 kundan ortiq</option>
            </select>
            <select
              aria-label="Xodim turi filtri"
              value={filters.staffType}
              onChange={(e) => filter("staffType", e.target.value)}
            >
              <option value="">Xodim turi</option>
              {Object.entries(staffTypes).map(([v, t]) => (
                <option key={v} value={v}>
                  {t}
                </option>
              ))}
            </select>
            <button type="submit" className={c.searchButton}>
              Qidirish
            </button>
          </form>
          <div className={c.quickFilters}>
            <button
              className={
                filters.state === "ALL" && !filters.lastLogin ? s.dark : ""
              }
              onClick={() => {
                setFilters((f) => ({ ...f, state: "ALL", lastLogin: "" }));
                setPage(1);
              }}
            >
              Hammasi {data?.allTotal ?? 0}
            </button>
            <button
              aria-pressed={filters.state === "PENDING"}
              onClick={() => filter("state", "PENDING")}
            >
              Parolni almashtirmagan {summary?.pending ?? 0}
            </button>
            <button
              aria-pressed={filters.state === "BLOCKED"}
              onClick={() => filter("state", "BLOCKED")}
            >
              Bloklangan {summary?.blocked ?? 0}
            </button>
            <button
              aria-pressed={filters.lastLogin === "NEVER"}
              onClick={() => filter("lastLogin", "NEVER")}
            >
              Hech qachon kirmagan {summary?.never ?? 0}
            </button>
          </div>
          {!!summary?.pending && (
            <div className={s.warning + " " + s.between}>
              <p>
                {summary.pending} xodim parolni almashtirmagan
                {summary.expired
                  ? ", ulardan " +
                    summary.expired +
                    " tasida 7 kunlik muddat tugagan."
                  : "."}
              </p>
              <button
                className={s.textButton}
                disabled={!manage || !data?.pendingIds.length}
                onClick={() =>
                  setBulk({
                    action: "REMIND",
                    ids: data?.pendingIds.slice(0, 100) || [],
                  })
                }
              >
                Eslatma yuborish →
              </button>
            </div>
          )}
          {!!selected.length && (
            <div className={s.bulk}>
              <strong>{selected.length} ta xodim tanlandi</strong>
              <div className={s.row}>
                <button
                  disabled={!manage}
                  onClick={() => setBulk({ action: "RESET", ids: selected })}
                >
                  Parolni tiklash
                </button>
                <button
                  disabled={!manage}
                  onClick={() => setBulk({ action: "BLOCK", ids: selected })}
                >
                  Bloklash
                </button>
                <button
                  disabled={!manage}
                  onClick={() => setBulk({ action: "REMIND", ids: selected })}
                >
                  Eslatma SMS
                </button>
                <button
                  disabled={!manage}
                  onClick={() => setBulk({ action: "REVOKE", ids: selected })}
                >
                  Sessiyalarni yopish
                </button>
                <button
                  disabled={!manage}
                  onClick={() =>
                    onCreate({
                      scope: "SELECTED",
                      ids: selected,
                      missing: summary?.missing || 0,
                    })
                  }
                >
                  Login yaratish
                </button>
              </div>
            </div>
          )}
          <div className={s.tableWrap} aria-busy={loading}>
            <table className={s.table + " " + c.accountsTable}>
              <colgroup>
                {[3.5, 20, 13, 8, 11, 14, 12, 4, 5, 9.5].map((width, i) => (
                  <col key={i} style={{ width: width + "%" }} />
                ))}
              </colgroup>
              <thead>
                <tr>
                  <th>
                    <input
                      type="checkbox"
                      aria-label="Barcha hisoblarni belgilash"
                      checked={
                        !!data?.items.length &&
                        data.items.every((p) => selected.includes(p.id))
                      }
                      onChange={(e) =>
                        setSelected(
                          e.target.checked
                            ? data?.items.map((p) => p.id) || []
                            : [],
                        )
                      }
                    />
                  </th>
                  {[
                    "XODIM",
                    "LOGIN",
                    "ROL",
                    "HISOB",
                    "PAROL",
                    "OXIRGI KIRISH",
                    "SESS.",
                    "URINISH",
                    "",
                  ].map((t, i) => (
                    <th key={i}>{t}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {!loading &&
                  data?.items.map((p) => (
                    <tr
                      key={p.id}
                      className={
                        p.employmentStatus === "LEFT" ? c.departed : ""
                      }
                    >
                      <td>
                        <input
                          type="checkbox"
                          aria-label={p.name + " hisobini belgilash"}
                          checked={selected.includes(p.id)}
                          onChange={(e) =>
                            setSelected((v) =>
                              e.target.checked
                                ? [...v, p.id]
                                : v.filter((id) => id !== p.id),
                            )
                          }
                        />
                      </td>
                      <td className={s.name}>
                        <button
                          className={s.textButton}
                          disabled={!manage}
                          onClick={() => onProfile(p.id)}
                        >
                          {p.name}
                        </button>
                        <p className={s.help}>{p.employeeNo}</p>
                      </td>
                      <td>
                        {p.account ? (
                          <code className={c.loginCode}>{p.account.login}</code>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td>{p.roleName}</td>
                      <td>
                        <span
                          className={
                            s.tag +
                            " " +
                            (p.state === "ACTIVE"
                              ? s.green
                              : ["PENDING"].includes(p.state)
                                ? s.yellow
                                : ["BLOCKED", "EXPIRED", "LOCKED"].includes(
                                      p.state,
                                    )
                                  ? s.red
                                  : "")
                          }
                        >
                          {officeStateNames[p.state]}
                        </span>
                      </td>
                      <td>
                        {!p.account ? (
                          <span className={s.muted}>Hisob yaratilmagan</span>
                        ) : p.employmentStatus === "LEFT" ? (
                          <span className={s.muted}>
                            Ketgan xodim · bloklangan
                          </span>
                        ) : p.account.mustChangePassword ? (
                          <span
                            className={
                              p.state === "EXPIRED" ? c.expired : s.muted
                            }
                          >
                            Vaqtinchalik ·{" "}
                            {p.state === "EXPIRED"
                              ? "muddati tugagan"
                              : p.temporaryDays + " kun qoldi"}
                          </span>
                        ) : (
                          <span className={s.muted}>
                            Almashtirilgan
                            {p.passwordChangedAt && (
                              <>
                                <br />
                                {shortDate(p.passwordChangedAt)}
                              </>
                            )}
                          </span>
                        )}
                      </td>
                      <td className={s.muted}>
                        {p.account
                          ? p.lastLoginAt
                            ? dateTime(p.lastLoginAt)
                            : "Hech qachon"
                          : "—"}
                      </td>
                      <td className={c.center}>
                        {p.account ? p.sessions : "—"}
                      </td>
                      <td className={c.center}>
                        {p.account ? (
                          <span
                            className={
                              p.failures >= 2 ? s.tag + " " + s.red : ""
                            }
                          >
                            {p.failures}
                          </span>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td>
                        {!p.account ? (
                          <button
                            className={s.primary + " " + c.createSmall}
                            disabled={!manage || !p.canCreate}
                            onClick={() =>
                              onCreate({
                                scope: "ONE",
                                ids: [p.id],
                                missing: summary?.missing || 0,
                              })
                            }
                            aria-label={p.name + " uchun hisob yaratish"}
                          >
                            + Yaratish
                          </button>
                        ) : (
                          <button
                            className={s.icon}
                            aria-label={p.name + " hisob amallari"}
                            onClick={() => setRowMenu(p)}
                          >
                            <MoreHorizontal size={15} />
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
            {loading ? (
              <p className={s.empty}>Hisoblar yuklanmoqda…</p>
            ) : (
              !data?.items.length && (
                <p className={s.empty}>Filtrga mos hisob topilmadi.</p>
              )
            )}
          </div>
          <footer className={s.pagination}>
            <small>
              {data?.total
                ? (page - 1) * limit +
                  1 +
                  "–" +
                  Math.min(page * limit, data.total)
                : 0}{" "}
              / {data?.total ?? 0} xodim
            </small>
            <div className={s.row + " " + c.paginationControls}>
              <select
                aria-label="Hisoblar sahifasidagi qatorlar soni"
                className={c.pageSize}
                value={limit}
                onChange={(e) => {
                  setLimit(Number(e.target.value));
                  setPage(1);
                }}
              >
                {[25, 50, 75, 100].map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </select>
              <button
                className={s.icon}
                disabled={page <= 1 || loading}
                aria-label="Oldingi hisoblar"
                onClick={() => setPage((v) => v - 1)}
              >
                <ChevronLeft size={14} />
              </button>
              <small>
                {page} / {data?.pages || 1}
              </small>
              <button
                className={s.icon}
                disabled={page >= (data?.pages || 1) || loading}
                aria-label="Keyingi hisoblar"
                onClick={() => setPage((v) => v + 1)}
              >
                <ChevronRight size={14} />
              </button>
            </div>
          </footer>
        </section>
        <aside className={s.stack}>
          <section className={s.card + " " + s.stack}>
            <div className={s.between}>
              <h2>Rollar bo‘yicha</h2>
              <small>{summary?.accounts ?? 0} hisob</small>
            </div>
            {data?.roles.map((role, i) => (
              <div className={c.roleRow} key={role.role}>
                <span>{role.name}</span>
                <div className={c.roleTrack}>
                  <span
                    style={{
                      width:
                        (summary?.accounts
                          ? (role.count / summary.accounts) * 100
                          : 0) + "%",
                      background: [
                        "#35549b",
                        "#16734b",
                        "#e6ae00",
                        "#eaa010",
                        "#bd352d",
                        "#8798b2",
                      ][i],
                    }}
                  />
                </div>
                <strong>{role.count}</strong>
              </div>
            ))}
            <p className={s.help}>
              Rollar va parol siyosati:{" "}
              {data?.access.director ? (
                <a href="/dashboard/users/permissions">
                  Foydalanuvchilar va huquqlar ›
                </a>
              ) : (
                "Bosh admin boshqaradi."
              )}
            </p>
          </section>
          <section className={s.card + " " + s.stack + " " + c.alertCard}>
            <div className={s.between}>
              <h2>Ogohlantirishlar</h2>
              <span className={s.tag + " " + s.red}>
                {summary?.suspicious ?? 0}
              </span>
            </div>
            {data?.alerts.map((a) => (
              <button
                className={
                  c.alertItem + " " + (a.state === "EXPIRED" ? s.yellow : s.red)
                }
                key={a.id}
                onClick={() => manage && onProfile(a.id)}
              >
                {a.name}:{" "}
                {a.state === "EXPIRED"
                  ? "vaqtinchalik parol muddati tugagan, tiklash kerak"
                  : a.failures + " marta noto‘g‘ri kirish urinishi"}
              </button>
            ))}
            {!!summary?.stale && (
              <p className={s.warning + " " + s.blue}>
                {summary.stale} xodim 30 kundan ortiq tizimga kirmagan
              </p>
            )}
            {!data?.alerts.length && !summary?.stale && (
              <p className={s.help}>Yangi ogohlantirish yo‘q.</p>
            )}
          </section>
          <section className={s.card + " " + c.infoCard}>
            <p className={s.help}>
              Bu tab “Xodimlarning kirish ma’lumotlari” bo‘limini almashtiradi.
              Faol sessiyalar butun tizim bo‘yicha{" "}
              {data?.access.director ? (
                <a href="/dashboard/users/sessions">“Sessiyalar”</a>
              ) : (
                "“Sessiyalar”"
              )}{" "}
              bo‘limida.
            </p>
            <p className={s.help}>
              Vaqtinchalik parol 7 kun amal qiladi. Shaxsiy parol
              ko‘rsatilmaydi; yangi parol faqat tiklash paketida beriladi.
            </p>
          </section>
        </aside>
      </div>
      {rowMenu && (
        <AccountActions
          row={rowMenu}
          manage={manage}
          director={!!data?.access.director}
          close={() => setRowMenu(null)}
          run={(action) => {
            setRowMenu(null);
            setBulk({ action, ids: [rowMenu.id] });
          }}
          role={() => {
            setRoleAction({
              kind: "role",
              id: rowMenu.id,
              version: rowMenu.account!.version,
              role: rowMenu.role || "LIMITED",
            });
            setRowMenu(null);
          }}
          profile={() => {
            onProfile(rowMenu.id);
            setRowMenu(null);
          }}
        />
      )}
      {bulk && (
        <StaffBulkDialog
          {...bulk}
          onClose={() => setBulk(null)}
          onDone={(id) => {
            setBulk(null);
            setSelected([]);
            setRevision((v) => v + 1);
            if (id) onPackage(id);
            else
              setNotice(
                bulk.action === "REMIND"
                  ? "Eslatmalar yuborish navbatiga qo‘yildi."
                  : "Amal bajarildi.",
              );
          }}
        />
      )}
      {roleAction && (
        <SecurityAction
          action={roleAction}
          onClose={() => setRoleAction(null)}
          onDone={() => {
            setRoleAction(null);
            setRevision((v) => v + 1);
          }}
        />
      )}
    </div>
  );
}
import { HubDialog } from "./staff-hub-dialogs";
function AccountActions({
  row,
  manage,
  director,
  close,
  run,
  role,
  profile,
}: {
  row: OfficeAccount;
  manage: boolean;
  director: boolean;
  close: () => void;
  run: (action: string) => void;
  role: () => void;
  profile: () => void;
}) {
  return (
    <HubDialog
      title="Hisob amallari"
      subtitle={row.name + " · " + row.employeeNo}
      onClose={close}
    >
      <div className={s.stack}>
        <button
          disabled={!manage || !row.account?.active || !row.active}
          onClick={() => run("RESET")}
        >
          Parolni tiklash
        </button>
        <button
          disabled={!manage}
          onClick={() => run(row.account?.active ? "BLOCK" : "UNBLOCK")}
        >
          {row.account?.active ? "Bloklash" : "Blokdan chiqarish"}
        </button>
        <button disabled={!manage} onClick={() => run("REVOKE")}>
          Sessiyalarni yopish ({row.sessions})
        </button>
        <button
          disabled={!manage || !row.account?.mustChangePassword}
          onClick={() => run("REMIND")}
        >
          Parolni almashtirish eslatmasi
        </button>
        <button disabled={!director} onClick={role}>
          Rolni o‘zgartirish
        </button>
        <button disabled={!manage} onClick={profile}>
          Xodim profilini ochish →
        </button>
      </div>
    </HubDialog>
  );
}
