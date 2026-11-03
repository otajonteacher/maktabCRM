"use client";
import { Button as UiButton, Card as UiCard, PageHeader as UiPageHeader, Select as UiSelect, Table as UiTable, TableCell as UiTableCell, TableHeadCell as UiTableHeadCell, TableRow as UiTableRow } from "./compact-ui";

import { FormEvent, useEffect, useState } from "react";
import Link from "next/link";
import { Plus, Search, ArrowUpRight } from "lucide-react";
import { api } from "@/lib/api";
import { Page, SchoolClass, SchoolYear, today } from "@/lib/students";
import {
  Plan,
  Subject,
  modeNames,
  fullName,
  dateValue,
  periodText,
} from "@/lib/groups";
import { catalog, Pagination } from "./student-controls";
import { Button } from "./button";
import { GroupAction, GroupConfig } from "./group-forms";

import {ClassGroupSubjectSettings} from "./class-group-workspace";

export function PlanWorkspace({ year }: { year: SchoolYear }) {
  const [classes, setClasses] = useState<SchoolClass[]>([]),
    [subjects, setSubjects] = useState<Subject[]>([]),
    [choicesBusy, setChoicesBusy] = useState(true),
    [choiceError, setChoiceError] = useState("");
  const [filter, setFilter] = useState({
      classId: "",
      subjectId: "",
      mode: "",
    }),
    [draft, setDraft] = useState(filter),
    [cursors, setCursors] = useState<(string | null)[]>([null]);
  const [plans, setPlans] = useState<Page<Plan> | null>(null),
    [busy, setBusy] = useState(true),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [revision, setRevision] = useState(0);
  const [create, setCreate] = useState(false),
    [closePlan, setClosePlan] = useState<Plan | null>(null);
  const locked = !["ACTIVE", "DRAFT"].includes(year.status);
  useEffect(() => {
    const c = new AbortController();
    Promise.all([
      catalog<SchoolClass>("/academic/classes?yearId=" + year.id, c.signal),
      catalog<Subject>("/academic/subjects", c.signal),
    ])
      .then(([cls, sub]) => {
        if (!c.signal.aborted) {
          setClasses(
            cls.sort(
              (a, b) =>
                a.grade - b.grade ||
                a.label.localeCompare(b.label, "uz", { numeric: true }),
            ),
          );
          setSubjects(sub);
          const query=new URLSearchParams(window.location.search);
          const initial={classId:cls.some(c=>c.id===query.get('classId'))?query.get('classId')!:'',subjectId:sub.some(s=>s.id===query.get('subjectId'))?query.get('subjectId')!:'',mode:''};
          setDraft(initial);setFilter(initial);setCursors([null]);
        }
      })
      .catch((e) => {
        if (!c.signal.aborted)
          setChoiceError(
            e instanceof Error ? e.message : "Tanlovlar yuklanmadi.",
          );
      })
      .finally(() => {
        if (!c.signal.aborted) setChoicesBusy(false);
      });
    return () => c.abort();
  }, [year.id]);
  useEffect(() => {
    const c = new AbortController();
    setBusy(true);
    setPlans(null);
    setError("");
    api<Page<Plan>>(
      "/groups/plans?" +
        new URLSearchParams({
          academicYearId: year.id,
          limit: "25",
          ...(filter.classId ? { classId: filter.classId } : {}),
          ...(filter.subjectId ? { subjectId: filter.subjectId } : {}),
          ...(filter.mode ? { mode: filter.mode } : {}),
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
        if (!c.signal.aborted) setBusy(false);
      });
    return () => c.abort();
  }, [year.id, filter, cursors, revision]);
  function saved() {
    setCreate(false);
    setClosePlan(null);
    setNotice("Saqlandi. Amal o‘zgarishlar jurnaliga yozildi.");
    setCursors([null]);
    setRevision((v) => v + 1);
  }
  function search(e: FormEvent) {
    e.preventDefault();
    setCursors([null]);
    setFilter({ ...draft });
  }
  return (
    <>
      {locked && (
        <p className="alert">
          Bu o‘quv yili yopilgan. Fan rejasi tarixini ko‘rish mumkin.
        </p>
      )}
      {(error || choiceError) && (
        <p className="alert error" role="alert">
          {error || choiceError}
        </p>
      )}
      {notice && (
        <p className="alert success" role="status">
          {notice}
        </p>
      )}
      <p className="muted">Baholanmaydigan fanlar uchun <Link href="/dashboard/academic?section=subjects">Fanlar sozlamasi</Link>da “Baholanmaydi”ni tanlang. Davomat saqlanadi.</p>
      <UiCard as="section" className="card academic-card">
        <UiPageHeader level="card" as="div" className="card-heading">
          <div>
            <h2>Sinf va fan bo‘yicha o‘qitish rejasi</h2>
            <ClassGroupSubjectSettings yearId={year.id}/>
            <p className="muted">
              Har bir qator bitta sinf va fan rejasidir. Davrning oxirgi kuni
              ham hisobga olinadi.
            </p>
          </div>
          <Button
            disabled={
              locked ||
              choicesBusy ||
              !!choiceError ||
              !classes.some((c) => c.active) ||
              !subjects.some((s) => s.active)
            }
            onClick={() => setCreate(true)}
          >
            <Plus size={16} />
            Butun sinfga fan biriktirish
          </Button>
        </UiPageHeader>
        <div className="plan-explanation">
          <p>
            <strong>Butun sinf</strong>
            <span>Fan sinfga bitta o‘qituvchi bilan biriktiriladi.</span>
          </p>
          <p>
            <strong>Sinf ichidagi guruh</strong>
            <span>
              Bitta sinf guruhlarga ajratiladi; o‘qituvchilar guruhlarda
              belgilanadi.
            </span>
          </p>
          <p>
            <strong>Daraja guruhi</strong>
            <span>
              Tanlangan sinflar daraja bo‘yicha guruhlanadi; o‘qituvchilar
              guruhlarda belgilanadi.
            </span>
          </p>
        </div>
        <form data-ui="filters" className="plan-filters" onSubmit={search}>
          <label>
            Sinf
            <UiSelect
              aria-label="Reja sinfi"
              value={draft.classId}
              disabled={choicesBusy || busy}
              onChange={(e) => setDraft({ ...draft, classId: e.target.value })}
            >
              <option value="">Barcha sinflar</option>
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.code}
                </option>
              ))}
            </UiSelect>
          </label>
          <label>
            Fan
            <UiSelect
              aria-label="Reja fani"
              value={draft.subjectId}
              disabled={choicesBusy || busy}
              onChange={(e) =>
                setDraft({ ...draft, subjectId: e.target.value })
              }
            >
              <option value="">Barcha fanlar</option>
              {subjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </UiSelect>
          </label>
          <label>
            O‘qitish tartibi
            <UiSelect
              aria-label="Reja tartibi"
              value={draft.mode}
              disabled={busy}
              onChange={(e) => setDraft({ ...draft, mode: e.target.value })}
            >
              <option value="">Barcha tartiblar</option>
              {Object.entries(modeNames).map(([value, name]) => (
                <option key={value} value={value}>
                  {name}
                </option>
              ))}
            </UiSelect>
          </label>
          <Button secondary disabled={choicesBusy || busy}>
            <Search size={16} />
            Qidirish
          </Button>
        </form>
        {busy && <p role="status">Fan rejasi yuklanmoqda…</p>}
        <div data-ui="table-scroll" className="table-scroll">
          <UiTable kind="default" scroll={false} className="data-table group-compact-table">
            <thead>
              <UiTableRow>
                <UiTableHeadCell>Sinf</UiTableHeadCell>
                <UiTableHeadCell>Fan</UiTableHeadCell>
                <UiTableHeadCell>O‘qitish tartibi</UiTableHeadCell>
                <UiTableHeadCell>O‘qituvchi</UiTableHeadCell>
                <UiTableHeadCell>Davr</UiTableHeadCell>
                <UiTableHeadCell>Holat</UiTableHeadCell>
                <UiTableHeadCell>Amallar</UiTableHeadCell>
              </UiTableRow>
            </thead>
            <tbody>
              {plans?.items.map((p) => (
                <UiTableRow key={p.id}>
                  <UiTableCell>{p.schoolClass.code}</UiTableCell>
                  <UiTableCell>{p.mode==='WHOLE_CLASS'?<Link className="text-button" href={`/dashboard/journal?year=${year.id}&scope=${p.id}`}>{p.subject.name}<ArrowUpRight size={13}/></Link>:p.subject.name}</UiTableCell>
                  <UiTableCell>{modeNames[p.mode]}</UiTableCell>
                  <UiTableCell>
                    {p.teacher
                      ? fullName(p.teacher)
                      : "O‘qituvchi guruhlarda belgilanadi"}
                  </UiTableCell>
                  <UiTableCell>{periodText(p.startDate, p.endDate)}</UiTableCell>
                  <UiTableCell>
                    <span
                      className={`badge ${p.startDate < p.endDate && dateValue(p.endDate) > today() ? "success" : ""}`}
                    >
                      {p.startDate >= p.endDate
                        ? "Bekor qilingan"
                        : dateValue(p.endDate) <= today()
                          ? "Yakunlangan"
                          : dateValue(p.startDate) > today()
                            ? "Rejalashtirilgan"
                            : "Faol"}
                    </span>
                  </UiTableCell>
                  <UiTableCell>
                    <div className="plan-actions">
                      {p.schemeId && (
                        <Link
                          className="text-button"
                          href={`/dashboard/groups/${p.mode === "LEVEL_GROUP" ? "level" : "internal"}?schemeId=${p.schemeId}`}
                        >
                          Guruhlarni ko‘rish
                          <ArrowUpRight size={13} />
                        </Link>
                      )}
                      <UiButton
                        className="text-button"
                        disabled={
                          locked ||
                          busy ||
                          dateValue(p.endDate) <= today() ||
                          p.startDate >= p.endDate
                        }
                        onClick={() => setClosePlan(p)}
                      >
                        Yakunlash
                      </UiButton>
                    </div>
                  </UiTableCell>
                </UiTableRow>
              ))}
            </tbody>
          </UiTable>
        </div>
        {plans && !plans.items.length && (
          <p className="empty">
            Tanlangan filtr bo‘yicha fan rejasi yo‘q. Butun sinf uchun fan
            biriktiring yoki guruh sahifasida sxema yarating.
          </p>
        )}
        <Pagination
          total={plans?.total || 0}
          count={plans?.items.length || 0}
          index={cursors.length}
          busy={busy}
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
      </UiCard>
      {create && (
        <GroupConfig
          kind="plan"
          year={year}
          classes={classes.filter((c) => c.active)}
          subjects={subjects.filter((s) => s.active)}
          onSaved={saved}
          onClose={() => setCreate(false)}
        />
      )}
      {closePlan && (
        <GroupAction
          plan={closePlan}
          onSaved={saved}
          onClose={() => setClosePlan(null)}
        />
      )}
    </>
  );
}
