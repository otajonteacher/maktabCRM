"use client";
import { useEffect, useState } from "react";
import { LockKeyhole } from "lucide-react";
import { api } from "@/lib/api";
import {
  DisciplineMeta,
  DisciplinePage,
  DisciplineRecord,
  disciplineStatus,
  giverNames,
  disciplineDownload,
} from "@/lib/discipline";
import { teacherDate, teacherPost } from "@/lib/teacher";
import { TeacherHeading, TeacherStats } from "./teacher-parts";
import {
  DisciplineGiveDialog,
  DisciplineReasonDialog,
} from "./discipline-dialogs";
import { Dialog } from "./student-controls";
import s from "./teacher.module.css";
import p from "./teacher-pages.module.css";
import d from "./discipline.module.css";
export function TeacherPoints({ view = "" }: { view?: string }) {
  const [meta, setMeta] = useState<DisciplineMeta | null>(null),
    [data, setData] = useState<DisciplinePage | null>(null),
    [tab, setTab] = useState(
      view.endsWith("criteria") ? "criteria" : "records",
    ),
    [termId, setTermId] = useState(""),
    [classId, setClassId] = useState(""),
    [kind, setKind] = useState(
      view.endsWith("criteria")
        ? view.startsWith("reward")
          ? "REWARD"
          : "PENALTY"
        : "ALL",
    ),
    [query, setQuery] = useState(""),
    [page, setPage] = useState(1),
    [revision, refresh] = useState(0),
    [give, setGive] = useState(""),
    [detail, setDetail] = useState<DisciplineRecord | null>(null),
    [cancel, setCancel] = useState<DisciplineRecord | null>(null),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  useEffect(() => {
    const c = new AbortController();
    api<DisciplineMeta>(
      "/discipline/meta" + (termId ? "?termId=" + termId : ""),
      { signal: c.signal },
    )
      .then((d) => {
        if (c.signal.aborted) return;
        setMeta(d);
        if (!termId) setTermId(d.termId);
      })
      .catch((e) => {
        if (!c.signal.aborted) setError(e.message);
      });
    return () => c.abort();
  }, [termId, revision]);
  const params = new URLSearchParams({
    kind,
    own: "true",
    page: String(page),
    ...(termId ? { termId } : {}),
    ...(classId ? { classId } : {}),
    ...(query ? { q: query } : {}),
  }).toString();
  useEffect(() => {
    if (!termId) return;
    const c = new AbortController();
    setData(null);
    setError("");
    const timer = setTimeout(() => {
      api<DisciplinePage>("/discipline/records?" + params, { signal: c.signal })
        .then((d) => {
          if (!c.signal.aborted) setData(d);
        })
        .catch((e) => {
          if (!c.signal.aborted) setError(e.message);
        });
    }, 180);
    return () => {
      clearTimeout(timer);
      c.abort();
    };
  }, [params, termId, revision]);
  const criteria =
    meta?.criteria.filter(
      (c) => c.active && (kind === "ALL" || c.kind === kind),
    ) ?? [];
  function done() {
    setGive("");
    refresh((n) => n + 1);
    setNotice(
      "Yozuv saqlandi. Natija va tasdiqlash holati ro‘yxatda ko‘rinadi.",
    );
  }
  return (
    <div className={p.page}>
      <TeacherHeading
        title="Jarima va rag‘bat ballari"
        description="Siz qo‘ygan yozuvlar · faqat ruxsat etilgan mezonlar bilan"
        actions={
          <>
            <button
              className={p.button}
              disabled={!meta}
              onClick={() =>
                disciplineDownload(
                  "/discipline/export/" +
                    (tab === "criteria" ? "criteria" : "records") +
                    "?" +
                    params +
                    "&format=XLSX",
                  "intizom.xlsx",
                ).catch((e) => setError(e.message))
              }
            >
              ↓ Excel
            </button>
            {tab === "records" && meta?.access.canGive && (
              <>
                <button
                  className={p.button}
                  style={{
                    background: "#156541",
                    color: "white",
                    borderColor: "transparent",
                  }}
                  onClick={() => setGive("REWARD")}
                >
                  + Rag‘bat
                </button>
                <button
                  className={p.button}
                  style={{
                    background: "#c6382f",
                    color: "white",
                    borderColor: "transparent",
                  }}
                  onClick={() => setGive("PENALTY")}
                >
                  − Jarima
                </button>
              </>
            )}
          </>
        }
      />
      <nav className={p.tabs} aria-label="Intizom tablari">
        {[
          ["records", "Mening yozuvlarim"],
          ["criteria", "Mezonlar"],
        ].map(([id, label]) => (
          <button
            key={id}
            aria-current={tab === id ? "page" : undefined}
            onClick={() => {
              setTab(id);
              setPage(1);
              setQuery("");
            }}
          >
            {label}
          </button>
        ))}
      </nav>
      {error && (
        <p className={p.error} role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p className={p.notice} role="status">
          {notice}
        </p>
      )}
      {tab === "records" && (
        <TeacherStats
          items={[
            {
              label: "Shu chorakdagi yozuvlarim",
              value: data?.summary.records ?? "—",
            },
            {
              label: "Rag‘bat",
              value: data?.summary.reward ?? "—",
              note: "ball",
              tone: "green",
            },
            {
              label: "Jarima",
              value: data?.summary.penalty ?? "—",
              note: "ball",
              tone: "red",
            },
            {
              label: "Tasdiq kutilmoqda",
              value: data?.summary.pending ?? "—",
              tone: "amber",
            },
          ]}
        />
      )}
      <div className={p.filters}>
        {tab === "records" && (
          <>
            <select
              aria-label="Intizom choragi"
              value={termId}
              onChange={(e) => {
                setTermId(e.target.value);
                setPage(1);
              }}
            >
              {meta?.terms.map((t) => (
                <option value={t.id} key={t.id}>
                  {t.name} · {t.yearName}
                </option>
              ))}
            </select>
            <select
              aria-label="Intizom sinfi"
              value={classId}
              onChange={(e) => {
                setClassId(e.target.value);
                setPage(1);
              }}
            >
              <option value="">Sinf: hammasi</option>
              {meta?.classes.map((c) => (
                <option value={c.id} key={c.id}>
                  {c.code}
                </option>
              ))}
            </select>
          </>
        )}
        <select
          aria-label="Ball turi"
          value={kind}
          onChange={(e) => {
            setKind(e.target.value);
            setPage(1);
          }}
        >
          <option value="ALL">Turi: hammasi</option>
          <option value="REWARD">Rag‘bat</option>
          <option value="PENALTY">Jarima</option>
        </select>
        <input
          aria-label="Intizom qidirish"
          value={query}
          maxLength={100}
          onChange={(e) => {
            setQuery(e.target.value);
            setPage(1);
          }}
          placeholder={
            tab === "records" ? "O‘quvchi yoki mezon…" : "Mezon nomi yoki kodi…"
          }
        />
      </div>
      <section className={p.card}>
        <h2>
          {tab === "criteria"
            ? "Mezonlar katalogi · faqat ko‘rish"
            : "Mening yozuvlarim"}
        </h2>
        <div className={p.tableWrap}>
          <table className={p.table}>
            <thead>
              <tr>
                {(tab === "criteria"
                  ? ["Mezon", "Ball", "Turi", "Kim beradi"]
                  : [
                      "Kod",
                      "Sana",
                      "O‘quvchi",
                      "Sinf",
                      "Mezon",
                      "Ball",
                      "Holat",
                      "Amal",
                    ]
                ).map((x) => (
                  <th key={x}>{x}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {tab === "criteria"
                ? criteria
                    .filter(
                      (c) =>
                        !query ||
                        (c.name + " " + c.code)
                          .toLocaleLowerCase()
                          .includes(query.toLocaleLowerCase()),
                    )
                    .map((c) => {
                      const allowed =
                        !!meta?.access.canGive &&
                        c.rules.severity !== "HEAVY" &&
                        ((c.rules.severity === "LIGHT" &&
                          c.rules.givers.includes("TEACHER")) ||
                          (!!meta.access.homerooms?.length &&
                            c.rules.givers.includes("HOMEROOM")));
                      return (
                        <tr key={c.id}>
                          <td>
                            {c.name}
                            <small>{c.code}</small>
                          </td>
                          <td className={c.kind === "REWARD" ? p.green : p.red}>
                            {c.kind === "REWARD" ? "+" : "−"}
                            {c.points}
                          </td>
                          <td>
                            <span
                              className={p.badge}
                              data-tone={c.kind === "REWARD" ? "green" : "red"}
                            >
                              {c.kind === "REWARD" ? "Rag‘bat" : "Jarima"}
                            </span>
                          </td>
                          <td>
                            <span
                              className={p.badge}
                              data-tone={allowed ? "green" : undefined}
                            >
                              {allowed ? (
                                "Siz bera olasiz · sinfga qarab"
                              ) : (
                                <>
                                  <LockKeyhole size={10} /> Vakolatli zavuch
                                  yoki direktor
                                </>
                              )}
                            </span>
                          </td>
                        </tr>
                      );
                    })
                : data?.items.map((x) => (
                    <tr key={x.id}>
                      <td>{x.code}</td>
                      <td>{teacherDate(x.eventDate || x.createdAt)}</td>
                      <td>{x.studentName}</td>
                      <td>
                        <span className={p.badge}>{x.classCode}</span>
                      </td>
                      <td>{x.criterionName}</td>
                      <td className={x.kind === "REWARD" ? p.green : p.red}>
                        {x.kind === "REWARD" ? "+" : "−"}
                        {x.points}
                      </td>
                      <td>
                        <span
                          className={p.badge}
                          data-tone={
                            x.status === "APPROVED"
                              ? "green"
                              : x.status === "PENDING"
                                ? "amber"
                                : undefined
                          }
                        >
                          {disciplineStatus[x.status] || x.status}
                        </span>
                      </td>
                      <td>
                        <button
                          className={p.button}
                          onClick={() => setDetail(x)}
                        >
                          Ko‘rish
                        </button>
                      </td>
                    </tr>
                  ))}
            </tbody>
          </table>
        </div>
        {tab === "records" && !data && !error && (
          <p className={p.empty}>Yozuvlar yuklanmoqda…</p>
        )}
        {tab === "records" && data && !data.items.length && (
          <p className={p.empty}>Tanlov bo‘yicha yozuv yo‘q.</p>
        )}
        <p className={p.readonly}>
          {tab === "criteria"
            ? "Mezonni siz o‘zgartira olmaysiz. Aniq ruxsat, sinf, mezon og‘irligi va fan darsi ball qo‘yishda qayta tekshiriladi."
            : "Yozuv o‘chirilmaydi. O‘zingizning tasdiqlanmagan yozuvingizni sabab bilan bekor qilishingiz mumkin."}
        </p>
      </section>
      {tab === "records" && data && (
        <div className={p.filters}>
          <button
            className={p.button}
            disabled={page === 1}
            onClick={() => setPage((n) => n - 1)}
          >
            Oldingi
          </button>
          <span>
            {page}-sahifa · {data.total} ta yozuv
          </span>
          <button
            className={p.button}
            disabled={page >= data.pages}
            onClick={() => setPage((n) => n + 1)}
          >
            Keyingi
          </button>
        </div>
      )}
      {give && meta && (
        <div className={d.root}>
          <DisciplineGiveDialog
            compact
            kind={give}
            meta={meta}
            close={() => setGive("")}
            saved={done}
          />
        </div>
      )}
      {detail && (
        <Dialog
          title={detail.code + " · " + detail.studentName}
          onClose={() => setDetail(null)}
          className={s.dialog + " " + p.detail}
        >
          <div className={p.kv}>
            <span>Mezon</span>
            <strong>{detail.criterionName}</strong>
          </div>
          <div className={p.kv}>
            <span>Ball</span>
            <strong>
              {detail.kind === "REWARD" ? "+" : "−"}
              {detail.points}
            </strong>
          </div>
          <div className={p.kv}>
            <span>Holat</span>
            <span>{disciplineStatus[detail.status] || detail.status}</span>
          </div>
          <p>{detail.note || "Izoh yo‘q."}</p>
          <footer className={p.footer}>
            {detail.canEdit && detail.status === "PENDING" && (
              <button
                className={p.button}
                onClick={() => {
                  setCancel(detail);
                  setDetail(null);
                }}
              >
                Yozuvni bekor qilish
              </button>
            )}
            <button className={p.button} onClick={() => setDetail(null)}>
              Yopish
            </button>
          </footer>
        </Dialog>
      )}
      {cancel && (
        <div className={d.root}>
          <DisciplineReasonDialog
            title="Yozuvni bekor qilish"
            description={cancel.code + " · " + cancel.criterionName}
            close={() => setCancel(null)}
            act={async (reason) => {
              await api(
                "/discipline/records/" + cancel.id + "/change",
                teacherPost({
                  version: cancel.version,
                  action: "VOID",
                  reason,
                }),
              );
              refresh((n) => n + 1);
              setNotice("Yozuv sabab bilan bekor qilindi.");
            }}
          />
        </div>
      )}
    </div>
  );
}
