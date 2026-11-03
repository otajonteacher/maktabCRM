"use client";
import { Button as UiButton, Card as UiCard, Input as UiInput, PageHeader as UiPageHeader, Select as UiSelect, Table as UiTable, TableCell as UiTableCell, TableHeadCell as UiTableHeadCell, TableRow as UiTableRow } from "./compact-ui";

import { FormEvent, MouseEvent, useEffect, useState } from "react";
import {
  History,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  UserRoundCog,
  Trash2,
  ChevronDown,
  ChevronUp,
} from "lucide-react";
import { api } from "@/lib/api";
import { SchoolYear, SchoolClass, today } from "@/lib/students";
import {
  Group,
  Scheme,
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
import { PlanWorkspace } from "./group-plan-workspace";
import { DeleteScheme } from "./delete-scheme";
import { GroupSchemeCards } from "./group-scheme-cards";
import {ClassGroupWorkspace} from "./class-group-workspace";
import {LevelGroupWorkspace} from "./level-group-workspace";
export function GroupManager(props:{mode?:GroupMode;plansOnly?:boolean}){const [legacy,setLegacy]=useState(false);useEffect(()=>setLegacy(new URLSearchParams(window.location.search).get("legacy")==="1"),[]);return !props.plansOnly&&props.mode==="LEVEL_GROUP"&&!legacy?<LevelGroupWorkspace/>:!props.plansOnly&&(!props.mode||props.mode==="INTERNAL_GROUP")?<ClassGroupWorkspace/>:<LegacyGroupManager {...props}/>;}
function LegacyGroupManager({
  mode = "INTERNAL_GROUP",
  plansOnly = false,
}: {
  mode?: GroupMode;
  plansOnly?: boolean;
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
              : v.find(y=>y.id===new URLSearchParams(window.location.search).get('yearId'))?.id || v.find((y) => y.status === "ACTIVE")?.id || v[0]?.id || "",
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
      <UiCard as="section" className="card academic-card">
        <UiPageHeader level="card" as="div" className="card-heading">
          <div>
            <h2>
              {plansOnly
                ? "Fan rejasi"
                : mode === "LEVEL_GROUP"
                  ? "Daraja guruhlari"
                  : "Sinf guruhlari"}
            </h2>
            <p className="muted">
              {plansOnly
                ? "Sinfga qaysi fan, qanday tartibda va qaysi davrda o‘qitilishini belgilang"
                : mode === "LEVEL_GROUP"
                  ? "Bir nechta sinf o‘quvchilarini daraja bo‘yicha taqsimlash"
                  : "Bitta sinf o‘quvchilarini ichki guruhlarga taqsimlash"}
            </p>
          </div>
          <Button
            secondary
            disabled={loading}
            aria-label={
              plansOnly ? "Fan rejasini yangilash" : "Guruhlarni yangilash"
            }
            onClick={() => setRevision((v) => v + 1)}
          >
            <RefreshCw size={16} />
          </Button>
        </UiPageHeader>
        <label className="year-select">
          O‘quv yili
          <UiSelect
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
          </UiSelect>
        </label>
        <p className="muted student-note">
          {plansOnly
            ? "Butun sinf rejasi shu sahifada yaratiladi. Guruhli reja sxema yaratishda avtomatik qo‘shiladi; o‘qituvchi guruhlarda belgilanadi."
            : "O‘quvchining asosiy sinfi va ichki raqami saqlanadi. Har bir fan sxemasida bir davrda bitta guruhga biriktirish mumkin."}
        </p>
      </UiCard>
      {year &&
        (plansOnly ? (
          <PlanWorkspace key={yearId + ":" + revision} year={year} />
        ) : (
          <GroupWorkspace
            key={mode + ":" + yearId + ":" + revision}
            year={year}
            mode={mode}
          />
        ))}
    </>
  );
}
function GroupWorkspace({ year, mode }: { year: SchoolYear; mode: GroupMode }) {
  const [classes, setClasses] = useState<SchoolClass[]>([]),
    [subjects, setSubjects] = useState<Subject[]>([]),
    [schemes, setSchemes] = useState<Scheme[]>([]),
    [schemeId, setSchemeId] = useState(""),
    [schemeQuery, setSchemeQuery] = useState(""),
    [groups, setGroups] = useState<Group[]>([]),
    [groupsBusy, setGroupsBusy] = useState(false);
  const [revision, setRevision] = useState(0),
    [busy, setBusy] = useState(true),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  const [config, setConfig] = useState<{
      kind: ConfigKind;
      row?: Group;
    } | null>(null),
    [teacherGroup, setTeacherGroup] = useState<Group | null>(null),
    [deleteScheme, setDeleteScheme] = useState<Scheme | null>(null),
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
    setDeleteScheme(null);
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
            sc.some(
              (s) =>
                s.id ===
                (id ||
                  new URLSearchParams(window.location.search).get("schemeId")),
            )
              ? id ||
                new URLSearchParams(window.location.search).get("schemeId")!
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
      <UiCard as="section" className="card academic-card">
        <UiPageHeader level="card" as="div" className="card-heading">
          <div>
            <h2>Guruh sxemalari</h2>
            <p className="muted">
              Sxema bir fan, davr va unga kiradigan sinflarni belgilaydi.
            </p>
          </div>
          <Button
            disabled={
              locked || busy || !!error || !subjects.length || !classes.length
            }
            onClick={() => setConfig({ kind: "scheme" })}
          >
            <Plus size={16} />
            Sxema yaratish
          </Button>
        </UiPageHeader>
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
              <p>{scheme.plans.map((p) => p.schoolClass.code).join(", ")}</p>
              <p className="muted">
                {periodText(scheme.startDate, scheme.endDate)}
              </p>
            </div>
            <div className="group-scheme-actions">
              <Button
                secondary
                disabled={locked || busy}
                onClick={() => setConfig({ kind: "scheme-edit" })}
              >
                <Pencil size={15} />
                Sxemani tahrirlash
              </Button>
              <Button
                secondary
                disabled={locked || busy}
                aria-label="Sxemani o‘chirish"
                title="Sxemani o‘chirish"
                onClick={() => setDeleteScheme(scheme)}
              >
                <Trash2 size={16} />
              </Button>
            </div>
          </div>
        )}
        {!busy && !schemes.length && (
          <p className="empty">
            Avval faol fan, sinf va o‘qituvchi tayyorlang. So‘ng shu yerda sxema
            yarating.
          </p>
        )}
      </UiCard>
      {scheme && (
        <>
          <UiCard as="section" className="card academic-card">
            <UiPageHeader level="card" as="div" className="card-heading">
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
            </UiPageHeader>
            <div data-ui="table-scroll" className="table-scroll">
              <UiTable kind="default" scroll={false} className="data-table group-compact-table">
                <thead>
                  <UiTableRow>
                    <UiTableHeadCell>Kod / nom</UiTableHeadCell>
                    <UiTableHeadCell>Daraja</UiTableHeadCell>
                    <UiTableHeadCell>Sig‘im</UiTableHeadCell>
                    <UiTableHeadCell>Davr</UiTableHeadCell>
                    <UiTableHeadCell>Holat</UiTableHeadCell>
                    <UiTableHeadCell>Amallar</UiTableHeadCell>
                  </UiTableRow>
                </thead>
                <tbody>
                  {groups.map((g) => (
                    <UiTableRow key={g.id}>
                      <UiTableCell>
                        <strong>{g.code}</strong>
                        <br />
                        {g.name}
                      </UiTableCell>
                      <UiTableCell>{g.level || "—"}</UiTableCell>
                      <UiTableCell>
                        <GroupOccupancy
                          capacity={g.capacity}
                          members={g.members}
                        />
                      </UiTableCell>
                      <UiTableCell>{periodText(g.startDate, g.endDate)}</UiTableCell>
                      <UiTableCell>
                        <span className={"badge " + (g.active ? "active" : "")}>
                          {g.active ? "Faol" : "Arxiv"}
                        </span>
                      </UiTableCell>
                      <UiTableCell>
                        <div className="group-icon-actions">
                          <UiButton
                            className="text-button"
                            aria-label={g.code + " · Tahrirlash"}
                            title="Tahrirlash"
                            disabled={locked || !scheme.active}
                            onClick={() =>
                              setConfig({ kind: "group-edit", row: g })
                            }
                          >
                            <Pencil size={15} />
                          </UiButton>
                          <UiButton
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
                          </UiButton>
                          <UiButton
                            className="text-button"
                            aria-label={g.code + " · Tarix"}
                            title="Tarix"
                            onClick={() => setHistory(g.id)}
                          >
                            <History size={18} />
                          </UiButton>
                          <UiButton
                            className="text-button danger"
                            aria-label={g.code + " · O‘chirish"}
                            title="Guruhni o‘chirish"
                            disabled={locked || !scheme.active}
                            onClick={() => setDeleteGroup(g)}
                          >
                            <Trash2 size={18} />
                          </UiButton>
                        </div>
                      </UiTableCell>
                    </UiTableRow>
                  ))}
                </tbody>
              </UiTable>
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
          </UiCard>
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
      {config && (
        <GroupConfig
          key={config.kind + (config.row?.id || "")}
          {...config}
          initialMode={mode}
          year={year}
          scheme={config.kind === "scheme" ? undefined : scheme}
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
      {deleteScheme && (
        <DeleteScheme
          scheme={deleteScheme}
          onSaved={() => {
            setSchemeId("");
            setGroups([]);
            setSchemes((v) => v.filter((s) => s.id !== deleteScheme.id));
            saved();
          }}
          onClose={() => setDeleteScheme(null)}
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
      <UiPageHeader className="group-roster-heading">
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
      </UiPageHeader>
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
              <UiSelect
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
              </UiSelect>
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
          <div data-ui="table-scroll" className="table-scroll">
            <UiTable kind="default" scroll={false}
              id={"group-table-" + (tableGroup?.id || "unassigned")}
              className="data-table group-compact-table"
            >
              <thead>
                <UiTableRow>
                  <UiTableHeadCell>
                    <UiInput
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
                  </UiTableHeadCell>
                  <UiTableHeadCell>Ichki raqam</UiTableHeadCell>
                  <UiTableHeadCell>O‘quvchi</UiTableHeadCell>
                  <UiTableHeadCell>Sinf</UiTableHeadCell>
                  <UiTableHeadCell>Guruh</UiTableHeadCell>
                </UiTableRow>
              </thead>
              <tbody>
                {visibleRows.map((r) => (
                  <UiTableRow
                    key={r.id}
                    className={`group-selectable-row ${selected.includes(r.id) ? "is-selected" : ""}`}
                    aria-selected={selected.includes(r.id)}
                    data-selectable={editable ? "true" : "false"}
                    onClick={(e) => selectRow(e, r.id)}
                  >
                    <UiTableCell>
                      <UiInput
                        type="checkbox"
                        disabled={!editable}
                        aria-label={r.studentNo + " ni tanlash"}
                        checked={selected.includes(r.id)}
                        onChange={() => toggleRow(r.id)}
                      />
                    </UiTableCell>
                    <UiTableCell>{r.studentNo}</UiTableCell>
                    <UiTableCell>{fullName(r)}</UiTableCell>
                    <UiTableCell>{r.classCode}</UiTableCell>
                    <UiTableCell>{r.groupCode || "Biriktirilmagan"}</UiTableCell>
                  </UiTableRow>
                ))}
              </tbody>
            </UiTable>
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
    <UiCard as="section" className="card academic-card">
      <UiPageHeader level="card" as="div" className="card-heading">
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
      </UiPageHeader>
      {exportError && (
        <p className="alert error" role="alert">
          {exportError}
        </p>
      )}
      <form data-ui="filters"
        className="group-roster-filters group-partition-filters"
        onSubmit={(e) => {
          e.preventDefault();
          setQuery({ ...draft });
        }}
      >
        <label>
          Sana
          <UiInput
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
          <UiInput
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
    </UiCard>
  );
}
