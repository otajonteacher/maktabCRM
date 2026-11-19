"use client";
import { useEffect, useRef, useState } from "react";
import { Pencil, Archive, Trash2 } from "lucide-react";
import { api } from "@/lib/api";
import {
  DisciplineMeta,
  DisciplinePage,
  DisciplineCriterion,
  DisciplineRecord,
  DisciplineTask,
  disciplineStatus,
  giverNames,
  severityNames,
  disciplineDownload,
} from "@/lib/discipline";
import {
  DisciplineDialog,
  DisciplineCriterionEditor,
  DisciplineGiveDialog,
  DisciplineReasonDialog,
  DisciplineConfigDialog,
  DisciplineImportPanel,
  Segments,
} from "./discipline-dialogs";
import s from "./discipline.module.css";
const post = <T,>(path: string, body: unknown) =>
  api<T>("/discipline/" + path, { method: "POST", body: JSON.stringify(body) });
const tone = (status: string) =>
  ["APPROVED", "GIVEN", "DONE"].includes(status)
    ? "green"
    : ["VOID", "REVOKED", "REVIEW"].includes(status)
      ? "red"
      : "amber";
export function Badge({
  children,
  tone: color,
}: {
  children: React.ReactNode;
  tone?: string;
}) {
  return (
    <span className={s.badge} data-tone={color}>
      {children}
    </span>
  );
}
export function StudentPointsManager({
  view,
  role,
}: {
  view: string;
  role: string;
}) {
  const criteriaView = view.endsWith("criteria"),
    personal = ["PARENT", "STUDENT"].includes(role),
    kind = view.startsWith("reward") ? "REWARD" : "PENALTY",
    sign = kind === "REWARD" ? "+" : "−";
  const [meta, setMeta] = useState<DisciplineMeta | null>(null),
    [data, setData] = useState<DisciplinePage | null>(null),
    [revision, setRevision] = useState(0),
    [tab, setTab] = useState("records"),
    [termId, setTermId] = useState(""),
    [classId, setClassId] = useState(""),
    [studentId, setStudentId] = useState(""),
    [criterionId, setCriterionId] = useState(""),
    [status, setStatus] = useState(""),
    [query, setQuery] = useState(""),
    [category, setCategory] = useState(""),
    [severity, setSeverity] = useState(""),
    [grade, setGrade] = useState(""),
    [page, setPage] = useState(1),
    [archived, setArchived] = useState(false),
    [selected, setSelected] = useState<string[]>([]),
    [collapsed, setCollapsed] = useState<string[]>([]),
    [error, setError] = useState(""),
    [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false),
    [editor, setEditor] = useState<DisciplineCriterion | "new" | null>(null),
    [give, setGive] = useState(false),
    [configOpen, setConfigOpen] = useState(false),
    [importOpen, setImportOpen] = useState(false),
    [target, setTarget] = useState<DisciplineRecord | null>(null),
    [changeAction, setChangeAction] = useState("VOID"),
    [changePoints, setChangePoints] = useState(1),
    [changeNote, setChangeNote] = useState(""),
    [appeal, setAppeal] = useState<DisciplineRecord | null>(null),
    [historyKind, setHistoryKind] = useState("ALL"),
    [reasonAction, setReasonAction] = useState<{
      title: string;
      description: string;
      act: (reason: string) => Promise<void>;
    } | null>(null),
    [suggestions, setSuggestions] = useState<
      {
        sourceKey: string;
        studentId: string;
        criterionName: string;
        points: number;
        date: string;
        note: string;
      }[]
    >([]),
    lock = useRef(false);
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    if (q.get("studentId")) setStudentId(q.get("studentId")!);
    if(q.get("tab")==="suggestions"&&!personal)setTab("suggestions");
    if (q.get("termId")) setTermId(q.get("termId")!);
  }, []);
  const refresh = () => {
    setRevision((n) => n + 1);
    setSelected([]);
  };
  const params = new URLSearchParams({
    kind: personal ? historyKind : kind,
    page: String(page),
    ...(termId ? { termId } : {}),
    ...(classId ? { classId } : {}),
    ...(studentId ? { studentId } : {}),
    ...(criterionId ? { criterionId } : {}),
    ...(status ? { status } : {}),
    ...(query ? { q: query } : {}),
    ...(category ? { category } : {}),
  }).toString();
  useEffect(() => {
    const c = new AbortController();
    api<DisciplineMeta>(
      "/discipline/meta?" +
        new URLSearchParams({ kind, ...(termId ? { termId } : {}) }),
      { signal: c.signal },
    )
      .then((d) => {
        if (c.signal.aborted) return;
        if (!meta)
          setCollapsed(
            [
              ...new Set(
                d.criteria
                  .filter((c) => c.kind === kind)
                  .map((c) => c.category),
              ),
            ].slice(2),
          );
        setMeta(d);
        if (!termId && d.termId) setTermId(d.termId);
        if (personal && !studentId && d.pupils[0]) setStudentId(d.pupils[0].id);
      })
      .catch((e) => {
        if (!c.signal.aborted) setError(e.message);
      });
    return () => c.abort();
  }, [kind, revision, termId, personal, studentId]);
  useEffect(() => {
    if (criteriaView || !termId || (personal && !studentId)) return;
    const c = new AbortController();
    setData(null);
    api<DisciplinePage>("/discipline/records?" + params, { signal: c.signal })
      .then(setData)
      .catch((e) => {
        if (!c.signal.aborted) setError(e.message);
      });
    return () => c.abort();
  }, [criteriaView, params, revision, personal, studentId, termId]);
  useEffect(() => {
    if (tab !== "suggestions" || !termId) return;
    const c = new AbortController();
    api<{ items: typeof suggestions }>(
      "/discipline/suggestions?" +
        new URLSearchParams({ kind, termId, ...(classId ? { classId } : {}) }),
      { signal: c.signal },
    )
      .then((d) => setSuggestions(d.items))
      .catch((e) => {
        if (!c.signal.aborted) setError(e.message);
      });
    return () => c.abort();
  }, [tab, kind, termId, classId, revision]);
  async function run(fn: () => Promise<unknown>, success = "Amal bajarildi.") {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      await fn();
      setMessage(success);
      refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Amal bajarilmadi.");
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  function ask(
    title: string,
    description: string,
    act: (reason: string) => Promise<void>,
  ) {
    setReasonAction({
      title,
      description,
      act: async (reason) => {
        await act(reason);
        setMessage("Amal bajarildi.");
        refresh();
      },
    });
  }
  function download(mode: string, format = "XLSX") {
    disciplineDownload(
      "/discipline/export/" + mode + "?" + params + "&format=" + format,
      mode === "criteria"
        ? "mezonlar.xlsx"
        : mode === "certificates"
          ? "sertifikatlar.pdf"
          : "intizom." + (format === "PDF" ? "pdf" : "xlsx"),
    ).catch((e) => setError(e.message));
  }
  const list = meta?.criteria.filter((c) => c.kind === kind) || [],
    categories = [...new Set(list.map((c) => c.category))],
    visible = list.filter(
      (c) =>
        (archived ? !c.active : c.active) &&
        (!category || c.category === category) &&
        (!severity || c.rules.severity === severity) &&
        (!grade || c.rules.grades.includes(Number(grade))) &&
        (!query ||
          [c.name, c.code]
            .join(" ")
            .toLocaleLowerCase()
            .includes(query.toLocaleLowerCase())),
    );
  function taskAction(task: DisciplineTask, status: string) {
    ask(
      "Holatni o‘zgartirish",
      task.title + " · " + (disciplineStatus[status] || status),
      async (reason) => {
        await post("tasks/" + task.id, {
          version: task.version,
          status,
          reason,
        });
      },
    );
  }
  return (
    <div className={s.root}>
      <header className={s.header}>
        <div>
          <small>
            {personal
              ? "Kabinet › Intizom"
              : "O‘quvchilar › " +
                (kind === "REWARD" ? "Rag‘bat ball" : "Jarima ball") +
                (criteriaView ? " › Mezonlar" : "")}
          </small>
          <h1>
            {personal
              ? "Intizom ballari"
              : (kind === "REWARD" ? "Rag‘bat" : "Jarima") +
                " ball" +
                (criteriaView ? " mezonlari" : "")}
          </h1>
          <p className={s.muted}>
            {personal
              ? "Balans, taqdirlash va ballar tarixi"
              : criteriaView
                ? "Bir xil qoida: hamma o‘quvchiga katalog bo‘yicha ball beriladi."
                : "Shu chorakdagi yozuvlar, takliflar va " +
                  (kind === "REWARD" ? "taqdirlash" : "e’tirozlar")}
          </p>
        </div>
        {!personal && (
          <div className={s.actions}>
            {criteriaView ? (
              <>
                {meta?.access.director && (
                  <>
                    <button
                      disabled={busy}
                      onClick={() =>
                        run(
                          () => post("criteria/seed?kind=" + kind, {}),
                          "Tayyor to‘plam yuklandi.",
                        )
                      }
                    >
                      Tayyor to‘plam
                    </button>
                    <button
                      onClick={() => {
                        setImportOpen(true);
                        document
                          .getElementById("discipline-import")
                          ?.scrollIntoView({
                            behavior: "smooth",
                            block: "start",
                          });
                      }}
                    >
                      ↑ Excel import
                    </button>
                  </>
                )}
                <button onClick={() => download("criteria")}>↓ Eksport</button>
                {meta?.access.director && (
                  <button
                    className={s.primary}
                    onClick={() => setEditor("new")}
                  >
                    + Mezon qo‘shish
                  </button>
                )}
              </>
            ) : (
              <>
                <button onClick={() => download("records")}>↓ Eksport</button>
                <button
                  onClick={() =>
                    download(
                      tab === "awards" ? "certificates" : "records",
                      "PDF",
                    )
                  }
                >
                  {tab === "awards"
                    ? "Sertifikatlarni chop etish"
                    : "Chop etish"}
                </button>
                {meta?.access.director && (
                  <button
                    onClick={() => {
                      setImportOpen(true);
                      document
                        .getElementById("discipline-import")
                        ?.scrollIntoView({
                          behavior: "smooth",
                          block: "start",
                        });
                    }}
                  >
                    ↑ Excel import
                  </button>
                )}
                {meta?.access.canGive && (
                  <button
                    className={kind === "REWARD" ? s.success : s.danger}
                    onClick={() => setGive(true)}
                  >
                    {sign} {kind === "REWARD" ? "Rag‘bat" : "Jarima"} qo‘shish
                  </button>
                )}
              </>
            )}
          </div>
        )}
      </header>
      {error && (
        <p className={s.notice + " " + s.error} role="alert">
          {error}
        </p>
      )}
      {message && (
        <p className={s.notice + " " + s.info} role="status">
          {message}
        </p>
      )}
      {!meta ? (
        <p className={s.empty}>Yuklanmoqda…</p>
      ) : (
        <>
          {criteriaView ? (
            <>
              <nav className={s.tabs} aria-label="Mezonlar tablari">
                <button
                  className={tab !== "policy" ? s.active : ""}
                  onClick={() => setTab("records")}
                >
                  Mezonlar {list.length}
                </button>
                <button
                  className={tab === "policy" ? s.active : ""}
                  onClick={() => setTab("policy")}
                >
                  {kind === "REWARD" ? "Taqdirlash darajalari" : "Choralar"}{" "}
                  {
                    (kind === "REWARD"
                      ? meta.termConfig.awards
                      : meta.termConfig.actions
                    ).length
                  }
                </button>
              </nav>
              {tab === "policy" ? (
                <>
                  <div className={s.titleRow}>
                    <p className={s.muted}>
                      Chorak davomida ball to‘planganda amal qiladigan
                      chegaralar.
                    </p>
                    {meta.access.director && (
                      <button
                        className={s.primary}
                        onClick={() => setConfigOpen(true)}
                      >
                        Sozlamalarni tahrirlash
                      </button>
                    )}
                  </div>
                  <div className={s.twoCol}>
                    {(["actions", "awards"] as const).map((key) => (
                      <section className={s.card} key={key}>
                        <div className={s.titleRow}>
                          <h2>
                            {key === "actions"
                              ? "Choralar"
                              : "Taqdirlash darajalari"}
                          </h2>
                          <Badge tone={key === "actions" ? "red" : "green"}>
                            chorak davomida
                          </Badge>
                        </div>
                        <p className={s.muted}>
                          {key === "actions"
                            ? "Jarima ball to‘planganda tizim qanday chora ko‘rilishini belgilaydi."
                            : "Rag‘bat ball to‘planib, taqdirlashga olib keladi."}
                        </p>
                        {meta.termConfig[key].map((step, i) => (
                          <div className={s.step} key={step.key}>
                            <span
                              className={
                                key === "actions" ? s.threshold : s.medal
                              }
                              data-index={i}
                            >
                              {key === "actions"
                                ? step.threshold + "+"
                                : step.name.slice(0, 1)}
                            </span>
                            <div>
                              <strong>{step.name}</strong>
                              <p className={s.muted}>{step.reward}</p>
                            </div>
                            {key === "awards" && (
                              <Badge tone="green">{step.threshold}+ ball</Badge>
                            )}
                            {meta.access.director && (
                              <button
                                className={s.icon}
                                onClick={() => setConfigOpen(true)}
                                aria-label={
                                  step.name + " chegarasini tahrirlash"
                                }
                              >
                                <Pencil size={13} />
                              </button>
                            )}
                          </div>
                        ))}
                        <p
                          className={
                            s.notice + (key === "awards" ? " " + s.info : "")
                          }
                        >
                          {key === "actions"
                            ? "Chegaraga yetganda sinf rahbari va zavuch uchun vazifa ochiladi. Bekor qilingan ballar hisoblanmaydi."
                            : "“Oy o‘quvchisi”: har sinfdagi eng yaxshi balans. Ball teng bo‘lsa, jarimasi kam o‘quvchi yuqorida."}
                        </p>
                      </section>
                    ))}
                  </div>
                </>
              ) : (
                <div className={s.layout}>
                  <aside className={s.card}>
                    <h3>Toifalar</h3>
                    <div className={s.side}>
                      <button
                        className={!category && !archived ? s.selected : ""}
                        onClick={() => {
                          setCategory("");
                          setArchived(false);
                        }}
                      >
                        Hammasi{" "}
                        <small>{list.filter((c) => c.active).length}</small>
                      </button>
                      {categories.map((name) => (
                        <button
                          key={name}
                          className={
                            category === name && !archived ? s.selected : ""
                          }
                          onClick={() => {
                            setCategory(name);
                            setArchived(false);
                          }}
                        >
                          {name}
                          <small>
                            {
                              list.filter(
                                (c) => c.category === name && c.active,
                              ).length
                            }
                          </small>
                        </button>
                      ))}
                      <button
                        className={archived ? s.selected : ""}
                        onClick={() => {
                          setArchived(true);
                          setCategory("");
                        }}
                      >
                        Arxivlangan{" "}
                        <small>{list.filter((c) => !c.active).length}</small>
                      </button>
                    </div>
                    <p className={s.caption}>
                      {kind === "PENALTY"
                        ? "Ball musbat son bilan yoziladi, tizim minus qo‘yadi. Jarima faqat ball: pul yoki boshqa jazo yo‘q."
                        : "Rag‘bat chorak bo‘yicha to‘planib, taqdirlashga olib keladi."}
                    </p>
                  </aside>
                  <section className={s.card}>
                    <div className={s.titleRow}>
                      <div className={s.actions}>
                        <h2>Mezonlar katalogi</h2>
                        <Badge tone={kind === "REWARD" ? "green" : "red"}>
                          Faol {list.filter((c) => c.active).length}
                        </Badge>
                        <Badge>
                          Arxiv {list.filter((c) => !c.active).length}
                        </Badge>
                      </div>
                      <div className={s.filters}>
                        <input
                          aria-label="Mezon qidirish"
                          placeholder="Mezon yoki kod bo‘yicha…"
                          value={query}
                          onChange={(e) => setQuery(e.target.value)}
                        />
                        <select
                          aria-label="Sinf bosqichi"
                          value={grade}
                          onChange={(e) => setGrade(e.target.value)}
                        >
                          <option value="">Kimga</option>
                          {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((n) => (
                            <option key={n} value={n}>
                              {n}-sinf
                            </option>
                          ))}
                        </select>
                        <select
                          aria-label="Og‘irlik"
                          value={severity}
                          onChange={(e) => setSeverity(e.target.value)}
                        >
                          <option value="">Og‘irlik</option>
                          {Object.entries(severityNames).map(([k, v]) => (
                            <option key={k} value={k}>
                              {v}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                    {selected.length > 0 && (
                      <div className={s.bulk}>
                        <b>{selected.length} ta mezon tanlandi</b>
                        <div className={s.actions}>
                          {["ARCHIVE", "DELETE"].map((action) => (
                            <button
                              key={action}
                              className={action === "DELETE" ? s.danger : ""}
                              onClick={() =>
                                ask(
                                  action === "DELETE"
                                    ? "Mezonlarni o‘chirish yoki arxivlash"
                                    : "Mezonlarni arxivlash",
                                  "Ishlatilgan mezonlar faqat arxivlanadi. Ishlatilmagan mezonni o‘chirish qaytarilmaydi.",
                                  async (reason) => {
                                    await post("criteria/bulk", {
                                      ids: selected,
                                      action,
                                      reason,
                                    });
                                  },
                                )
                              }
                            >
                              {action === "DELETE"
                                ? "Ommaviy o‘chirish"
                                : "Ommaviy arxivlash"}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                    {[...new Set(visible.map((c) => c.category))].map(
                      (name) => (
                        <div className={s.group} key={name}>
                          <button
                            className={s.groupTitle}
                            aria-expanded={!collapsed.includes(name)}
                            onClick={() =>
                              setCollapsed((v) =>
                                v.includes(name)
                                  ? v.filter((c) => c !== name)
                                  : [...v, name],
                              )
                            }
                          >
                            <span>
                              {collapsed.includes(name) ? "▸" : "▾"} {name}
                            </span>
                            <small>
                              {
                                visible.filter((c) => c.category === name)
                                  .length
                              }{" "}
                              mezon
                            </small>
                          </button>
                          {!collapsed.includes(name) && (
                            <div className={s.tableWrap}>
                              <table className={s.table + " " + s.catalogTable}>
                                <thead>
                                  <tr>
                                    {meta.access.director && (
                                      <th data-selection="true">Tanlash</th>
                                    )}
                                    <th>Kod</th>
                                    <th>Mezon</th>
                                    <th>Ball</th>
                                    <th>Og‘irlik</th>
                                    <th>Kimga</th>
                                    <th>Kim beradi</th>
                                    <th>Talablar</th>
                                    {meta.access.director && <th>Amal</th>}
                                  </tr>
                                </thead>
                                <tbody>
                                  {visible
                                    .filter((c) => c.category === name)
                                    .map((c) => (
                                      <tr key={c.id}>
                                        {meta.access.director && (
                                          <td>
                                            <input
                                              type="checkbox"
                                              aria-label={c.name + "ni tanlash"}
                                              checked={selected.includes(c.id)}
                                              onChange={(e) =>
                                                setSelected((v) =>
                                                  e.target.checked
                                                    ? [...v, c.id]
                                                    : v.filter(
                                                        (id) => id !== c.id,
                                                      ),
                                                )
                                              }
                                            />
                                          </td>
                                        )}
                                        <td className={s.code}>{c.code}</td>
                                        <td>
                                          <strong>{c.name}</strong>
                                        </td>
                                        <td
                                          className={
                                            kind === "REWARD" ? s.green : s.red
                                          }
                                        >
                                          {sign}
                                          {c.points}
                                          {c.rules.pointType === "RANGE"
                                            ? "…" + sign + c.rules.maximum
                                            : ""}
                                        </td>
                                        <td>
                                          <Badge
                                            tone={
                                              c.rules.severity === "HEAVY"
                                                ? "red"
                                                : c.rules.severity === "MEDIUM"
                                                  ? "amber"
                                                  : "green"
                                            }
                                          >
                                            {severityNames[c.rules.severity]}
                                          </Badge>
                                        </td>
                                        <td>
                                          <small
                                            title={c.rules.grades.join(", ")}
                                          >
                                            {c.rules.grades.length === 11
                                              ? "1–11"
                                              : c.rules.grades.join(", ")}
                                          </small>
                                        </td>
                                        <td>
                                          <small>
                                            <span
                                              title={c.rules.givers
                                                .map((k) => giverNames[k])
                                                .join(", ")}
                                            >
                                              {giverNames[c.rules.givers[0]]}
                                              {c.rules.givers.length > 1
                                                ? " +" +
                                                  (c.rules.givers.length - 1)
                                                : ""}
                                            </span>
                                          </small>
                                        </td>
                                        <td>
                                          <div className={s.tags}>
                                            {c.rules.noteRequired && (
                                              <Badge>Izoh</Badge>
                                            )}
                                            {c.rules.evidenceRequired && (
                                              <Badge>Dalil</Badge>
                                            )}
                                            {c.rules.approval && (
                                              <Badge>Tasdiq</Badge>
                                            )}
                                            {c.rules.notify && (
                                              <Badge>Xabar</Badge>
                                            )}
                                          </div>
                                        </td>
                                        {meta.access.director && (
                                          <td>
                                            <div className={s.actions}>
                                              <button
                                                className={s.icon}
                                                aria-label={
                                                  c.name + "ni tahrirlash"
                                                }
                                                onClick={() => setEditor(c)}
                                              >
                                                <Pencil size={13} />
                                              </button>
                                              <button
                                                className={s.icon}
                                                aria-label={
                                                  c.name +
                                                  (c.used
                                                    ? "ni arxivlash"
                                                    : "ni o‘chirish")
                                                }
                                                onClick={() =>
                                                  ask(
                                                    c.used
                                                      ? "Mezonni arxivlash"
                                                      : "Mezonni o‘chirish",
                                                    c.code +
                                                      " · " +
                                                      c.name +
                                                      " · " +
                                                      c.used +
                                                      " ta yozuv. " +
                                                      (c.used
                                                        ? "Tarix saqlanadi."
                                                        : "Bu amalni qaytarib bo‘lmaydi."),
                                                    async (reason) => {
                                                      await post(
                                                        "criteria/bulk",
                                                        {
                                                          ids: [c.id],
                                                          action: c.used
                                                            ? "ARCHIVE"
                                                            : "DELETE",
                                                          reason,
                                                        },
                                                      );
                                                    },
                                                  )
                                                }
                                              >
                                                {c.used ? (
                                                  <Archive size={13} />
                                                ) : (
                                                  <Trash2 size={13} />
                                                )}
                                              </button>
                                            </div>
                                          </td>
                                        )}
                                      </tr>
                                    ))}
                                </tbody>
                              </table>
                            </div>
                          )}
                        </div>
                      ),
                    )}
                    {!visible.length && (
                      <p className={s.empty}>
                        Mezon topilmadi.
                        {!list.length &&
                          " “Tayyor to‘plam” bilan boshlashingiz mumkin."}
                      </p>
                    )}
                    <div className={s.legend}>
                      <span>✎ Tahrirlash</span>
                      <span>⌫ O‘chirish · ball berilmagan</span>
                      <span>▣ Arxivlash · ishlatilgan</span>
                    </div>
                    {meta.access.director && (
                      <div className={s.actions}>
                        <button onClick={() => setEditor("new")}>
                          + Toifa qo‘shish
                        </button>
                        <button onClick={() => setEditor("new")}>
                          + Mezon qo‘shish
                        </button>
                      </div>
                    )}
                    <p className={s.caption}>
                      Ball o‘zgarsa, faqat yangi yozuvlarga ta’sir qiladi. Hamma
                      o‘zgarish “O‘zgarishlar jurnali”ga yoziladi.
                    </p>
                  </section>
                </div>
              )}
            </>
          ) : (
            <>
              <div className={s.filters}>
                <select
                  aria-label="Chorak"
                  value={termId}
                  onChange={(e) => {
                    setTermId(e.target.value);
                    setPage(1);
                  }}
                >
                  {meta.terms.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name} · {t.yearName}
                    </option>
                  ))}
                </select>
                {personal && (
                  <select
                    aria-label="Farzand"
                    value={studentId}
                    onChange={(e) => {
                      setStudentId(e.target.value);
                      setPage(1);
                    }}
                  >
                    {meta.pupils.map((p) => (
                      <option value={p.id} key={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                )}
              </div>
              {personal ? (
                <>
                  {data ? (
                    <div className={s.layout}>
                      <aside className={s.catalog}>
                        <section className={s.card}>
                          <small>Chorak balansi</small>
                          <strong className={s.balance}>
                            {data.summary.net > 0 ? "+" : ""}
                            {data.summary.net}
                          </strong>
                          <div className={s.tags}>
                            <Badge tone="green">
                              Rag‘bat +{data.summary.reward}
                            </Badge>
                            <Badge tone="red">
                              Jarima −{data.summary.penalty}
                            </Badge>
                          </div>
                          <p className={s.caption}>
                            Yillik jami: {data.summary.annual > 0 ? "+" : ""}
                            {data.summary.annual}
                          </p>
                        </section>
                        <section className={s.card}>
                          <h3>Taqdirlash darajasi</h3>
                          {data.config.awards.map((level, i) => (
                            <div key={level.key} className={s.step}>
                              <span className={s.medal} data-index={i}>
                                {level.name.slice(0, 1)}
                              </span>
                              <div>
                                <strong>{level.name}</strong>
                                <p className={s.caption}>
                                  {level.threshold} ball · {level.reward}
                                </p>
                                <div className={s.progress}>
                                  <span
                                    style={{
                                      width:
                                        Math.min(
                                          100,
                                          (data.summary.reward /
                                            level.threshold) *
                                            100,
                                        ) + "%",
                                    }}
                                  />
                                </div>
                                {data.summary.reward >= level.threshold && (
                                  <Badge tone="green">Erishildi</Badge>
                                )}
                              </div>
                            </div>
                          ))}
                          <p className={s.notice + " " + s.info}>
                            Boshqa o‘quvchilarning ball va o‘rni ko‘rinmaydi.
                          </p>
                          <label className={s.check}>
                            <input
                              type="checkbox"
                              checked={meta.notifications}
                              onChange={(e) =>
                                run(() =>
                                  post("preference", {
                                    enabled: e.target.checked,
                                  }),
                                )
                              }
                            />
                            Intizom xabarnomalari
                          </label>
                          <p className={s.caption}>
                            {meta.smsReady
                              ? "SMS xizmati ulangan; jo‘natish oylik limit va ota-ona roziligi asosida bajariladi."
                              : "Platforma xabarlari faol. SMS xizmati hali ulanmagan."}{" "}
                            Telegram bot ulangandan keyin yoqiladi.
                          </p>
                        </section>
                      </aside>
                      <section className={s.card}>
                        <div className={s.titleRow}>
                          <h2>Tarix</h2>
                          <Segments
                            options={[
                              ["ALL", "Hammasi"],
                              ["REWARD", "Rag‘bat"],
                              ["PENALTY", "Jarima"],
                            ]}
                            value={historyKind}
                            onChange={(v) => {
                              setHistoryKind(v);
                              setPage(1);
                            }}
                          />
                        </div>
                        <div className={s.history}>
                          {data.items.map((row) => (
                            <article
                              className={
                                s.historyRow +
                                (row.voidedAt ? " " + s.struck : "")
                              }
                              key={row.id}
                            >
                              <span
                                className={s.pointIcon}
                                data-kind={row.kind}
                              >
                                {row.kind === "REWARD" ? "+" : "−"}
                                {row.points}
                              </span>
                              <div>
                                <strong>{row.criterionName}</strong>
                                <small>
                                  <br />
                                  {row.eventDate?.slice(0, 10)} ·{" "}
                                  {row.teacherName}
                                </small>
                                {row.note && <p>{row.note}</p>}
                                {row.voidReason && (
                                  <p>Bekor qilish sababi: {row.voidReason}</p>
                                )}
                                {row.appeal && (
                                  <p className={s.notice + " " + s.info}>
                                    E’tiroz: {row.appeal.body}
                                    {row.appeal.documentId&&<button className={s.textButton} onClick={()=>void disciplineDownload('/discipline/records/'+row.id+'/appeal/document','etiroz-hujjati').catch(e=>setError(e.message))}>Hujjatni ko‘rish</button>}
                                    {row.appeal.decisionReason && (
                                      <>
                                        <br />
                                        Qaror: {row.appeal.decisionReason}
                                      </>
                                    )}
                                  </p>
                                )}
                                {row.hasEvidence && (
                                  <button
                                    className={s.textButton}
                                    onClick={() =>
                                      disciplineDownload(
                                        "/discipline/records/" +
                                          row.id +
                                          "/evidence",
                                        "dalil",
                                      ).catch((e) => setError(e.message))
                                    }
                                  >
                                    Dalilni yuklab olish
                                  </button>
                                )}
                              </div>
                              <div>
                                <Badge tone={tone(row.status)}>
                                  {disciplineStatus[row.status]}
                                </Badge>
                                {row.canAppeal && (
                                  <button
                                    className={s.textButton}
                                    onClick={() => setAppeal(row)}
                                  >
                                    E’tiroz bildirish →
                                  </button>
                                )}
                              </div>
                            </article>
                          ))}
                        </div>
                        {!data.items.length && (
                          <p className={s.empty}>Hozircha ball yozuvi yo‘q.</p>
                        )}
                        <Pager data={data} page={page} setPage={setPage} />
                      </section>
                    </div>
                  ) : (
                    <p className={s.empty}>
                      {meta.terms.length
                        ? "Yuklanmoqda…"
                        : "Chorak hali ochilmagan."}
                    </p>
                  )}
                </>
              ) : (
                <>
                  <nav className={s.tabs} aria-label="Ballar tablari">
                    {[
                      ["records", "Yozuvlar"],
                      ["suggestions", "Takliflar"],
                      ["students", "O‘quvchilar bo‘yicha"],
                      [
                        kind === "REWARD" ? "awards" : "classes",
                        kind === "REWARD" ? "Taqdirlash" : "Sinflar bo‘yicha",
                      ],
                    ].map(([id, name]) => (
                      <button
                        key={id}
                        className={tab === id ? s.active : ""}
                        onClick={() => setTab(id)}
                      >
                        {name}
                      </button>
                    ))}
                  </nav>
                  <div className={s.stats}>
                    {(tab === "awards" && data
                      ? [
                          ...data.config.awards
                            .slice(-3)
                            .reverse()
                            .map((level) => [
                              level.name + " darajada",
                              new Set(
                                data.tasks
                                  .filter(
                                    (t) =>
                                      t.kind === "AWARD" &&
                                      t.key === "AWARD:" + level.key &&
                                      t.status !== "REVOKED",
                                  )
                                  .map((t) => t.studentId),
                              ).size,
                            ]),
                          ["Oy o‘quvchisi", data.monthWinners.length + " sinf"],
                        ]
                      : [
                          ["Shu chorakda yozuvlar", data?.summary.records],
                          [
                            "Jami ball",
                            data
                              ? (kind === "REWARD" ? "+" : "−") +
                                (kind === "REWARD"
                                  ? data.summary.reward
                                  : data.summary.penalty)
                              : "—",
                          ],
                          ["Tasdiq kutayotganlar", data?.summary.pending],
                          ["E’tirozlar", data?.summary.appeals],
                        ]
                    ).map(([name, value], i) => (
                      <div className={s.card + " " + s.stat} key={String(name)}>
                        <span>{name}</span>
                        <strong
                          className={
                            i === 1 ? (kind === "REWARD" ? s.green : s.red) : ""
                          }
                        >
                          {value ?? "—"}
                        </strong>
                      </div>
                    ))}
                  </div>
                  <section className={s.card}>
                    <div className={s.filters}>
                      <select
                        aria-label="Sinf"
                        value={classId}
                        onChange={(e) => {
                          setClassId(e.target.value);
                          setStudentId("");
                          setPage(1);
                        }}
                      >
                        <option value="">Sinf</option>
                        {meta.classes.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.code}
                          </option>
                        ))}
                      </select>
                      <input
                        aria-label="O‘quvchi qidirish"
                        placeholder="O‘quvchi ismi yoki kodi…"
                        value={query}
                        onChange={(e) => {
                          setQuery(e.target.value);
                          setPage(1);
                        }}
                      />
                      <select
                        aria-label="Mezon"
                        value={criterionId}
                        onChange={(e) => {
                          setCriterionId(e.target.value);
                          setPage(1);
                        }}
                      >
                        <option value="">Mezon</option>
                        {list.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                      <select
                        aria-label="Toifa"
                        value={category}
                        onChange={(e) => {
                          setCategory(e.target.value);
                          setPage(1);
                        }}
                      >
                        <option value="">Toifa</option>
                        {categories.map((c) => (
                          <option key={c}>{c}</option>
                        ))}
                      </select>
                      <select
                        aria-label="Holat"
                        value={status}
                        onChange={(e) => {
                          setStatus(e.target.value);
                          setPage(1);
                        }}
                      >
                        <option value="">Holat</option>
                        {["PENDING", "APPROVED", "REVIEW", "VOID"].map((k) => (
                          <option key={k} value={k}>
                            {disciplineStatus[k]}
                          </option>
                        ))}
                      </select>
                    </div>
                    {tab === "suggestions" ? (
                      <>
                        <p className={s.notice + " " + s.info}>
                          Taklif tasdiqlanmaguncha ball qo‘yilmaydi. Og‘ir
                          mezonda dalil alohida kiritiladi.
                        </p>
                        <div className={s.history}>
                          {suggestions.map((item) => (
                            <div className={s.historyRow} key={item.sourceKey}>
                              <span className={s.pointIcon} data-kind={kind}>
                                {sign}
                                {item.points}
                              </span>
                              <div>
                                <strong>
                                  {meta.pupils.find(
                                    (p) => p.id === item.studentId,
                                  )?.name || "O‘quvchi"}
                                </strong>
                                <p>
                                  {item.criterionName} · {item.date}
                                </p>
                                <small>{item.note}</small>
                              </div>
                              {[true, false].map((accept) => (
                                <button
                                  key={String(accept)}
                                  className={accept ? s.success : ""}
                                  onClick={() =>
                                    ask(
                                      accept
                                        ? "Taklifni tasdiqlash"
                                        : "Taklifni rad etish",
                                      item.criterionName,
                                      async (reason) => {
                                        await post("suggestions", {
                                          sourceKey: item.sourceKey,
                                          accept,
                                          requestKey: crypto.randomUUID(),
                                          termId,
                                          reason,
                                        });
                                      },
                                    )
                                  }
                                >
                                  {accept ? "Tasdiqlash" : "Rad etish"}
                                </button>
                              ))}
                            </div>
                          ))}
                        </div>
                        {!suggestions.length && (
                          <p className={s.empty}>Yangi taklif yo‘q.</p>
                        )}
                      </>
                    ) : !data ? (
                      <p className={s.empty}>Yuklanmoqda…</p>
                    ) : tab === "awards" ? (
                      <Awards
                        data={data}
                        meta={meta}
                        taskAction={taskAction}
                        taskMany={(tasks, status) =>
                          ask(
                            "Ommaviy taqdirlash",
                            tasks.length +
                              " ta o‘quvchi · " +
                              disciplineStatus[status],
                            async (reason) => {
                              await post("tasks/bulk", {
                                items: tasks.map((t) => ({
                                  id: t.id,
                                  version: t.version,
                                })),
                                status,
                                reason,
                              });
                            },
                          )
                        }
                      />
                    ) : tab === "classes" ? (
                      <>
                        <div className={s.tableWrap}>
                          <table className={s.table}>
                            <thead>
                              <tr>
                                <th>Sinf</th>
                                <th>O‘quvchi</th>
                                <th>Rag‘bat jami</th>
                                <th>Jarima jami</th>
                              </tr>
                            </thead>
                            <tbody>
                              {[
                                ...new Set(data.balances.map((p) => p.classId)),
                              ].map((id) => {
                                const pupils = data.balances.filter(
                                  (p) => p.classId === id,
                                );
                                return (
                                  <tr key={id}>
                                    <td>{pupils[0].classCode}</td>
                                    <td>{pupils.length}</td>
                                    <td className={s.green}>
                                      +
                                      {pupils.reduce((n, p) => n + p.reward, 0)}
                                    </td>
                                    <td className={s.red}>
                                      −
                                      {pupils.reduce(
                                        (n, p) => n + p.penalty,
                                        0,
                                      )}
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                        <h3>Choralar · vazifalar</h3>
                        {data.tasks
                          .filter((t) => t.kind === "ACTION")
                          .map((t) => (
                            <div className={s.step} key={t.id}>
                              <span className={s.threshold}>
                                {t.threshold}+
                              </span>
                              <div>
                                <b>
                                  {data.balances.find(
                                    (p) => p.id === t.studentId,
                                  )?.name ||
                                    meta.pupils.find(
                                      (p) => p.id === t.studentId,
                                    )?.name ||
                                    "O‘quvchi"}
                                </b>
                                <p>{t.title}</p>
                                <Badge tone={tone(t.status)}>
                                  {disciplineStatus[t.status]}
                                </Badge>
                              </div>
                              {t.status === "OPEN" && (
                                <button onClick={() => taskAction(t, "DONE")}>
                                  Bajarildi
                                </button>
                              )}
                            </div>
                          ))}
                      </>
                    ) : tab === "students" ? (
                      <div className={s.tableWrap}>
                        <table className={s.table}>
                          <thead>
                            <tr>
                              <th>O‘quvchi</th>
                              <th>Sinf</th>
                              <th>Rag‘bat</th>
                              <th>Jarima</th>
                              <th>Balans</th>
                              <th>Amal</th>
                            </tr>
                          </thead>
                          <tbody>
                            {data.balances.map((p) => (
                              <tr key={p.id}>
                                <td>
                                  <b>{p.name}</b>
                                  <br />
                                  <small>{p.studentNo}</small>
                                </td>
                                <td>{p.classCode}</td>
                                <td className={s.green}>+{p.reward}</td>
                                <td className={s.red}>−{p.penalty}</td>
                                <td>
                                  <b>
                                    {p.net > 0 ? "+" : ""}
                                    {p.net}
                                  </b>
                                </td>
                                <td>
                                  <button
                                    onClick={() => {
                                      setStudentId(p.id);
                                      setTab("records");
                                      setPage(1);
                                    }}
                                  >
                                    Tarix →
                                  </button>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    ) : (
                      <>
                        <div className={s.tableWrap}>
                          <table className={s.table}>
                            <thead>
                              <tr>
                                <th>Kod</th>
                                <th>Sana</th>
                                <th>O‘quvchi</th>
                                <th>Mezon</th>
                                <th>Ball</th>
                                <th>Kim berdi</th>
                                <th>Holat</th>
                                <th>Dars</th>
                                <th>Amal</th>
                              </tr>
                            </thead>
                            <tbody>
                              {data.items.map((row) => (
                                <tr
                                  key={row.id}
                                  className={row.voidedAt ? s.struck : ""}
                                >
                                  <td className={s.code}>{row.code}</td>
                                  <td>{row.eventDate?.slice(0, 10)}</td>
                                  <td>
                                    <strong>{row.studentName}</strong>{" "}
                                    <Badge>{row.classCode}</Badge>
                                    <small>
                                      <br />
                                      {row.studentNo}
                                    </small>
                                  </td>
                                  <td>
                                    <strong>{row.criterionName}</strong>
                                    <p className={s.muted}>{row.note}</p>
                                    {row.voidReason && (
                                      <small>Sabab: {row.voidReason}</small>
                                    )}
                                    {row.appeal && (
                                      <p className={s.red}>
                                        E’tiroz: {row.appeal.body}
                                    {row.appeal.documentId&&<button className={s.textButton} onClick={()=>void disciplineDownload('/discipline/records/'+row.id+'/appeal/document','etiroz-hujjati').catch(e=>setError(e.message))}>Hujjatni ko‘rish</button>}
                                      </p>
                                    )}
                                  </td>
                                  <td
                                    className={
                                      s.score +
                                      " " +
                                      (row.kind === "REWARD" ? s.green : s.red)
                                    }
                                  >
                                    {row.kind === "REWARD" ? "+" : "−"}
                                    {row.points}
                                  </td>
                                  <td>{row.teacherName}</td>
                                  <td>
                                    <Badge tone={tone(row.status)}>
                                      {disciplineStatus[row.status]}
                                    </Badge>
                                  </td>
                                  <td>
                                    <small>
                                      {row.lesson
                                        ? row.lesson.subjectName +
                                          " · " +
                                          row.lesson.ordinal +
                                          "-dars"
                                        : "Darsdan tashqari"}
                                    </small>
                                  </td>
                                  <td>
                                    {!row.voidedAt &&
                                      (row.canEdit ||
                                        row.hasEvidence ||
                                        row.canManage) && (
                                        <button
                                          className={s.icon}
                                          aria-label={
                                            row.code + " yozuvini ochish"
                                          }
                                          onClick={() => {
                                            setTarget(row);
                                            setChangeAction(
                                              row.status === "PENDING" &&
                                                row.canManage
                                                ? "APPROVE"
                                                : row.status === "REVIEW"
                                                  ? "KEEP"
                                                  : row.canManage
                                                    ? "VOID"
                                                    : "EDIT",
                                            );
                                            setChangePoints(row.points);
                                            setChangeNote(row.note);
                                          }}
                                        >
                                          <Pencil size={13} />
                                        </button>
                                      )}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                        {!data.items.length && (
                          <p className={s.empty}>
                            Tanlovga mos yozuv topilmadi.
                          </p>
                        )}
                        <Pager data={data} page={page} setPage={setPage} />
                        {studentId && (
                          <button onClick={() => setStudentId("")}>
                            Barcha o‘quvchilar
                          </button>
                        )}
                      </>
                    )}
                  </section>
                </>
              )}
            </>
          )}
          {editor && (
            <DisciplineCriterionEditor
              kind={kind}
              record={editor === "new" ? null : editor}
              meta={meta}
              close={() => setEditor(null)}
              saved={() => {
                setEditor(null);
                refresh();
              }}
            />
          )}
          {give && (
            <DisciplineGiveDialog
              kind={kind}
              meta={meta}
              initialClass={classId}
              initialStudent={studentId}
              close={() => setGive(false)}
              saved={() => {
                setGive(false);
                refresh();
                setMessage("Ball yozuvi saqlandi.");
              }}
            />
          )}
          {configOpen && (
            <DisciplineConfigDialog
              meta={meta}
              close={() => setConfigOpen(false)}
              saved={() => {
                setConfigOpen(false);
                refresh();
              }}
            />
          )}
          {importOpen && (
            <DisciplineImportPanel
              kind={kind}
              mode={criteriaView ? "CRITERIA" : "RECORDS"}
              close={() => setImportOpen(false)}
              saved={(result) => {
                setImportOpen(false);
                refresh();
                setMessage(
                  `${result.imported} ta qator import qilindi, ${result.skipped} ta qator o‘tkazib yuborildi.`,
                );
              }}
            />
          )}
          {target && !target.canManage && !target.canEdit && (
            <DisciplineDialog
              title={target.criterionName}
              subtitle={target.studentName}
              close={() => setTarget(null)}
              small
            >
              <p>{target.note}</p>
              <button
                type="button"
                onClick={() =>
                  disciplineDownload(
                    "/discipline/records/" + target.id + "/evidence",
                    "dalil",
                  ).catch((e) => setError(e.message))
                }
              >
                Dalilni yuklab olish
              </button>
            </DisciplineDialog>
          )}
          {target && (target.canManage || target.canEdit) && (
            <DisciplineReasonDialog
              title={target.code + " · " + target.criterionName}
              description={
                target.studentName +
                " · " +
                target.classCode +
                " · " +
                disciplineStatus[target.status]
              }
              close={() => setTarget(null)}
              act={async (reason) => {
                await post("records/" + target.id + "/change", {
                  version: target.version,
                  action: changeAction,
                  reason,
                  ...(["EDIT", "CHANGE"].includes(changeAction)
                    ? { points: changePoints, note: changeNote }
                    : {}),
                });
                refresh();
              }}
              extra={
                <>
                  {target.hasEvidence && (
                    <button
                      type="button"
                      onClick={() =>
                        disciplineDownload(
                          "/discipline/records/" + target.id + "/evidence",
                          "dalil",
                        ).catch((e) => setError(e.message))
                      }
                    >
                      Dalilni yuklab olish
                    </button>
                  )}
                  <label>
                    Amal
                    <select
                      value={changeAction}
                      onChange={(e) => setChangeAction(e.target.value)}
                    >
                      {(target.canManage
                        ? target.status === "PENDING"
                          ? [
                              ["APPROVE", "Tasdiqlash"],
                              ["EDIT", "Tahrirlash"],
                              ["VOID", "Bekor qilish"],
                            ]
                          : target.status === "REVIEW"
                            ? [
                                ["KEEP", "Qoldirish"],
                                ["CHANGE", "Ballni o‘zgartirish"],
                                ["CANCEL", "Bekor qilish"],
                              ]
                            : [
                                ["EDIT", "Tahrirlash"],
                                ["VOID", "Bekor qilish"],
                              ]
                        : [
                            ["EDIT", "Tahrirlash"],
                            ["VOID", "Bekor qilish"],
                          ]
                      ).map(([k, v]) => (
                        <option key={k} value={k}>
                          {v}
                        </option>
                      ))}
                    </select>
                  </label>
                  {["EDIT", "CHANGE"].includes(changeAction) && (
                    <>
                      <label>
                        Ball
                        <input
                          type="number"
                          min={1}
                          max={1000}
                          value={changePoints}
                          onChange={(e) =>
                            setChangePoints(Number(e.target.value))
                          }
                        />
                      </label>
                      <label>
                        Izoh
                        <textarea
                          value={changeNote}
                          onChange={(e) => setChangeNote(e.target.value)}
                          maxLength={1000}
                        />
                      </label>
                    </>
                  )}
                </>
              }
            />
          )}
          {appeal && (
            <DisciplineReasonDialog
              title="E’tiroz bildirish"
              description={
                appeal.criterionName +
                " · muddat: " +
                (appeal.appealUntil
                  ? new Intl.DateTimeFormat("uz-UZ", {
                      timeZone: "Asia/Tashkent",
                      dateStyle: "short",
                      timeStyle: "short",
                    }).format(new Date(appeal.appealUntil))
                  : "—") +
                ". Zavuch ko‘rib chiqadi."
              }
              close={() => setAppeal(null)}
              act={async (reason) => {
                await post("records/" + appeal.id + "/appeal", {
                  version: appeal.version,
                  reason,
                });
                refresh();
              }}
            />
          )}
          {reasonAction && (
            <DisciplineReasonDialog
              {...reasonAction}
              close={() => setReasonAction(null)}
            />
          )}
        </>
      )}
    </div>
  );
}
function Pager({
  data,
  page,
  setPage,
}: {
  data: DisciplinePage;
  page: number;
  setPage: (n: number) => void;
}) {
  return (
    <div className={s.footer}>
      <span>
        {data.total ? Math.min((page - 1) * 25 + 1, data.total) : 0}–
        {Math.min(page * 25, data.total)} / {data.total} yozuv · yozuv
        o‘chirilmaydi, sabab bilan bekor qilinadi.
      </span>
      <div className={s.actions}>
        <button disabled={page <= 1} onClick={() => setPage(page - 1)}>
          ‹ Oldingi
        </button>
        <button disabled={page >= data.pages} onClick={() => setPage(page + 1)}>
          Keyingi ›
        </button>
      </div>
    </div>
  );
}
function Awards({
  data,
  meta,
  taskAction,
  taskMany,
}: {
  data: DisciplinePage;
  meta: DisciplineMeta;
  taskAction: (t: DisciplineTask, status: string) => void;
  taskMany: (tasks: DisciplineTask[], status: string) => void;
}) {
  const [checked, setChecked] = useState<string[]>([]);
  const chosen = data.tasks.filter((t) => checked.includes(t.id));
  return (
    <div className={s.withSide}>
      <div>
        <h2>Chorak oxiridagi taqdirlash ro‘yxati</h2>
        {chosen.length > 0 && (
          <div className={s.bulk}>
            <b>{chosen.length} ta tanlandi</b>
            <div className={s.actions}>
              <button
                disabled={chosen.some((t) => t.status !== "OPEN")}
                onClick={() => taskMany(chosen, "PROPOSED")}
              >
                Tasdiqqa yuborish
              </button>
              {meta.access.director && (
                <button
                  disabled={chosen.some((t) => t.status !== "PROPOSED")}
                  onClick={() => taskMany(chosen, "APPROVED")}
                >
                  Tasdiqlash
                </button>
              )}
            </div>
          </div>
        )}
        <div className={s.tableWrap}>
          <table className={s.table}>
            <thead>
              <tr>
                <th>O‘quvchi</th>
                <th>Sinf</th>
                <th>Rag‘bat</th>
                <th>Jarima</th>
                <th>Daraja</th>
                <th>Taqdir</th>
                <th>Holat</th>
                <th>Amal</th>
              </tr>
            </thead>
            <tbody>
              {data.balances
                .filter((p) =>
                  data.tasks.some(
                    (t) =>
                      t.studentId === p.id &&
                      t.kind === "AWARD" &&
                      t.status !== "REVOKED",
                  ),
                )
                .map((p) => {
                  const task = data.tasks
                      .filter(
                        (t) =>
                          t.studentId === p.id &&
                          t.kind === "AWARD" &&
                          t.status !== "REVOKED",
                      )
                      .sort((a, b) => b.threshold - a.threshold)[0],
                    step = data.config.awards.find(
                      (x) => task.key === "AWARD:" + x.key,
                    );
                  return (
                    <tr key={p.id}>
                      <td>
                        <label className={s.check}>
                          <input
                            type="checkbox"
                            aria-label={p.name + "ni taqdirlashga tanlash"}
                            checked={checked.includes(task.id)}
                            onChange={(e) =>
                              setChecked((v) =>
                                e.target.checked
                                  ? [...v, task.id]
                                  : v.filter((id) => id !== task.id),
                              )
                            }
                          />
                          <b>{p.name}</b>
                        </label>
                      </td>
                      <td>{p.classCode}</td>
                      <td className={s.green}>+{p.reward}</td>
                      <td className={s.red}>−{p.penalty}</td>
                      <td>
                        <Badge tone="amber">{step?.name}</Badge>
                      </td>
                      <td>{step?.reward}</td>
                      <td>
                        <Badge tone={tone(task.status)}>
                          {disciplineStatus[task.status]}
                        </Badge>
                      </td>
                      <td>
                        {task.status === "OPEN" ? (
                          <button
                            className={s.success}
                            onClick={() => taskAction(task, "PROPOSED")}
                          >
                            Tasdiqqa yuborish
                          </button>
                        ) : task.status === "PROPOSED" &&
                          meta.access.director ? (
                          <button
                            className={s.primary}
                            onClick={() => taskAction(task, "APPROVED")}
                          >
                            Tasdiqlash
                          </button>
                        ) : task.status === "APPROVED" && meta.access.manage ? (
                          <button onClick={() => taskAction(task, "GIVEN")}>
                            Berildi
                          </button>
                        ) : null}
                      </td>
                    </tr>
                  );
                })}
            </tbody>
          </table>
        </div>
        <p className={s.caption}>
          Ball teng bo‘lsa, jarima kam o‘quvchi yuqorida turadi. Sertifikat
          faqat direktor tasdig‘idan keyin beriladi.
        </p>
      </div>
      <aside className={s.catalog}>
        <section className={s.card}>
          <h3>Oy o‘quvchisi</h3>
          <small>Eng yaxshi balans</small>
          {data.monthWinners.map((p) => {
            return (
              <div className={s.step} key={p.id}>
                <Badge>{p.classCode}</Badge>
                <div>{p.name}</div>
                <b className={s.green}>
                  {p.net > 0 ? "+" : ""}
                  {p.net}
                </b>
              </div>
            );
          })}
        </section>
        <section className={s.card}>
          <h3>Keyingi darajagacha</h3>
          {data.balances.slice(0, 3).map((p) => {
            const next = data.config.awards.find((t) => t.threshold > p.reward);
            return next ? (
              <div key={p.id}>
                <small>
                  {p.name} · {p.reward}/{next.threshold}
                </small>
                <div className={s.progress}>
                  <span
                    style={{ width: (p.reward / next.threshold) * 100 + "%" }}
                  />
                </div>
              </div>
            ) : null;
          })}
        </section>
      </aside>
    </div>
  );
}
