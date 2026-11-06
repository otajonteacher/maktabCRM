"use client";
import { ReactNode, useEffect, useRef, useState } from "react";
import {
  ChevronDown,
  Plus,
  Upload,
  Download,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import { api } from "@/lib/api";
import {
  StaffDirectoryRow,
  StaffFilters,
  staffTypes,
  staffStates,
  staffPhoneLabel,
  staffDownload,
} from "@/lib/staff-directory";
import {
  hub,
  HubPage,
  HubRow,
  accountNames,
  roleNames,
  errorMessage,
  shortDate,
} from "@/lib/staff-hub";
import { CatalogDeleteDialog } from "./catalog-delete-dialog";
import { StaffImport } from "./staff-import";
import { CreateAccounts, StaffSms } from "./staff-hub-dialogs";
import { StaffProfileView } from "./staff-hub-profile";
import { StaffPackageView, StaffIdCards } from "./staff-hub-print";
import s from "./staff-hub.module.css";
import { StaffAccountsPanel } from "./staff-accounts-panel";
import { StaffBirthdaysPanel } from "./staff-birthdays-panel";
import { StaffTab } from "@/lib/staff-office";
export function StaffHubManager({
  renderEditor,
  renderExport,
}: {
  renderEditor: (
    row: StaffDirectoryRow | null,
    close: () => void,
    saved: (r: StaffDirectoryRow) => void,
  ) => ReactNode;
  renderExport: (
    filters: StaffFilters,
    total: number,
    all: number,
    close: () => void,
    busy: (v: boolean) => void,
  ) => ReactNode;
}) {
  const [data, setData] = useState<HubPage | null>(null),
    [filters, setFilters] = useState({
      q: "",
      staffType: "",
      employmentStatus: "",
      subjectId: "",
      accountState: "",
    }),
    [search, setSearch] = useState(""),
    [tab, setTab] = useState<StaffTab>("list"),
    [page, setPage] = useState(1),
    [limit, setLimit] = useState(25),
    [revision, setRevision] = useState(0),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [selected, setSelected] = useState<string[]>([]),
    [menu, setMenu] = useState(false),
    [editing, setEditing] = useState<StaffDirectoryRow | null | undefined>(),
    [importOpen, setImportOpen] = useState(false),
    [importBusy, setImportBusy] = useState(false),
    [exportOpen, setExportOpen] = useState(false),
    [exportBusy, setExportBusy] = useState(false),
    [create, setCreate] = useState<{ scope: string; ids: string[] } | null>(
      null,
    ),
    [profile, setProfile] = useState<string | null>(null),
    [packageId, setPackageId] = useState<string | null>(null),
    [idsOpen, setIdsOpen] = useState<string[] | null>(null),
    [sms, setSms] = useState<string[] | null>(null);
  const anchor = useRef<HTMLDivElement>(null);
  const [deleting, setDeleting] = useState<StaffDirectoryRow | null>(null);
  const refresh = () => setRevision((v) => v + 1);
  useEffect(() => {
    const params = new URLSearchParams(window.location.search),
      id = params.get("profile") || params.get("edit");
    if (id && /^[a-f\d-]{36}$/i.test(id)) setProfile(id);
    const initialTab = params.get("tab");
    if (initialTab === "accounts" || initialTab === "birthdays")
      setTab(initialTab);
    const pkg = params.get("package");
    if (pkg && /^[a-f\d-]{36}$/i.test(pkg)) setPackageId(pkg);
  }, []);
  useEffect(() => {
    const c = new AbortController();
    setLoading(true);
    setError("");
    const q = new URLSearchParams({ page: String(page), limit: String(limit) });
    Object.entries(filters).forEach(([k, v]) => {
      if (v) q.set(k, v);
    });
    if (String(tab) === "birthdays") q.set("tab", "birthdays");
    api<HubPage>(hub + "?" + q, { signal: c.signal })
      .then((d) => {
        if (c.signal.aborted) return;
        if (page > d.pages) {
          setPage(d.pages);
          return;
        }
        setData(d);
      })
      .catch((e) => {
        if (!c.signal.aborted) {
          setError(errorMessage(e));
          setData(null);
        }
      })
      .finally(() => {
        if (!c.signal.aborted) setLoading(false);
      });
    return () => c.abort();
  }, [filters, page, limit, revision, tab]);
  useEffect(() => {
    setSelected([]);
  }, [filters, page, limit, tab]);
  useEffect(() => {
    if (importOpen)
      anchor.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [importOpen]);
  function change(k: keyof typeof filters, v: string) {
    setFilters((f) => ({ ...f, [k]: v }));
    setPage(1);
  }
  async function latestPackage() {
    setMenu(false);
    setError("");
    try {
      const rows = await api<{ id: string }[]>(hub + "/packages");
      if (!rows.length)
        throw Error(
          "24 soat ichida yaratilgan paket yo‘q. Avval hisob yarating yoki parolni tiklang.",
        );
      setPackageId(rows[0].id);
    } catch (e) {
      setError(errorMessage(e));
    }
  }
  async function accountReport() {
    setError("");
    try {
      await staffDownload(hub + "/accounts-report", "xodim-hisoblari.xlsx");
    } catch (e) {
      setError(errorMessage(e));
    }
  }
  const noAccounts = data?.summary.missing || 0;
  if (packageId)
    return (
      <div className={s.root}>
        <StaffPackageView
          id={packageId}
          onBack={() => {
            setPackageId(null);
            refresh();
          }}
        />
      </div>
    );
  if (idsOpen)
    return (
      <div className={s.root}>
        <StaffIdCards
          ids={idsOpen}
          total={data?.allTotal || 0}
          onBack={() => setIdsOpen(null)}
        />
      </div>
    );
  if (profile)
    return (
      <div className={s.root}>
        <StaffProfileView
          key={profile + revision}
          id={profile}
          onBack={() => {
            setProfile(null);
            window.history.replaceState(null, "", window.location.pathname);
            refresh();
          }}
          onEdit={(r) => setEditing(r)}
          onIds={() => setIdsOpen([profile])}
          onCreate={() => setCreate({ scope: "ONE", ids: [profile] })}
          onSms={() => setSms([profile])}
          onDelete={setDeleting}
          onPackage={setPackageId}
        />
        {deleting && (
          <CatalogDeleteDialog
            target={{
              kind: "staff",
              record: {
                id: deleting.id,
                version: deleting.version,
                code: deleting.employeeNo,
                name: deleting.lastName + " " + deleting.firstName,
              },
            }}
            onClose={() => setDeleting(null)}
            onDeleted={() => {
              setDeleting(null);
              setProfile(null);
              refresh();
            }}
          />
        )}
        {editing !== undefined &&
          renderEditor(
            editing,
            () => setEditing(undefined),
            () => {
              setEditing(undefined);
              refresh();
            },
          )}
        {create && (
          <CreateAccounts
            {...create}
            missing={noAccounts}
            onClose={() => setCreate(null)}
            onCreated={(id) => {
              setCreate(null);
              setPackageId(id);
              refresh();
            }}
          />
        )}
        {sms && (
          <StaffSms
            ids={sms}
            ready={!!data?.smsReady}
            onClose={() => setSms(null)}
            onDone={refresh}
          />
        )}
      </div>
    );
  if (tab !== "list") {
    const Panel = tab === "accounts" ? StaffAccountsPanel : StaffBirthdaysPanel;
    return (
      <div className={s.root}>
        <Panel
          onTab={(next) => {
            setTab(next);
            window.history.replaceState(
              null,
              "",
              window.location.pathname +
                (next === "list" ? "" : "?tab=" + next),
            );
          }}
          onProfile={setProfile}
          onCreate={(choice) => setCreate(choice)}
          onPackage={setPackageId}
          onNew={() => setEditing(null)}
        />
        {editing !== undefined &&
          renderEditor(
            editing,
            () => setEditing(undefined),
            () => {
              setEditing(undefined);
              refresh();
            },
          )}
        {create && (
          <CreateAccounts
            {...create}
            missing={noAccounts}
            onClose={() => setCreate(null)}
            onCreated={(id) => {
              setCreate(null);
              setPackageId(id);
              refresh();
            }}
          />
        )}
      </div>
    );
  }
  return (
    <div className={s.root}>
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
            <button aria-expanded={menu} onClick={() => setMenu((v) => !v)}>
              Login va parollar <ChevronDown size={14} />
              <span className={s.tag + " " + s.yellow}>{noAccounts}</span>
            </button>
            {menu && (
              <div
                className={s.menu}
                onKeyDown={(e) => {
                  if (e.key === "Escape") setMenu(false);
                }}
              >
                <button
                  className={s.yellow}
                  onClick={() => {
                    setCreate({ scope: "MISSING", ids: [] });
                    setMenu(false);
                  }}
                >
                  Hisobsizlarga login yaratish <b>{noAccounts}</b>
                </button>
                <button
                  disabled={!selected.length}
                  onClick={() => {
                    setCreate({ scope: "SELECTED", ids: selected });
                    setMenu(false);
                  }}
                >
                  Tanlanganlarga login yaratish <b>{selected.length}</b>
                </button>
                <button onClick={latestPackage}>
                  Login varaqlarini yuklab olish <small>PDF · Excel</small>
                </button>
                <button
                  onClick={() => {
                    setTab("accounts");
                    setNotice(
                      "Parolni tiklash uchun xodimni oching va “Kirish” tabini tanlang.",
                    );
                    setMenu(false);
                  }}
                >
                  Parolni tiklash…
                </button>
                <button onClick={accountReport}>
                  Hisoblar holati hisoboti <Download size={14} />
                </button>
              </div>
            )}
          </div>
          <div className={s.menuAnchor}>
            <button
              disabled={exportBusy || importBusy}
              onClick={() => setExportOpen((v) => !v)}
            >
              Eksport <ChevronDown size={14} />
            </button>
            {exportOpen && (
              <div className="school-settings settings-design">
                {renderExport(
                  filters,
                  data?.total || 0,
                  data?.allTotal || 0,
                  () => setExportOpen(false),
                  setExportBusy,
                )}
              </div>
            )}
          </div>
          <button
            disabled={exportBusy || importBusy}
            onClick={() => setImportOpen((v) => !v)}
          >
            <Upload size={14} />
            Excel’dan import
          </button>
          <button className={s.primary} onClick={() => setEditing(null)}>
            <Plus size={14} />
            Yangi xodim
          </button>
        </div>
      </header>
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
      <div className={s.stats}>
        {[
          ["Jami xodimlar", data?.summary.total, ""],
          ["Hisobi bor", data?.summary.accounts, "green"],
          ["Hisobi yo‘q", data?.summary.missing, "yellow"],
          ["Birinchi kirishni kutmoqda", data?.summary.pending, ""],
          ["Bloklangan", data?.summary.blocked, "red"],
        ].map(([label, value, tone]) => (
          <div
            key={String(label)}
            className={
              s.card + " " + s.stat + (tone === "yellow" ? " " + s.warning : "")
            }
          >
            <p>{label}</p>
            <strong
              style={{
                color:
                  tone === "green"
                    ? "#17764e"
                    : tone === "red"
                      ? "#c3322c"
                      : undefined,
              }}
            >
              {value ?? "—"}
            </strong>
            {tone === "yellow" && <small>Login yaratish kerak</small>}
          </div>
        ))}
      </div>
      <section className={s.card + " " + s.stack}>
        <div className={s.tabs} role="tablist" aria-label="Xodimlar bo‘limlari">
          {[
            ["list", "Ro‘yxat"],
            ["accounts", "Hisoblar (login)"],
            ["birthdays", "Tug‘ilgan kunlar"],
          ].map(([v, t]) => (
            <button
              key={v}
              role="tab"
              aria-selected={tab === v}
              onClick={() => {
                setTab(v as StaffTab);
                setPage(1);
              }}
            >
              {t}
            </button>
          ))}
        </div>
        <form
          className={s.filters}
          onSubmit={(e) => {
            e.preventDefault();
            change("q", search.trim());
          }}
        >
          <input
            aria-label="Xodim qidirish"
            placeholder="Ism, familiya, telefon yoki kod bo‘yicha qidirish…"
            maxLength={100}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <select
            aria-label="Xodim turi"
            value={filters.staffType}
            onChange={(e) => change("staffType", e.target.value)}
          >
            <option value="">Barcha turlar</option>
            {Object.entries(staffTypes).map(([v, t]) => (
              <option key={v} value={v}>
                {t}
              </option>
            ))}
          </select>
          <select
            aria-label="Fan"
            value={filters.subjectId}
            onChange={(e) => change("subjectId", e.target.value)}
          >
            <option value="">Barcha fanlar</option>
            {data?.subjects.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
              </option>
            ))}
          </select>
          <select
            aria-label="Kabinet holati"
            value={filters.accountState}
            onChange={(e) => change("accountState", e.target.value)}
          >
            <option value="">Kabinet</option>
            {Object.entries(accountNames).map(([v, t]) => (
              <option key={v} value={v}>
                {t}
              </option>
            ))}
          </select>
          <select
            aria-label="Ish holati"
            value={filters.employmentStatus}
            onChange={(e) => change("employmentStatus", e.target.value)}
          >
            <option value="">Holat</option>
            {Object.entries(staffStates).map(([v, t]) => (
              <option key={v} value={v}>
                {t}
              </option>
            ))}
          </select>
          <button type="submit" hidden style={{ display: "none" }}>
            Qidirish
          </button>
        </form>
        {String(tab) === "birthdays" && (
          <p className={s.help}>
            Bugun va keyingi 30 kun ichidagi tug‘ilgan kunlar. Sanani xodim
            profilida kiritish mumkin.
          </p>
        )}
        {selected.length > 0 && (
          <div className={s.bulk}>
            <strong>{selected.length} ta xodim tanlandi</strong>
            <div className={s.row}>
              <button
                onClick={() => setCreate({ scope: "SELECTED", ids: selected })}
              >
                Login yaratish
              </button>
              <button onClick={() => setIdsOpen(selected)}>
                ID karta chop etish
              </button>
              <button onClick={() => setSms(selected)}>SMS yuborish</button>
              <button
                onClick={() => {
                  void staffDownload(
                    hub + "/selected-export",
                    "tanlangan-xodimlar.xlsx",
                    {
                      ids: selected,
                      all: false,
                      reason: "Tanlangan xodimlarni eksport qilish",
                    },
                  ).catch((e) => setError(errorMessage(e)));
                }}
              >
                Eksport
              </button>
              <button
                aria-label="Tanlovni tozalash"
                onClick={() => setSelected([])}
              >
                ×
              </button>
            </div>
          </div>
        )}
        <div className={s.tableWrap} aria-busy={loading}>
          <table className={s.table + " " + s.wideTable}>
            <colgroup>
              <col style={{ width: 30 }} />
              <col style={{ width: 76 }} />
              <col style={{ width: "12%" }} />
              <col style={{ width: "13%" }} />
              <col style={{ width: 126 }} />
              <col style={{ width: 86 }} />
              <col />
              <col style={{ width: 95 }} />
              <col style={{ width: 80 }} />
            </colgroup>
            <thead>
              {String(tab) === "list" && (
                <tr>
                  <th />
                  <th colSpan={4}>
                    <span className={s.tag + " " + s.blue}>
                      SHAXSIY MA’LUMOTLAR
                    </span>
                  </th>
                  <th colSpan={2}>
                    <span className={s.tag + " " + s.green}>
                      ISH MA’LUMOTLARI
                    </span>
                  </th>
                  <th>
                    <span className={s.tag + " " + s.yellow}>HISOB</span>
                  </th>
                  <th>HOLAT</th>
                </tr>
              )}
              <tr>
                <th>
                  <input
                    type="checkbox"
                    aria-label="Sahifadagi barchani belgilash"
                    checked={
                      !!data?.items.length &&
                      data.items.every((r) => selected.includes(r.id))
                    }
                    onChange={(e) =>
                      setSelected(
                        e.target.checked
                          ? data?.items.map((r) => r.id) || []
                          : [],
                      )
                    }
                  />
                </th>
                {[
                  "KOD",
                  "ISM",
                  "FAMILIYA",
                  "TELEFON",
                  "TURI",
                  String(tab) === "accounts"
                    ? "LOGIN / ROL"
                    : String(tab) === "birthdays"
                      ? "TUG‘ILGAN KUN"
                      : "FANLAR",
                  "KABINET",
                  "HOLAT",
                ].map((t) => (
                  <th key={t}>{t}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {!loading &&
                data?.items.map((r) => (
                  <tr
                    key={r.id}
                    style={{
                      opacity: r.employmentStatus === "LEFT" ? 0.65 : 1,
                    }}
                  >
                    <td>
                      <input
                        type="checkbox"
                        aria-label={
                          r.firstName + " " + r.lastName + "ni belgilash"
                        }
                        checked={selected.includes(r.id)}
                        onChange={(e) =>
                          setSelected((v) =>
                            e.target.checked
                              ? [...v, r.id]
                              : v.filter((id) => id !== r.id),
                          )
                        }
                      />
                    </td>
                    <td>
                      <button
                        className={s.textButton}
                        onClick={() => setProfile(r.id)}
                      >
                        <code>{r.employeeNo}</code>
                      </button>
                    </td>
                    <td className={s.name}>
                      <button
                        className={s.textButton}
                        onClick={() => setProfile(r.id)}
                      >
                        {r.firstName}
                      </button>
                    </td>
                    <td>
                      <button
                        className={s.textButton}
                        onClick={() => setProfile(r.id)}
                      >
                        {r.lastName}
                      </button>
                    </td>
                    <td>{staffPhoneLabel(r.phone) || "—"}</td>
                    <td>
                      <span
                        className={
                          s.tag +
                          (r.staffType === "TEACHER" ? " " + s.blue : "")
                        }
                      >
                        {staffTypes[r.staffType]}
                      </span>
                    </td>
                    <td>
                      {String(tab) === "accounts" ? (
                        <div className={s.stack} style={{ gap: 4 }}>
                          <code>{r.account?.login || "—"}</code>
                          {r.account && (
                            <small>{roleNames[r.cabinetRole]}</small>
                          )}
                        </div>
                      ) : String(tab) === "birthdays" ? (
                        <div>
                          {shortDate(r.birthDate)}
                          <p className={s.help}>
                            {r.birthdayIn === 0
                              ? "Bugun 🎂"
                              : r.birthdayIn + " kun qoldi"}
                          </p>
                        </div>
                      ) : (
                        <div className={s.tags}>
                          {r.subjects.length
                            ? r.subjects.slice(0, 2).map((x) => (
                                <span
                                  className={s.tag + " " + s.blue}
                                  key={x.subject.id}
                                >
                                  {x.subject.name}
                                </span>
                              ))
                            : "—"}
                          {r.subjects.length > 2 && (
                            <button
                              className={s.textButton}
                              onClick={() => setProfile(r.id)}
                            >
                              +{r.subjects.length - 2}
                            </button>
                          )}
                        </div>
                      )}
                    </td>
                    <td>
                      <span
                        className={
                          s.tag +
                          " " +
                          (r.accountState === "ACTIVE"
                            ? s.green
                            : r.accountState === "PENDING"
                              ? s.yellow
                              : r.accountState === "BLOCKED"
                                ? s.red
                                : "")
                        }
                      >
                        {accountNames[r.accountState]}
                      </span>
                    </td>
                    <td>
                      <span
                        className={
                          s.tag +
                          " " +
                          (r.employmentStatus === "ACTIVE"
                            ? s.green
                            : r.employmentStatus === "LEFT"
                              ? ""
                              : s.yellow)
                        }
                      >
                        {staffStates[r.employmentStatus]}
                      </span>
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
          {loading ? (
            <p className={s.empty}>Yuklanmoqda…</p>
          ) : (
            !data?.items.length && (
              <p className={s.empty}>Filtrga mos xodim topilmadi.</p>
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
              : "0"}{" "}
            / {data?.total || 0} xodim
          </small>
          <div className={s.row}>
            <label className={s.check}>
              Sahifada
              <select
                aria-label="Sahifadagi xodimlar soni"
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
            </label>
            <button
              className={s.icon}
              aria-label="Oldingi sahifa"
              disabled={loading || page === 1}
              onClick={() => setPage((v) => v - 1)}
            >
              <ChevronLeft size={15} />
            </button>
            <small>
              {page} / {data?.pages || 1}
            </small>
            <button
              className={s.icon}
              aria-label="Keyingi sahifa"
              disabled={loading || page >= (data?.pages || 1)}
              onClick={() => setPage((v) => v + 1)}
            >
              <ChevronRight size={15} />
            </button>
          </div>
        </footer>
      </section>
      <p className={s.help}>
        Xodimning ismi yoki kodini bossangiz, uning profili ochiladi. Otasining
        ismi va ish boshlagan sana profilda ko‘rinadi.
      </p>
      {importOpen && (
        <div ref={anchor}>
          <StaffImport
            onClose={() => setImportOpen(false)}
            onSaved={() => {
              refresh();
              setNotice("Xodimlar import qilindi.");
            }}
            onBusy={setImportBusy}
          />
        </div>
      )}
      {editing !== undefined &&
        renderEditor(
          editing,
          () => setEditing(undefined),
          () => {
            setEditing(undefined);
            refresh();
            setNotice("Xodim saqlandi.");
          },
        )}
      {create && (
        <CreateAccounts
          {...create}
          missing={noAccounts}
          onClose={() => setCreate(null)}
          onCreated={(id) => {
            setCreate(null);
            setPackageId(id);
            refresh();
          }}
        />
      )}
      {sms && (
        <StaffSms
          ids={sms}
          ready={!!data?.smsReady}
          onClose={() => setSms(null)}
          onDone={refresh}
        />
      )}
    </div>
  );
}
