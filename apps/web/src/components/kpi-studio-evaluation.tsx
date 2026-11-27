"use client";
import { FormEvent, useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import { post, errorMessage, shortDate, dateTime } from "@/lib/staff-hub";
import {
  kpi,
  KpiMeta,
  KpiCycle,
  KpiOverview,
  KpiComputed,
  KpiMeasure,
  kpiEligibilityNames,
  kpiFormat,
  kpiTypeNames,
} from "@/lib/kpi-studio";
import {
  KpiAction,
  KpiCycleSelect,
  KpiDialog,
  KpiPager,
  KpiStages,
  KpiStats,
} from "./kpi-studio-common";
import { KpiQuickEntry } from "./kpi-studio-matrix";
import s from "./staff-hub.module.css";
import c from "./kpi-studio.module.css";
const addDays = (d: string, n: number) =>
  new Date(new Date(d.slice(0, 10) + "T00:00:00Z").getTime() + n * 86400000)
    .toISOString()
    .slice(0, 10);
export function KpiEvaluationStudio({ meta }: { meta: KpiMeta }) {
  const [cycles, setCycles] = useState<KpiCycle[]>([]),
    [cycleId, setCycleId] = useState(""),
    [overview, setOverview] = useState<KpiOverview | null>(null),
    [quick, setQuick] = useState(false),
    [quickStaff, setQuickStaff] = useState(""),
    [revision, setRevision] = useState(0),
    [create, setCreate] = useState(false),
    [assign, setAssign] = useState(false),
    [review, setReview] = useState(false),
    [action, setAction] = useState<{
      title: string;
      description: string;
      act: (reason: string) => Promise<unknown>;
    } | null>(null),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [allTasks, setAllTasks] = useState(false);
  const refresh = () => setRevision((v) => v + 1);
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("cycleId")) setCycleId(params.get("cycleId")!);
    if (params.get("staffId")) setQuickStaff(params.get("staffId")!);
  }, []);
  useEffect(() => {
    const ac = new AbortController();
    api<{ items: KpiCycle[] }>(kpi + "/cycles", { signal: ac.signal })
      .then((d) => {
        if (ac.signal.aborted) return;
        setCycles(d.items);
        setCycleId((id) =>
          d.items.some((c) => c.id === id) ? id : d.items[0]?.id || "",
        );
      })
      .catch((e) => {
        if (!ac.signal.aborted) setError(errorMessage(e));
      });
    return () => ac.abort();
  }, [revision]);
  useEffect(() => {
    if (!cycleId) {
      setOverview(null);
      return;
    }
    const ac = new AbortController();
    setError("");
    const load = () =>
      api<KpiOverview>(kpi + "/cycles/" + cycleId, {
        signal: ac.signal,
        headers: { "x-background-refresh": "1" },
      })
        .then((d) => {
          if (!ac.signal.aborted) setOverview(d);
        })
        .catch((e) => {
          if (!ac.signal.aborted) setError(errorMessage(e));
        });
    void load();
    const timer = setInterval(() => {
      if (!document.hidden) void load();
    }, 10000);
    return () => {
      ac.abort();
      clearInterval(timer);
    };
  }, [cycleId, revision]);
  const x = overview,
    reviewer = !!x?.access.review,
    stage = x?.cycle.stage,
    next =
      stage === "PLANNED"
        ? "COLLECTING"
        : stage === "COLLECTING"
          ? "MANUAL"
          : stage === "MANUAL"
            ? "REVIEW"
            : stage === "REVIEW"
              ? "CLOSED"
              : "",
    nextLabel =
      next === "COLLECTING"
        ? "Ma’lumot yig‘ishni boshlash"
        : next === "MANUAL"
          ? "Qo‘lda baholashni ochish"
          : next === "REVIEW"
            ? "Tasdiqlashga yuborish"
            : "Tasdiqlash va yopish";
  function transition(kind: string, label: string) {
    if (!x) return;
    setAction({
      title: label,
      description:
        kind === "CLOSED"
          ? "Yakuniy ballar qulflanadi. Qayta ochish faqat direktor, sabab bilan."
          : kind === "PUBLISH"
            ? "E’lon qilingach xodim faqat o‘z natijasini ko‘radi va 5 kun ichida e’tiroz bildirishi mumkin."
            : kind === "REOPEN"
              ? "Eski natija tarixda qoladi, amaldagi tavsiya bekor qilinadi. Baholash 5 kunga qayta ochiladi."
              : "Sikl keyingi bosqichga o‘tadi. Barcha zarur ma’lumotlar serverda tekshiriladi.",
      act: (reason) =>
        api(
          kpi + "/cycles/" + cycleId + "/stage",
          post({ version: x.cycle.version, action: kind, reason }),
        ),
    });
  }
  if (quick && cycleId)
    return (
      <KpiQuickEntry
        cycleId={cycleId}
        initialStaffId={quickStaff}
        back={() => {
          setQuick(false);
          refresh();
        }}
      />
    );
  return (
    <>
      <header className={s.heading}>
        <div>
          <p className={s.muted}>Xodimlar KPI › Baholash</p>
          <h1>Baholash</h1>
          <p className={s.help}>
            Avtomatik ma’lumot yig‘ish, qo‘lda baholash va tasdiqlash
          </p>
        </div>
        <div className={s.actions}>
          {(meta.access.director || meta.access.prepare) && (
            <button onClick={() => setCreate(true)}>+ Yangi sikl</button>
          )}
          <button
            disabled={!x || !reviewer || stage !== "MANUAL"}
            onClick={() =>
              x &&
              setAction({
                title: "Baholovchilarga eslatma",
                description:
                  "Tugallanmagan vazifalar bo‘yicha platformada shaxsiy eslatma yaratiladi. Bir kunda bitta eslatma.",
                act: (reason) =>
                  api(
                    kpi + "/cycles/" + cycleId + "/remind",
                    post({ version: x.cycle.version, reason }),
                  ),
              })
            }
          >
            Eslatma yuborish
          </button>
          <button
            className={s.primary}
            disabled={!cycleId}
            onClick={() => setQuick(true)}
          >
            Tez kiritish
          </button>
        </div>
      </header>
      <div className={c.toolbar}>
        <KpiCycleSelect
          cycles={cycles}
          value={cycleId}
          onChange={(id) => {
            setCycleId(id);
            setOverview(null);
          }}
        />
        {x && reviewer && (
          <>
            <button
              onClick={() =>
                setAction({
                  title: "Avtomatik ma’lumotlarni yangilash",
                  description:
                    "Davomat, jurnal, baholar va boshqa ulangan manbalar qayta yig‘iladi. Yopilgan natija o‘zgarmaydi.",
                  act: (reason) =>
                    api(
                      kpi + "/cycles/" + cycleId + "/refresh",
                      post({ version: x.cycle.version, reason }),
                    ),
                })
              }
              disabled={stage === "CLOSED"}
            >
              ↻ Ma’lumotlarni yangilash
            </button>
            {(meta.access.director || meta.access.prepare) && (
              <button
                disabled={["REVIEW", "CLOSED"].includes(stage || "")}
                onClick={() => setAssign(true)}
              >
                Baholovchilarni tayinlash
              </button>
            )}
          </>
        )}
        {x &&
          x.cycle.autoRequestedAt > (x.cycle.autoUpdatedAt || "") &&
          stage !== "PLANNED" && (
            <span className={s.tag + " " + s.yellow}>Yangilanmoqda…</span>
          )}
      </div>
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
      {x ? (
        <>
          <section className={s.card + " " + s.stack}>
            <div className={s.between}>
              <div className={c.captionRow}>
                <h2>{x.cycle.title}</h2>
                <span className={s.help}>
                  {shortDate(x.cycle.term.startDate)} –{" "}
                  {shortDate(x.cycle.term.endDate)} · qo‘lda baholash muddati{" "}
                  {shortDate(x.cycle.deadline)}
                </span>
              </div>
              <span
                className={s.tag + " " + (x.daysLeft < 0 ? s.red : s.yellow)}
              >
                {x.daysLeft < 0 ? "Muddat tugagan" : x.daysLeft + " kun qoldi"}
              </span>
            </div>
            {x.cycle.returnReason&&<p className={s.notice}>Direktor qaytardi: {x.cycle.returnReason}</p>}
            <KpiStages stage={x.cycle.stage} />
          </section>
          <KpiStats
            items={[
              {
                label: "Baholanadigan xodimlar",
                value: x.summary.eligible,
                help: x.summary.excluded
                  ? x.summary.excluded + " xodim baholanmaydi"
                  : undefined,
              },
              {
                label: "To‘liq baholangan",
                value: x.summary.complete,
                help:
                  (x.summary.eligible
                    ? Math.round(
                        (x.summary.complete / x.summary.eligible) * 100,
                      )
                    : 0) + "%",
                tone: "green",
              },
              {
                label: "Farqli ballar",
                value: x.summary.conflicts,
                help: "izoh va qaror kerak",
                tone: "yellow",
              },
              {
                label: "Avtomatik mezonlar",
                value: x.summary.updatedAt ? "Yangilangan" : "Kutilmoqda",
                help: x.summary.updatedAt
                  ? dateTime(x.summary.updatedAt)
                  : "Ma’lumot yig‘ilmoqda",
              },
            ]}
          />
          <div className={c.cycleLayout}>
            <div className={s.stack}>
              <section className={s.card + " " + s.stack}>
                <div className={s.between}>
                  <h2>Baholovchilar jarayoni</h2>
                  <small>qo‘lda mezonlar</small>
                </div>
                <div className={s.tableWrap}>
                  <table className={s.table + " " + c.processTable}>
                    <thead>
                      <tr>
                        <th>Baholovchi</th>
                        <th>Mezonlar</th>
                        <th>Jarayon</th>
                        <th>Holat</th>
                        <th>
                          <span className="sr-only">Amal</span>
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {x.progress.map((p) => (
                        <tr key={p.evaluatorId}>
                          <td>
                            <strong>{p.name}</strong>
                          </td>
                          <td>{p.criteria.join(", ")}</td>
                          <td>
                            <div
                              className={c.progressTrack}
                              data-tone={
                                p.complete
                                  ? "green"
                                  : p.total && p.done / p.total < 0.5
                                    ? "red"
                                    : "yellow"
                              }
                            >
                              <span
                                style={{
                                  width:
                                    (p.total ? (p.done / p.total) * 100 : 100) +
                                    "%",
                                }}
                              />
                            </div>
                            <small>
                              {p.done} / {p.total} xodim
                            </small>
                          </td>
                          <td>
                            <span
                              className={
                                s.tag +
                                " " +
                                (p.complete
                                  ? s.green
                                  : p.total && p.done / p.total < 0.5
                                    ? s.red
                                    : s.yellow)
                              }
                            >
                              {p.complete
                                ? "Tugatdi"
                                : p.total && p.done / p.total < 0.5
                                  ? "Orqada"
                                  : "Jarayonda"}
                            </span>
                          </td>
                          <td>
                            <button
                              className={s.textButton}
                              disabled={!reviewer || stage !== "MANUAL"}
                              onClick={() =>
                                setAction({
                                  title: "Eslatma yuborish",
                                  description:
                                    "Tugallanmagan vazifalar bo‘yicha baholovchilarga shaxsiy eslatma beriladi.",
                                  act: (reason) =>
                                    api(
                                      kpi + "/cycles/" + cycleId + "/remind",
                                      post({
                                        version: x.cycle.version,
                                        reason,
                                      }),
                                    ),
                                })
                              }
                            >
                              Eslatma
                            </button>
                          </td>
                        </tr>
                      ))}
                      {!x.progress.length && (
                        <tr>
                          <td colSpan={5} className={s.empty}>
                            Hozircha tayinlangan qo‘lda mezon yo‘q.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </section>
              <section className={s.card + " " + s.stack}>
                <div className={s.between}>
                  <h2>Tasdiqlash</h2>
                  <span className={s.tag}>
                    {stage === "CLOSED"
                      ? "Ballar qulflangan"
                      : x.summary.missing || x.summary.conflicts
                        ? "Baholash tugagach ochiladi"
                        : "Yakunlash mumkin"}
                  </span>
                </div>
                <div className={s.between}>
                  <p className={s.help} style={{ maxWidth: 520 }}>
                    Hamma baholovchi tugatgandan keyin vakolatli rahbar ballarni
                    ko‘rib tasdiqlaydi.{" "}
                    {x.summary.conflicts
                      ? x.summary.conflicts + " xodimda farqli baholar bor. "
                      : ""}
                    Tasdiqlangach ballar qulflanadi, qayta ochish faqat direktor
                    tomonidan, sabab bilan.
                  </p>
                  <div className={s.actions}>
                    {reviewer && (
                      <button onClick={() => setReview(true)}>
                        Ballarni ko‘rib chiqish
                      </button>
                    )}
                    {reviewer && next && (next !== "CLOSED" || meta.access.director) && (
                      <button
                        className={s.primary}
                        disabled={
                          ["REVIEW", "CLOSED"].includes(next) &&
                          (!!x.summary.missing ||
                            !!x.summary.conflicts ||
                            x.summary.eligible !== x.summary.complete)
                        }
                        onClick={() => transition(next, nextLabel)}
                      >
                        {nextLabel}
                      </button>
                    )}
                    {meta.access.director && stage === "CLOSED" && (
                      <>
                        <button
                          className={s.danger}
                          onClick={() =>
                            transition("REOPEN", "Siklni qayta ochish")
                          }
                        >
                          Qayta ochish
                        </button>
                        {!x.cycle.publishedAt && (
                          <button
                            className={s.primary}
                            onClick={() =>
                              transition("PUBLISH", "Natijalarni e’lon qilish")
                            }
                          >
                            E’lon qilish
                          </button>
                        )}
                      </>
                    )}
                  </div>
                </div>
                {stage === "CLOSED" && (
                  <a href={"/dashboard/kpi/results?cycleId=" + cycleId}>
                    Natijalar va mukofot tavsiyasi →
                  </a>
                )}
              </section>
              {reviewer &&
                x.people.some((p) => p.eligibility.state !== "ELIGIBLE") && (
                  <section className={s.card + " " + s.stack}>
                    <h2>Maxsus holatlar</h2>
                    {x.people
                      .filter((p) => p.eligibility.state !== "ELIGIBLE")
                      .map((p) => (
                        <div className={s.between} key={p.id}>
                          <strong>{p.name}</strong>
                          <small>
                            {kpiEligibilityNames[p.eligibility.state]} ·{" "}
                            {p.eligibility.reason}
                          </small>
                        </div>
                      ))}
                  </section>
                )}
            </div>
            <aside className={s.card + " " + s.stack}>
              <div className={s.between}>
                <h2>Mening baholashlarim</h2>
                <span className={s.tag + " " + s.yellow}>
                  {x.tasks.length} ta qoldi
                </span>
              </div>
              <p className={s.help}>
                {meta.evaluators.find((e) => e.id === meta.access.userId)
                  ?.name || "Baholovchi"}{" "}
                · faqat tayinlangan mezonlar
              </p>
              {x.tasks.slice(0, allTasks ? 100 : 5).map((p) => (
                <div className={c.task} key={p.id}>
                  <div>
                    <strong>{p.name}</strong>
                    <small>{p.remaining} mezon</small>
                  </div>
                  <button
                    className={s.primary}
                    onClick={() => {
                      setQuickStaff(p.id);
                      setQuick(true);
                    }}
                  >
                    Baholash
                  </button>
                </div>
              ))}
              {!x.tasks.length && (
                <p className={s.help}>
                  Sizga tegishli tugallanmagan baholash yo‘q.
                </p>
              )}
              {x.tasks.length > 5 && !allTasks && (
                <button
                  className={s.textButton}
                  onClick={() => setAllTasks(true)}
                >
                  Yana {x.tasks.length - 5} ta →
                </button>
              )}
            </aside>
          </div>
        </>
      ) : cycles.length ? (
        <p className={s.empty}>Sikl ma’lumotlari yuklanmoqda…</p>
      ) : (
        <section className={s.card + " " + s.empty}>
          KPI sikli hali yaratilmagan. Avval shablonni tasdiqlang, so‘ng chorak
          uchun sikl oching.
        </section>
      )}
      {create && (
        <KpiCreateCycle
          meta={meta}
          close={() => setCreate(false)}
          done={(id) => {
            setCreate(false);
            setCycleId(id);
            setNotice("Sikl yaratildi. Avtomatik yig‘ish bosqichini boshlang.");
            refresh();
          }}
        />
      )}
      {assign && x && (
        <KpiAssignDialog
          meta={meta}
          overview={x}
          close={() => setAssign(false)}
          done={() => {
            setAssign(false);
            refresh();
          }}
        />
      )}
      {review && x && (
        <KpiReview
          cycleId={cycleId}
          overview={x}
          close={() => {
            setReview(false);
            refresh();
          }}
        />
      )}
      {action && (
        <KpiAction
          {...action}
          close={() => setAction(null)}
          done={() => {
            setAction(null);
            setNotice("Amal bajarildi.");
            refresh();
          }}
        />
      )}
    </>
  );
}
function KpiCreateCycle({
  meta,
  close,
  done,
}: {
  meta: KpiMeta;
  close: () => void;
  done: (id: string) => void;
}) {
  const [termId, setTermId] = useState(
      meta.terms.find(
        (t) => t.startDate <= meta.today && t.endDate >= meta.today,
      )?.id ||
        meta.terms[0]?.id ||
        "",
    ),
    [templateId, setTemplateId] = useState(""),
    [title, setTitle] = useState(""),
    [deadline, setDeadline] = useState(""),
    [approvers, setApprovers] = useState<string[]>([]),
    [reason, setReason] = useState("Choraklik KPI baholashni boshlash"),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    key = useRef(crypto.randomUUID());
  const term = meta.terms.find((t) => t.id === termId),
    templates = meta.templates.filter(
      (t) =>
        t.status === "APPROVED" &&
        (meta.terms.find((p) => p.id === t.effectiveTermId)?.startDate ||
          "9999") <= (term?.startDate || ""),
    );
  useEffect(() => {
    setDeadline(term ? addDays(term.endDate, 5) : "");
    if (!templates.some((t) => t.id === templateId))
      setTemplateId(templates[0]?.id || "");
  }, [termId]);
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const row = await api<{ id: string }>(
        kpi + "/cycles",
        post({
          requestKey: key.current,
          termId,
          templateVersionId: templateId,
          title: title || term?.name + " · KPI",
          deadline,
          approverIds: approvers,
          reason,
        }),
      );
      done(row.id);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <KpiDialog title="KPI baholash sikli" close={close} busy={busy}>
      <form className={s.stack} onSubmit={submit}>
        <fieldset disabled={busy}>
          <div className={s.formGrid}>
            <label>
              Davr
              <select
                required
                value={termId}
                onChange={(e) => setTermId(e.target.value)}
              >
                {meta.terms.map((t) => (
                  <option value={t.id} key={t.id}>
                    {meta.years.find((y) => y.id === t.academicYearId)?.name} ·{" "}
                    {t.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Tasdiqlangan shablon
              <select
                required
                value={templateId}
                onChange={(e) => setTemplateId(e.target.value)}
              >
                <option value="">Tanlang</option>
                {templates.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.spec.name} · {t.revision}-versiya
                  </option>
                ))}
              </select>
            </label>
            <label>
              Sikl nomi
              <input
                maxLength={160}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={term?.name + " · KPI"}
              />
            </label>
            <label>
              Qo‘lda baholash muddati
              <input
                type="date"
                required
                min={term?.endDate.slice(0, 10)}
                max={term ? addDays(term.endDate, 30) : undefined}
                value={deadline}
                onChange={(e) => setDeadline(e.target.value)}
              />
            </label>
          </div>
          <h3>Tasdiqlash vakolati beriladigan zavuchlar</h3>
          <div className={c.selectionList}>
            {meta.evaluators
              .filter((e) => e.role === "ASSISTANT")
              .map((p) => (
                <label className={s.check} key={p.id}>
                  <input
                    type="checkbox"
                    checked={approvers.includes(p.id)}
                    onChange={(e) =>
                      setApprovers(
                        e.target.checked
                          ? [...approvers, p.id]
                          : approvers.filter((x) => x !== p.id),
                      )
                    }
                  />
                  {p.name}
                </label>
              ))}
            {!meta.evaluators.some((e) => e.role === "ASSISTANT") && (
              <p className={s.help}>
                KPI yozish vakolati bor zavuch hozircha yo‘q. Yakuniy tasdiq
                direktorda.
              </p>
            )}
          </div>
          <p className={s.help}>
            Baholovchilarni sikl ichida mezonlar bo‘yicha tayinlash mumkin.
            Xodim o‘zini baholamaydi.
          </p>
          <label>
            Sabab
            <textarea
              required
              minLength={5}
              maxLength={1000}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </label>
        </fieldset>
        {error && (
          <p role="alert" className={s.error}>
            {error}
          </p>
        )}
        <footer>
          <button type="button" disabled={busy} onClick={close}>
            Bekor qilish
          </button>
          <button className={s.primary} disabled={busy || !templateId}>
            {busy ? "Yaratilmoqda…" : "Sikl yaratish"}
          </button>
        </footer>
      </form>
    </KpiDialog>
  );
}
function KpiAssignDialog({
  meta,
  overview: x,
  close,
  done,
}: {
  meta: KpiMeta;
  overview: KpiOverview;
  close: () => void;
  done: () => void;
}) {
  const [evaluatorId, setEvaluatorId] = useState(meta.evaluators[0]?.id || ""),
    [ids, setIds] = useState(
      x.people
        .filter(
          (p) =>
            p.eligibility.state === "ELIGIBLE" ||
            p.eligibility.state === "WAITING",
        )
        .map((p) => p.id),
    ),
    [keys, setKeys] = useState<string[]>([]),
    [add, setAdd] = useState(false),
    [reason, setReason] = useState("Mezonlar bo‘yicha baholovchi tayinlash"),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    criteria = x.spec.groups.flatMap((g) =>
      g.criteria
        .filter((k) => k.type !== "AUTO" && k.status === "ACTIVE")
        .map((k) => ({ ...k, groupName: g.name })),
    );
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await api(
        kpi + "/cycles/" + x.cycle.id + "/assignments",
        post({
          version: x.cycle.version,
          evaluatorId,
          staffIds: ids.filter(
            (id) =>
              id !== meta.evaluators.find((e) => e.id === evaluatorId)?.staffId,
          ),
          criteria: keys,
          mode: add ? "ADD" : "REPLACE",
          reason,
        }),
      );
      done();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <KpiDialog title="Baholovchilarni tayinlash" close={close} busy={busy}>
      <form className={s.stack} onSubmit={submit}>
        <fieldset disabled={busy}>
          <label>
            Baholovchi
            <select
              required
              value={evaluatorId}
              onChange={(e) => setEvaluatorId(e.target.value)}
            >
              {meta.evaluators.map((e) => (
                <option value={e.id} key={e.id}>
                  {e.name}
                </option>
              ))}
            </select>
          </label>
          <div className={s.formGrid}>
            <div className={s.stack}>
              <h3>Mezonlar</h3>
              <div className={c.selectionList}>
                {criteria.map((k) => (
                  <label key={k.key} className={s.check}>
                    <input
                      type="checkbox"
                      checked={keys.includes(k.key)}
                      onChange={(e) =>
                        setKeys(
                          e.target.checked
                            ? [...keys, k.key]
                            : keys.filter((x) => x !== k.key),
                        )
                      }
                    />
                    {k.name} · {k.weight} ball
                  </label>
                ))}
              </div>
            </div>
            <div className={s.stack}>
              <div className={s.between}>
                <h3>Xodimlar</h3>
                <button
                  type="button"
                  className={s.textButton}
                  onClick={() =>
                    setIds(ids.length ? [] : x.people.map((p) => p.id))
                  }
                >
                  {ids.length ? "Tozalash" : "Hammasi"}
                </button>
              </div>
              <div className={c.selectionList}>
                {x.people.map((p) => (
                  <label className={s.check} key={p.id}>
                    <input
                      type="checkbox"
                      checked={ids.includes(p.id)}
                      onChange={(e) =>
                        setIds(
                          e.target.checked
                            ? [...ids, p.id]
                            : ids.filter((id) => id !== p.id),
                        )
                      }
                    />
                    {p.name}
                  </label>
                ))}
              </div>
            </div>
          </div>
          <label className={s.check}>
            <input
              type="checkbox"
              checked={add}
              onChange={(e) => setAdd(e.target.checked)}
            />
            Oldingi baholovchini saqlab, ikkinchi baholovchi qo‘shish
          </label>
          <p className={s.help}>
            Oddiy tayinlash oldingi vazifani almashtiradi. Ikki baholovchi
            bo‘lsa, ularning o‘rtachasi olinadi va katta farq alohida
            belgilanadi.
          </p>
          <label>
            Sabab
            <textarea
              required
              minLength={5}
              maxLength={1000}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </label>
        </fieldset>
        {error && (
          <p role="alert" className={s.error}>
            {error}
          </p>
        )}
        <footer>
          <button type="button" disabled={busy} onClick={close}>
            Bekor qilish
          </button>
          <button
            className={s.primary}
            disabled={busy || !keys.length || !ids.length}
          >
            Tayinlash
          </button>
        </footer>
      </form>
    </KpiDialog>
  );
}
function KpiReview({
  cycleId,
  overview,
  close,
}: {
  cycleId: string;
  overview: KpiOverview;
  close: () => void;
}) {
  const [data, setData] = useState<{
      items: (KpiComputed & { id: string; version: number })[];
      page: number;
      pages: number;
      total: number;
    } | null>(null),
    [page, setPage] = useState(1),
    [revision, setRevision] = useState(0),
    [error, setError] = useState(""),
    [action, setAction] = useState<{
      title: string;
      description: string;
      act: (reason: string) => Promise<unknown>;
    } | null>(null),
    [decision, setDecision] = useState<{
      p: KpiComputed & { version: number };
      measure?: KpiMeasure;
      kind: string;
    } | null>(null);
  useEffect(() => {
    const ac = new AbortController();
    api<typeof data>(kpi + "/cycles/" + cycleId + "/review?page=" + page, {
      signal: ac.signal,
    })
      .then(setData)
      .catch((e) => {
        if (!ac.signal.aborted) setError(errorMessage(e));
      });
    return () => ac.abort();
  }, [page, revision, cycleId]);
  return (
    <KpiDialog
      title="Ballarni ko‘rib chiqish"
      subtitle={overview.cycle.title}
      close={close}
      wide
    >
      <div className={s.stack}>
        {error && <p className={s.error}>{error}</p>}
        {data?.items.map((p) => (
          <section className={s.card + " " + s.stack} key={p.person.id}>
            <div className={s.between}>
              <div>
                <h2>{p.person.name}</h2>
                <small>
                  {kpiEligibilityNames[p.eligibility.state]} ·{" "}
                  {p.eligibility.workedDays}/{p.eligibility.expectedDays} kun (
                  {p.eligibility.percent}%)
                </small>
              </div>
              <div className={s.row}>
                <strong>{kpiFormat(p.score)} / 100</strong>
                {overview.access.director &&
                  overview.cycle.stage !== "CLOSED" && (
                    <>
                      <button onClick={() => setDecision({ p, kind: "BONUS" })}>
                        Yutuq +{p.bonus}
                      </button>
                      <button
                        onClick={() =>
                          setAction({
                            title:
                              p.eligibility.state === "EXCLUDED"
                                ? "Hisobga qaytarish"
                                : "Baholashdan chiqarish",
                            description:
                              "Qaror sababi natijada va o‘zgarishlar jurnalida saqlanadi.",
                            act: (reason) =>
                              api(
                                kpi +
                                  "/cycles/" +
                                  cycleId +
                                  "/staff/" +
                                  p.person.id,
                                post({
                                  version: p.version,
                                  excluded: p.eligibility.state !== "EXCLUDED",
                                  reason,
                                }),
                              ),
                          })
                        }
                      >
                        {p.eligibility.state === "EXCLUDED"
                          ? "Qaytarish"
                          : "Chiqarish"}
                      </button>
                    </>
                  )}
              </div>
            </div>
            <div className={s.tableWrap}>
              <table className={s.table}>
                <thead>
                  <tr>
                    <th>Mezon</th>
                    <th>Haqiqiy</th>
                    <th>Ball</th>
                    <th>Holat</th>
                    <th>Amal</th>
                  </tr>
                </thead>
                <tbody>
                  {p.measures
                    .filter((m) => m.applicable)
                    .map((m) => (
                      <tr key={m.key}>
                        <td>
                          {m.name}
                          <small className={c.smallLabel}>
                            {m.ratings
                              .map((r) => r.name + ": " + r.points)
                              .join(" · ")}
                          </small>
                        </td>
                        <td>{kpiFormat(m.value)}</td>
                        <td>
                          {kpiFormat(m.points)}/{m.weight}
                        </td>
                        <td>
                          <span
                            className={
                              s.tag +
                              " " +
                              (m.excluded
                                ? s.blue
                                : m.missing || m.conflict
                                  ? s.yellow
                                  : s.green)
                            }
                          >
                            {m.excluded
                              ? "Chiqarilgan"
                              : m.conflict
                                ? "Farqli baholar"
                                : m.missing
                                  ? "Dalil yetishmaydi"
                                  : "Tayyor"}
                          </span>
                        </td>
                        <td>
                          {overview.cycle.stage !== "CLOSED" && (
                            <button
                              className={s.textButton}
                              onClick={() =>
                                setDecision({ p, measure: m, kind: "RESOLVE" })
                              }
                            >
                              Qaror
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </section>
        ))}
        {!data && <p className={s.empty}>Yuklanmoqda…</p>}
        {data && (
          <KpiPager
            page={page}
            pages={data.pages}
            total={data.total}
            onPage={setPage}
          />
        )}
      </div>
      {action && (
        <KpiAction
          {...action}
          close={() => setAction(null)}
          done={() => {
            setAction(null);
            setRevision((v) => v + 1);
          }}
        />
      )}
      {decision && (
        <KpiDecisionDialog
          cycleId={cycleId}
          decision={decision}
          close={() => setDecision(null)}
          done={() => {
            setDecision(null);
            setRevision((v) => v + 1);
          }}
        />
      )}
    </KpiDialog>
  );
}
function KpiDecisionDialog({
  cycleId,
  decision: d,
  close,
  done,
}: {
  cycleId: string;
  decision: {
    p: KpiComputed & { version: number };
    measure?: KpiMeasure;
    kind: string;
  };
  close: () => void;
  done: () => void;
}) {
  const [mode, setMode] = useState(
      d.measure?.type === "AUTO" || d.measure?.missing ? "EXCLUDE" : "AVERAGE",
    ),
    [value, setValue] = useState(
      d.kind === "BONUS" ? d.p.bonus : d.measure?.percent || 0,
    ),
    [reason, setReason] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      if (d.kind === "BONUS")
        await api(
          kpi + "/cycles/" + cycleId + "/staff/" + d.p.person.id,
          post({ version: d.p.version, bonus: value, reason }),
        );
      else if (d.measure)
        await api(
          kpi + "/cycles/" + cycleId + "/resolutions",
          post({
            version: d.measure.resolutionVersion || 0,
            staffId: d.p.person.id,
            criterionKey: d.measure.key,
            mode,
            ...(mode === "OVERRIDE" ? { percent: value } : {}),
            sourceHash: d.measure.sourceHash,
            reason,
          }),
        );
      done();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <KpiDialog
      title={d.kind === "BONUS" ? "Qo‘shimcha yutuq" : "Mezon bo‘yicha qaror"}
      subtitle={d.p.person.name + (d.measure ? " · " + d.measure.name : "")}
      close={close}
      busy={busy}
    >
      <form className={s.stack} onSubmit={submit}>
        {d.kind === "RESOLVE" && (
          <label>
            Qaror
            <select value={mode} onChange={(e) => setMode(e.target.value)}>
              <option value="EXCLUDE">Mezonni hisobdan chiqarish</option>
              {d.measure?.type !== "AUTO" && !d.measure?.missing && (
                <>
                  <option value="AVERAGE">O‘rtacha bahoni tasdiqlash</option>
                  <option value="OVERRIDE">Dalil asosida yakuniy foiz</option>
                </>
              )}
            </select>
          </label>
        )}
        {(d.kind === "BONUS" || mode === "OVERRIDE") && (
          <label>
            {d.kind === "BONUS"
              ? "Qo‘shimcha ball (0–10)"
              : "Yakuniy foiz (0–100)"}
            <input
              required
              type="number"
              min={0}
              max={d.kind === "BONUS" ? 10 : 100}
              step={0.01}
              value={value}
              onChange={(e) => setValue(Number(e.target.value))}
            />
          </label>
        )}
        <label>
          Dalil va sabab
          <textarea
            required
            minLength={5}
            maxLength={1000}
            disabled={busy}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
        </label>
        {d.kind === "BONUS" && (
          <p className={s.help}>
            Jarima va rag‘bat mezonida hisoblangan hodisani qayta kiritmang.
            Jami KPI 100 dan oshmaydi.
          </p>
        )}
        {error && (
          <p role="alert" className={s.error}>
            {error}
          </p>
        )}
        <footer>
          <button type="button" onClick={close} disabled={busy}>
            Bekor qilish
          </button>
          <button className={s.primary} disabled={busy}>
            Qarorni saqlash
          </button>
        </footer>
      </form>
    </KpiDialog>
  );
}
