"use client";
import { FormEvent, MouseEvent, useEffect, useState } from "react";
import {
  History,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Users,
  BookOpen,
  UserRoundCog,
  Trash2,
  ChevronDown,
  ChevronUp,
} from "lucide-react";
import { api } from "@/lib/api";
import { SchoolYear, SchoolClass, Page, today } from "@/lib/students";
import {
  Group,
  Scheme,
  Plan,
  Subject,
  RosterRow,
  OffsetPage,
  modeNames,
  fullName,
  periodText,
  dateValue,
  currentPeriod,
  GroupMode,
  schemeHeading,
} from "@/lib/groups";
import { catalog, Pagination } from "./student-controls";
import { Button } from "./button";
import {
  GroupConfig,
  GroupAction,
  GroupHistory,
  ConfigKind,
  MembershipAction,
  DeleteGroup,
} from "./group-forms";
import { GroupExportButton } from "./group-export-button";
import { GroupImport } from "./group-import";
import { GroupSchemeCards } from "./group-scheme-cards";
export function GroupManager({
  mode = "INTERNAL_GROUP",
}: {
  mode?: GroupMode;
}) {
  const [years, setYears] = useState<SchoolYear[]>([]),
    [yearId, setYearId] = useState(""),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(""),
    [revision, setRevision] = useState(0);
  useEffect(() => {
    const c = new AbortController();
    setLoading(true);
    catalog<SchoolYear>("/academic/years", c.signal)
      .then((v) => {
        if (!c.signal.aborted) {
          setYears(v);
          setYearId((id) =>
            v.some((y) => y.id === id)
              ? id
              : v.find((y) => y.status === "ACTIVE")?.id || v[0]?.id || "",
          );
          setError("");
        }
      })
      .catch((e) => {
        if (!c.signal.aborted)
          setError(
            e instanceof Error ? e.message : "O‘quv yillari yuklanmadi.",
          );
      })
      .finally(() => {
        if (!c.signal.aborted) setLoading(false);
      });
    return () => c.abort();
  }, [revision]);
  const year = years.find((y) => y.id === yearId);
  return (
    <>
      {error && (
        <p className="alert error" role="alert">
          {error}
        </p>
      )}
      <section className="card academic-card">
        <div className="card-heading">
          <div>
            <h2>
              {mode === "LEVEL_GROUP" ? "Daraja guruhlari" : "Sinf guruhlari"}{" "}
              va fan rejasi
            </h2>
            <p className="muted">
              {mode === "LEVEL_GROUP"
                ? "Bir nechta sinf o‘quvchilarini daraja bo‘yicha taqsimlash"
                : "Bitta sinf o‘quvchilarini ichki guruhlarga taqsimlash"}
            </p>
          </div>
          <Button
            secondary
            disabled={loading}
            aria-label="Guruhlarni yangilash"
            onClick={() => setRevision((v) => v + 1)}
          >
            <RefreshCw size={16} />
          </Button>
        </div>
        <label className="year-select">
          O‘quv yili
          <select
            disabled={loading}
            aria-label="O‘quv yili"
            value={yearId}
            onChange={(e) => setYearId(e.target.value)}
          >
            <option value="">
              {loading ? "Yuklanmoqda…" : "O‘quv yilini tanlang"}
            </option>
            {years.map((y) => (
              <option key={y.id} value={y.id}>
                {y.name} ·{" "}
                {y.status === "ACTIVE"
                  ? "Faol"
                  : y.status === "DRAFT"
                    ? "Qoralama"
                    : "Yopilgan / arxiv"}
              </option>
            ))}
          </select>
        </label>
        <p className="muted student-note">
          O‘quvchining asosiy sinfi va ichki raqami saqlanadi. Har bir fan
          sxemasida bir davrda bitta guruhga biriktirish mumkin.
        </p>
      </section>
      {year && (
        <GroupWorkspace
          key={mode + ":" + yearId + ":" + revision}
          year={year}
          mode={mode}
        />
      )}
    </>
  );
}
function GroupWorkspace({ year, mode }: { year: SchoolYear; mode: GroupMode }) {
  const [tab, setTab] = useState<"schemes" | "plans">("schemes"),
    [classes, setClasses] = useState<SchoolClass[]>([]),
    [subjects, setSubjects] = useState<Subject[]>([]),
    [schemes, setSchemes] = useState<Scheme[]>([]),
    [schemeId, setSchemeId] = useState(""),
    [schemeQuery, setSchemeQuery] = useState(""),
    [groups, setGroups] = useState<Group[]>([]),
    [groupsBusy, setGroupsBusy] = useState(false),
    [plans, setPlans] = useState<Page<Plan> | null>(null),
    [plansBusy, setPlansBusy] = useState(true),
    [cursors, setCursors] = useState<(string | null)[]>([null]);
  const [revision, setRevision] = useState(0),
    [busy, setBusy] = useState(true),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  const [config, setConfig] = useState<{
      kind: ConfigKind;
      row?: Group;
    } | null>(null),
    [teacherGroup, setTeacherGroup] = useState<Group | null>(null),
    [closePlan, setClosePlan] = useState<Plan | null>(null),
    [history, setHistory] = useState(""),
    [deleteGroup, setDeleteGroup] = useState<Group | null>(null);
  const locked = !["ACTIVE", "DRAFT"].includes(year.status),
    scheme = schemes.find((s) => s.id === schemeId);
  function saved(newSchemeId?: string) {
    if (newSchemeId) {
      setSchemeId(newSchemeId);
      setSchemeQuery("");
      setGroups([]);
    }
    setConfig(null);
    setTeacherGroup(null);
    setClosePlan(null);
    setDeleteGroup(null);
    setNotice("Saqlandi. Amal o‘zgarishlar jurnaliga yozildi.");
    setRevision((v) => v + 1);
  }
  useEffect(() => {
    const c = new AbortController();
    setBusy(true);
    setError("");
    Promise.all([
      catalog<SchoolClass>("/academic/classes?yearId=" + year.id, c.signal),
      catalog<Subject>("/academic/subjects?active=true", c.signal),
      catalog<Scheme>(
        "/groups/schemes?academicYearId=" + year.id + "&mode=" + mode,
        c.signal,
      ),
    ])
      .then(([cls, sub, sc]) => {
        if (!c.signal.aborted) {
          setClasses(
            cls
              .filter((v) => v.active)
              .sort(
                (a, b) =>
                  a.grade - b.grade ||
                  a.label.localeCompare(b.label, "uz", { numeric: true }),
              ),
          );
          setSubjects(sub);
          setSchemes(sc);
          setSchemeId((id) =>
            sc.some((s) => s.id === id)
              ? id
              : sc.find((s) => s.active)?.id || sc[0]?.id || "",
          );
        }
      })
      .catch((e) => {
        if (!c.signal.aborted)
          setError(e instanceof Error ? e.message : "Tanlovlar yuklanmadi.");
      })
      .finally(() => {
        if (!c.signal.aborted) setBusy(false);
      });
    return () => c.abort();
  }, [year.id, revision, mode]);
  useEffect(() => {
    setGroups([]);
    if (!schemeId) {
      setGroupsBusy(false);
      return;
    }
    const c = new AbortController();
    setGroupsBusy(true);
    catalog<Group>("/groups?schemeId=" + schemeId, c.signal)
      .then((v) => {
        if (!c.signal.aborted)
          setGroups(
            v.sort((a, b) =>
              a.code.localeCompare(b.code, "uz", { numeric: true }),
            ),
          );
      })
      .catch((e) => {
        if (!c.signal.aborted) {
          setGroups([]);
          setError(e instanceof Error ? e.message : "Guruhlar yuklanmadi.");
        }
      })
      .finally(() => {
        if (!c.signal.aborted) setGroupsBusy(false);
      });
    return () => c.abort();
  }, [schemeId, revision]);
  useEffect(() => {
    const c = new AbortController();
    setPlansBusy(true);
    setPlans(null);
    api<Page<Plan>>(
      "/groups/plans?" +
        new URLSearchParams({
          academicYearId: year.id,
          limit: "25",
          ...(cursors.at(-1) ? { cursor: cursors.at(-1)! } : {}),
        }),
      { signal: c.signal },
    )
      .then((v) => {
        if (!c.signal.aborted) setPlans(v);
      })
      .catch((e) => {
        if (!c.signal.aborted)
          setError(e instanceof Error ? e.message : "Fan rejasi yuklanmadi.");
      })
      .finally(() => {
        if (!c.signal.aborted) setPlansBusy(false);
      });
    return () => c.abort();
  }, [year.id, cursors, revision]);
  return (
    <>
      {error && (
        <p className="alert error" role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p className="alert success" role="status">
          {notice}
        </p>
      )}
      {locked && (
        <p className="alert">
          Bu o‘quv yili yopilgan. Tarixni ko‘rish mumkin; yangi taqsimlash
          kiritilmaydi.
        </p>
      )}
      <div
        className="academic-tabs"
        role="group"
        aria-label="Guruhlar bo‘limlari"
      >
        <button
          className={tab === "schemes" ? "selected" : ""}
          aria-pressed={tab === "schemes"}
          onClick={() => setTab("schemes")}
        >
          <Users size={16} />
          Guruh sxemalari
        </button>
        <button
          className={tab === "plans" ? "selected" : ""}
          aria-pressed={tab === "plans"}
          onClick={() => setTab("plans")}
        >
          <BookOpen size={16} />
          Fan rejasi
        </button>
      </div>
      {tab === "schemes" ? (
        <>
          <section className="card academic-card">
            <div className="card-heading">
              <div>
                <h2>Guruh sxemalari</h2>
                <p className="muted">
                  Sxema bir fan, davr va unga kiradigan sinflarni belgilaydi.
                </p>
              </div>
              <Button
                disabled={
                  locked ||
                  busy ||
                  !!error ||
                  !subjects.length ||
                  !classes.length
                }
                onClick={() => setConfig({ kind: "scheme" })}
              >
                <Plus size={16} />
                Sxema yaratish
              </Button>
            </div>
            <GroupSchemeCards
              schemes={schemes}
              selectedId={schemeId}
              busy={busy}
              query={schemeQuery}
              onQuery={setSchemeQuery}
              onSelect={(id) => {
                if (id === schemeId) return;
                setSchemeId(id);
                setGroups([]);
                setGroupsBusy(true);
              }}
            />
            {scheme && (
              <div className="group-scheme-info">
                <div>
                  <span className="badge">{modeNames[scheme.mode]}</span>
                  <p>Sxema nomi: {scheme.name}</p>
                  <p>
                    {scheme.plans.map((p) => p.schoolClass.code).join(", ")}
                  </p>
                  <p className="muted">
                    {periodText(scheme.startDate, scheme.endDate)}
                  </p>
                </div>
                <Button
                  secondary
                  disabled={locked || busy}
                  onClick={() => setConfig({ kind: "scheme-edit" })}
                >
                  <Pencil size={15} />
                  Sxemani tahrirlash
                </Button>
              </div>
            )}
            {!busy && !schemes.length && (
              <p className="empty">
                Avval faol fan, sinf va o‘qituvchi tayyorlang. So‘ng shu yerda
                sxema yarating.
              </p>
            )}
          </section>
          {scheme && (
            <>
              <section className="card academic-card">
                <div className="card-heading">
                  <div>
                    <h2>{schemeHeading(scheme)}</h2>
                    <p className="muted">
                      Daraja, sig‘im, o‘qituvchi va a’zolik tarixi
                    </p>
                  </div>
                  <Button
                    disabled={locked || !scheme.active || busy}
                    onClick={() => setConfig({ kind: "group" })}
                  >
                    <Plus size={16} />
                    Guruh yaratish
                  </Button>
                </div>
                <div className="table-scroll">
                  <table className="data-table group-compact-table">
                    <thead>
                      <tr>
                        <th>Kod / nom</th>
                        <th>Daraja</th>
                        <th>Sig‘im</th>
                        <th>Davr</th>
                        <th>Holat</th>
                        <th>Amallar</th>
                      </tr>
                    </thead>
                    <tbody>
                      {groups.map((g) => (
                        <tr key={g.id}>
                          <td>
                            <strong>{g.code}</strong>
                            <br />
                            {g.name}
                          </td>
                          <td>{g.level || "—"}</td>
                          <td>
                            <GroupOccupancy
                              capacity={g.capacity}
                              members={g.members}
                            />
                          </td>
                          <td>{periodText(g.startDate, g.endDate)}</td>
                          <td>
                            <span
                              className={"badge " + (g.active ? "active" : "")}
                            >
                              {g.active ? "Faol" : "Arxiv"}
                            </span>
                          </td>
                          <td>
                            <div className="group-icon-actions">
                              <button
                                className="text-button"
                                aria-label={g.code + " · Tahrirlash"}
                                title="Tahrirlash"
                                disabled={locked || !scheme.active}
                                onClick={() =>
                                  setConfig({ kind: "group-edit", row: g })
                                }
                              >
                                <Pencil size={15} />
                              </button>
                              <button
                                className="text-button"
                                disabled={
                                  locked ||
                                  !scheme.active ||
                                  !g.active ||
                                  !currentPeriod(g.startDate, g.endDate)
                                }
                                onClick={() => setTeacherGroup(g)}
                                aria-label={g.code + " · O‘qituvchi"}
                                title="O‘qituvchini almashtirish"
                              >
                                <UserRoundCog size={18} />
                              </button>
                              <button
                                className="text-button"
                                aria-label={g.code + " · Tarix"}
                                title="Tarix"
                                onClick={() => setHistory(g.id)}
                              >
                                <History size={18} />
                              </button>
                              <button
                                className="text-button danger"
                                aria-label={g.code + " · O‘chirish"}
                                title="Guruhni o‘chirish"
                                disabled={locked || !scheme.active}
                                onClick={() => setDeleteGroup(g)}
                              >
                                <Trash2 size={18} />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {groupsBusy && (
                  <p className="empty" role="status">
                    Guruhlar yuklanmoqda…
                  </p>
                )}
                {!groupsBusy && !groups.length && (
                  <p className="empty">
                    Hali guruh yaratilmagan. «Guruh yaratish» tugmasi orqali
                    birinchi guruhni oching.
                  </p>
                )}
              </section>
              <GroupRoster
                key={"roster:" + schemeId}
                scheme={scheme}
                groups={groups}
                locked={locked || !scheme.active || groupsBusy}
                revision={revision}
                onSaved={saved}
              />
              {!locked && scheme.active && (
                <GroupImport
                  key={"import:" + schemeId}
                  scheme={scheme}
                  onSaved={saved}
                />
              )}
            </>
          )}
        </>
      ) : (
        <section className="card academic-card">
          <div className="card-heading">
            <div>
              <h2>Sinf va fan bo‘yicha o‘qitish rejasi</h2>
              <p className="muted">
                Guruh rejasi sxema yaratishda qo‘shiladi. Butun sinfga bitta
                o‘qituvchi belgilanadi.
              </p>
            </div>
            <Button
              disabled={
                locked || busy || !!error || !subjects.length || !classes.length
              }
              onClick={() => setConfig({ kind: "plan" })}
            >
              <Plus size={16} />
              Butun sinf rejasi
            </Button>
          </div>
          <div className="table-scroll">
            <table className="data-table group-compact-table">
              <thead>
                <tr>
                  <th>Sinf</th>
                  <th>Fan</th>
                  <th>Tartib</th>
                  <th>O‘qituvchi</th>
                  <th>Davr</th>
                  <th>Amal</th>
                </tr>
              </thead>
              <tbody>
                {plans?.items.map((p) => (
                  <tr key={p.id}>
                    <td>{p.schoolClass.code}</td>
                    <td>{p.subject.name}</td>
                    <td>{modeNames[p.mode]}</td>
                    <td>{p.teacher ? fullName(p.teacher) : "Guruh orqali"}</td>
                    <td>{periodText(p.startDate, p.endDate)}</td>
                    <td>
                      <button
                        className="text-button"
                        disabled={
                          locked ||
                          dateValue(p.endDate) <= today() ||
                          p.startDate >= p.endDate
                        }
                        onClick={() => setClosePlan(p)}
                      >
                        Yakunlash
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {plans && !plans.items.length && (
            <p className="empty">Bu o‘quv yilida fan rejasi yo‘q.</p>
          )}
          <Pagination
            total={plans?.total || 0}
            count={plans?.items.length || 0}
            index={cursors.length}
            busy={busy || plansBusy}
            previous={
              cursors.length > 1
                ? () => setCursors((v) => v.slice(0, -1))
                : undefined
            }
            next={
              plans?.nextCursor
                ? () => setCursors((v) => [...v, plans.nextCursor])
                : undefined
            }
          />
        </section>
      )}
      {config && (
        <GroupConfig
          key={config.kind + (config.row?.id || "")}
          {...config}
          initialMode={mode}
          year={year}
          scheme={scheme}
          classes={classes}
          subjects={subjects}
          onSaved={saved}
          onClose={() => setConfig(null)}
        />
      )}
      {teacherGroup && scheme && (
        <GroupAction
          teacherGroup={teacherGroup}
          scheme={scheme}
          onSaved={saved}
          onClose={() => setTeacherGroup(null)}
        />
      )}
      {closePlan && (
        <GroupAction
          plan={closePlan}
          onSaved={saved}
          onClose={() => setClosePlan(null)}
        />
      )}
      {deleteGroup && (
        <DeleteGroup
          group={deleteGroup}
          onSaved={() => {
            setGroups((v) => v.filter((g) => g.id !== deleteGroup.id));
            saved();
          }}
          onClose={() => setDeleteGroup(null)}
        />
      )}
      {history && <GroupHistory id={history} onClose={() => setHistory("")} />}
    </>
  );
}
function GroupOccupancy({
  capacity,
  members,
}: {
  capacity: number;
  members?: number | null;
}) {
  return (
    <div className="group-occupancy">
      <span>
        Sig‘im: <strong>{capacity}</strong>
      </span>
      {members != null && (
        <>
          <small>
            Biriktirilgan: {members} · Bo‘sh: {Math.max(0, capacity - members)}
          </small>
          <progress
            value={members}
            max={capacity}
            aria-label={`Guruh bandligi: ${members} / ${capacity}`}
          />
        </>
      )}
    </div>
  );
}

function GroupRosterTable({
  tableGroup,
  query,
  scheme,
  groups,
  locked,
  revision,
  onSaved,
}: {
  tableGroup?: Group;
  query: { date: string; q: string };
  scheme: Scheme;
  groups: Group[];
  locked: boolean;
  revision: number;
  onSaved: () => void;
}) {
  const [rows, setRows] = useState<
      (OffsetPage<RosterRow> & { members: number | null }) | null
    >(null),
    [page, setPage] = useState(1),
    [busy, setBusy] = useState(true),
    [error, setError] = useState(""),
    [selected, setSelected] = useState<string[]>([]),
    [target, setTarget] = useState(tableGroup?.id || ""),
    [request, setRequest] = useState<MembershipAction | null>(null),
    [expanded, setExpanded] = useState(false);
  const filter = {
    ...query,
    state: tableGroup ? "ASSIGNED" : "UNASSIGNED",
    groupId: tableGroup?.id || "",
  };
  useEffect(() => {
    const c = new AbortController();
    setBusy(true);
    setError("");
    setSelected([]);
    setRows(null);
    api<OffsetPage<RosterRow> & { members: number | null }>(
      "/groups/schemes/" +
        scheme.id +
        "/roster?" +
        new URLSearchParams({
          date: filter.date,
          state: filter.state,
          q: filter.q,
          page: String(page),
          limit: "25",
          ...(filter.groupId ? { groupId: filter.groupId } : {}),
        }),
      { signal: c.signal },
    )
      .then((v) => {
        if (!c.signal.aborted) {
          setRows(v);
          if (!v.items.length && page > 1) setPage(1);
        }
      })
      .catch((e) => {
        if (!c.signal.aborted) {
          setRows(null);
          setError(e instanceof Error ? e.message : "O‘quvchilar yuklanmadi.");
        }
      })
      .finally(() => {
        if (!c.signal.aborted) setBusy(false);
      });
    return () => c.abort();
  }, [scheme.id, query, tableGroup?.id, page, revision]);
  const visibleRows = rows?.items.slice(0, expanded ? 25 : 8) || [];
  const picked = rows?.items.filter((r) => selected.includes(r.id)) || [],
    sources = [...new Set(picked.map((r) => r.groupId))],
    source = sources.length === 1 ? sources[0] : null,
    editable = !locked && !busy && filter.date === today();
  const available = groups.filter(
    (g) =>
      g.active &&
      dateValue(g.startDate) <= filter.date &&
      dateValue(g.endDate) > filter.date,
  );
  function toggleRow(id: string) {
    if (!editable) return;
    setSelected((v) =>
      v.includes(id) ? v.filter((value) => value !== id) : [...v, id],
    );
  }
  function selectRow(e: MouseEvent<HTMLTableRowElement>, id: string) {
    if (
      !editable ||
      !(e.target instanceof Element) ||
      e.target.closest(
        "input,button,a,select,textarea,label,[role=button],[role=link],[contenteditable=true],[data-row-action]",
      )
    )
      return;
    const text = window.getSelection();
    if (text && !text.isCollapsed && e.currentTarget.contains(text.anchorNode))
      return;
    toggleRow(id);
  }
  function act(kind: MembershipAction["kind"]) {
    const id = kind === "end" ? source : target;
    if (!id) return;
    setRequest({
      kind,
      studentIds: picked.map((r) => r.id),
      names: picked.map((r) => `${r.studentNo} · ${fullName(r)}`),
      targetId: id,
      date: filter.date,
      ...(kind === "move" ? { sourceId: source! } : {}),
    });
  }
  if (!busy && !error && tableGroup && rows?.total === 0) return null;
  return (
    <section
      className="group-roster-section"
      aria-label={
        tableGroup
          ? tableGroup.code + " · Biriktirilgan o‘quvchilar"
          : "Biriktirilmagan o‘quvchilar"
      }
    >
      <header className="group-roster-heading">
        <div>
          <h3>
            {tableGroup
              ? `${tableGroup.code} · ${tableGroup.name} — biriktirilgan o‘quvchilar`
              : "Biriktirilmagan o‘quvchilar"}{" "}
            {!busy && rows ? `(${rows.total})` : ""}
          </h3>
          <p className="muted">
            {rows
              ? `${rows.total} ta o‘quvchi · ${visibleRows.length} tasi ko‘rsatilmoqda`
              : "Tanlangan sxemadagi sinflar"}
          </p>
        </div>
        {tableGroup && (
          <GroupOccupancy
            capacity={tableGroup.capacity}
            members={rows?.members}
          />
        )}
      </header>
      {error && (
        <p className="alert error" role="alert">
          {error}
        </p>
      )}
      {busy && <p aria-live="polite">Yuklanmoqda…</p>}
      {filter.date !== today() && (
        <p className="muted">
          Tarixiy sana tanlangan. Amallarni bajarish uchun bugungi sanaga
          qayting.
        </p>
      )}
      {!!rows?.items.length && (
        <>
          <div className="group-assignment-bar">
            <label>
              Maqsad guruh
              <select
                disabled={!editable}
                aria-label="Maqsad guruh"
                value={target}
                onChange={(e) => setTarget(e.target.value)}
              >
                <option value="">Guruhni tanlang</option>
                {tableGroup &&
                  !available.some((g) => g.id === tableGroup.id) && (
                    <option value={tableGroup.id} disabled>
                      {tableGroup.code} · {tableGroup.name}
                    </option>
                  )}
                {available.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.code} · {g.name}
                  </option>
                ))}
              </select>
            </label>
            <div className="inline-actions">
              <span className="muted">{selected.length} ta tanlangan</span>
              <Button
                secondary
                disabled={
                  !editable ||
                  !selected.length ||
                  !target ||
                  picked.some((r) => r.groupId)
                }
                onClick={() => act("add")}
              >
                Biriktirish
              </Button>
              <Button
                secondary
                disabled={
                  !editable ||
                  !selected.length ||
                  !source ||
                  !target ||
                  source === target
                }
                onClick={() => act("move")}
              >
                Ko‘chirish
              </Button>
              <Button
                secondary
                disabled={!editable || !selected.length || !source}
                onClick={() => act("end")}
              >
                Yakunlash
              </Button>
              <GroupExportButton
                schemeId={scheme.id}
                date={query.date}
                q={query.q}
                scope={tableGroup ? "GROUP" : "UNASSIGNED"}
                groupId={tableGroup?.id}
                onError={setError}
                disabled={busy}
              />
            </div>
          </div>
          <div className="table-scroll">
            <table
              id={"group-table-" + (tableGroup?.id || "unassigned")}
              className="data-table group-compact-table"
            >
              <thead>
                <tr>
                  <th>
                    <input
                      type="checkbox"
                      aria-label="Ko‘rinayotgan o‘quvchilarni tanlash"
                      disabled={!editable || !visibleRows.length}
                      checked={
                        !!visibleRows.length &&
                        visibleRows.every((r) => selected.includes(r.id))
                      }
                      onChange={(e) =>
                        setSelected(
                          e.target.checked ? visibleRows.map((r) => r.id) : [],
                        )
                      }
                    />
                  </th>
                  <th>Ichki raqam</th>
                  <th>O‘quvchi</th>
                  <th>Sinf</th>
                  <th>Guruh</th>
                </tr>
              </thead>
              <tbody>
                {visibleRows.map((r) => (
                  <tr
                    key={r.id}
                    className={`group-selectable-row ${selected.includes(r.id) ? "is-selected" : ""}`}
                    aria-selected={selected.includes(r.id)}
                    data-selectable={editable ? "true" : "false"}
                    onClick={(e) => selectRow(e, r.id)}
                  >
                    <td>
                      <input
                        type="checkbox"
                        disabled={!editable}
                        aria-label={r.studentNo + " ni tanlash"}
                        checked={selected.includes(r.id)}
                        onChange={() => toggleRow(r.id)}
                      />
                    </td>
                    <td>{r.studentNo}</td>
                    <td>{fullName(r)}</td>
                    <td>{r.classCode}</td>
                    <td>{r.groupCode || "Biriktirilmagan"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {(rows?.items.length || 0) > 8 && (
            <Button
              secondary
              type="button"
              className="group-expand-button"
              aria-expanded={expanded}
              aria-controls={"group-table-" + (tableGroup?.id || "unassigned")}
              onClick={() => {
                setExpanded((v) => !v);
                setSelected([]);
              }}
            >
              {expanded ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
              {expanded
                ? "8 ta qatorgacha qisqartirish"
                : `Yana ${rows!.items.length - 8} ta o‘quvchini ko‘rsatish`}
            </Button>
          )}
          <Pagination
            total={rows?.total || 0}
            count={visibleRows.length}
            index={page}
            busy={busy}
            previous={
              page > 1
                ? () => {
                    setExpanded(false);
                    setPage((v) => v - 1);
                  }
                : undefined
            }
            next={
              rows?.hasNext
                ? () => {
                    setExpanded(false);
                    setPage((v) => v + 1);
                  }
                : undefined
            }
          />
        </>
      )}
      {request && (
        <GroupAction
          request={request}
          onClose={() => setRequest(null)}
          onSaved={() => {
            setRequest(null);
            setSelected([]);
            onSaved();
          }}
        />
      )}
    </section>
  );
}

function GroupRoster(props: {
  scheme: Scheme;
  groups: Group[];
  locked: boolean;
  revision: number;
  onSaved: () => void;
}) {
  const [query, setQuery] = useState({ date: today(), q: "" }),
    [draft, setDraft] = useState(query),
    [exportError, setExportError] = useState("");
  return (
    <section className="card academic-card">
      <div className="card-heading">
        <div>
          <h2>O‘quvchilarni taqsimlash</h2>
          <p className="muted">
            Biriktirilmaganlar yuqorida, har bir guruh alohida jadvalda. Har
            jadval dastlab 8 qator bilan ochiladi; sahifada 25 tagacha ko‘rish
            mumkin.
          </p>
        </div>
        <GroupExportButton
          schemeId={props.scheme.id}
          date={query.date}
          scope="ALL"
          onError={setExportError}
        />
      </div>
      {exportError && (
        <p className="alert error" role="alert">
          {exportError}
        </p>
      )}
      <form
        className="group-roster-filters group-partition-filters"
        onSubmit={(e) => {
          e.preventDefault();
          setQuery({ ...draft });
        }}
      >
        <label>
          Sana
          <input
            type="date"
            required
            min={dateValue(props.scheme.startDate)}
            max={today()}
            value={draft.date}
            onChange={(e) => setDraft({ ...draft, date: e.target.value })}
          />
        </label>
        <label>
          Qidirish
          <input
            maxLength={100}
            placeholder="Ism yoki ichki raqam"
            value={draft.q}
            onChange={(e) => setDraft({ ...draft, q: e.target.value })}
          />
        </label>
        <Button secondary>
          <Search size={16} />
          Qidirish
        </Button>
      </form>
      <GroupRosterTable
        key={"unassigned:" + query.date + ":" + query.q}
        {...props}
        query={query}
      />
      {props.groups.map((g) => (
        <GroupRosterTable
          key={g.id + ":" + query.date + ":" + query.q}
          {...props}
          query={query}
          tableGroup={g}
        />
      ))}
    </section>
  );
}
