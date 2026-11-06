"use client";
import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import { post, errorMessage } from "@/lib/staff-hub";
import { staffTypes } from "@/lib/staff-directory";
import {
  kpi,
  KpiMatrix,
  KpiMatrixRow,
  KpiCell,
  kpiFormat,
  kpiEligibilityNames,
} from "@/lib/kpi-studio";
import { KpiPager } from "./kpi-studio-common";
import s from "./staff-hub.module.css";
import c from "./kpi-studio.module.css";
type Draft = { value: string; comment: string; rubricLevel: number | null };
export function KpiQuickEntry({
  cycleId,
  initialStaffId,
  back,
}: {
  cycleId: string;
  initialStaffId?: string;
  back: () => void;
}) {
  const [data, setData] = useState<KpiMatrix | null>(null),
    [page, setPage] = useState(1),
    [search, setSearch] = useState(""),
    [q, setQ] = useState(""),
    [revision, setRevision] = useState(0),
    [selected, setSelected] = useState<{
      staffId: string;
      criterionKey: string;
    } | null>(null),
    [drafts, setDrafts] = useState<Record<string, Draft>>({}),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  const held = useRef(false);
  useEffect(() => {
    const ac = new AbortController();
    setError("");
    api<KpiMatrix>(
      kpi +
        "/cycles/" +
        cycleId +
        "/matrix?" +
        new URLSearchParams({ page: String(page), ...(q ? { q } : {}) }),
      { signal: ac.signal },
    )
      .then((d) => {
        if (ac.signal.aborted) return;
        setData(d);
        setSelected((old) =>
          old &&
          d.items.some(
            (p) =>
              p.staffId === old.staffId &&
              p.cells.some((c) => c.criterionKey === old.criterionKey),
          )
            ? old
            : {
                staffId:
                  d.items.find((p) => p.staffId === initialStaffId)?.staffId ||
                  d.items[0]?.staffId ||
                  "",
                criterionKey: d.criteria[0]?.key || "",
              },
        );
      })
      .catch((e) => {
        if (!ac.signal.aborted) setError(errorMessage(e));
      });
    return () => ac.abort();
  }, [cycleId, page, q, revision, initialStaffId]);
  useEffect(() => {
    const guard = (e: BeforeUnloadEvent) => {
      if (Object.keys(drafts).length) {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", guard);
    return () => window.removeEventListener("beforeunload", guard);
  }, [drafts]);
  const employee = data?.items.find((p) => p.staffId === selected?.staffId),
    criterion = data?.criteria.find((k) => k.key === selected?.criterionKey),
    cell = employee?.cells.find(
      (c) => c.criterionKey === selected?.criterionKey,
    ),
    activeDraft = cell
      ? drafts[cell.assignmentId] || {
          value: cell.points === null ? "" : String(cell.points),
          comment: cell.comment,
          rubricLevel: cell.rubricLevel,
        }
      : null,
    editable = data?.cycle.stage === "MANUAL" && !!data.access.write;
  function patch(cell: KpiCell, p: Partial<Draft>) {
    setDrafts((d) => ({
      ...d,
      [cell.assignmentId]: {
        ...(d[cell.assignmentId] || {
          value: cell.points === null ? "" : String(cell.points),
          comment: cell.comment,
          rubricLevel: cell.rubricLevel,
        }),
        ...p,
      },
    }));
  }
  const point = (cell: KpiCell) =>
    drafts[cell.assignmentId]?.value !== undefined
      ? drafts[cell.assignmentId].value === ""
        ? null
        : Number(drafts[cell.assignmentId].value)
      : cell.points;
  async function save(onlyStaff = false) {
    if (!data || held.current) return false;
    setError("");
    const cells = [];
    for (const row of data.items)
      for (const old of row.cells) {
        const d = drafts[old.assignmentId];
        if (!d || (onlyStaff && row.staffId !== employee?.staffId)) continue;
        if (d.value === "") {
          if (old.points !== null) {
            setError(row.person.name + ": ballni kiriting.");
            setSelected({
              staffId: row.staffId,
              criterionKey: old.criterionKey,
            });
            return false;
          }
          continue;
        }
        const criterion = data.criteria.find(
          (k) => k.key === old.criterionKey,
        )!;
        const points = Number(d.value),
          percent = (points / criterion.weight) * 100;
        if (
          !Number.isFinite(points) ||
          points < 0 ||
          points > criterion.weight
        ) {
          setError(
            row.person.name +
              ": ball 0–" +
              criterion.weight +
              " oralig‘ida bo‘lsin.",
          );
          setSelected({ staffId: row.staffId, criterionKey: old.criterionKey });
          return false;
        }
        if (
          (percent > data.settings.commentHigh ||
            percent < data.settings.commentLow) &&
          d.comment.trim().length < 5
        ) {
          setError(
            row.person.name +
              " · " +
              criterion.name +
              ": juda yuqori yoki past ball uchun qisqa izoh kerak.",
          );
          setSelected({ staffId: row.staffId, criterionKey: old.criterionKey });
          return false;
        }
        cells.push({
          assignmentId: old.assignmentId,
          version: old.version,
          points,
          comment: d.comment,
          ...(d.rubricLevel ? { rubricLevel: d.rubricLevel } : {}),
        });
      }
    if (!cells.length) return true;
    held.current = true;
    setBusy(true);
    try {
      for (let i = 0; i < cells.length; i += 250) {
        const chunk = cells.slice(i, i + 250);
        await api(
          kpi + "/cycles/" + cycleId + "/ratings",
          post({
            cells: chunk,
            reason: "Tayinlangan KPI mezonlarini tez kiritish",
          }),
        );
        setDrafts((d) => {
          const next = { ...d };
          for (const cell of chunk) delete next[cell.assignmentId];
          return next;
        });
      }
      setNotice(cells.length + " ta baho saqlandi.");
      setRevision((v) => v + 1);
      return true;
    } catch (e) {
      setError(errorMessage(e));
      setRevision((v) => v + 1);
      return false;
    } finally {
      held.current = false;
      setBusy(false);
    }
  }
  async function nextEmployee() {
    if (!data || !employee || !(await save(true))) return;
    const index = data.items.findIndex((p) => p.staffId === employee.staffId);
    if (index < data.items.length - 1) {
      const next = data.items[index + 1];
      setSelected({
        staffId: next.staffId,
        criterionKey: criterion?.key || data.criteria[0]?.key || "",
      });
    } else if (page < data.pages) setPage(page + 1);
    else setNotice("Shu sahifadagi baholash yakunlandi.");
  }
  function leave() {
    if (
      Object.keys(drafts).length &&
      !window.confirm("Saqlanmagan ballar bor. Saqlamasdan qaytasizmi?")
    )
      return;
    back();
  }
  async function changePage(p: number) {
    if (Object.keys(drafts).length && !(await save())) return;
    setPage(p);
  }
  const manualTotal = (row: KpiMatrixRow) => {
      const values = row.cells.map(point);
      return values.some((v) => v !== null)
        ? values.reduce<number>((n, v) => n + (v || 0), 0)
        : null;
    },
    manualMaximum = (row: KpiMatrixRow) =>
      row.cells.reduce(
        (n, cell) =>
          n +
          (data?.criteria.find((c) => c.key === cell.criterionKey)?.weight ||
            0),
        0,
      );
  return (
    <>
      <header className={s.heading}>
        <div>
          <p className={s.muted}>Xodimlar KPI › Baholash</p>
          <h1>Tez kiritish</h1>
          <p className={s.help}>
            Qo‘lda mezonlar: xodimlar × mezonlar. Avtomatik qiymatlar faqat
            ko‘rish uchun.
          </p>
        </div>
        <div className={s.actions}>
          <button disabled={busy} onClick={leave}>
            ‹ Baholashga qaytish
          </button>
          <button
            className={s.primary}
            disabled={busy || !editable}
            onClick={() =>
              void save().then((ok) => {
                if (ok) back();
              })
            }
          >
            {busy ? "Saqlanmoqda…" : "Saqlash va tugatish"}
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
      {data ? (
        <>
          <div className={c.matrixLayout}>
            <section className={s.card + " " + s.stack}>
              <div className={s.between}>
                <div>
                  <h2>{data.cycle.title} · qo‘lda mezonlar</h2>
                  <small>
                    {data.total} xodim · faqat sizga tayinlangan mezonlar
                  </small>
                </div>
                <form
                  className={s.row}
                  style={{ flexDirection: "row" }}
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (Object.keys(drafts).length) {
                      setError("Qidirishdan oldin ballarni saqlang.");
                      return;
                    }
                    setQ(search.trim());
                    setPage(1);
                  }}
                >
                  <input
                    aria-label="Matritsada xodim qidirish"
                    maxLength={100}
                    placeholder="Xodim qidirish…"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    style={{ maxWidth: 170 }}
                  />
                  <button>Qidirish</button>
                </form>
              </div>
              {!editable && (
                <p className={s.warning}>
                  Baholash faqat qo‘lda baholash bosqichida va sizning
                  vakolatingiz doirasida ochiladi.
                </p>
              )}
              <div className={s.tableWrap}>
                <table
                  className={s.table + " " + c.matrixTable}
                  style={{
                    minWidth: Math.max(
                      560,
                      160 + data.criteria.length * 64 + 120,
                    ),
                  }}
                >
                  <colgroup>
                    <col style={{ width: 160 }} />
                    {data.criteria.map((k) => (
                      <col key={k.key} style={{ width: 64 }} />
                    ))}
                    <col style={{ width: 64 }} />
                    <col style={{ width: 64 }} />
                  </colgroup>
                  <thead>
                    <tr>
                      <th>Xodim</th>
                      {data.criteria.map((k) => (
                        <th key={k.key}>
                          {k.name}
                          <br />({k.weight})
                        </th>
                      ))}
                      <th>Qo‘lda jami</th>
                      <th>Hozirgi KPI</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.items.map((row) => (
                      <tr key={row.staffId}>
                        <td>
                          <button
                            className={s.textButton}
                            onClick={() =>
                              setSelected({
                                staffId: row.staffId,
                                criterionKey: row.cells[0]?.criterionKey || "",
                              })
                            }
                          >
                            {row.person.name}
                          </button>
                        </td>
                        {data.criteria.map((k) => {
                          const cell = row.cells.find(
                              (c) => c.criterionKey === k.key,
                            ),
                            value = cell ? point(cell) : null,
                            percent =
                              value === null ? null : (value / k.weight) * 100;
                          return (
                            <td key={k.key}>
                              {cell ? (
                                <input
                                  className={c.cellInput}
                                  aria-label={
                                    row.person.name +
                                    " · " +
                                    k.name +
                                    " (0–" +
                                    k.weight +
                                    ")"
                                  }
                                  type="number"
                                  min={0}
                                  max={k.weight}
                                  step={0.01}
                                  disabled={
                                    busy ||
                                    !editable ||
                                    row.excluded ||
                                    row.eligibility.state !== "ELIGIBLE"
                                  }
                                  placeholder="—"
                                  value={
                                    drafts[cell.assignmentId]?.value ??
                                    (cell.points === null
                                      ? ""
                                      : String(cell.points))
                                  }
                                  data-tone={
                                    percent !== null && percent >= 85
                                      ? "green"
                                      : percent !== null && percent < 50
                                        ? "yellow"
                                        : ""
                                  }
                                  data-selected={
                                    selected?.staffId === row.staffId &&
                                    selected?.criterionKey === k.key
                                  }
                                  onFocus={() =>
                                    setSelected({
                                      staffId: row.staffId,
                                      criterionKey: k.key,
                                    })
                                  }
                                  onChange={(e) =>
                                    patch(cell, {
                                      value: e.target.value,
                                      rubricLevel: null,
                                    })
                                  }
                                />
                              ) : (
                                <span className={s.help}>—</span>
                              )}
                            </td>
                          );
                        })}
                        <td className={c.matrixTotal}>
                          <strong>
                            {kpiFormat(manualTotal(row))}
                            {manualTotal(row) !== null
                              ? " / " + manualMaximum(row)
                              : ""}
                          </strong>
                        </td>
                        <td className={c.matrixTotal}>
                          <strong>{kpiFormat(row.score)}</strong>
                        </td>
                      </tr>
                    ))}
                    {!data.items.length && (
                      <tr>
                        <td
                          colSpan={data.criteria.length + 3}
                          className={s.empty}
                        >
                          Tayinlangan baholash topilmadi.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
              <p className={s.help}>
                Katakka bosib ball kiriting, Tab bilan keyingiga o‘ting. KPI
                saqlangan ballardan hisoblanadi.
              </p>
              <div className={c.matrixLegend}>
                <span>
                  <i />
                  85% va yuqori
                </span>
                <span>
                  <i data-low />
                  50% dan past
                </span>
                <span>— baholanmagan yoki qo‘llanmaydi</span>
              </div>
              <KpiPager
                page={page}
                pages={data.pages}
                total={data.total}
                onPage={(p) => void changePage(p)}
              />
            </section>
            <aside className={s.card + " " + s.stack + " " + c.matrixSide}>
              {employee ? (
                <>
                  <div className={s.between}>
                    <h2>{employee.person.name}</h2>
                    <span className={s.tag + " " + s.blue}>
                      {staffTypes[
                        employee.person.staffType as keyof typeof staffTypes
                      ] || employee.person.staffType}
                    </span>
                  </div>
                  <p className={s.help}>
                    {employee.person.employeeNo} ·{" "}
                    {employee.person.subjects.map((s) => s.name).join(", ") ||
                      employee.person.position}
                    {employee.person.homeroom.length
                      ? " · sinf rahbari " + employee.person.homeroom.join(", ")
                      : ""}
                  </p>
                  {employee.eligibility.state !== "ELIGIBLE" && (
                    <p className={s.warning}>
                      {kpiEligibilityNames[employee.eligibility.state]} ·{" "}
                      {employee.eligibility.reason}
                    </p>
                  )}
                  <h3 className={s.muted}>Avtomatik (ko‘rish uchun)</h3>
                  <div>
                    {employee.automatic
                      .filter((m) => m.applicable)
                      .map((m) => (
                        <div className={c.autoRow} key={m.key}>
                          <span>{m.name}</span>
                          <span className={s.muted}>
                            {kpiFormat(m.value)}
                            {[
                              "JOURNAL",
                              "ATTENDANCE",
                              "EXAM",
                              "SUBSTITUTIONS",
                            ].includes(m.source)
                              ? "%"
                              : ""}
                          </span>
                          <strong style={{ textAlign: "right" }}>
                            {kpiFormat(m.points)}
                          </strong>
                        </div>
                      ))}
                  </div>
                  {criterion && cell && activeDraft && (
                    <>
                      <h3>
                        {criterion.name} · {criterion.weight} ball
                      </h3>
                      {criterion.method === "BOOLEAN" ? (
                        <div className={s.row}>
                          {[
                            [0, "Yo‘q"],
                            [criterion.weight, "Ha"],
                          ].map(([v, t]) => (
                            <button
                              disabled={busy || !editable}
                              className={
                                Number(activeDraft.value) === v ? s.dark : ""
                              }
                              key={String(t)}
                              onClick={() =>
                                patch(cell, {
                                  value: String(v),
                                  rubricLevel: null,
                                })
                              }
                            >
                              {t}
                            </button>
                          ))}
                        </div>
                      ) : (
                        <>
                          <div
                            className={c.rubricButtons}
                            style={{
                              gridTemplateColumns:
                                "repeat(" +
                                Math.min(criterion.rubric.length, 6) +
                                ",minmax(0,1fr))",
                            }}
                          >
                            {criterion.rubric.map((r) => (
                              <button
                                disabled={
                                  busy ||
                                  !editable ||
                                  employee.eligibility.state !== "ELIGIBLE"
                                }
                                key={r.level}
                                aria-pressed={
                                  activeDraft.rubricLevel === r.level
                                }
                                title={r.description}
                                onClick={() =>
                                  patch(cell, {
                                    value: String(
                                      Math.round(r.percent * criterion.weight) /
                                        100,
                                    ),
                                    rubricLevel: r.level,
                                  })
                                }
                              >
                                {r.level}
                              </button>
                            ))}
                          </div>
                          <p className={s.help}>
                            {activeDraft.rubricLevel
                              ? criterion.rubric.find(
                                  (r) => r.level === activeDraft.rubricLevel,
                                )?.description
                              : "Rubrika darajasini tanlang yoki katakka ball kiriting."}
                          </p>
                        </>
                      )}
                      <label>
                        Izoh
                        <textarea
                          minLength={5}
                          maxLength={1000}
                          rows={4}
                          disabled={busy || !editable}
                          value={activeDraft.comment}
                          onChange={(e) =>
                            patch(cell, { comment: e.target.value })
                          }
                          placeholder="Kuzatuv, dalil yoki qaror sababi…"
                        />
                      </label>
                      <p className={s.help}>
                        {data.settings.commentHigh}% dan yuqori va{" "}
                        {data.settings.commentLow}% dan past natijaga izoh
                        majburiy.
                      </p>
                      <div className={s.between}>
                        <button
                          disabled={
                            busy || data.items[0]?.staffId === employee.staffId
                          }
                          onClick={() => {
                            const i = data.items.findIndex(
                              (p) => p.staffId === employee.staffId,
                            );
                            setSelected({
                              staffId: data.items[i - 1].staffId,
                              criterionKey: criterion.key,
                            });
                          }}
                        >
                          ‹ Oldingi
                        </button>
                        <button
                          className={s.primary}
                          disabled={busy || !editable}
                          onClick={() => void nextEmployee()}
                        >
                          {busy ? "Saqlanmoqda…" : "Saqlash va keyingi ›"}
                        </button>
                      </div>
                    </>
                  )}
                </>
              ) : (
                <p className={s.help}>Xodim va mezon katagini tanlang.</p>
              )}
            </aside>
          </div>
        </>
      ) : (
        <p className={s.empty}>Baholash matritsasi yuklanmoqda…</p>
      )}
    </>
  );
}
